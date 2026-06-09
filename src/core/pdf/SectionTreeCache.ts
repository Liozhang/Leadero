/**
 * SectionTreeCache — In-memory cache for parsed PDF section trees.
 *
 * Keyed by Zotero item ID. Lazy-builds on first access via getOrBuild().
 * No persistence — PDF analysis is fast enough (1-3s) to rebuild per session.
 * Session-level lifetime: clear() on session switch.
 */

import { buildSectionTree, type SectionTree } from "./SectionTreeBuilder";

class SectionTreeCache {
  private cache = new Map<number, SectionTree>();
  /** Track items currently being built to prevent duplicate builds */
  private building = new Set<number>();

  /**
   * Get cached section tree. Returns null if not yet built.
   */
  get(itemId: number): SectionTree | null {
    return this.cache.get(itemId) ?? null;
  }

  /**
   * Get cached tree or build it if missing.
   * Concurrent calls for the same itemId are coalesced.
   */
  async getOrBuild(itemId: number): Promise<SectionTree | null> {
    // Cache hit
    const cached = this.cache.get(itemId);
    if (cached) return cached;

    // Already building — shouldn't normally happen since handleSendMessage is sequential
    if (this.building.has(itemId)) return null;

    this.building.add(itemId);
    try {
      const tree = await buildSectionTree(itemId);
      if (tree.totalPages > 0 && tree.confidence > 0) {
        this.cache.set(itemId, tree);
        return tree;
      }
      return null;
    } catch {
      return null;
    } finally {
      this.building.delete(itemId);
    }
  }

  /**
   * Invalidate a specific item.
   */
  invalidate(itemId: number): void {
    this.cache.delete(itemId);
  }

  /**
   * Clear all cached trees. Called on session switch.
   */
  clear(): void {
    this.cache.clear();
    this.building.clear();
  }
}

export default new SectionTreeCache();
