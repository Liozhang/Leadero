/**
 * CitationGraphBuilder — Builds paper similarity graphs.
 *
 * Imitates Connected Papers' approach:
 * - Co-citation similarity: papers cited together
 * - Bibliographic coupling: papers that cite the same references
 * - Local citation relations: direct cites/cited-by links
 *
 * Outputs PaperGraphData for visualization.
 */

import relationManager from "../relations/RelationManager";

// ── Constants ──────────────────────────────────────────────────────

/** Maximum number of nodes in a single BFS graph to bound runtime & memory. */
const MAX_GRAPH_NODES = 150;

// ── Types ──────────────────────────────────────────────────────────

export interface PaperNode {
  id: number;
  title: string;
  year: number;
  citationCount: number;
  doi?: string;
}

export interface PaperEdge {
  source: number;
  target: number;
  type: "cites" | "cited-by" | "similar";
  strength: number; // 0..1
}

export interface PaperGraphData {
  nodes: PaperNode[];
  edges: PaperEdge[];
  seedId: number;
}

export interface CollectionGraphData {
  nodes: PaperNode[];
  edges: PaperEdge[];
  seedIds: number[];
}

// ── Year color interpolator (export for UI use) ────────────────────

/** 年份渐变色阶（旧→蓝、中→绿、新→红）；调用方可注入 CSS 变量值以跟随主题。 */
export interface YearColorScale {
  old: string;
  mid: string;
  new: string;
}

/** 默认色阶（亮色 token 字面值）；core 层保持纯净不依赖 DOM，调用方按需注入暗色值。 */
const DEFAULT_YEAR_COLORS: YearColorScale = {
  old: "#2ea8e5",
  mid: "#16a34a",
  new: "#dc2626",
};

/**
 * Map a publication year to a color on a gradient.
 * Older → blue, middle → green, newer → red. 色阶可由调用方注入（默认亮色）。
 */
export function yearToColor(
  year: number,
  minYear: number,
  maxYear: number,
  colors: YearColorScale = DEFAULT_YEAR_COLORS,
): string {
  if (maxYear <= minYear) return colors.old;
  const t = Math.max(0, Math.min(1, (year - minYear) / (maxYear - minYear)));

  // Two-segment gradient: old → mid → new
  if (t < 0.5) {
    return interpolateColor(colors.old, colors.mid, t * 2);
  }
  return interpolateColor(colors.mid, colors.new, (t - 0.5) * 2);
}

function interpolateColor(a: string, b: string, t: number): string {
  const ar = parseInt(a.slice(1, 3), 16);
  const ag = parseInt(a.slice(3, 5), 16);
  const ab = parseInt(a.slice(5, 7), 16);
  const br = parseInt(b.slice(1, 3), 16);
  const bg = parseInt(b.slice(3, 5), 16);
  const bb = parseInt(b.slice(5, 7), 16);
  const r = Math.round(ar + (br - ar) * t);
  const g = Math.round(ag + (bg - ag) * t);
  const bl = Math.round(ab + (bb - ab) * t);
  return `#${r.toString(16).padStart(2, "0")}${g.toString(16).padStart(2, "0")}${bl.toString(16).padStart(2, "0")}`;
}

// ── Builder ────────────────────────────────────────────────────────

class CitationGraphBuilder {
  /**
   * Build a paper similarity graph centered on a seed paper.
   *
   * @param seedItemId - The Zotero item ID of the seed paper
   * @param depth - BFS depth (1 = direct, 2 = 2-hop)
   */
  async buildGraph(seedItemId: number, depth = 2): Promise<PaperGraphData> {
    const nodeMap = new Map<number, PaperNode>();
    const edgeMap = new Map<string, PaperEdge>();
    const citedByCache = new Map<number, Set<number>>();

    // BFS from seed — cache citedBy to avoid re-querying in co-citation step
    const visited = new Set<number>();
    const queue: Array<{ itemId: number; d: number }> = [
      { itemId: seedItemId, d: 0 },
    ];
    visited.add(seedItemId);
    let qi = 0;

    while (qi < queue.length) {
      if (nodeMap.size >= MAX_GRAPH_NODES) break;

      const { itemId, d } = queue[qi++];

      if (!nodeMap.has(itemId)) {
        nodeMap.set(itemId, this.buildNode(itemId));
      }

      if (d >= depth) continue;

      const { cites, citedBy } =
        await relationManager.getCitationRelations(itemId);
      // Cache citedBy for co-citation analysis
      citedByCache.set(itemId, new Set(citedBy.keys()));

      for (const [citedId] of cites) {
        this.addEdge(itemId, citedId, "cites", 0.8, edgeMap);
        if (!visited.has(citedId)) {
          visited.add(citedId);
          queue.push({ itemId: citedId, d: d + 1 });
        }
      }

      for (const [citingId] of citedBy) {
        this.addEdge(citingId, itemId, "cited-by", 0.8, edgeMap);
        if (!visited.has(citingId)) {
          visited.add(citingId);
          queue.push({ itemId: citingId, d: d + 1 });
        }
      }
    }

    // Compute co-citation similarities using cached citedBy
    const nodeIds = Array.from(nodeMap.keys());
    this.addCoCitationEdges(nodeMap, nodeIds, edgeMap, citedByCache);

    // Populate citationCount: count cited-by edges targeting each node
    this.populateCitationCounts(nodeMap, edgeMap);

    const nodes = Array.from(nodeMap.values());
    const edges = Array.from(edgeMap.values());

    return { nodes, edges, seedId: seedItemId };
  }

  /**
   * Build a paper graph for a collection of papers.
   * Runs BFS from each seed, merges nodes and edges.
   */
  async buildCollectionGraph(
    seedItemIds: number[],
    depth = 2,
  ): Promise<CollectionGraphData> {
    const nodeMap = new Map<number, PaperNode>();
    const edgeMap = new Map<string, PaperEdge>();
    const citedByCache = new Map<number, Set<number>>();

    for (const seedId of seedItemIds) {
      if (!nodeMap.has(seedId)) {
        nodeMap.set(seedId, this.buildNode(seedId));
      }

      const queue: Array<{ itemId: number; d: number }> = [
        { itemId: seedId, d: 0 },
      ];
      const visited = new Set<number>([seedId]);
      let qi = 0;

      while (qi < queue.length) {
        if (nodeMap.size >= MAX_GRAPH_NODES) break;

        const { itemId, d } = queue[qi++];

        if (!nodeMap.has(itemId)) {
          nodeMap.set(itemId, this.buildNode(itemId));
        }

        if (d >= depth) continue;

        const { cites, citedBy } =
          await relationManager.getCitationRelations(itemId);
        citedByCache.set(itemId, new Set(citedBy.keys()));

        for (const [citedId] of cites) {
          this.addEdge(itemId, citedId, "cites", 0.8, edgeMap);
          if (!visited.has(citedId)) {
            visited.add(citedId);
            queue.push({ itemId: citedId, d: d + 1 });
          }
        }

        for (const [citingId] of citedBy) {
          this.addEdge(citingId, itemId, "cited-by", 0.8, edgeMap);
          if (!visited.has(citingId)) {
            visited.add(citingId);
            queue.push({ itemId: citingId, d: d + 1 });
          }
        }
      }
    }

    // Co-citation similarity using cached citedBy
    const nodeIds = Array.from(nodeMap.keys());
    this.addCoCitationEdges(nodeMap, nodeIds, edgeMap, citedByCache);

    // Populate citationCount: count cited-by edges targeting each node
    this.populateCitationCounts(nodeMap, edgeMap);

    const nodes = Array.from(nodeMap.values());
    const edges = Array.from(edgeMap.values());

    return { nodes, edges, seedIds: seedItemIds };
  }

  /**
   * 最近 N 天导入文库的论文图：Zotero.Search 按 dateAdded isAfter 取 item id，
   * 复用 buildCollectionGraph 的 BFS + 共被引逻辑构建关系。
   * 最近入库论文彼此引用稀疏，关系可能很少（数据本质，非 bug）。
   */
  async buildRecentGraph(
    days: number,
    maxNodes: number,
  ): Promise<PaperGraphData> {
    const sinceMs = Date.now() - days * 86_400_000;
    // Zotero.Search 的 dateAdded isAfter 表达式不稳定（feedTools 亦 try/catch 容忍其失败），
    // 改为只按 itemType 搜全部 journalArticle，再用 item.dateAdded 显式过滤
    // （item.dateAdded 是 SQL datetime 字符串，用 sqlToDate 转毫秒，同 concept 层）
    const search = new Zotero.Search();
    search.addCondition("itemType", "is", "journalArticle");
    let allIds: number[];
    try {
      allIds = (await search.search()) as number[];
    } catch {
      return { nodes: [], edges: [], seedId: 0 };
    }
    if (allIds.length === 0) return { nodes: [], edges: [], seedId: 0 };

    const items = (await Zotero.Items.getAsync(allIds)) as any[];
    const valid = (Array.isArray(items) ? items : items ? [items] : [])
      .map((it) => {
        if (!it || !it.dateAdded) return null;
        const d = (Zotero as any).Date.sqlToDate(it.dateAdded, true);
        return d ? { id: it.id, ts: d.getTime() } : null;
      })
      .filter(
        (x): x is { id: number; ts: number } => x !== null && x.ts >= sinceMs,
      )
      .sort((a, b) => b.ts - a.ts);
    const capped = valid.slice(0, maxNodes).map((v) => v.id);
    if (capped.length === 0) return { nodes: [], edges: [], seedId: 0 };

    // depth=1：最近论文引用稀疏，只取直接关系避免图爆炸
    const graph = await this.buildCollectionGraph(capped, 1);
    return {
      nodes: graph.nodes,
      edges: graph.edges,
      seedId: capped[0] ?? 0,
    };
  }

  /**
   * Compute co-citation similarity: two papers A and B are similar
   * if they are cited by the same papers.
   *
   * Uses pre-cached citedBy data from BFS to avoid redundant queries.
   */
  private addCoCitationEdges(
    nodeMap: Map<number, PaperNode>,
    nodeIds: number[],
    edgeMap: Map<string, PaperEdge>,
    citedByCache: Map<number, Set<number>>,
  ): void {
    // Skip O(N²) computation if graph is too large
    if (nodeIds.length > 100) return;

    // Compute pairwise Jaccard overlap
    for (let i = 0; i < nodeIds.length; i++) {
      for (let j = i + 1; j < nodeIds.length; j++) {
        const a = nodeIds[i];
        const b = nodeIds[j];
        const citersA = citedByCache.get(a);
        const citersB = citedByCache.get(b);
        if (!citersA || !citersB) continue;

        let intersect = 0;
        for (const c of citersA) {
          if (citersB.has(c)) intersect++;
        }
        const union = citersA.size + citersB.size - intersect;
        const similarity = union > 0 ? intersect / union : 0;

        if (similarity > 0.05) {
          this.addEdge(a, b, "similar", similarity, edgeMap);
        }
      }
    }
  }

  private buildNode(itemId: number): PaperNode {
    const item = Zotero.Items.get(itemId);
    if (!item) {
      return { id: itemId, title: `Item ${itemId}`, year: 0, citationCount: 0 };
    }
    return {
      id: itemId,
      title: item.getField("title") || `Item ${itemId}`,
      year: parseInt((item.getField("date") || "").slice(0, 4)) || 0,
      citationCount: 0, // Will be populated by caller or from S2
      doi: (item.getField("DOI") || "").trim() || undefined,
    };
  }

  private addEdge(
    source: number,
    target: number,
    type: PaperEdge["type"],
    strength: number,
    edgeMap: Map<string, PaperEdge>,
  ): void {
    const key = `${source}:${target}:${type}`;
    const existing = edgeMap.get(key);
    if (existing) {
      existing.strength = Math.max(existing.strength, strength);
    } else {
      edgeMap.set(key, { source, target, type, strength });
    }
  }

  private populateCitationCounts(
    nodeMap: Map<number, PaperNode>,
    edgeMap: Map<string, PaperEdge>,
  ): void {
    const countMap = new Map<number, number>();
    for (const edge of edgeMap.values()) {
      if (edge.type === "cited-by") {
        countMap.set(edge.target, (countMap.get(edge.target) ?? 0) + 1);
      }
    }
    for (const [id, count] of countMap) {
      const node = nodeMap.get(id);
      if (node) node.citationCount = count;
    }
  }
}

export default new CitationGraphBuilder();
