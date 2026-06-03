/**
 * DOIIndex — Fast DOI → Zotero itemId lookup.
 *
 * Builds an in-memory index from local Zotero items for quick
 * reference matching. Cache invalidated on item add/modify/delete.
 */

class DOIIndex {
  private doiToId = new Map<string, number>();
  private titleToId = new Map<string, number>();
  private built = false;

  /**
   * Build (or rebuild) the index by scanning all items in the user library.
   */
  async build(): Promise<void> {
    this.doiToId.clear();
    this.titleToId.clear();

    const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
    for (const item of items) {
      if (!item.isRegularItem?.()) continue;

      const doi = (item.getField("DOI") || "").trim().toLowerCase();
      if (doi) {
        // Only keep first occurrence (lowest itemId wins)
        if (!this.doiToId.has(doi)) {
          this.doiToId.set(doi, item.id);
        }
      }

      const title = (item.getField("title") || "").trim().toLowerCase();
      if (title) {
        // Only keep first occurrence
        if (!this.titleToId.has(title)) {
          this.titleToId.set(title, item.id);
        }
      }
    }

    this.built = true;
  }

  /**
   * Look up a Zotero item ID by DOI.
   * Returns null if not found.
   */
  findByDOI(doi: string): number | null {
    const clean = doi.trim().toLowerCase().replace(/^https?:\/\/doi\.org\//i, "");
    return this.doiToId.get(clean) ?? null;
  }

  /**
   * Look up a Zotero item ID by title (exact match, case-insensitive).
   * Returns null if not found.
   */
  findByTitle(title: string): number | null {
    const clean = title.trim().toLowerCase();
    return this.titleToId.get(clean) ?? null;
  }

  /**
   * Fuzzy match by title — returns best match with Jaccard similarity
   * on word overlap. Returns null if no match exceeds threshold.
   */
  findFuzzyByTitle(title: string, threshold = 0.5): { itemId: number; score: number } | null {
    const queryWords = new Set(
      title.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2)
    );
    if (queryWords.size === 0) return null;

    let bestId: number | null = null;
    let bestScore = 0;

    for (const [candidateTitle, itemId] of this.titleToId) {
      const candidateWords = new Set(
        candidateTitle.replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2)
      );
      if (candidateWords.size === 0) continue;

      let overlap = 0;
      for (const w of queryWords) {
        if (candidateWords.has(w)) overlap++;
      }
      const score = overlap / Math.max(queryWords.size, candidateWords.size);
      if (score > bestScore) {
        bestScore = score;
        bestId = itemId;
      }
    }

    return bestId !== null && bestScore >= threshold
      ? { itemId: bestId, score: bestScore }
      : null;
  }

  /** Check if index has been built */
  isBuilt(): boolean {
    return this.built;
  }

  /** Invalidate the cache (e.g., on item add/modify/delete) */
  invalidate(): void {
    this.built = false;
    this.doiToId.clear();
    this.titleToId.clear();
  }

  /** Get index size */
  size(): { dois: number; titles: number } {
    return { dois: this.doiToId.size, titles: this.titleToId.size };
  }
}

export default new DOIIndex();