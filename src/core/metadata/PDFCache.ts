/**
 * PDF Finder Result Cache
 *
 * In-memory LRU cache for PDF lookup results.
 * Session-scoped, avoids redundant API calls for the same DOI/arXiv ID.
 *
 * Pattern: mirrors ToolResultCache.ts (djb2 hash, Map-based LRU, TTL, size limits).
 * Cu.Sandbox compatible: no Buffer, no crypto.subtle, no AbortController.
 */

import type { PDFFinderResult } from "./types";

interface CacheEntry {
  result: PDFFinderResult;
  expireAt: number;
  size: number;
}

const DEFAULT_TTL = 60 * 60 * 1000; // 1 hour
const MAX_ENTRIES = 500;
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

class PDFCache {
  private cache = new Map<string, CacheEntry>();
  private currentBytes = 0;

  private hash(str: string): number {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash + str.charCodeAt(i)) & 0x7fffffff;
    }
    return hash;
  }

  private buildKey(identifier: string): string {
    return `pdf:${this.hash(this.normalize(identifier))}`;
  }

  private normalize(key: string): string {
    return key.toLowerCase().replace(/^https?:\/\/doi\.org\//, "").trim();
  }

  private estimateSize(result: PDFFinderResult): number {
    try {
      return JSON.stringify(result).length * 2; // UTF-16
    } catch (e) {
      Zotero.debug("[Leadero] src\core\metadata\PDFCache: " + e);
      return 256;
    }
  }

  private evict(): void {
    while (this.cache.size > MAX_ENTRIES || this.currentBytes > MAX_BYTES) {
      const firstKey = this.cache.keys().next().value;
      if (firstKey === undefined) break;
      const entry = this.cache.get(firstKey)!;
      this.currentBytes -= entry.size;
      this.cache.delete(firstKey);
    }
  }

  /**
   * Look up a cached PDF result.
   * Returns null on miss or expired entry.
   */
  get(identifier: string): PDFFinderResult | null {
    const key = this.buildKey(identifier);
    const entry = this.cache.get(key);
    if (!entry) return null;

    if (entry.expireAt <= Date.now()) {
      this.currentBytes -= entry.size;
      this.cache.delete(key);
      return null;
    }

    return entry.result;
  }

  /**
   * Store a PDF result. Only caches successful results (never null).
   */
  set(identifier: string, result: PDFFinderResult): void {
    if (!result) return; // Never cache null — prevents blocking future successful lookups

    const key = this.buildKey(identifier);

    const existing = this.cache.get(key);
    if (existing) {
      this.currentBytes -= existing.size;
    }

    const size = this.estimateSize(result);
    this.cache.set(key, { result, expireAt: Date.now() + DEFAULT_TTL, size });
    this.currentBytes += size;

    this.evict();
  }

  clear(): void {
    this.cache.clear();
    this.currentBytes = 0;
  }

  get stats(): { entries: number; bytes: number } {
    return { entries: this.cache.size, bytes: this.currentBytes };
  }
}

export default new PDFCache();
