/**
 * ResearchGraphTracker — Tracks research dimensions during deep research.
 *
 * Phase 1 (exploration): searches accumulate in an "Exploration" node.
 * After Phase 1: setDimensions() registers AI-defined research directions.
 * Phase 2+ (deep-dive): searches/readings are attributed to the active dimension
 *   via setCurrentDimension(). Unassigned searches are matched by term overlap.
 */

import { truncate } from '../../utils/truncate';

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

const MAX_EXPLORATION_SEARCHES = 200;
const MAX_DIMENSION_QUERIES = 50;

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
        const preLabel = `Pre: ${truncate(query, 35)}`;

        this.state.explorationSearches.push({
          id: `PQ${this.searchCounter}`,
          query: preLabel,
          toolName: "deep-search",
          success: true,
          iteration: -(queriesByRound.length - roundIdx),
        });
        if (this.state.explorationSearches.length > MAX_EXPLORATION_SEARCHES) {
          this.state.explorationSearches.shift();
        }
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
   *
   * Optional `dimensionIndex`: when provided (≥ 0), attribute this tool call to
   * that dimension explicitly instead of the process-global currentDimensionIndex.
   * Required for parallel sub-task execution, where each sub-task is a different
   * dimension running concurrently — the global would otherwise be scrambled
   * across interleaved tool calls. When omitted, falls back to the global (the
   * sequential-execution path still works unchanged).
   */
  async update(
    toolName: string,
    args: Record<string, any>,
    result: string,
    success: boolean,
    iteration: number,
    dimensionIndex?: number,
  ): Promise<void> {
    const parsed = success ? this.safeParseResult(result) : null;

    const isSearchTool = toolName === "search-web" || toolName === "search-items" || toolName === "search-online-papers";

    if (isSearchTool && parsed) {
      const query = args.query || "";
      if (!query) return;

      this.searchCounter++;
      this.mapSearchToDimension(query, toolName, iteration, dimensionIndex);
    }

    const isReadingTool = toolName === "visit-webpage" || toolName === "read-document";
    if (isReadingTool && parsed && !parsed.error) {
      this.mapReadingToDimension(iteration, dimensionIndex);
    }
  }

  /** Get current graph state */
  getState(): GraphState {
    return { ...this.state };
  }

  private safeParseResult(result: string): any {
    try { return JSON.parse(result); } catch (e: any) {
      if (typeof Zotero !== 'undefined' && Zotero.debug) {
        Zotero.debug("[Leadero] ResearchGraphTracker: " + (e?.message || e));
      }
      return null;
    }
  }

  // --- Dimension mapping ---

  private mapSearchToDimension(query: string, toolName: string, iteration: number, dimensionIndex?: number): void {
    if (this.dimensionNodes.length > 0) {
      // Explicit dimensionIndex (parallel sub-task path) wins over the global.
      // Falls back to global for the sequential path, then to term-overlap match.
      const dimIdx = dimensionIndex !== undefined && dimensionIndex >= 0
        ? dimensionIndex
        : this.currentDimensionIndex >= 0
          ? this.currentDimensionIndex
          : this.findBestDimension(query);

      if (dimIdx >= 0) {
        const dim = this.dimensionNodes[dimIdx];
        dim.searchCount++;
        dim.queries.push({ query, toolName, iteration });
        if (dim.queries.length > MAX_DIMENSION_QUERIES) {
          dim.queries.shift();
        }
        dim.iterStart = Math.min(dim.iterStart, iteration);
        dim.iterEnd = Math.max(dim.iterEnd, iteration);
        this.state.dimensionNodes = [...this.dimensionNodes];
        return;
      }
    }

    this.state.explorationSearches.push({
      id: `Q${this.searchCounter}`,
      query: truncate(query, 40),
      toolName,
      success: true,
      iteration,
    });
    if (this.state.explorationSearches.length > MAX_EXPLORATION_SEARCHES) {
      this.state.explorationSearches.shift();
    }
  }

  private mapReadingToDimension(iteration: number, dimensionIndex?: number): void {
    const idx = dimensionIndex !== undefined && dimensionIndex >= 0
      ? dimensionIndex
      : this.currentDimensionIndex;
    if (idx >= 0 && idx < this.dimensionNodes.length) {
      const dim = this.dimensionNodes[idx];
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
        if (dim.queries.length > MAX_DIMENSION_QUERIES) {
          dim.queries.shift();
        }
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
