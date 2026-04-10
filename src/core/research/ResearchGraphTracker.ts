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
}

/** An edge between two keyword nodes */
interface GraphEdge {
  from: string;
  to: string;
  type: "strong" | "weak"; // strong = same query, weak = same paper title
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

export interface GraphState {
  keywordNodes: KeywordNode[];
  keywordEdges: GraphEdge[];
  searchNodes: SearchNode[];
  /** mermaid code for keyword network */
  keywordMermaid: string;
  /** mermaid code for search flow */
  flowMermaid: string;
}

// English stop words
const STOP_WORDS = new Set([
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
  "的", "了", "在", "是", "我", "有", "和", "就", "不", "人", "都", "一",
  "个", "上", "也", "很", "到", "说", "要", "去", "你", "会", "着",
  "没有", "看", "好", "自己", "这", "他", "她", "它", "吗", "什么",
  "怎么", "如何", "为什么", "哪", "哪里", "哪个", "哪些",
]);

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

/** Escape a string for safe use inside mermaid node labels */
function escapeMermaidLabel(s: string): string {
  return s.replace(/"/g, "'").replace(/[\[\]{}]/g, "");
}

/**
 * Extract terms from a text string.
 * Supports both CJK (Chinese/Japanese/Korean) and Latin languages.
 * Returns an array of meaningful terms/phrases.
 */
function extractTerms(text: string): string[] {
  const terms: string[] = [];

  // Extract CJK character sequences (2+ characters)
  const cjkMatches = text.match(/[\u4e00-\u9fff\u3400-\u4dbf]{2,}/g);
  if (cjkMatches) {
    for (const segment of cjkMatches) {
      // Character bigrams and trigrams
      for (let len = 2; len <= Math.min(4, segment.length); len++) {
        for (let i = 0; i <= segment.length - len; i++) {
          const term = segment.slice(i, i + len);
          if (!STOP_WORDS.has(term)) {
            terms.push(term);
          }
        }
      }
    }
  }

  // Extract Latin words (alphanumeric)
  const latinText = text.replace(/[\u4e00-\u9fff\u3400-\u4dbf]/g, " ");
  const words = latinText.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(w => w.length > 2 && !STOP_WORDS.has(w));

  // Word bigrams and trigrams
  for (let len = 2; len <= Math.min(4, words.length); len++) {
    for (let i = 0; i <= words.length - len; i++) {
      terms.push(words.slice(i, i + len).join(" "));
    }
  }

  return terms;
}

export class ResearchGraphTracker {
  private state: GraphState = {
    keywordNodes: [],
    keywordEdges: [],
    searchNodes: [],
    keywordMermaid: "",
    flowMermaid: "",
  };

  private searchCounter = 0;

  /** Reset state for a new research session */
  reset(): void {
    this.state = {
      keywordNodes: [],
      keywordEdges: [],
      searchNodes: [],
      keywordMermaid: "",
      flowMermaid: "",
    };
    this.searchCounter = 0;
    nodeIdCounter = 0;
    keywordToId.clear();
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

      // Add terms as keyword nodes (strong edges between co-occurring terms)
      for (const term of terms) {
        this.addKeyword(term);
      }
      for (let i = 0; i < terms.length; i++) {
        for (let j = i + 1; j < terms.length; j++) {
          this.addEdge(terms[i], terms[j], "strong");
        }
      }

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

  private addKeyword(keyword: string): void {
    const id = getKeywordId(keyword);

    const existing = this.state.keywordNodes.find(n => n.id === id);
    if (!existing) {
      this.state.keywordNodes.push({ id, label: keyword });
    }
  }

  private addEdge(from: string, to: string, type: "strong" | "weak"): void {
    const fromId = getKeywordId(from);
    const toId = getKeywordId(to);
    if (fromId === toId) return;

    const exists = this.state.keywordEdges.some(
      e => (e.from === fromId && e.to === toId) || (e.from === toId && e.to === fromId)
    );
    if (exists) {
      if (type === "strong") {
        const edge = this.state.keywordEdges.find(
          e => (e.from === fromId && e.to === toId) || (e.from === toId && e.to === fromId)
        );
        if (edge) edge.type = "strong";
      }
      return;
    }

    if (this.state.keywordEdges.length >= 50) return;

    this.state.keywordEdges.push({ from: fromId, to: toId, type });
  }

  private regenerateMermaid(): void {
    this.state.keywordMermaid = this.buildKeywordMermaid();
    this.state.flowMermaid = this.buildFlowMermaid();
  }

  private buildKeywordMermaid(): string {
    if (this.state.keywordNodes.length === 0) return "";

    const lines: string[] = ["graph LR"];

    // Only include nodes with at least one edge
    const connectedIds = new Set<string>();
    for (const edge of this.state.keywordEdges) {
      connectedIds.add(edge.from);
      connectedIds.add(edge.to);
    }

    const relevantNodes = this.state.keywordNodes.filter(n => connectedIds.has(n.id));

    // Limit to top 30 nodes by connection count
    const nodeDegree = new Map<string, number>();
    for (const n of relevantNodes) nodeDegree.set(n.id, 0);
    for (const e of this.state.keywordEdges) {
      nodeDegree.set(e.from, (nodeDegree.get(e.from) || 0) + 1);
      nodeDegree.set(e.to, (nodeDegree.get(e.to) || 0) + 1);
    }
    const topNodes = relevantNodes
      .sort((a, b) => (nodeDegree.get(b.id) || 0) - (nodeDegree.get(a.id) || 0))
      .slice(0, 30);

    for (const node of topNodes) {
      lines.push(`    ${node.id}["${escapeMermaidLabel(node.label)}"]`);
    }

    for (const edge of this.state.keywordEdges) {
      const fromExists = topNodes.some(n => n.id === edge.from);
      const toExists = topNodes.some(n => n.id === edge.to);
      if (!fromExists || !toExists) continue;

      if (edge.type === "weak") {
        lines.push(`    ${edge.from} -.-> ${edge.to}`);
      } else {
        lines.push(`    ${edge.from} --- ${edge.to}`);
      }
    }

    return lines.join("\n");
  }

  private buildFlowMermaid(): string {
    if (this.state.searchNodes.length === 0) return "";

    const lines: string[] = ["graph LR"];

    for (const node of this.state.searchNodes) {
      lines.push(`    ${node.id}["${node.id}: ${escapeMermaidLabel(node.query)}"]`);
    }

    // Sequential edges between consecutive searches
    for (let i = 1; i < this.state.searchNodes.length; i++) {
      const prev = this.state.searchNodes[i - 1];
      const curr = this.state.searchNodes[i];

      // Check for shared terms between consecutive searches
      const shared = prev.rawTerms.filter(k => curr.rawTerms.includes(k));
      if (shared.length > 0) {
        lines.push(`    ${prev.id} -.->|shared: ${escapeMermaidLabel(shared[0])}| ${curr.id}`);
      } else {
        lines.push(`    ${prev.id} --> ${curr.id}`);
      }
    }

    return lines.join("\n");
  }

  /**
   * Generate the final mermaid content for saving as a Zotero note.
   */
  toNoteContent(question: string): string {
    const parts: string[] = [`# 研究图谱: ${question}`, ""];

    if (this.state.flowMermaid) {
      parts.push("## 搜索流程");
      parts.push("```mermaid");
      parts.push(this.state.flowMermaid);
      parts.push("```");
      parts.push("");
    }

    if (this.state.keywordMermaid) {
      parts.push("## 关键词网络");
      parts.push("```mermaid");
      parts.push(this.state.keywordMermaid);
      parts.push("```");
      parts.push("");
    }

    if (!this.state.flowMermaid && !this.state.keywordMermaid) {
      parts.push("（本次研究未产生足够的关键词数据生成图谱）");
    }

    return parts.join("\n");
  }
}

export default new ResearchGraphTracker();
