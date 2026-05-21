/**
 * ResearchGraphTracker - Maintains two mermaid diagrams during deep research
 *
 * Graph 1: Keyword Network — nodes = keywords, edges = co-occurrence in same query/paper
 * Graph 2: Direction Evolution — AI-defined research dimensions with importance metrics
 *
 * Phase 1 (exploration): searches accumulate in an "Exploration" node.
 * After Phase 1: setDimensions() registers AI-defined research directions.
 * Phase 2+ (deep-dive): searches/readings are attributed to the active dimension
 *   via setCurrentDimension(). Unassigned searches are matched by term overlap.
 *
 * Keyword network is computed once after research completes via buildKeywordNetworkFromContent().
 * Direction evolution is updated in real-time via onIteration callback.
 */

import dictionaryManager from "./DictionaryManager";

// Module-level segmentation cache (populated once by ensureSegmentationLoaded)
let _segDict: Set<string> | null = null;
let _segMaxLen = 4;
let _enCompounds: ReadonlySet<string> | null = null;

/** Ensure segmentation dictionary is loaded from DictionaryManager (async, call once) */
async function ensureSegmentationLoaded(): Promise<void> {
  if (_segDict) return;
  const { dict, maxLen } = await dictionaryManager.getSegmentationSet();
  _segDict = dict;
  _segMaxLen = maxLen;
  _enCompounds = dictionaryManager.getEnglishCompounds();
}

/** Invalidate segmentation cache (called when dictionaries change) */
function invalidateSegmentationCache(): void {
  _segDict = null;
  _segMaxLen = 4;
  _enCompounds = null;
}

/** A keyword node in the graph */
interface KeywordNode {
  id: string;
  label: string;
  frequency: number;
  source: KeywordSource;
}

/** An edge between two keyword nodes */
interface GraphEdge {
  from: string;
  to: string;
  weight: number;
}

/** A search query node (kept for backward compatibility with keyword network) */
interface SearchNode {
  id: string;
  query: string;
  toolName: string;
  success: boolean;
  iteration: number;
  rawTerms: string[];
}

/** A research dimension node with tracked activity metrics */
interface DimensionNode {
  title: string;
  terms: Set<string>;
  searchCount: number;
  readingCount: number;
  queries: Array<{ query: string; toolName: string; iteration: number }>;
  iterStart: number;
  iterEnd: number;
}

export interface GraphState {
  keywordNodes: KeywordNode[];
  keywordEdges: GraphEdge[];
  searchNodes: SearchNode[];
  dimensionNodes: DimensionNode[];
  explorationSearches: SearchNode[];
  keywordMermaid: string;
  flowMermaid: string;
}

// --- Stop words ---

const STOP_WORDS = new Set([
  // English common
  "a", "an", "the", "and", "or", "but", "in", "on", "at", "to", "for",
  "of", "with", "by", "from", "is", "are", "was", "were", "be", "been",
  "being", "have", "has", "had", "do", "does", "did", "will", "would",
  "could", "should", "may", "might", "shall", "can", "this", "that",
  "these", "those", "it", "its", "not", "no", "what", "which", "who",
  "how", "when", "where", "why", "all", "each", "every", "both", "few",
  "more", "most", "other", "some", "such", "than", "too", "very", "just",
  "about", "above", "after", "again", "also", "as", "if", "into",
  "through", "under", "between", "out", "up", "down", "then", "so",
  "we", "our", "you", "your", "they", "their", "he", "she", "his", "her",
  // English academic/search filler
  "based", "using", "via", "review", "survey", "overview",
  "available", "online", "http", "https", "www", "doi",
  "com", "org", "edu", "html", "pdf", "vol", "pp", "et", "al",
  // Chinese common particles/function words
  "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一",
  "个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着",
  "没有", "看", "好", "自己", "这", "他", "她", "它", "吗", "什么",
  "怎么", "如何", "为什么", "哪", "哪里", "哪个", "哪些",
  // Chinese academic filler
  "研究", "论文", "实验", "提出", "基于", "使用", "通过", "进行",
  "以及", "此外", "同时", "因此", "所以", "但是", "如果", "虽然",
  "能够", "需要", "采用", "实现", "包括", "主要", "相关", "不同",
  "有效", "目前", "已有", "方面", "问题", "技术", "应用", "领域",
  "效果", "性能", "数据", "训练", "测试", "一种", "本文", "我们",
  "他们", "可以", "对", "与", "及其", "该",
  "对于", "关于", "利用", "或者", "然而", "由于", "除了",
  "按照", "根据", "随着", "结合", "针对",
]);

/**
 * Single-character CJK function words used as delimiters for segmentation.
 * These are particles/conjunctions that naturally separate content words in Chinese.
 * Only single characters — multi-character words (e.g. 基于, 方法) are NOT included
 * to avoid over-splitting valid compound terms.
 */
const CJK_DELIMITERS = "的了在是我有和就不人都一个上也很到说要去你会着吗他她它与对及其中下等被把让给从向为以而或但又已于之则更最将能可所如此无没各自那这";

/**
 * Two-character CJK function words used as delimiters for segmentation.
 * These are common academic prepositions/conjunctions/connectors that
 * should not appear as keywords and should split surrounding content.
 */
const CJK_BIGRAM_DELIMITERS = [
  "基于", "通过", "对于", "关于", "采用", "利用", "提出", "进行",
  "以及", "其中", "或者", "然而", "因此", "所以", "虽然", "但是",
  "如果", "由于", "除了", "按照", "根据", "随着", "结合", "针对",
  "使用", "包括", "实现",
];

/**
 * Forward Maximum Matching segmentation for CJK text.
 *
 * Scans left-to-right, greedily matching the longest dictionary term at each position.
 * Unmatched characters are accumulated and passed through delimiter-based splitting.
 *
 * @returns Array of segmented terms (2+ chars), filtered by stop words.
 */
function segmentCJK(text: string): string[] {
  const results: string[] = [];
  const unmatched: string[] = []; // CJK chars not in dictionary
  const dict = _segDict;
  const maxDictLen = _segMaxLen;
  let i = 0;

  while (i < text.length) {
    // Skip non-CJK characters (Latin, digits, punctuation)
    const code = text.charCodeAt(i);
    if (!((code >= 0x4e00 && code <= 0x9fff) || (code >= 0x3400 && code <= 0x4dbf))) {
      // Flush unmatched CJK buffer through delimiter splitting
      if (unmatched.length > 0) {
        flushUnmatched(unmatched.join(""), results);
        unmatched.length = 0;
      }
      i++;
      continue;
    }

    // Try longest match from dictionary (max window = maxDictLen)
    let matched = false;
    const maxLen = Math.min(maxDictLen, text.length - i);
    for (let len = maxLen; len >= 2; len--) {
      const candidate = text.slice(i, i + len);
      if (dict && dict.has(candidate)) {
        // Flush unmatched buffer first
        if (unmatched.length > 0) {
          flushUnmatched(unmatched.join(""), results);
          unmatched.length = 0;
        }
        if (!STOP_WORDS.has(candidate)) {
          results.push(candidate);
        }
        i += len;
        matched = true;
        break;
      }
    }

    if (!matched) {
      unmatched.push(text[i]);
      i++;
    }
  }

  // Flush remaining unmatched
  if (unmatched.length > 0) {
    flushUnmatched(unmatched.join(""), results);
  }

  return results;
}

/**
 * Process unmatched CJK characters through delimiter-based splitting.
 * This handles common Chinese words not in the academic dictionary.
 */
function flushUnmatched(text: string, results: string[]): void {
  if (text.length < 2) return;
  if (text.length <= 6 && !STOP_WORDS.has(text)) {
    results.push(text);
    return;
  }
  // Split by delimiters for longer unmatched segments
  const subs = splitByCjkDelimiters(text);
  for (const sub of subs) {
    if (sub.length >= 2 && sub.length <= 6 && !STOP_WORDS.has(sub)) {
      results.push(sub);
    }
  }
}

// --- Module-level ID management ---

/** Auto-incrementing ID counter for mermaid node IDs (avoids sanitize issues) */
let nodeIdCounter = 0;

/** Map from keyword string to its auto-generated node ID */
const keywordToId = new Map<string, string>();

/** Get or create a unique node ID for a keyword */
function getKeywordId(keyword: string): string {
  let id = keywordToId.get(keyword);
  if (!id) {
    id = `K${++nodeIdCounter}`;
    keywordToId.set(keyword, id);
  }
  return id;
}

/** Escape a string for safe use inside mermaid node labels ["..."] */
function escapeMermaidLabel(s: string): string {
  return s
    .replace(/"/g, "'")
    .replace(/[\[\]{}()]/g, "")
    .replace(/&/g, "\uFF06"); // fullwidth ＆ — safe in all parsers
}

/**
 * Extract terms from a text string (typically a search query or paper title).
 *
 * CJK strategy (priority order):
 *   1. Forward Maximum Matching against academic dictionary (~300 terms)
 *   2. Delimiter-based splitting for unknown CJK (bigram + single-char function words)
 *
 * Latin strategy: split into words, keep single words + bigrams.
 *
 * Returns an array of meaningful terms, capped at 20 per call.
 */
export function extractTerms(text: string): string[] {
  const terms: string[] = [];

  // === CJK segmentation via dictionary-based FMM ===
  const cjkSegments = text.split(/[\s,.;:!?()\[\]{}""''\/\\|~`@#$%^*+=<>a-zA-Z0-9，。；：！？（）【】《》、]+/);
  for (const seg of cjkSegments) {
    if (!seg || terms.length >= 20) continue;
    const cjkChars = seg.replace(/[^\u4e00-\u9fff\u3400-\u4dbf]/g, "");
    if (cjkChars.length < 2) continue;

    // Primary: dictionary-based FMM segmentation
    const segmented = segmentCJK(seg);
    for (const t of segmented) {
      if (terms.length >= 20) break;
      terms.push(t);
    }
  }

  // === Latin word extraction ===
  const latinText = text.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
  const words = latinText.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP_WORDS.has(w));

  for (const word of words) {
    if (terms.length >= 20) break;
    terms.push(word);
  }

  // Word bigrams only (removed trigrams/quadgrams to reduce noise)
  if (words.length >= 2) {
    for (let i = 0; i < words.length - 1; i++) {
      if (terms.length >= 20) break;
      terms.push(words[i] + " " + words[i + 1]);
    }
  }

  // English academic compound terms from DictionaryManager
  if (_enCompounds) {
    const latinLower = latinText.toLowerCase();
    for (const compound of _enCompounds) {
      if (terms.length >= 20) break;
      if (latinLower.includes(compound) && !terms.includes(compound)) {
        terms.push(compound);
      }
    }
  }

  return terms;
}

/**
 * Split a CJK string by function words (bigram first, then single-char).
 * Used as fallback for FMM-unmatched segments.
 * Returns sub-strings with delimiters removed.
 */
function splitByCjkDelimiters(text: string): string[] {
  const result: string[] = [];
  let current = "";
  let i = 0;
  while (i < text.length) {
    // Check bigram delimiter first (2-char function words)
    if (i + 1 < text.length) {
      const bigram = text.slice(i, i + 2);
      if (CJK_BIGRAM_DELIMITERS.includes(bigram)) {
        if (current.length >= 2) result.push(current);
        current = "";
        i += 2;
        continue;
      }
    }
    // Check single-char delimiter
    const ch = text[i];
    if (CJK_DELIMITERS.includes(ch)) {
      if (current.length >= 2) result.push(current);
      current = "";
    } else {
      current += ch;
    }
    i++;
  }
  if (current.length >= 2) {
    result.push(current);
  }
  return result;
}

/** Source priority: question > search > title */
type KeywordSource = "question" | "search" | "title" | "discovery";
const SOURCE_PRIORITY: Record<KeywordSource, number> = { question: 3, search: 2, title: 1, discovery: 2 };

function higherSourcePriority(a: KeywordSource, b: KeywordSource): KeywordSource {
  return (SOURCE_PRIORITY[a] || 0) >= (SOURCE_PRIORITY[b] || 0) ? a : b;
}

/** Map frequency to mermaid stroke-width using logarithmic scale */
function freqToStrokeWidth(freq: number): string {
  if (freq <= 1) return "1px";
  return `${Math.min(5, 1 + 2 * Math.log2(freq)).toFixed(0)}px`;
}

export class ResearchGraphTracker {
  /** Color gradient for dimension nodes by index (blue -> green -> yellow -> pink -> purple) */
  private static readonly PHASE_COLORS = [
    { fill: "#eff6ff", stroke: "#3b82f6" },
    { fill: "#f0fdf4", stroke: "#22c55e" },
    { fill: "#fefce8", stroke: "#eab308" },
    { fill: "#fce7f3", stroke: "#ec4899" },
    { fill: "#f3e8ff", stroke: "#a855f7" },
  ];

  private state: GraphState = {
    keywordNodes: [],
    keywordEdges: [],
    searchNodes: [],
    dimensionNodes: [],
    explorationSearches: [],
    keywordMermaid: "",
    flowMermaid: "",
  };

  private searchCounter = 0;
  private seedTerms = new Set<string>();

  /** AI-defined research dimensions (set after Phase 1) */
  private dimensionNodes: DimensionNode[] = [];
  /** Currently active dimension index during Phase 2+ (-1 = none) */
  private currentDimensionIndex = -1;

  /** Reset state for a new research session */
  reset(): void {
    this.state = {
      keywordNodes: [],
      keywordEdges: [],
      searchNodes: [],
      dimensionNodes: [],
      explorationSearches: [],
      keywordMermaid: "",
      flowMermaid: "",
    };
    this.searchCounter = 0;
    this.seedTerms.clear();
    this.dimensionNodes = [];
    this.currentDimensionIndex = -1;
    nodeIdCounter = 0;
    keywordToId.clear();
  }

  /**
   * Mark keywords from the user's original research question.
   * Called once at the start of a research session.
   */
  async setSeedTerms(question: string): Promise<void> {
    await ensureSegmentationLoaded();
    const terms = extractTerms(question);
    for (const term of terms) {
      this.seedTerms.add(term);
      this.addKeyword(term, "question");
    }
  }

  /**
   * Feed deep-search pipeline data into the graph before Phase 1 runs.
   * Registers queries from each round as exploration search nodes
   * and extracts keywords from discovered queries.
   */
  async feedFromPipeline(
    queriesByRound: string[][],
    discoveredQueries: string[],
  ): Promise<void> {
    await ensureSegmentationLoaded();

    for (let roundIdx = 0; roundIdx < queriesByRound.length; roundIdx++) {
      for (const query of queriesByRound[roundIdx]) {
        if (!query) continue;
        this.searchCounter++;
        const terms = extractTerms(query);

        // Prefix with "Pre" to visually distinguish in graph
        const preLabel = `Pre: ${query.length > 35 ? query.slice(0, 35) + "..." : query}`;

        this.state.searchNodes.push({
          id: `PQ${this.searchCounter}`,
          query: preLabel,
          toolName: "deep-search",
          success: true,
          iteration: -(queriesByRound.length - roundIdx), // negative = pre-search
          rawTerms: terms.slice(0, 5),
        });

        this.state.explorationSearches.push({
          id: `PQ${this.searchCounter}`,
          query: preLabel,
          toolName: "deep-search",
          success: true,
          iteration: -(queriesByRound.length - roundIdx),
          rawTerms: terms.slice(0, 5),
        });
      }
    }

    // Add discovered queries as keywords
    for (const q of discoveredQueries) {
      const terms = extractTerms(q);
      for (const t of terms) {
        this.addKeyword(t, "discovery");
      }
    }

    this.state.flowMermaid = this.buildFlowMermaid();
  }

  /**
   * Register AI-defined research dimensions (called after Phase 1 completes).
   * Retroactively assigns any prior exploration searches to matching dimensions.
   */
  setDimensions(dimensions: string[]): void {
    this.dimensionNodes = dimensions.map(title => ({
      title,
      terms: new Set(extractTerms(title)),
      searchCount: 0,
      readingCount: 0,
      queries: [] as Array<{ query: string; toolName: string; iteration: number }>,
      iterStart: Infinity,
      iterEnd: -Infinity,
    }));
    this.currentDimensionIndex = -1;

    // Retroactively assign Phase 1 exploration searches to dimensions
    this.assignExplorationSearches();

    this.state.dimensionNodes = [...this.dimensionNodes];
    this.state.flowMermaid = this.buildFlowMermaid();
  }

  /**
   * Set the currently active dimension for search/reading attribution.
   * Called before each Phase 2 (deep-dive) iteration.
   */
  setCurrentDimension(index: number): void {
    this.currentDimensionIndex = index;
  }

  /**
   * Update graphs based on a tool call completion.
   * Called from onIteration callback with lastTool data.
   *
   * During execution: only updates direction evolution flow.
   * Keyword network is computed once after research completes via buildKeywordNetworkFromContent().
   */
  async update(toolName: string, args: Record<string, any>, result: string, success: boolean, iteration: number): Promise<void> {
    await ensureSegmentationLoaded();
    const parsed = success ? this.safeParseResult(result) : null;

    const isSearchTool = toolName === "search-web" || toolName === "search-library" || toolName === "search-online-papers";

    if (isSearchTool && parsed) {
      const query = args.query || "";
      if (!query) return;

      const terms = extractTerms(query);

      // Add search node (kept for keyword network backward compat)
      this.searchCounter++;
      const searchNode: SearchNode = {
        id: `Q${this.searchCounter}`,
        query: query.length > 40 ? query.slice(0, 40) + "..." : query,
        toolName,
        success: true,
        iteration,
        rawTerms: terms.slice(0, 5),
      };
      this.state.searchNodes.push(searchNode);

      // Map search to dimension or exploration
      this.mapSearchToDimension(query, terms, toolName, iteration);
      this.state.flowMermaid = this.buildFlowMermaid();
    }

    // Reading tools: attribute to current dimension
    const isReadingTool = toolName === "visit-webpage" || toolName === "get-pdf-text";
    if (isReadingTool && parsed && !parsed.error) {
      this.mapReadingToDimension(iteration);
      this.state.flowMermaid = this.buildFlowMermaid();
    }
  }

  /** Get current graph state */
  getState(): GraphState {
    return { ...this.state };
  }

  /** Get mermaid source code for both graphs */
  getMermaid(): { keywordNetwork: string; searchFlow: string } {
    return {
      keywordNetwork: this.state.keywordMermaid,
      searchFlow: this.state.flowMermaid,
    };
  }

  // --- Keyword network (unchanged) ---

  private addKeyword(keyword: string, source: KeywordSource): void {
    const id = getKeywordId(keyword);

    const existing = this.state.keywordNodes.find(n => n.id === id);
    if (!existing) {
      this.state.keywordNodes.push({ id, label: keyword, frequency: 1, source });
    } else {
      existing.frequency++;
      existing.source = higherSourcePriority(existing.source, source);
    }
  }

  private addEdge(from: string, to: string, weight: number): void {
    const fromId = getKeywordId(from);
    const toId = getKeywordId(to);
    if (fromId === toId) return;

    const existing = this.state.keywordEdges.find(
      e => (e.from === fromId && e.to === toId) || (e.from === toId && e.to === fromId)
    );
    if (existing) {
      existing.weight += weight;
      return;
    }

    if (this.state.keywordEdges.length >= 50) {
      // Weight-based eviction: replace weakest edge if new edge is stronger
      let minIdx = 0;
      let minWeight = this.state.keywordEdges[0].weight;
      for (let i = 1; i < this.state.keywordEdges.length; i++) {
        if (this.state.keywordEdges[i].weight < minWeight) {
          minWeight = this.state.keywordEdges[i].weight;
          minIdx = i;
        }
      }
      if (weight > minWeight) {
        this.state.keywordEdges[minIdx] = { from: fromId, to: toId, weight };
      }
      return;
    }

    this.state.keywordEdges.push({ from: fromId, to: toId, weight });
  }

  private safeParseResult(result: string): any {
    try { return JSON.parse(result); } catch { return null; }
  }

  /**
   * Truncate a label for mermaid rendering. Splits at word/segment boundary.
   * Max 40 chars to preserve more semantics.
   */
  private formatLabelForMermaid(label: string, maxLen = 40): string {
    if (label.length <= maxLen) return label;
    // Try to split at last space/separator within limit
    const truncated = label.slice(0, maxLen);
    const lastSpace = truncated.lastIndexOf(" ");
    const lastPlus = truncated.lastIndexOf("+");
    const splitAt = Math.max(lastSpace, lastPlus);
    if (splitAt > maxLen * 0.4) {
      return truncated.slice(0, splitAt).trimEnd() + "...";
    }
    return truncated.trimEnd() + "...";
  }

  // --- Dimension mapping ---

  /**
   * Map a search query to the best matching dimension or to exploration.
   * Uses explicit dimension index if set (Phase 2), otherwise term overlap matching.
   */
  private mapSearchToDimension(query: string, terms: string[], toolName: string, iteration: number): void {
    if (this.dimensionNodes.length > 0) {
      const dimIdx = this.currentDimensionIndex >= 0
        ? this.currentDimensionIndex
        : this.findBestDimension(terms);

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
    // No dimensions yet (Phase 1) or no match -> exploration
    this.state.explorationSearches.push({
      id: `Q${this.searchCounter}`,
      query: query.length > 40 ? query.slice(0, 40) + "..." : query,
      toolName,
      success: true,
      iteration,
      rawTerms: terms.slice(0, 5),
    });
  }

  /** Attribute a reading action to the current dimension */
  private mapReadingToDimension(iteration: number): void {
    if (this.currentDimensionIndex >= 0 && this.currentDimensionIndex < this.dimensionNodes.length) {
      const dim = this.dimensionNodes[this.currentDimensionIndex];
      dim.readingCount++;
      dim.iterEnd = Math.max(dim.iterEnd, iteration);
      this.state.dimensionNodes = [...this.dimensionNodes];
    }
  }

  /**
   * Find the best matching dimension for a set of query terms.
   * Uses term overlap ratio: overlap / queryTermCount.
   * Requires at least 15% overlap to avoid false matches.
   */
  private findBestDimension(queryTerms: string[]): number {
    if (this.dimensionNodes.length === 0) return -1;

    let bestIdx = -1;
    let bestScore = 0;
    const querySet = new Set(queryTerms);

    for (let i = 0; i < this.dimensionNodes.length; i++) {
      const dimTerms = this.dimensionNodes[i].terms;
      let overlap = 0;
      for (const t of querySet) {
        if (dimTerms.has(t)) overlap++;
      }
      const score = overlap / Math.max(querySet.size, 1);
      if (score > bestScore) {
        bestScore = score;
        bestIdx = i;
      }
    }

    return bestScore >= 0.15 ? bestIdx : -1;
  }

  /**
   * Retroactively assign Phase 1 exploration searches to dimensions via term matching.
   * Called once when setDimensions() is invoked.
   */
  private assignExplorationSearches(): void {
    if (this.dimensionNodes.length === 0) return;

    const remaining: SearchNode[] = [];
    for (const search of this.state.explorationSearches) {
      const dimIdx = this.findBestDimension(search.rawTerms);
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

  // --- Mermaid generation ---

  private regenerateMermaid(): void {
    this.state.keywordMermaid = this.buildKeywordMermaid();
    this.state.flowMermaid = this.buildFlowMermaid();
  }

  /**
   * Build keyword network from all collected research content.
   * Called once after research completes (not during execution).
   */
  async buildKeywordNetworkFromContent(allText: string): Promise<void> {
    await ensureSegmentationLoaded();

    // Reset keyword state
    this.state.keywordNodes = [];
    this.state.keywordEdges = [];
    nodeIdCounter = 0;
    keywordToId.clear();

    if (!allText || allText.length < 10) return;

    // Extract terms from all content
    const allTerms = extractTerms(allText);

    // Count term frequencies across the full text
    const termFreq = new Map<string, number>();
    const termPositions = new Map<string, number[]>(); // track positions for co-occurrence

    // Split text into chunks and extract terms from each
    const chunks = allText.split(/[。\.\n]+/).filter(c => c.trim().length >= 10);
    let pos = 0;
    for (const chunk of chunks) {
      const chunkTerms = extractTerms(chunk);
      const seenInChunk = new Set<string>();
      for (const term of chunkTerms) {
        termFreq.set(term, (termFreq.get(term) || 0) + 1);
        if (!seenInChunk.has(term)) {
          seenInChunk.add(term);
          if (!termPositions.has(term)) termPositions.set(term, []);
          termPositions.get(term)!.push(pos);
        }
      }
      pos++;
    }

    // Add seed terms as high-priority nodes
    for (const seed of this.seedTerms) {
      if (termFreq.has(seed)) {
        this.addKeyword(seed, "question");
      }
    }

    // Add top terms as nodes (sorted by frequency, cap at 60)
    const sortedTerms = [...termFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 60);

    for (const [term, freq] of sortedTerms) {
      const source = this.seedTerms.has(term) ? "question" : "search";
      const id = getKeywordId(term);
      if (!this.state.keywordNodes.find(n => n.id === id)) {
        this.state.keywordNodes.push({ id, label: term, frequency: freq, source });
      }
    }

    // Build co-occurrence edges: terms appearing in same chunk
    const edgeWeight = new Map<string, number>();
    for (const chunk of chunks) {
      const chunkTerms = extractTerms(chunk).slice(0, 8);
      for (let i = 0; i < chunkTerms.length; i++) {
        for (let j = i + 1; j < chunkTerms.length; j++) {
          const a = chunkTerms[i];
          const b = chunkTerms[j];
          const key = a < b ? `${a}||${b}` : `${b}||${a}`;
          edgeWeight.set(key, (edgeWeight.get(key) || 0) + 1);
        }
      }
    }

    // Add top edges (sorted by weight, cap at 50)
    const sortedEdges = [...edgeWeight.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 50);

    for (const [key, weight] of sortedEdges) {
      const [from, to] = key.split("||");
      this.addEdge(from, to, weight);
    }

    this.state.keywordMermaid = this.buildKeywordMermaid();
  }

  private buildKeywordMermaid(): string {
    if (this.state.keywordNodes.length === 0) return "";

    const lines: string[] = ["graph LR"];

    // Only include nodes with at least one edge AND frequency >= 2
    const connectedIds = new Set<string>();
    for (const edge of this.state.keywordEdges) {
      connectedIds.add(edge.from);
      connectedIds.add(edge.to);
    }

    const relevantNodes = this.state.keywordNodes.filter(
      n => connectedIds.has(n.id) && n.frequency >= 2
    );

    // Limit to top 40 nodes by frequency
    const topNodes = relevantNodes
      .sort((a, b) => b.frequency - a.frequency)
      .slice(0, 40);

    // Source -> mermaid stroke color
    const sourceColor: Record<string, string> = {
      question: "#f59e0b", // amber
      search: "#3b82f6",   // blue
      title: "#22c55e",    // green
    };

    for (const node of topNodes) {
      const color = sourceColor[node.source] || "#6b7280";
      const sw = freqToStrokeWidth(node.frequency);
      lines.push(`    ${node.id}["${escapeMermaidLabel(node.label)}"]`);
      lines.push(`    style ${node.id} fill:#fff,stroke:${color},stroke-width:${sw}`);
    }

    // Edges sorted by weight descending, top 50
    const sortedEdges = [...this.state.keywordEdges]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 50);

    let edgeIndex = 0;
    for (const edge of sortedEdges) {
      const fromExists = topNodes.some(n => n.id === edge.from);
      const toExists = topNodes.some(n => n.id === edge.to);
      if (!fromExists || !toExists) continue;

      lines.push(`    ${edge.from} --- ${edge.to}`);
      // linkStyle only supports integer index
      lines.push(`    linkStyle ${edgeIndex} stroke-width:${Math.min(5, Math.max(1, edge.weight)).toFixed(0)}px,opacity:${Math.min(1, 0.3 + edge.weight * 0.2).toFixed(1)}`);
      edgeIndex++;
    }

    return lines.join("\n");
  }

  /**
   * Build direction evolution flow graph.
   *
   * Structure:
   *   - Exploration node at top (Phase 1 searches that didn't match any dimension)
   *   - Dimension nodes sorted by total activity (search + reading count)
   *   - Each dimension shows importance via stroke-width and search/reading counts
   *   - Representative queries (top 3) as sub-nodes
   *   - Exploration -> dimension connections
   */
  private buildFlowMermaid(): string {
    const hasExploration = this.state.explorationSearches.length > 0;
    const activeDimensions = this.dimensionNodes
      .map((d, i) => ({ ...d, origIndex: i }))
      .filter(d => d.searchCount > 0 || d.readingCount > 0);

    if (!hasExploration && activeDimensions.length === 0) return "";

    const lines: string[] = ["flowchart TD"];
    let queryIdCounter = 0;

    // 1. Exploration node (Phase 1 searches not matched to any dimension)
    //    Distinguish pre-search queries from Phase 1 agent queries
    if (hasExploration) {
      const preSearchCount = this.state.explorationSearches.filter(s => s.iteration < 0).length;
      const phase1Count = this.state.explorationSearches.length - preSearchCount;
      const parts: string[] = [];
      if (preSearchCount > 0) parts.push(`Pre-search: ${preSearchCount}`);
      if (phase1Count > 0) parts.push(`Phase 1: ${phase1Count}`);
      const label = `Exploration<br/><small>${parts.join(" / ")}</small>`;
      lines.push(`    EXPL["${escapeMermaidLabel(label)}"]`);
      lines.push(`    style EXPL fill:#eff6ff,stroke:#3b82f6,stroke-width:2px`);
    }

    // 2. Dimension nodes sorted by total activity (most important first)
    const sorted = [...activeDimensions]
      .sort((a, b) => (b.searchCount + b.readingCount) - (a.searchCount + a.readingCount));

    for (const dim of sorted) {
      const id = `D${dim.origIndex}`;
      const displayTitle = this.formatLabelForMermaid(dim.title, 35);
      const total = dim.searchCount + dim.readingCount;

      // Build importance metadata
      let meta = "";
      if (dim.searchCount > 0) meta += `${dim.searchCount} searches`;
      if (dim.readingCount > 0) meta += `${meta ? " / " : ""}${dim.readingCount} readings`;

      const label = meta
        ? `${escapeMermaidLabel(displayTitle)}<br/><small>${meta}</small>`
        : escapeMermaidLabel(displayTitle);

      // Stroke width proportional to activity (min 2px, max 5px)
      const strokeWidth = Math.min(5, Math.max(2, 1 + total * 0.5)).toFixed(0);
      const color = ResearchGraphTracker.PHASE_COLORS[dim.origIndex % ResearchGraphTracker.PHASE_COLORS.length];

      lines.push(`    ${id}["${label}"]`);
      lines.push(`    style ${id} fill:${color.fill},stroke:${color.stroke},stroke-width:${strokeWidth}px`);

      // Representative queries (top 3 most recent)
      const recentQueries = dim.queries.slice(-3);
      for (const q of recentQueries) {
        queryIdCounter++;
        const qId = `Q${queryIdCounter}`;
        const qLabel = q.query.length > 35 ? q.query.slice(0, 35) + "..." : q.query;
        lines.push(`    ${qId}["${escapeMermaidLabel(qLabel)}"]`);
        lines.push(`    style ${qId} fill:#f8fafc,stroke:#94a3b8,stroke-width:1px`);
        lines.push(`    ${id} --- ${qId}`);
      }
    }

    // 3. Connections: exploration -> dimensions
    if (hasExploration && sorted.length > 0) {
      for (const dim of sorted) {
        lines.push(`    EXPL --> D${dim.origIndex}`);
      }
    }

    return lines.join("\n");
  }
}

export default new ResearchGraphTracker();

// ========== Test Helpers (internal) ==========

/** @internal Inject segmentation cache for testing */
export function __setSegmentationCache(
  dict: Set<string> | null,
  maxLen: number,
  enCompounds: ReadonlySet<string> | null,
): void {
  _segDict = dict;
  _segMaxLen = maxLen;
  _enCompounds = enCompounds;
}

/** @internal Reset module-level state for testing */
export function __resetModuleState(): void {
  _segDict = null;
  _segMaxLen = 4;
  _enCompounds = null;
  nodeIdCounter = 0;
  keywordToId.clear();
}
