/**
 * ResearchGraphTracker — Tracks research dimensions during deep research.
 *
 * Phase 1 (exploration): searches accumulate in an "Exploration" node.
 * After Phase 1: setDimensions() registers AI-defined research directions.
 * Phase 2+ (deep-dive): searches/readings are attributed to the active dimension
 *   via setCurrentDimension(). Unassigned searches are matched by term overlap.
 */

/** A search query node */
interface SearchNode {
  id: string;
  query: string;
  toolName: string;
  success: boolean;
  iteration: number;
}

/** A research dimension node with tracked activity metrics */
interface DimensionNode {
  title: string;
  keywords: string[];
  searchCount: number;
  readingCount: number;
  queries: Array<{ query: string; toolName: string; iteration: number }>;
  iterStart: number;
  iterEnd: number;
}

export interface GraphState {
  dimensionNodes: DimensionNode[];
  explorationSearches: SearchNode[];
}

/**
 * Simple tokenization for dimension matching.
 * English: split by whitespace/punctuation, lowercase.
 * CJK: extract 2-char bigrams for overlap matching.
 */
function tokenizeForMatch(text: string): string[] {
  const tokens: string[] = [];
  // Latin words
  const latin = text.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 1);
  for (const w of latin) tokens.push(w);
  // CJK bigrams
  const cjk = text.replace(/[^\u4e00-\u9fff\u3400-\u4dbf]/g, "");
  for (let i = 0; i < cjk.length - 1; i++) {
    tokens.push(cjk.slice(i, i + 2));
  }
  return tokens;
}

export class ResearchGraphTracker {
  private state: GraphState = {
    dimensionNodes: [],
    explorationSearches: [],
  };

  private searchCounter = 0;
  private dimensionNodes: DimensionNode[] = [];
  private currentDimensionIndex = -1;

  /** Reset state for a new research session */
  reset(): void {
    this.state = {
      dimensionNodes: [],
      explorationSearches: [],
    };
    this.searchCounter = 0;
    this.dimensionNodes = [];
    this.currentDimensionIndex = -1;
  }

  /**
   * No-op stub kept for backward compatibility with callers.
   * Seed terms are no longer used; AI handles keyword extraction.
   */
  async setSeedTerms(_question: string): Promise<void> {
    // No-op: segmentation removed, keyword extraction delegated to AI
  }

  /**
   * Feed deep-search pipeline data before Phase 1 runs.
   * Records queries as exploration search nodes.
   */
  async feedFromPipeline(
    queriesByRound: string[][],
    _discoveredQueries: string[],
  ): Promise<void> {
    for (let roundIdx = 0; roundIdx < queriesByRound.length; roundIdx++) {
      for (const query of queriesByRound[roundIdx]) {
        if (!query) continue;
        this.searchCounter++;
        const preLabel = `Pre: ${query.length > 35 ? query.slice(0, 35) + "..." : query}`;

        this.state.explorationSearches.push({
          id: `PQ${this.searchCounter}`,
          query: preLabel,
          toolName: "deep-search",
          success: true,
          iteration: -(queriesByRound.length - roundIdx),
        });
      }
    }
  }

  /**
   * Register AI-defined research dimensions (called after Phase 1 completes).
   * Retroactively assigns prior exploration searches to matching dimensions.
   */
  setDimensions(dimensions: string[]): void {
    this.dimensionNodes = dimensions.map(title => ({
      title,
      keywords: tokenizeForMatch(title),
      searchCount: 0,
      readingCount: 0,
      queries: [] as Array<{ query: string; toolName: string; iteration: number }>,
      iterStart: Infinity,
      iterEnd: -Infinity,
    }));
    this.currentDimensionIndex = -1;

    this.assignExplorationSearches();
    this.state.dimensionNodes = [...this.dimensionNodes];
  }

  /**
   * Set the currently active dimension for search/reading attribution.
   */
  setCurrentDimension(index: number): void {
    this.currentDimensionIndex = index;
  }

  /**
   * Update dimension tracking based on a tool call completion.
   */
  async update(toolName: string, args: Record<string, any>, result: string, success: boolean, iteration: number): Promise<void> {
    const parsed = success ? this.safeParseResult(result) : null;

    const isSearchTool = toolName === "search-web" || toolName === "search-library" || toolName === "search-online-papers";

    if (isSearchTool && parsed) {
      const query = args.query || "";
      if (!query) return;

      this.searchCounter++;
      this.state.explorationSearches.push({
        id: `Q${this.searchCounter}`,
        query: query.length > 40 ? query.slice(0, 40) + "..." : query,
        toolName,
        success: true,
        iteration,
      });

      this.mapSearchToDimension(query, toolName, iteration);
    }

    const isReadingTool = toolName === "visit-webpage" || toolName === "get-pdf-text";
    if (isReadingTool && parsed && !parsed.error) {
      this.mapReadingToDimension(iteration);
    }
  }

  /** Get current graph state */
  getState(): GraphState {
    return { ...this.state };
  }

  private safeParseResult(result: string): any {
    try { return JSON.parse(result); } catch { return null; }
  }

  // --- Dimension mapping ---

  private mapSearchToDimension(query: string, toolName: string, iteration: number): void {
    if (this.dimensionNodes.length > 0) {
      const dimIdx = this.currentDimensionIndex >= 0
        ? this.currentDimensionIndex
        : this.findBestDimension(query);

      if (dimIdx >= 0) {
        const dim = this.dimensionNodes[dimIdx];
        dim.searchCount++;
        dim.queries.push({ query, toolName, iteration });
        dim.iterStart = Math.min(dim.iterStart, iteration);
        dim.iterEnd = Math.max(dim.iterEnd, iteration);
        this.state.dimensionNodes = [...this.dimensionNodes];
        return;
      }
    }

    this.state.explorationSearches.push({
      id: `Q${this.searchCounter}`,
      query: query.length > 40 ? query.slice(0, 40) + "..." : query,
      toolName,
      success: true,
      iteration,
    });
  }

  private mapReadingToDimension(iteration: number): void {
    if (this.currentDimensionIndex >= 0 && this.currentDimensionIndex < this.dimensionNodes.length) {
      const dim = this.dimensionNodes[this.currentDimensionIndex];
      dim.readingCount++;
      dim.iterEnd = Math.max(dim.iterEnd, iteration);
      this.state.dimensionNodes = [...this.dimensionNodes];
    }
  }

  /**
   * Find best matching dimension using simple token overlap.
   * Tokenize query and dimension keywords, compute overlap ratio.
   */
  private findBestDimension(query: string): number {
    if (this.dimensionNodes.length === 0) return -1;

    const queryTokens = new Set(tokenizeForMatch(query));

    let bestIdx = -1;
    let bestScore = 0;

    for (let i = 0; i < this.dimensionNodes.length; i++) {
      const dimKeywords = this.dimensionNodes[i].keywords;
      let overlap = 0;
      for (const t of queryTokens) {
        if (dimKeywords.includes(t)) overlap++;
      }
      const score = overlap / Math.max(queryTokens.size, 1);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    return bestScore >= 0.15 ? bestIdx : -1;
  }

  private assignExplorationSearches(): void {
    if (this.dimensionNodes.length === 0) return;

    const remaining: SearchNode[] = [];
    for (const search of this.state.explorationSearches) {
      const dimIdx = this.findBestDimension(search.query);
      if (dimIdx >= 0) {
        const dim = this.dimensionNodes[dimIdx];
        dim.searchCount++;
        dim.queries.push({ query: search.query, toolName: search.toolName, iteration: search.iteration });
        dim.iterStart = Math.min(dim.iterStart, search.iteration);
        dim.iterEnd = Math.max(dim.iterEnd, search.iteration);
      } else {
        remaining.push(search);
      }
    }
    this.state.explorationSearches = remaining;
  }
}

export default new ResearchGraphTracker();
