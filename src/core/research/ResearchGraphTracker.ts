/**
 * ResearchGraphTracker - Maintains two mermaid diagrams during deep research
 *
 * Graph 1: Keyword Network — nodes = keywords, edges = co-occurrence in same query/paper
 * Graph 2: Search Flow — timeline of search queries with shared-keyword associations
 *
 * Updated on each tool call via onIteration callback.
 * Generates mermaid source code for rendering via DiagramRenderer.
 */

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
  label: string;
  iterationStart: number;
  iterationEnd: number;
  parentId: string | null;
  sourceQueries: string[];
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
]);

/**
 * Single-character CJK function words used as delimiters for segmentation.
 * These are particles/conjunctions that naturally separate content words in Chinese.
 * Only single characters — multi-character words (e.g. 基于, 方法) are NOT included
 * to avoid over-splitting valid compound terms.
 */
const CJK_DELIMITERS = "的了在是我有和就不人都一个上也很到说要去你会着吗他她它与对及其中下等被把让给从向为以而或但又已于之则更最将能可所如此无没各自那这";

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
 * CJK strategy: split by spaces/punctuation first, then by single-character
 * CJK function words (particles, conjunctions). This exploits the fact that
 * Chinese function words naturally separate content words, acting as a
 * minimal word segmentation without external libraries.
 *
 * Latin strategy: split into words, keep single words + bigrams/trigrams.
 *
 * Returns an array of meaningful terms, capped at 20 per call.
 */
export function extractTerms(text: string): string[] {
  const terms: string[] = [];

  // Split text into segments by spaces and punctuation
  const segments = text.split(/[\s,.;:!?()\[\]{}""''\/\\|~`@#$%^*+=<>，。；：！？（）【】《》、]+/);

  for (const segment of segments) {
    if (!segment) continue;
    if (terms.length >= 20) break;

    // Check if segment contains CJK characters
    const cjkChars = segment.replace(/[^\u4e00-\u9fff\u3400-\u4dbf]/g, "");
    if (cjkChars.length < 2) continue;

    if (cjkChars === segment) {
      // Pure CJK segment
      if (segment.length <= 4 && !STOP_WORDS.has(segment)) {
        // Short CJK segment — likely a single term
        terms.push(segment);
      } else {
        // Longer CJK segment — split by function words, then extract n-grams
        const subSegments = splitByCjkDelimiters(segment);
        for (const sub of subSegments) {
          if (terms.length >= 20) break;
          if (sub.length < 2 || STOP_WORDS.has(sub)) continue;

          if (sub.length <= 4) {
            terms.push(sub);
          } else {
            // Extract 3-6 char n-grams for longer segments
            const maxNgram = Math.min(6, sub.length);
            for (let len = 3; len <= maxNgram; len++) {
              if (terms.length >= 20) break;
              for (let i = 0; i <= sub.length - len; i++) {
                if (terms.length >= 20) break;
                const ngram = sub.slice(i, i + len);
                if (/^[\u4e00-\u9fff\u3400-\u4dbf]+$/.test(ngram) && !STOP_WORDS.has(ngram)) {
                  terms.push(ngram);
                }
              }
            }
          }
        }
      }
    } else if (cjkChars.length >= 2) {
      // Mixed segment (e.g. "BERT模型") — extract the CJK part if short enough
      if (cjkChars.length <= 4 && !STOP_WORDS.has(cjkChars)) {
        terms.push(cjkChars);
      }
    }
  }

  // Extract Latin words (alphanumeric)
  const latinText = text.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
  const words = latinText.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP_WORDS.has(w));

  // Add single words as terms
  for (const word of words) {
    if (terms.length >= 20) break;
    terms.push(word);
  }

  // Word bigrams and trigrams
  for (let len = 2; len <= Math.min(4, words.length); len++) {
    for (let i = 0; i <= words.length - len; i++) {
      if (terms.length >= 20) break;
      terms.push(words.slice(i, i + len).join(" "));
    }
  }

  return terms;
}

/**
 * Split a CJK string by single-character function words.
 * Returns sub-strings with delimiters removed.
 */
function splitByCjkDelimiters(text: string): string[] {
  const result: string[] = [];
  let current = "";
  for (const ch of text) {
    if (CJK_DELIMITERS.includes(ch)) {
      if (current.length >= 2) {
        result.push(current);
      }
      current = "";
    } else {
      current += ch;
    }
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
  private recentResultTerms: string[][] = []; // titles terms from last N searches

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
    this.recentResultTerms = [];
    nodeIdCounter = 0;
    keywordToId.clear();
  }

  /**
   * Mark keywords from the user's original research question.
   * Called once at the start of a research session.
   */
  setSeedTerms(question: string): void {
    const terms = extractTerms(question);
    for (const term of terms) {
      this.seedTerms.add(term);
      this.addKeyword(term, "question");
    }
  }

  /**
   * Update graphs based on a tool call completion.
   * Called from onIteration callback with lastTool data.
   */
  update(toolName: string, args: Record<string, any>, result: string, success: boolean, iteration: number): void {
    const isSearchTool = toolName === "search-web" || toolName === "search-library" || toolName === "search-academic-literature";

    if (isSearchTool && success) {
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

      // Add terms as keyword nodes (weight edges between co-occurring terms)
      for (const term of terms) {
        const source = this.seedTerms.has(term) ? "question" : "search";
        this.addKeyword(term, source);
      }
      for (let i = 0; i < terms.length; i++) {
        for (let j = i + 1; j < terms.length; j++) {
          this.addEdge(terms[i], terms[j], 2); // co-occurrence in same query = weight 2
        }
      }

      // Parse result to extract paper titles for lighter edges
      if (result) {
        try {
          const parsed = JSON.parse(result);
          const titles = this.extractTitles(parsed).slice(0, 5);
          // Collect result terms for focus parent determination
          const resultTermsBatch: string[] = [];
          for (const title of titles) {
            const titleTerms = extractTerms(title).slice(0, 3);
            resultTermsBatch.push(...titleTerms);
            for (const tt of titleTerms) {
              const ttSource = this.seedTerms.has(tt) ? "question" : "title";
              this.addKeyword(tt, ttSource);
              for (const qt of terms.slice(0, 5)) {
                if (tt !== qt) {
                  this.addEdge(tt, qt, 1); // query-title co-occurrence = weight 1
                }
              }
            }
          }
          this.recentResultTerms.push(resultTermsBatch.slice(0, 10));
          if (this.recentResultTerms.length > 5) {
            this.recentResultTerms.shift();
          }
        } catch {
          // result is not valid JSON — skip title extraction
        }
      }

      // Extract research focus for evolution graph
      const focusText = typeof args.__focus === "string" && args.__focus.trim()
        ? args.__focus.trim()
        : terms.slice(0, 2).join(" "); // fallback: first 2 query terms
      this.addFocusNode(focusText, query, iteration);

      this.regenerateMermaid();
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

    if (this.state.keywordEdges.length >= 50) return;

    this.state.keywordEdges.push({ from: fromId, to: toId, weight });
  }

  /**
   * Add a focus node to the evolution graph.
   * Merges with the most recent focus if label overlap >= 60% (avoid duplicates from similar queries).
   */
  private addFocusNode(label: string, query: string, iteration: number): void {
    if (!label || label.length < 2) return;

    // Check if this focus overlaps significantly with the most recent one
    const existing = this.state.focusNodes.length > 0
      ? this.state.focusNodes[this.state.focusNodes.length - 1]
      : null;

    if (existing) {
      const overlap = this.computeTextOverlap(existing.label, label);
      if (overlap >= 0.6) {
        // Merge: extend the existing focus
        existing.iterationEnd = iteration;
        existing.sourceQueries.push(query.length > 40 ? query.slice(0, 40) + "..." : query);
        return;
      }
    }

    // New focus node
    this.focusCounter++;
    const parentId = this.determineParent(label);
    this.state.focusNodes.push({
      id: `F${this.focusCounter}`,
      label: label.length > 20 ? label.slice(0, 20) + "..." : label,
      iterationStart: iteration,
      iterationEnd: iteration,
      parentId,
      sourceQueries: [query.length > 40 ? query.slice(0, 40) + "..." : query],
    });
  }

  /**
   * Determine parent focus based on keyword overlap with recent search results.
   * Returns null for the first focus or when overlap < 30%.
   */
  private determineParent(focusLabel: string): string | null {
    if (this.state.focusNodes.length === 0) return null;

    const focusTerms = extractTerms(focusLabel);
    if (focusTerms.length === 0) return null;

    const allRecentTerms = this.recentResultTerms.flat();
    if (allRecentTerms.length === 0) return null;

    let bestParent: string | null = null;
    let bestOverlap = 0.3; // 30% threshold

    for (const focus of this.state.focusNodes) {
      const parentTerms = extractTerms(focus.label);
      const overlap = focusTerms.filter(t => allRecentTerms.includes(t)).length
        / Math.max(1, focusTerms.length);
      if (overlap > bestOverlap) {
        bestOverlap = overlap;
        bestParent = focus.id;
      }
    }

    return bestParent;
  }

  /** Simple character-level overlap ratio between two strings */
  private computeTextOverlap(a: string, b: string): number {
    if (!a || !b) return 0;
    const setA = new Set(a.split(""));
    const setB = new Set(b.split(""));
    let common = 0;
    for (const ch of setA) {
      if (setB.has(ch)) common++;
    }
    return common / Math.max(setA.size, setB.size);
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

    // Build evolution graph using flowchart TD (supports style/linkStyle)
    const lines: string[] = ["flowchart TD"];

    // Build parent → children map
    const childrenOf = new Map<string | null, FocusNode[]>();
    for (const focus of this.state.focusNodes) {
      const parent = focus.parentId;
      if (!childrenOf.has(parent)) childrenOf.set(parent, []);
      childrenOf.get(parent)!.push(focus);
    }

    // Render all nodes
    for (const focus of this.state.focusNodes) {
      lines.push(`    ${focus.id}["${escapeMermaidLabel(focus.label)}"]`);
      lines.push(`    style ${focus.id} fill:#f8fafc,stroke:#6366f1,stroke-width:2px`);
    }

    // Render parent → child edges
    for (const focus of this.state.focusNodes) {
      if (focus.parentId) {
        lines.push(`    ${focus.parentId} --> ${focus.id}`);
      }
    }

    return lines.join("\n");
  }
}

export default new ResearchGraphTracker();
