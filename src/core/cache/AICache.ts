/**
 * Zotero 8 CachedTypes Integration
 *
 * Performance optimization through intelligent caching of AI analysis results
 */

import { log } from "../../utils/logger";

/**
 * Cache entry metadata
 */
interface CacheEntry<T = any> {
  key: string;
  value: T;
  timestamp: number;
  ttl?: number; // Time to live in milliseconds
  size: number; // Estimated size in bytes
  accessCount: number;
  lastAccess: number;
}

/**
 * Cache statistics
 */
interface CacheStats {
  hits: number;
  misses: number;
  evictions: number;
  size: number;
  count: number;
}

/**
 * Cache configuration
 */
interface CacheConfig {
  maxSize: number; // Maximum cache size in bytes
  maxEntries: number; // Maximum number of entries
  defaultTTL: number; // Default TTL in milliseconds
  compressionEnabled: boolean; // Enable compression for large values
}

/**
 * AI analysis result types
 */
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
// AI Cache Manager
// ============================================================================

class AICacheManager {
  public cache: Map<string, CacheEntry> = new Map();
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

  /**
   * Initialize the cache manager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      // Try to use Zotero 8's CachedTypes API
      const CachedTypes = (Zotero as any).CachedTypes;
      if (CachedTypes) {
        this.persistentCache = CachedTypes;
        log("Using Zotero.CachedTypes for persistent caching");
      }

      // Load cache from storage if available
      await this.loadFromStorage();

      // Set up periodic save
      this.startPeriodicSave();

      this.initialized = true;
      log(`AICacheManager initialized with ${this.cache.size} entries`);
    } catch (e) {
      log("Failed to initialize AICacheManager:", e);
    }
  }

  /**
   * Get a value from cache
   */
  async get<T>(key: string): Promise<T | null> {
    const entry = this.cache.get(key);

    if (!entry) {
      this.stats.misses++;
      return null;
    }

    // Check TTL
    if (entry.ttl && Date.now() - entry.timestamp > entry.ttl) {
      this.cache.delete(key);
      this.stats.misses++;
      this.stats.evictions++;
      return null;
    }

    // Update access stats
    entry.accessCount++;
    entry.lastAccess = Date.now();

    this.stats.hits++;
    return entry.value as T;
  }

  /**
   * Set a value in cache
   */
  async set<T>(key: string, value: T, ttl?: number): Promise<void> {
    const size = this.estimateSize(value);

    // Check if we need to evict entries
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

    this.cache.set(key, entry as CacheEntry);
    this.stats.size += size;
    this.stats.count = this.cache.size;

    // Try to persist using CachedTypes API
    if (this.persistentCache) {
      try {
        await this.persistentCache.set("zoteroclaw-ai-cache", key, entry);
      } catch (e) {
        // Silently fail if persistent cache is not available
      }
    }
  }

  /**
   * Check if a key exists in cache
   */
  has(key: string): boolean {
    const entry = this.cache.get(key);
    if (!entry) return false;

    // Check TTL
    if (entry.ttl && Date.now() - entry.timestamp > entry.ttl) {
      this.cache.delete(key);
      return false;
    }

    return true;
  }

  /**
   * Delete a key from cache
   */
  delete(key: string): boolean {
    const entry = this.cache.get(key);
    if (entry) {
      this.stats.size -= entry.size;
      this.stats.count = this.cache.size - 1;
    }

    const deleted = this.cache.delete(key);

    if (deleted && this.persistentCache) {
      try {
        this.persistentCache.delete("zoteroclaw-ai-cache", key);
      } catch (e) {
        // Silently fail
      }
    }

    return deleted;
  }

  /**
   * Clear all cache entries
   */
  clear(): void {
    this.stopPeriodicSave();
    this.cache.clear();
    this.stats.size = 0;
    this.stats.count = 0;

    if (this.persistentCache) {
      try {
        this.persistentCache.clear("zoteroclaw-ai-cache");
      } catch (e) {
        // Silently fail
      }
    }

    log("AI cache cleared");
  }

  /**
   * Get or compute a value (with cache)
   */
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

  /**
   * Get cache statistics
   */
  getStats(): CacheStats {
    return { ...this.stats };
  }

  /**
   * Get hit rate (0-1)
   */
  getHitRate(): number {
    const total = this.stats.hits + this.stats.misses;
    return total > 0 ? this.stats.hits / total : 0;
  }

  /**
   * Estimate size of a value in bytes
   */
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

  /**
   * Ensure cache has capacity for new entry
   */
  private async ensureCapacity(requiredSize: number): Promise<void> {
    // Check size limit
    while (this.stats.size + requiredSize > this.config.maxSize && this.cache.size > 0) {
      await this.evictOne();
    }

    // Check entry count limit
    while (this.cache.size >= this.config.maxEntries) {
      await this.evictOne();
    }
  }

  /**
   * Evict one entry using LRU policy
   */
  private async evictOne(): Promise<void> {
    let oldestKey: string | null = null;
    let oldestTime = Infinity;

    for (const [key, entry] of this.cache) {
      if (entry.lastAccess < oldestTime) {
        oldestTime = entry.lastAccess;
        oldestKey = key;
      }
    }

    if (oldestKey) {
      this.delete(oldestKey);
      this.stats.evictions++;
    }
  }

  /**
   * Load cache from persistent storage
   */
  private async loadFromStorage(): Promise<void> {
    try {
      const cachedJSON = Zotero.Prefs.get("extensions.zoteroclaw.aiCache") as string;
      if (cachedJSON) {
        const cached = JSON.parse(cachedJSON);
        const now = Date.now();

        for (const [key, entry] of Object.entries(cached)) {
          const e = entry as CacheEntry;
          // Skip expired entries
          if (!e.ttl || now - e.timestamp < e.ttl) {
            this.cache.set(key, e);
            this.stats.size += e.size;
          }
        }

        this.stats.count = this.cache.size;
        log(`Loaded ${this.cache.size} cache entries from storage`);
      }
    } catch (e) {
      log("Failed to load cache from storage:", e);
    }
  }

  /**
   * Save cache to persistent storage
   */
  private async saveToStorage(): Promise<void> {
    try {
      const cacheObj = Object.fromEntries(this.cache.entries());
      const cacheJSON = JSON.stringify(cacheObj);
      Zotero.Prefs.set("extensions.zoteroclaw.aiCache", cacheJSON);
    } catch (e) {
      log("Failed to save cache to storage:", e);
    }
  }

  /**
   * Start periodic save interval
   */
  private startPeriodicSave(): void {
    // Save every 5 minutes
    this.periodicSaveTimer = setInterval(() => {
      this.saveToStorage();
    }, 5 * 60 * 1000) as any;
  }

  /**
   * Stop periodic save interval
   */
  stopPeriodicSave(): void {
    if (this.periodicSaveTimer !== null) {
      clearInterval(this.periodicSaveTimer);
      this.periodicSaveTimer = null;
    }
  }

  /**
   * Clean expired entries
   */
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
      log(`Cleaned ${cleaned} expired cache entries`);
    }

    return cleaned;
  }
}

// ============================================================================
// Specialized Cache Helpers
// ============================================================================

/**
 * Cache key generators
 */
export const CacheKeys = {
  analysis: (itemID: number) => `ai:analysis:${itemID}`,
  embedding: (itemID: number, model: string) => `ai:embedding:${itemID}:${model}`,
  summary: (itemID: number) => `ai:summary:${itemID}`,
  keywords: (itemID: number) => `ai:keywords:${itemID}`,
  search: (query: string) => `ai:search:${Buffer.from(query).toString("base64")}`,
  related: (itemID: number) => `ai:related:${itemID}`,
  fulltext: (itemID: number) => `content:fulltext:${itemID}`,
};

/**
 * AI Analysis cache helper
 */
export async function cacheAIAnalysis(
  itemID: number,
  result: AIAnalysisResult,
  ttl?: number
): Promise<void> {
  await cache.set(CacheKeys.analysis(itemID), result, ttl);
}

export async function getAIAnalysis(itemID: number): Promise<AIAnalysisResult | null> {
  return await cache.get<AIAnalysisResult>(CacheKeys.analysis(itemID));
}

export async function getOrComputeAIAnalysis(
  itemID: number,
  compute: () => Promise<AIAnalysisResult>,
  ttl?: number
): Promise<AIAnalysisResult> {
  return await cache.getOrCompute(CacheKeys.analysis(itemID), compute, ttl);
}

/**
 * Embedding cache helper
 */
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

/**
 * Store embedding for any key (not just item IDs)
 */
export async function storeEmbedding(
  key: string | number,
  embedding: number[],
  model: string = 'text-embedding-3-small',
  ttl?: number
): Promise<void> {
  const id = typeof key === 'number' ? `embedding:${key}` : `embedding:${key}`;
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

/**
 * Get embedding for any key (not just item IDs)
 */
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

/**
 * Calculate cosine similarity between two embeddings
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) {
    return 0;
  }

  let dotProduct = 0;
  let magnitudeA = 0;
  let magnitudeB = 0;

  for (let i = 0; i < a.length; i++) {
    dotProduct += a[i] * b[i];
    magnitudeA += a[i] * a[i];
    magnitudeB += b[i] * b[i];
  }

  magnitudeA = Math.sqrt(magnitudeA);
  magnitudeB = Math.sqrt(magnitudeB);

  if (magnitudeA === 0 || magnitudeB === 0) {
    return 0;
  }

  return dotProduct / (magnitudeA * magnitudeB);
}

/**
 * Search results cache helper
 */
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

/**
 * Fulltext content cache helper
 */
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

/**
 * Invalidate all cache entries for an item
 */
export async function invalidateItem(itemID: number): Promise<void> {
  cache.delete(CacheKeys.analysis(itemID));
  cache.delete(CacheKeys.summary(itemID));
  cache.delete(CacheKeys.keywords(itemID));
  cache.delete(CacheKeys.related(itemID));
  cache.delete(CacheKeys.fulltext(itemID));

  // Invalidate embeddings (multiple models)
  for (const key of cache.cache.keys()) {
    if (key.startsWith(`ai:embedding:${itemID}:`)) {
      cache.delete(key);
    }
  }
}

/**
 * Get cache statistics and diagnostics
 */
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

/**
 * Format bytes to human readable
 */
function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const k = 1024;
  const sizes = ["B", "KB", "MB", "GB"];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return `${(bytes / Math.pow(k, i)).toFixed(1)} ${sizes[i]}`;
}

// ============================================================================
// Singleton Instance
// ============================================================================

const cache = new AICacheManager();

// Export
export default cache;
export { AICacheManager, CacheConfig, CacheEntry };
