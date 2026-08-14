/**
 * Tool Result Cache — Deduplication cache for agent tool call results.
 *
 * Avoids re-executing identical tool calls within an agent loop.
 * Session-scoped, in-memory, LRU eviction.
 *
 * Cu.Sandbox compatible: no Buffer, no crypto.subtle, no AbortController.
 * No ToolManager import (avoids circular dependency — caller passes isWrite flag).
 */

import type { ToolExecutionResult } from "../../types/tool";

interface CacheEntry {
  result: ToolExecutionResult;
  expireAt: number;
  size: number; // approximate bytes
}

// TTL configuration by tool name prefix (milliseconds)
const TTL_CONFIG: Array<{ prefix: string; ttl: number }> = [
  { prefix: "search-library", ttl: Infinity },  // session-long: library content doesn't change
  { prefix: "list-collections", ttl: Infinity },
  { prefix: "visit-webpage", ttl: 10 * 60 * 1000 },  // 10 min
  { prefix: "get-item", ttl: 5 * 60 * 1000 },  // 5 min
  { prefix: "get-item-notes", ttl: 5 * 60 * 1000 },
  { prefix: "get-annotations", ttl: 5 * 60 * 1000 },
  { prefix: "search-web", ttl: 2 * 60 * 1000 },  // 2 min
];

const DEFAULT_TTL = 5 * 60 * 1000; // 5 min
const MAX_ENTRIES = 500;
const MAX_BYTES = 10 * 1024 * 1024; // 10 MB

class ToolResultCache {
  private cache = new Map<string, CacheEntry>();
  private currentBytes = 0;

  /**
   * djb2 hash — fast, Cu.Sandbox safe (no crypto.subtle).
   * Returns a positive integer suitable for Map key concatenation.
   */
  private hash(str: string): number {
    let hash = 5381;
    for (let i = 0; i < str.length; i++) {
      hash = ((hash << 5) + hash + str.charCodeAt(i)) & 0x7fffffff;
    }
    return hash;
  }

  private buildKey(toolName: string, args: string): string {
    return `${toolName}:${this.hash(args)}`;
  }

  private getTTL(toolName: string, isWrite: boolean): number {
    if (isWrite) return 0;
    for (const { prefix, ttl } of TTL_CONFIG) {
      if (toolName.startsWith(prefix)) return ttl;
    }
    return DEFAULT_TTL;
  }

  private estimateSize(result: ToolExecutionResult): number {
    // Rough estimate: JSON.stringify the result
    try {
      return JSON.stringify(result).length * 2; // UTF-16 chars ≈ 2 bytes each
    } catch {
      // Serialization failed (e.g. circular reference) — overestimate rather
      // than underestimate so eviction still fires. A non-serializable result
      // is likely complex; 64 KB keeps it visible to the byte budget without
      // letting one entry dominate the 10 MB cap.
      return 65536;
    }
  }

  /** Evict oldest entries until under limits. */
  private evict(): void {
    while (this.cache.size > MAX_ENTRIES || this.currentBytes > MAX_BYTES) {
      // Find oldest entry (first inserted, since Map preserves insertion order)
      const firstKey = this.cache.keys().next().value;
      if (firstKey === undefined) break;
      const entry = this.cache.get(firstKey)!;
      this.currentBytes -= entry.size;
      this.cache.delete(firstKey);
    }
  }

  /**
   * Look up a cached tool result.
   * Returns null on miss or expired entry.
   */
  get(toolName: string, args: string): ToolExecutionResult | null {
    const key = this.buildKey(toolName, args);
    const entry = this.cache.get(key);
    if (!entry) return null;

    const now = Date.now();
    if (entry.expireAt <= now) {
      // Expired — remove
      this.currentBytes -= entry.size;
      this.cache.delete(key);
      return null;
    }

    return entry.result;
  }

  /**
   * Store a tool result in cache.
   * If isWrite is true, the result is silently discarded (write ops are never cached).
   */
  set(toolName: string, args: string, result: ToolExecutionResult, isWrite: boolean): void {
    const ttl = this.getTTL(toolName, isWrite);
    if (ttl === 0) return; // write ops — skip

    const key = this.buildKey(toolName, args);

    // If key already exists, subtract old size
    const existing = this.cache.get(key);
    if (existing) {
      this.currentBytes -= existing.size;
    }

    const size = this.estimateSize(result);
    const expireAt = ttl === Infinity ? Number.MAX_SAFE_INTEGER : Date.now() + ttl;

    this.cache.set(key, { result, expireAt, size });
    this.currentBytes += size;

    this.evict();
  }

  /** Clear all cached entries (e.g., on session switch). */
  clear(): void {
    this.cache.clear();
    this.currentBytes = 0;
  }

  /** Get cache statistics for debugging. */
  get stats(): { entries: number; bytes: number } {
    return { entries: this.cache.size, bytes: this.currentBytes };
  }
}

export default new ToolResultCache();
