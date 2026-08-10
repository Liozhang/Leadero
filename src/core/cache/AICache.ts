/**
 * LRU cache for AI analysis and document processing results
 *
 * Performance optimization through intelligent caching of AI analysis results
 */

import { cosineSimilarity } from "../../utils/cosineSimilarity";
import { formatBytes } from "../../utils/format";

interface CacheEntry<T = any> {
  key: string;
  value: T;
  timestamp: number;
  ttl?: number; // Time to live in milliseconds
  size: number; // Estimated size in bytes
  accessCount: number;
  lastAccess: number;
  /** Doubly-linked list node for O(1) LRU ordering. head = MRU, tail = LRU. */
  lruNode?: LRUNode;
}

/**
 * Doubly-linked list node for O(1) LRU eviction.
 * The list is ordered most-recently-used (head) → least-recently-used (tail).
 */
interface LRUNode {
  key: string;
  prev: LRUNode | null;
  next: LRUNode | null;
}

interface CacheStats {
  hits: number;
  misses: number;
  evictions: number;
  size: number;
  count: number;
}

interface CacheConfig {
  maxSize: number; // Maximum cache size in bytes
  maxEntries: number; // Maximum number of entries
  defaultTTL: number; // Default TTL in milliseconds
  compressionEnabled: boolean; // Enable compression for large values
}

export type AIAnalysisResult = {
  summary: string;
  keywords: string[];
  keyPoints: string[];
  confidence: number;
  model: string;
  timestamp: number;
};

export type AIEmbeddingResult = {
  embedding: number[];
  model: string;
  dimension: number;
};

export type AISearchResult = {
  itemID: number;
  score: number;
  snippet?: string;
};

// ============================================================================
// ============================================================================

class AICacheManager {
  public cache: Map<string, CacheEntry> = new Map();
  /** LRU doubly-linked list sentinels. head.next = MRU, tail.prev = LRU victim. */
  private lruHead: LRUNode = { key: "__head__", prev: null, next: null };
  private lruTail: LRUNode = { key: "__tail__", prev: null, next: null };
  private stats: CacheStats = {
    hits: 0,
    misses: 0,
    evictions: 0,
    size: 0,
    count: 0,
  };
  private config: CacheConfig = {
    maxSize: 50 * 1024 * 1024, // 50MB default
    maxEntries: 1000,
    defaultTTL: 24 * 60 * 60 * 1000, // 24 hours
    compressionEnabled: true,
  };
  private persistentCache: any = null; // Zotero.CachedTypes instance
  private initialized = false;
  private periodicSaveTimer: number | null = null;
  private cacheFilePath = "";

  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Wire up the LRU sentinel list (empty: head <-> tail).
    this.lruHead.next = this.lruTail;
    this.lruTail.prev = this.lruHead;

    try {
      // Use file-based storage instead of Zotero.Prefs
      // (Zotero warns when >4KB is written to prefs)
      this.cacheFilePath = PathUtils.join(
        Zotero.DataDirectory.dir,
        "leadero-ai-cache.json"
      );

      // One-time migration: move data from old pref to file
      await this.migrateFromPrefs();

      // Load cache from file if available
      await this.loadFromStorage();

      this.startPeriodicSave();

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] AICache init error: " + e);
    }
  }

  async get<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);

    if (!entry) {
      this.stats.misses++;
      return null;
    }

    if (entry.ttl && Date.now() - entry.timestamp > entry.ttl) {
      this.delete(key); // also detaches the LRU node
      this.stats.misses++;
      this.stats.evictions++;
      return null;
    }

    entry.accessCount++;
    entry.lastAccess = Date.now();
    if (entry.lruNode) this.lruTouch(entry.lruNode);

    this.stats.hits++;
    return entry.value as T;
  }

  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    const size = this.estimateSize(value);

    // If updating an existing key, account for the size delta and reuse its
    // existing LRU node (touched below) instead of leaking a detached one.
    // Note: entry COUNT is unchanged on update, so the maxEntries check in
    // ensureCapacity is skipped (only maxSize/byte-budget matters here).
    const existing = this.cache.get(key);
    if (existing) {
      const sizeDelta = size - existing.size;
      if (sizeDelta > 0) {
        while (this.stats.size + sizeDelta > this.config.maxSize && this.cache.size > 0) {
          await this.evictOne();
        }
      }
      existing.value = value;
      existing.size = size;
      existing.timestamp = Date.now();
      existing.ttl = ttl || this.config.defaultTTL;
      existing.lastAccess = Date.now();
      if (existing.lruNode) this.lruTouch(existing.lruNode);
      return;
    }

    // New entry: enforce both byte-budget and entry-count capacity.
    await this.ensureCapacity(size);

    const entry: CacheEntry<T> = {
      key,
      value,
      timestamp: Date.now(),
      ttl: ttl || this.config.defaultTTL,
      size,
      accessCount: 0,
      lastAccess: Date.now(),
    };
    const node: LRUNode = { key, prev: null, next: null };
    entry.lruNode = node;
    this.lruPushFront(node);

    this.cache.set(key, entry as CacheEntry);
    this.stats.size += size;
    this.stats.count = this.cache.size;

    // Try to persist using CachedTypes API
    if (this.persistentCache) {
      try {
        await this.persistentCache.set("leadero-ai-cache", key, entry);
      } catch (_e) {
        // Silently fail if persistent cache is not available
      }
    }
  }

  has(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;

    if (entry.ttl && Date.now() - entry.timestamp > entry.ttl) {
      this.delete(key); // also detaches the LRU node
      return false;
    }

    return true;
  }

  delete(key: string): boolean {
    const entry = this.cache.get(key);
    if (entry) {
      this.stats.size -= entry.size;
      this.stats.count = this.cache.size - 1;
      if (entry.lruNode) this.lruDetach(entry.lruNode);
    }

    const deleted = this.cache.delete(key);

    if (deleted && this.persistentCache) {
      try {
        this.persistentCache.delete("leadero-ai-cache", key);
      } catch (e) {
        Zotero.debug("[Leadero] AICache persistent delete error: " + e);
      }
    }

    return deleted;
  }

  clear(): void {
    this.stopPeriodicSave();
    this.cache.clear();
    this.stats.size = 0;
    this.stats.count = 0;

    // Reset the LRU list to empty (head <-> tail).
    this.lruHead.next = this.lruTail;
    this.lruTail.prev = this.lruHead;

    // Delete cache file
    if (this.cacheFilePath) {
      IOUtils.remove(this.cacheFilePath).catch(() => {});
    }

    // Migrate: clear old pref data if present
    try {
      Zotero.Prefs.clear("extensions.zotero.leadero.aiCache");
    } catch (_) {
      Zotero.debug('[Leadero] AICache: clear old pref data failed: ' + _);
    }
  }

  async getOrCompute<T>(
    key: string,
    compute: () => Promise<T>,
    ttl?: number
  ): Promise<T> {
    const cached = await this.get<T>(key);
    if (cached !== null) {
      return cached;
    }

    const value = await compute();
    await this.set(key, value, ttl);
    return value;
  }

  getStats(): CacheStats {
    return { ...this.stats };
  }

  getHitRate(): number {
    const total = this.stats.hits + this.stats.misses;
    return total > 0 ? this.stats.hits / total : 0;
  }

  // ─── O(1) LRU doubly-linked list helpers ───────────────────────────
  // head.next = most-recently-used, tail.prev = least-recently-used (victim).

  /** Detach a node from the list (does not touch the Map). */
  private lruDetach(node: LRUNode): void {
    // Defensive: a node can be detached twice if it was reaped by an alternate
    // path (e.g. TTL expiry in get/has). Guard against null prev/next.
    if (node.prev) node.prev.next = node.next;
    if (node.next) node.next.prev = node.prev;
    node.prev = null;
    node.next = null;
  }

  /** Insert a node right after head (mark most-recently-used). */
  private lruPushFront(node: LRUNode): void {
    node.prev = this.lruHead;
    node.next = this.lruHead.next;
    this.lruHead.next!.prev = node;
    this.lruHead.next = node;
  }

  /** Move an existing node to the front (most-recently-used). */
  private lruTouch(node: LRUNode): void {
    if (this.lruHead.next === node) return; // already MRU
    this.lruDetach(node);
    this.lruPushFront(node);
  }

  private estimateSize(value: any): number {
    if (typeof value === "string") {
      return value.length * 2; // UTF-16
    }
    if (typeof value === "number") {
      return 8;
    }
    if (typeof value === "boolean") {
      return 1;
    }
    if (Array.isArray(value)) {
      return value.reduce((sum, item) => sum + this.estimateSize(item), 0);
    }
    if (typeof value === "object" && value !== null) {
      return Object.keys(value).reduce(
        (sum, key) => sum + this.estimateSize(key) + this.estimateSize(value[key]),
        0
      );
    }
    return 0;
  }

  private async ensureCapacity(requiredSize: number): Promise<void> {
    while (this.stats.size + requiredSize > this.config.maxSize && this.cache.size > 0) {
      await this.evictOne();
    }

    while (this.cache.size >= this.config.maxEntries) {
      await this.evictOne();
    }
  }

  private async evictOne(): Promise<void> {
    // O(1) eviction: the tail sentinel's prev is the least-recently-used entry.
    // Replaces the former O(N) full scan for the smallest lastAccess.
    const lruNode = this.lruTail.prev;
    if (!lruNode || lruNode === this.lruHead) return; // empty list

    this.delete(lruNode.key);
    this.stats.evictions++;
  }

  /**
   * One-time migration from Zotero.Prefs to file-based storage.
   */
  private async migrateFromPrefs(): Promise<void> {
    try {
      const oldData = Zotero.Prefs.get("extensions.zotero.leadero.aiCache") as string;
      if (oldData && !(await IOUtils.exists(this.cacheFilePath))) {
        await IOUtils.writeUTF8(this.cacheFilePath, oldData);
        Zotero.Prefs.clear("extensions.zotero.leadero.aiCache");
      }
    } catch (_) {
      Zotero.debug('[Leadero] AICache: migrateFromPrefs failed: ' + _);
    }
  }

  private async loadFromStorage(): Promise<void> {
    try {
      if (!this.cacheFilePath || !(await IOUtils.exists(this.cacheFilePath))) return;

      const cachedJSON = await IOUtils.readUTF8(this.cacheFilePath);
      if (cachedJSON) {
        const cached = JSON.parse(cachedJSON);
        const now = Date.now();
        const loaded: CacheEntry[] = [];

        for (const [key, entry] of Object.entries(cached)) {
          const e = entry as CacheEntry;
          if (!e.ttl || now - e.timestamp < e.ttl) {
            this.cache.set(key, e);
            this.stats.size += e.size;
            loaded.push(e);
          }
        }

        // Rebuild the LRU list from persisted lastAccess timestamps
        // (most-recent first), so eviction order survives restart.
        loaded.sort((a, b) => b.lastAccess - a.lastAccess);
        for (const e of loaded) {
          const node: LRUNode = { key: e.key, prev: null, next: null };
          e.lruNode = node;
          this.lruPushFront(node);
        }

        this.stats.count = this.cache.size;
      }
    } catch (e) {
      Zotero.debug("[Leadero] AICache load error: " + e);
    }
  }

  private async saveToStorage(): Promise<void> {
    try {
      if (!this.cacheFilePath) return;
      // Strip the non-serializable LRU node pointers before persisting.
      // (lruNode has circular prev/next refs that would break JSON.stringify.)
      const cacheObj: Record<string, any> = {};
      for (const [key, entry] of this.cache.entries()) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { lruNode, ...serializable } = entry;
        cacheObj[key] = serializable;
      }
      const cacheJSON = JSON.stringify(cacheObj);
      await IOUtils.writeUTF8(this.cacheFilePath, cacheJSON);
    } catch (e) {
      Zotero.debug("[Leadero] AICache save error: " + e);
    }
  }

  private startPeriodicSave(): void {
    this.periodicSaveTimer = setInterval(() => {
      this.saveToStorage();
    }, 5 * 60 * 1000) as any;
  }

  stopPeriodicSave(): void {
    if (this.periodicSaveTimer !== null) {
      clearInterval(this.periodicSaveTimer);
      this.periodicSaveTimer = null;
    }
  }

  /**
   * Flush the in-memory cache to storage immediately. Used on quit (the
   * APP_SHUTDOWN path skips the normal shutdown, so the periodic timer would
   * otherwise be killed without a final write).
   */
  async flushNow(): Promise<void> {
    this.stopPeriodicSave();
    await this.saveToStorage();
  }

  cleanExpired(): number {
    const now = Date.now();
    let cleaned = 0;

    for (const [key, entry] of this.cache) {
      if (entry.ttl && now - entry.timestamp > entry.ttl) {
        this.delete(key);
        cleaned++;
      }
    }

    if (cleaned > 0) {
      // Entries deleted above
    }

    return cleaned;
  }
}

// ============================================================================
// ============================================================================

export const CacheKeys = {
  analysis: (itemID: number, model: string) => `ai:analysis:${itemID}:${model}`,
  embedding: (itemID: number, model: string) => `ai:embedding:${itemID}:${model}`,
  summary: (itemID: number, model: string) => `ai:summary:${itemID}:${model}`,
  keywords: (itemID: number, model: string) => `ai:keywords:${itemID}:${model}`,
  search: (query: string) => `ai:search:${btoa(unescape(encodeURIComponent(query)))}`,
  related: (itemID: number, model: string) => `ai:related:${itemID}:${model}`,
  fulltext: (itemID: number) => `content:fulltext:${itemID}`,
  odlMarkdown: (itemID: number) => `content:odl:${itemID}`,
  nativeMarkdown: (itemID: number) => `content:nativemd:${itemID}`,
  paperStructure: (itemID: number, mode: string) => `analysis:structure:${itemID}:${mode}`,
};

export async function cacheAIAnalysis(
  itemID: number,
  result: AIAnalysisResult,
  model: string,
  ttl?: number
): Promise<void> {
  await cache.set(CacheKeys.analysis(itemID, model), result, ttl);
}

export async function getAIAnalysis(
  itemID: number,
  model: string
): Promise<AIAnalysisResult | null> {
  return await cache.get<AIAnalysisResult>(CacheKeys.analysis(itemID, model));
}

export async function getOrComputeAIAnalysis(
  itemID: number,
  compute: () => Promise<AIAnalysisResult>,
  model: string,
  ttl?: number
): Promise<AIAnalysisResult> {
  return await cache.getOrCompute(CacheKeys.analysis(itemID, model), compute, ttl);
}

export async function cacheEmbedding(
  itemID: number,
  model: string,
  embedding: number[],
  ttl?: number
): Promise<void> {
  const result: AIEmbeddingResult = {
    embedding,
    model,
    dimension: embedding.length,
  };
  await cache.set(CacheKeys.embedding(itemID, model), result, ttl);
}

export async function getEmbedding(
  itemID: number,
  model: string
): Promise<AIEmbeddingResult | null> {
  return await cache.get<AIEmbeddingResult>(CacheKeys.embedding(itemID, model));
}

export async function storeEmbedding(
  key: string | number,
  embedding: number[],
  model: string = 'text-embedding-3-small',
  ttl?: number
): Promise<void> {
  const _id = typeof key === 'number' ? `embedding:${key}` : `embedding:${key}`;
  const cacheKey = CacheKeys.embedding(
    typeof key === 'number' ? key : parseInt(key) || 0,
    model
  );

  const result: AIEmbeddingResult = {
    embedding,
    model,
    dimension: embedding.length,
  };

  await cache.set(cacheKey, result, ttl);
}

export async function getEmbeddingByKey(
  key: string | number,
  model: string = 'text-embedding-3-small'
): Promise<AIEmbeddingResult | null> {
  const cacheKey = CacheKeys.embedding(
    typeof key === 'number' ? key : parseInt(key) || 0,
    model
  );
  return await cache.get<AIEmbeddingResult>(cacheKey);
}

/**
 * Find nearby embeddings by similarity
 * Searches all cached embeddings and returns those above threshold
 *
 * @param embedding - Query embedding vector
 * @param threshold - Minimum similarity threshold (0-1)
 * @param limit - Maximum results to return
 * @param model - Model name to filter by
 * @returns Array of keys with similarity scores
 */
export async function findNearby(
  embedding: number[],
  threshold: number,
  limit = 10,
  model: string = 'text-embedding-3-small'
): Promise<Array<{ key: string; similarity: number }>> {
  const results: Array<{ key: string; similarity: number }> = [];

  // Iterate through all cache entries
  for (const [cacheKey, entry] of cache.cache) {
    // Only check embedding entries for the specified model
    if (!cacheKey.startsWith(`ai:embedding:`) || !cacheKey.endsWith(`:${model}`)) {
      continue;
    }

    const result = entry.value as AIEmbeddingResult;
    if (result.embedding && result.embedding.length === embedding.length) {
      const similarity = cosineSimilarity(embedding, result.embedding);
      if (similarity >= threshold) {
        // Extract the key from cache key (remove prefix)
        const key = cacheKey.replace(`ai:embedding:`, '').replace(`:${model}`, '');
        results.push({ key, similarity });
      }
    }
  }

  // Sort by similarity descending and limit
  return results
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, limit);
}

export async function cacheSearchResults(
  query: string,
  results: AISearchResult[],
  ttl?: number
): Promise<void> {
  await cache.set(CacheKeys.search(query), results, ttl);
}

export async function getSearchResults(query: string): Promise<AISearchResult[] | null> {
  return await cache.get<AISearchResult[]>(CacheKeys.search(query));
}

export async function cacheFulltext(
  itemID: number,
  content: string,
  ttl?: number
): Promise<void> {
  await cache.set(CacheKeys.fulltext(itemID), content, ttl);
}

export async function getFulltext(itemID: number): Promise<string | null> {
  return await cache.get<string>(CacheKeys.fulltext(itemID));
}

export async function invalidateItem(itemID: number): Promise<void> {
  // Old-format keys (model-less) — delete exact matches for backward compat.
  cache.delete(`ai:analysis:${itemID}`);
  cache.delete(`ai:summary:${itemID}`);
  cache.delete(`ai:keywords:${itemID}`);
  cache.delete(`ai:related:${itemID}`);
  cache.delete(CacheKeys.fulltext(itemID));
  cache.delete(CacheKeys.odlMarkdown(itemID));
  cache.delete(CacheKeys.nativeMarkdown(itemID));
  cache.delete(CacheKeys.paperStructure(itemID, "heading"));
  cache.delete(CacheKeys.paperStructure(itemID, "ai"));

  // New-format keys (with model dimension) — delete all model variants.
  for (const key of cache.cache.keys()) {
    if (
      key.startsWith(`ai:analysis:${itemID}:`) ||
      key.startsWith(`ai:summary:${itemID}:`) ||
      key.startsWith(`ai:keywords:${itemID}:`) ||
      key.startsWith(`ai:related:${itemID}:`)
    ) {
      cache.delete(key);
    }
  }

  // Invalidate embeddings (multiple models)
  for (const key of cache.cache.keys()) {
    if (key.startsWith(`ai:embedding:${itemID}:`)) {
      cache.delete(key);
    }
  }
}

export function getCacheDiagnostics(): {
  stats: CacheStats;
  hitRate: number;
  entries: number;
  sizeFormatted: string;
} {
  const stats = cache.getStats();
  const hitRate = cache.getHitRate();

  return {
    stats,
    hitRate,
    entries: cache.cache.size,
    sizeFormatted: formatBytes(stats.size),
  };
}

// ============================================================================
// ============================================================================

const cache = new AICacheManager();

export default cache;
export { AICacheManager, CacheConfig, CacheEntry };
