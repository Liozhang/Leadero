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
  /** In-flight build promises to coalesce concurrent calls for the same itemId */
  private building = new Map<number, Promise<SectionTree | null>>();

  /**
   * Get cached section tree. Returns null if not yet built.
   */
  get(itemId: number): SectionTree | null {
    return this.cache.get(itemId) ?? null;
  }

  /**
   * Get cached tree or build it if missing.
   * Concurrent calls for the same itemId await the same in-flight Promise.
   */
  async getOrBuild(itemId: number): Promise<SectionTree | null> {
    // Cache hit
    const cached = this.cache.get(itemId);
    if (cached) return cached;

    // Already building — await the same in-flight Promise
    const inFlight = this.building.get(itemId);
    if (inFlight) return inFlight;

    // Start building and store the Promise for coalescing
    const buildPromise = this._doBuild(itemId);
    this.building.set(itemId, buildPromise);

    return buildPromise;
  }

  private async _doBuild(itemId: number): Promise<SectionTree | null> {
    try {
      const tree = await buildSectionTree(itemId);
      if (tree.totalPages > 0 && tree.confidence > 0) {
        this.cache.set(itemId, tree);
        return tree;
      }
      return null;
    } catch (e) {
      Zotero.debug("[Leadero] SectionTreeCache: " + e);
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
