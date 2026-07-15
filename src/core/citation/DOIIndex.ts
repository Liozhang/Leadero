/**
 * DOIIndex — Fast DOI → Zotero itemId lookup.
 *
 * Builds an in-memory index from local Zotero items for quick
 * reference matching. Cache invalidated on item add/modify/delete.
 */

class DOIIndex {
  private doiToId = new Map<string, number>();
  private titleToId = new Map<string, number>();
  private arxivToId = new Map<string, number>();
  /** Inverted index: token → set of itemIds whose title contains it. */
  private tokenIndex = new Map<string, Set<number>>();
  /** Per-item token set (itemId → tokens), for O(1) candidate token-count
   *  lookup during fuzzy matching. Mirrors what titleTokenCache held but keyed
   *  by id so we avoid a title→id reverse scan per candidate. */
  private idToTokens = new Map<number, Set<string>>();
  private built = false;

  /**
   * Build (or rebuild) the index by scanning all items in the user library.
   */
  async build(): Promise<void> {
    this.doiToId.clear();
    this.titleToId.clear();
    this.arxivToId.clear();
    this.tokenIndex.clear();
    this.idToTokens.clear();

    const items = await Zotero.Items.getAll(Zotero.Libraries.userLibraryID);
    for (const item of items) {
      if (!item.isRegularItem?.()) continue;

      const doi = (item.getField("DOI") || "").trim().toLowerCase();
      if (doi) {
        if (!this.doiToId.has(doi)) {
          this.doiToId.set(doi, item.id);
        }
      }

      const title = (item.getField("title") || "").trim().toLowerCase();
      if (title) {
        if (!this.titleToId.has(title)) {
          this.titleToId.set(title, item.id);
        }
        // Build the inverted index + per-item token cache for fuzzy title
        // matching. Previously findFuzzyByTitle scanned every title and
        // re-tokenized each candidate on every call (O(R·N) per pass).
        const tokens = this.titleTokens(title);
        if (tokens.size > 0) {
          this.idToTokens.set(item.id, tokens);
          for (const tok of tokens) {
            let bucket = this.tokenIndex.get(tok);
            if (!bucket) {
              bucket = new Set();
              this.tokenIndex.set(tok, bucket);
            }
            bucket.add(item.id);
          }
        }
      }

      // Index arXiv ID from extra field (e.g. "arXiv: 2401.12345")
      const extra = item.getField("extra") || "";
      const arxivMatch = extra.match(/arXiv[:\s]*(\d{4}\.\d{4,5})(?:v\d+)?/i);
      if (arxivMatch?.[1]) {
        const arxivId = arxivMatch[1].toLowerCase();
        if (!this.arxivToId.has(arxivId)) {
          this.arxivToId.set(arxivId, item.id);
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
   * Look up a Zotero item ID by arXiv ID.
   * Returns null if not found.
   */
  findByArxiv(arxivId: string): number | null {
    const clean = arxivId.trim().toLowerCase().replace(/v\d+$/, "");
    return this.arxivToId.get(clean) ?? null;
  }

  /**
   * CJK-aware tokenization for title matching.
   * Extracts Latin words + CJK char bigrams + unigrams for short text.
   */
  private titleTokens(title: string): Set<string> {
    const tokens = new Set<string>();

    // Latin words
    const latin = title.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2);
    for (const w of latin) tokens.add(w);

    // CJK char bigrams
    const cjk = title.replace(/[^\u4e00-\u9fff\u3400-\u4dbf\u3040-\u309f\u30a0-\u30ff\uac00-\ud7af]/g, "");
    for (let i = 0; i < cjk.length - 1; i++) {
      tokens.add(cjk.slice(i, i + 2));
    }
    // Single trailing CJK char
    if (cjk.length === 1) tokens.add(cjk);
    // CJK unigrams for short titles
    if (cjk.length <= 3) {
      for (const ch of cjk) tokens.add(ch);
    }

    return tokens;
  }

  /**
   * Fuzzy match by title — returns best match with Overlap Coefficient
   * on word overlap. Returns null if no match exceeds threshold.
   *
   * Uses the inverted token index to collect only candidates that share at
   * least one token with the query (typically a handful), instead of scanning
   * and re-tokenizing every indexed title. Candidate token sets are read from
   * the build-time cache. O(Q + candidates) per call vs. the former O(N).
   */
  findFuzzyByTitle(title: string, threshold = 0.5): { itemId: number; score: number } | null {
    const queryTokens = this.titleTokens(title);
    if (queryTokens.size === 0) return null;

    // Collect candidates via the inverted index, tallying token overlap.
    // itemId → overlap count (only candidates sharing ≥1 token appear).
    const candidateOverlap = new Map<number, number>();
    for (const tok of queryTokens) {
      const hits = this.tokenIndex.get(tok);
      if (!hits) continue;
      for (const itemId of hits) {
        candidateOverlap.set(itemId, (candidateOverlap.get(itemId) ?? 0) + 1);
      }
    }

    let bestId: number | null = null;
    let bestScore = 0;

    for (const [itemId, overlap] of candidateOverlap) {
      const candidateTokens = this.idToTokens.get(itemId);
      const candSize = candidateTokens?.size ?? overlap;
      if (candSize === 0) continue;

      const score = overlap / Math.max(queryTokens.size, candSize);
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
    this.arxivToId.clear();
    this.tokenIndex.clear();
    this.idToTokens.clear();
  }

  /** Get index size */
  size(): { dois: number; titles: number } {
    return { dois: this.doiToId.size, titles: this.titleToId.size };
  }

  /**
   * Test-only seed: populate the index from (title, itemId) pairs without
   * touching Zotero. Exposed so the inverted-index fuzzy matcher can be
   * unit-tested in isolation.
   */
  _seedForTest(entries: Array<{ title: string; itemId: number }>): void {
    this.invalidate();
    for (const { title, itemId } of entries) {
      const clean = title.trim().toLowerCase();
      if (clean && !this.titleToId.has(clean)) {
        this.titleToId.set(clean, itemId);
      }
      const tokens = this.titleTokens(title);
      if (tokens.size > 0) {
        this.idToTokens.set(itemId, tokens);
        for (const tok of tokens) {
          let bucket = this.tokenIndex.get(tok);
          if (!bucket) {
            bucket = new Set();
            this.tokenIndex.set(tok, bucket);
          }
          bucket.add(itemId);
        }
      }
    }
    this.built = true;
  }
}

export default new DOIIndex();