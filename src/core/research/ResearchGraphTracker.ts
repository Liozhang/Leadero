/**
 * ResearchGraphTracker - Maintains two mermaid diagrams during deep research
 *
 * Graph 1: Keyword Network — nodes = keywords, edges = co-occurrence in same query/paper
 * Graph 2: Search Flow — timeline of search queries with shared-keyword associations
 *
 * During research execution, only search flow is rendered.
 * Keyword network is computed once after research completes via buildKeywordNetworkFromContent().
 *
 * Updated on each tool call via onIteration callback.
 * Generates mermaid source code for rendering via DiagramRenderer.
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

/** A search query node for the flow graph */
interface SearchNode {
  id: string;
  query: string;
  toolName: string;
  success: boolean;
  iteration: number;
  /** Raw keywords for shared-keyword detection between searches */
  rawTerms: string[];
}

/** A research direction/focus node for the evolution graph */
interface FocusNode {
  id: string;
  /** Full label — never truncated in the data model */
  label: string;
  iterationStart: number;
  iterationEnd: number;
  parentId: string | null;
  sourceQueries: string[];
  /** Full extracted term set — used for all similarity/overlap computations */
  rawTerms: Set<string>;
  /** Always set: "search" (from search tools) or "reading" (from reading buffer) */
  sourceType: "search" | "reading";
  /** Number of readings (visit-webpage + get-pdf-text) that contributed */
  readingCount: number;
}

export interface GraphState {
  keywordNodes: KeywordNode[];
  keywordEdges: GraphEdge[];
  searchNodes: SearchNode[];
  focusNodes: FocusNode[];
  /** mermaid code for keyword network */
  keywordMermaid: string;
  /** mermaid code for search flow / evolution */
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
type KeywordSource = "question" | "search" | "title";
const SOURCE_PRIORITY: Record<KeywordSource, number> = { question: 3, search: 2, title: 1 };

function higherSourcePriority(a: KeywordSource, b: KeywordSource): KeywordSource {
  return (SOURCE_PRIORITY[a] || 0) >= (SOURCE_PRIORITY[b] || 0) ? a : b;
}

/** Map frequency to mermaid stroke-width using logarithmic scale */
function freqToStrokeWidth(freq: number): string {
  if (freq <= 1) return "1px";
  return `${Math.min(5, 1 + 2 * Math.log2(freq)).toFixed(0)}px`;
}

export class ResearchGraphTracker {
  /** Maximum focus nodes before merging kicks in */
  private static readonly MAX_FOCUS_NODES = 12;

  /** Color gradient for focus nodes by iteration phase (blue → green → yellow → pink → purple) */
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
    focusNodes: [],
    keywordMermaid: "",
    flowMermaid: "",
  };

  private searchCounter = 0;
  private focusCounter = 0;
  private seedTerms = new Set<string>();
  private readingBuffer: Array<{ text: string; iteration: number; itemId?: number }> = [];

  /** Reset state for a new research session */
  reset(): void {
    this.state = {
      keywordNodes: [],
      keywordEdges: [],
      searchNodes: [],
      focusNodes: [],
      keywordMermaid: "",
      flowMermaid: "",
    };
    this.searchCounter = 0;
    this.focusCounter = 0;
    this.seedTerms.clear();
    this.readingBuffer = [];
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
   * Update graphs based on a tool call completion.
   * Called from onIteration callback with lastTool data.
   *
   * During execution: only updates search flow (focusNodes + searchNodes).
   * Keyword network is computed once after research completes via buildKeywordNetworkFromContent().
   */
  async update(toolName: string, args: Record<string, any>, result: string, success: boolean, iteration: number): Promise<void> {
    await ensureSegmentationLoaded();
    const parsed = success ? this.safeParseResult(result) : null;

    const isSearchTool = toolName === "search-web" || toolName === "search-library" || toolName === "search-academic-literature";

    if (isSearchTool && parsed) {
      const query = args.query || "";
      if (!query) return;

      const terms = extractTerms(query);

      // Add search node to flow graph
      this.searchCounter++;
      const searchId = `Q${this.searchCounter}`;
      const searchNode: SearchNode = {
        id: searchId,
        query: query.length > 40 ? query.slice(0, 40) + "..." : query,
        toolName,
        success: true,
        iteration,
        rawTerms: terms.slice(0, 5),
      };
      this.state.searchNodes.push(searchNode);

      // Extract research focus for evolution graph (search-driven)
      this.addFocusNode(query, iteration);
      this.enforceFocusNodeLimit();

      // During execution: only regenerate flow mermaid (keyword network deferred)
      this.state.flowMermaid = this.buildFlowMermaid();
    }

    // Reading tools: feed text into reading buffer for direction detection
    if (toolName === "visit-webpage" && parsed && !parsed.error) {
      this.readingBuffer.push({ text: (parsed.text || "").slice(0, 500), iteration });
      this.pruneReadingBuffer();
      this.maybeCreateFocusFromReading(iteration);
      this.enforceFocusNodeLimit();
      this.state.flowMermaid = this.buildFlowMermaid();
    }
    if (toolName === "get-pdf-text" && parsed && !parsed.error) {
      this.readingBuffer.push({ text: (parsed.text || "").slice(0, 500), iteration, itemId: args.itemId });
      this.pruneReadingBuffer();
      this.maybeCreateFocusFromReading(iteration);
      this.enforceFocusNodeLimit();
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

  // --- Private methods ---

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

  /**
   * Add a focus node to the evolution graph.
   * Merges with the most recent focus if term-level Jaccard overlap >= 40%.
   */
  private addFocusNode(query: string, iteration: number): void {
    if (!query || query.length < 2) return;

    const terms = extractTerms(query);
    const label = this.buildFocusLabel(query, terms);
    const rawTerms = new Set(terms);

    // Check if this focus overlaps significantly with the most recent one
    const existing = this.state.focusNodes.length > 0
      ? this.state.focusNodes[this.state.focusNodes.length - 1]
      : null;

    if (existing) {
      const overlap = this.jaccardSimilarity(rawTerms, existing.rawTerms);
      if (overlap >= 0.4) {
        // Merge: extend the existing focus
        existing.iterationEnd = iteration;
        existing.sourceQueries.push(query.length > 40 ? query.slice(0, 40) + "..." : query);
        for (const t of rawTerms) existing.rawTerms.add(t);
        return;
      }
    }

    // New focus node
    this.focusCounter++;
    const parentId = this.determineParent(rawTerms);
    this.state.focusNodes.push({
      id: `F${this.focusCounter}`,
      label,
      iterationStart: iteration,
      iterationEnd: iteration,
      parentId,
      sourceQueries: [query.length > 40 ? query.slice(0, 40) + "..." : query],
      rawTerms,
      sourceType: "search",
      readingCount: 0,
    });
  }

  /**
   * Enforce MAX_FOCUS_NODES limit by merging the most similar pair.
   * Merges into the older node (earlier iterationStart) to preserve timeline order.
   */
  private enforceFocusNodeLimit(): void {
    while (this.state.focusNodes.length > ResearchGraphTracker.MAX_FOCUS_NODES) {
      let bestI = 0, bestJ = 1, bestSim = -1;
      for (let i = 0; i < this.state.focusNodes.length; i++) {
        for (let j = i + 1; j < this.state.focusNodes.length; j++) {
          const sim = this.jaccardSimilarity(
            this.state.focusNodes[i].rawTerms,
            this.state.focusNodes[j].rawTerms,
          );
          if (sim > bestSim) {
            bestSim = sim;
            bestI = i;
            bestJ = j;
          }
        }
      }

      // Merge j into i (keep the older one)
      const keep = this.state.focusNodes[bestI];
      const merge = this.state.focusNodes[bestJ];
      keep.iterationEnd = Math.max(keep.iterationEnd, merge.iterationEnd);
      keep.iterationStart = Math.min(keep.iterationStart, merge.iterationStart);
      keep.readingCount += merge.readingCount;
      keep.sourceQueries.push(...merge.sourceQueries);
      for (const t of merge.rawTerms) keep.rawTerms.add(t);
      keep.label = this.buildFocusLabel(
        [...keep.rawTerms].slice(0, 3).join(" "),
        [...keep.rawTerms],
      );

      // Re-parent any nodes pointing to the merged node
      for (const node of this.state.focusNodes) {
        if (node.parentId === merge.id) {
          node.parentId = keep.id;
        }
      }

      this.state.focusNodes.splice(bestJ, 1);
    }
  }

  /** Safely parse a JSON tool result string */
  private safeParseResult(result: string): any {
    try { return JSON.parse(result); } catch { return null; }
  }

  /** Prune reading buffer to FIFO max 10 entries */
  private pruneReadingBuffer(): void {
    if (this.readingBuffer.length > 10) {
      this.readingBuffer = this.readingBuffer.slice(-10);
    }
  }

  /**
   * Detect research direction change from accumulated reading content.
   * Creates a FocusNode when 3+ readings share theme terms, or merges
   * with the most recent focus if overlap >= 0.4.
   */
  private maybeCreateFocusFromReading(iteration: number): void {
    if (this.readingBuffer.length < 3) return;

    // Extract theme terms from recent 3 readings
    const recentReadings = this.readingBuffer.slice(-3);
    const allTerms: string[] = [];
    for (const r of recentReadings) {
      allTerms.push(...extractTerms(r.text));
    }

    // Find high-frequency terms (appear in 2+ of 3 readings)
    const freq = new Map<string, number>();
    for (const t of allTerms) freq.set(t, (freq.get(t) || 0) + 1);
    const themeTerms = [...freq.entries()]
      .filter(([, f]) => f >= 2)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([t]) => t);

    if (themeTerms.length === 0) return;

    const rawTerms = new Set(themeTerms);

    // Check overlap with most recent focus (merge or create new)
    const lastFocus = this.state.focusNodes.length > 0
      ? this.state.focusNodes[this.state.focusNodes.length - 1]
      : null;

    if (lastFocus) {
      const overlap = this.jaccardSimilarity(rawTerms, lastFocus.rawTerms);
      if (overlap >= 0.4) {
        // Same direction — extend existing focus
        lastFocus.iterationEnd = iteration;
        lastFocus.readingCount++;
        for (const t of rawTerms) lastFocus.rawTerms.add(t);
        return;
      }
    }

    // New direction — create FocusNode
    this.focusCounter++;
    const focusNode: FocusNode = {
      id: `F${this.focusCounter}`,
      label: this.buildFocusLabel(themeTerms.join(" "), themeTerms),
      iterationStart: iteration,
      iterationEnd: iteration,
      parentId: this.determineParent(rawTerms),
      sourceQueries: [],
      rawTerms,
      sourceType: "reading",
      readingCount: 1,
    };
    this.state.focusNodes.push(focusNode);

    // Backtrack: associate nearby SearchNodes to prevent orphans
    const relatedSearches = this.state.searchNodes.filter(
      s => s.iteration >= focusNode.iterationStart - 5 && s.iteration <= focusNode.iterationEnd,
    );
    if (relatedSearches.length > 0) {
      focusNode.iterationStart = relatedSearches[0].iteration;
    }
  }

  /**
   * Determine parent focus based on term-level Jaccard overlap with existing focuses.
   * Uses rawTerms for accurate comparison (no label truncation artifacts).
   * Returns null for the first focus or when overlap < 30%.
   */
  private determineParent(newTerms: Set<string>): string | null {
    if (this.state.focusNodes.length === 0) return null;
    if (newTerms.size === 0) return null;

    let bestParent: string | null = null;
    let bestScore = 0.3;

    for (const existing of this.state.focusNodes) {
      const jaccard = this.jaccardSimilarity(newTerms, existing.rawTerms);
      if (jaccard > bestScore) {
        bestScore = jaccard;
        bestParent = existing.id;
      }
    }

    return bestParent;
  }

  /** Jaccard similarity between two term sets */
  private jaccardSimilarity(a: Set<string>, b: Set<string>): number {
    if (a.size === 0 || b.size === 0) return 0;
    let common = 0;
    for (const t of a) {
      if (b.has(t)) common++;
    }
    const union = new Set([...a, ...b]).size;
    return common / union;
  }

  /**
   * Build a human-readable focus label from a source string and extracted terms.
   * Priority: source text (if short enough) → compound terms → CJK longest → English top 2.
   */
  private buildFocusLabel(source: string, terms: string[]): string {
    // If source is already short and meaningful, use it directly
    if (source.length <= 35) return source;

    // Try compound/bigram terms first (more descriptive than single words)
    const compounds = terms.filter(t => t.includes(" "));
    if (compounds.length > 0) {
      return compounds.slice(0, 2).join(" + ");
    }

    // CJK: prefer longest term (most specific)
    const cjkTerms = terms.filter(t => /[\u4e00-\u9fff]/.test(t));
    if (cjkTerms.length > 0) {
      cjkTerms.sort((a, b) => b.length - a.length);
      return cjkTerms.slice(0, 2).join(" + ");
    }

    // English: top 2 by frequency heuristic (longer terms first)
    const sorted = [...terms].sort((a, b) => b.length - a.length);
    return sorted.slice(0, 2).join(" + ");
  }

  /**
   * Truncate a label for mermaid rendering. Splits at word/segment boundary.
   * Max 40 chars (up from 20) to preserve more semantics.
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

  /**
   * Extract titles from parsed search result JSON.
   * Handles different result formats: search-web, search-library, search-academic-literature.
   */
  private extractTitles(parsed: any): string[] {
    const titles: string[] = [];

    // search-web format: { results: [{title, url, snippet}] }
    if (Array.isArray(parsed.results)) {
      for (const r of parsed.results) {
        if (r.title && typeof r.title === "string") {
          titles.push(r.title);
        }
      }
    }

    // search-library format: { items: [{title, firstCreator, ...}] }
    if (Array.isArray(parsed.items)) {
      for (const item of parsed.items) {
        if (item.title && typeof item.title === "string") {
          titles.push(item.title);
        }
      }
    }

    // search-academic-literature format: { articles: [{title, authors, ...}] }
    if (Array.isArray(parsed.articles)) {
      for (const a of parsed.articles) {
        if (a.title && typeof a.title === "string") {
          titles.push(a.title);
        }
      }
    }

    return titles;
  }

  private regenerateMermaid(): void {
    this.state.keywordMermaid = this.buildKeywordMermaid();
    this.state.flowMermaid = this.buildFlowMermaid();
  }

  /**
   * Build keyword network from all collected research content.
   * Called once after research completes (not during execution).
   *
   * @param allText - Concatenated text from question + all search queries + paper titles/abstracts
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
      // Set frequency from actual count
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

    // Source → mermaid stroke color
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

  private buildFlowMermaid(): string {
    if (this.state.focusNodes.length === 0) return "";

    const lines: string[] = ["flowchart TD"];
    const maxSearchPerFocus = 2;
    const maxTotalNodes = 25;
    let nodeCount = 0;

    for (const focus of this.state.focusNodes) {
      const relatedSearches = this.state.searchNodes.filter(
        s => s.iteration >= focus.iterationStart && s.iteration <= focus.iterationEnd,
      );
      const searchCount = relatedSearches.length;
      const isReading = focus.sourceType === "reading";
      const nodeColor = isReading
        ? { fill: "#fef3c7", stroke: "#f59e0b" }
        : ResearchGraphTracker.PHASE_COLORS[
            Math.min(ResearchGraphTracker.PHASE_COLORS.length - 1,
              Math.floor((focus.iterationStart / Math.max(1, 100)) * ResearchGraphTracker.PHASE_COLORS.length))
          ];

      // Build display label with render-time truncation
      const displayLabel = this.formatLabelForMermaid(focus.label);
      const icon = isReading ? "📖 " : "";

      // Conditional metadata: hide for single-iteration focuses
      const span = focus.iterationEnd - focus.iterationStart;
      let meta = "";
      if (span > 0) {
        meta = ` · iter ${focus.iterationStart}-${focus.iterationEnd}`;
      }
      if (isReading && focus.readingCount > 0) {
        meta = `${focus.readingCount} readings${meta}`;
      } else if (searchCount > 0) {
        meta = `${searchCount} searches${meta}`;
      }

      const focusLabel = meta
        ? `${icon}${escapeMermaidLabel(displayLabel)}<br/><small>${meta}</small>`
        : `${icon}${escapeMermaidLabel(displayLabel)}`;

      lines.push(`    ${focus.id}["${focusLabel}"]`);
      lines.push(`    style ${focus.id} fill:${nodeColor.fill},stroke:${nodeColor.stroke},stroke-width:2px`);
      nodeCount++;

      // Search query nodes (most recent first, up to limit)
      if (nodeCount < maxTotalNodes) {
        const recentSearches = relatedSearches.slice(-maxSearchPerFocus);
        for (const search of recentSearches) {
          if (nodeCount >= maxTotalNodes) break;
          lines.push(`    ${search.id}["${escapeMermaidLabel(search.query)}"]`);
          lines.push(`    style ${search.id} fill:#f8fafc,stroke:#94a3b8,stroke-width:1px`);
          lines.push(`    ${focus.id} --- ${search.id}`);
          nodeCount++;
        }
      }
    }

    // Parent → child edges with shared keyword labels
    for (const focus of this.state.focusNodes) {
      if (focus.parentId) {
        const parent = this.state.focusNodes.find(f => f.id === focus.parentId);
        if (parent) {
          const sharedKw = this.findSharedKeywords(parent, focus);
          if (sharedKw) {
            lines.push(`    ${focus.parentId} -->|"${escapeMermaidLabel(sharedKw)}"| ${focus.id}`);
          } else {
            lines.push(`    ${focus.parentId} --> ${focus.id}`);
          }
        }
      }
    }

    return lines.join("\n");
  }

  /** Find shared keywords between a parent focus and a child focus using rawTerms */
  private findSharedKeywords(parentFocus: FocusNode, childFocus: FocusNode): string {
    const shared: string[] = [];
    for (const t of childFocus.rawTerms) {
      if (parentFocus.rawTerms.has(t)) {
        shared.push(t);
      }
    }
    return shared.slice(0, 2).join(", ");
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
