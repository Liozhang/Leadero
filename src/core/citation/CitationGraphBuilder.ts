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

/** 节点数上限（2048）：与图谱渲染层（CanvasRenderer）约定的硬上限。 */
export const MAX_NODES_LIMIT = 2048;

/** 默认最大节点数。保持与改造前行为一致（原 MAX_GRAPH_NODES = 150）。 */
export const DEFAULT_MAX_NODES = 150;

/** 默认共被引相似度阈值，低于此值的 similar 边不加入图谱。 */
const DEFAULT_SIMILARITY_THRESHOLD = 0.05;

/** 共被引分块 Jaccard 的块大小。超过 CO_CITATION_FULL_PAIR_THRESHOLD 时启用。 */
const CO_CITATION_BLOCK_SIZE = 100;

/** 节点数超过此值时，addCoCitationEdges 从全量 O(N²) 切换为分块近似。 */
const CO_CITATION_FULL_PAIR_THRESHOLD = 200;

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

/**
 * 图谱构建选项——控制 BFS 深度、节点上限、边过滤。
 * 所有字段可选，缺省时取默认值。
 */
export interface GraphBuildOptions {
  /** BFS 深度（1=直接关系，2=2-hop）。默认 2。 */
  depth?: number;
  /** 最大节点数，clamp 到 [1, MAX_NODES_LIMIT]。默认 DEFAULT_MAX_NODES。 */
  maxNodes?: number;
  /** 共被引相似度下限 [0,1]，低于此值的 similar 边丢弃。默认 0.05。 */
  similarityThreshold?: number;
  /**
   * 保留的边类型白名单。默认 ['cites','cited-by','similar']。
   * 设为 null 或 undefined 时保留全部。
   */
  edgeTypes?: string[] | null;
}

/**
 * 图谱数据范围——决定从 Zotero 库中选哪些文献参与构图（Level 1 scope filter）。
 * 所有字段可选，叠加为 AND 条件。
 */
export interface GraphScope {
  /** 时间窗口：最近 N 天入库的文献。null/undefined = 不限。 */
  sinceDays?: number | null;
  /** Zotero 集合 ID 白名单。 */
  collections?: number[];
  /** Zotero itemType 白名单（journalArticle / conferencePaper / preprint / thesis…）。 */
  itemTypes?: string[];
  /** Zotero 标签白名单。 */
  tags?: string[];
  /** Leadero domain_id 白名单（Domain Discovery 发现的领域）。 */
  domains?: string[];
  /** Zotero 高级检索式（兜底，其他条件不可表达时用）。 */
  searchQuery?: string;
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
   * 将 options 规范化：缺省补默认值，maxNodes clamp 到安全区间。
   */
  private resolveOptions(options?: GraphBuildOptions): Required<
    Pick<GraphBuildOptions, "depth" | "maxNodes" | "similarityThreshold">
  > & { edgeTypes: string[] | null } {
    return {
      depth: options?.depth ?? 2,
      maxNodes: Math.max(
        1,
        Math.min(options?.maxNodes ?? DEFAULT_MAX_NODES, MAX_NODES_LIMIT),
      ),
      similarityThreshold:
        options?.similarityThreshold ?? DEFAULT_SIMILARITY_THRESHOLD,
      edgeTypes: options?.edgeTypes ?? null,
    };
  }

  /**
   * Build a paper similarity graph centered on a seed paper.
   *
   * @param seedItemId - The Zotero item ID of the seed paper
   * @param depthOrOptions - BFS depth (legacy positional) OR options object
   */
  async buildGraph(
    seedItemId: number,
    depthOrOptions?: number | GraphBuildOptions,
  ): Promise<PaperGraphData> {
    // 向后兼容：第二个参数是 number 时视为 depth
    const options: GraphBuildOptions =
      typeof depthOrOptions === "number"
        ? { depth: depthOrOptions }
        : (depthOrOptions ?? {});
    const { depth, maxNodes, similarityThreshold, edgeTypes } =
      this.resolveOptions(options);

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
      if (nodeMap.size >= maxNodes) break;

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
        this.addEdge(itemId, citedId, "cites", 0.8, edgeMap, edgeTypes);
        if (!visited.has(citedId)) {
          visited.add(citedId);
          queue.push({ itemId: citedId, d: d + 1 });
        }
      }

      for (const [citingId] of citedBy) {
        this.addEdge(citingId, itemId, "cited-by", 0.8, edgeMap, edgeTypes);
        if (!visited.has(citingId)) {
          visited.add(citingId);
          queue.push({ itemId: citingId, d: d + 1 });
        }
      }
    }

    // Compute co-citation similarities using cached citedBy
    const nodeIds = Array.from(nodeMap.keys());
    this.addCoCitationEdges(
      nodeMap,
      nodeIds,
      edgeMap,
      citedByCache,
      similarityThreshold,
      edgeTypes,
    );

    // Populate citationCount: count cited-by edges targeting each node
    this.populateCitationCounts(nodeMap, edgeMap);

    const nodes = Array.from(nodeMap.values());
    const edges = Array.from(edgeMap.values());

    return { nodes, edges, seedId: seedItemId };
  }

  /**
   * Build a paper graph for a collection of papers.
   * Runs BFS from each seed, merges nodes and edges.
   *
   * @param seedItemIds - Seed paper IDs to BFS from
   * @param depthOrOptions - BFS depth (legacy positional) OR options object
   */
  async buildCollectionGraph(
    seedItemIds: number[],
    depthOrOptions?: number | GraphBuildOptions,
  ): Promise<CollectionGraphData> {
    const options: GraphBuildOptions =
      typeof depthOrOptions === "number"
        ? { depth: depthOrOptions }
        : (depthOrOptions ?? {});
    const { depth, maxNodes, similarityThreshold, edgeTypes } =
      this.resolveOptions(options);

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
        if (nodeMap.size >= maxNodes) break;

        const { itemId, d } = queue[qi++];

        if (!nodeMap.has(itemId)) {
          nodeMap.set(itemId, this.buildNode(itemId));
        }

        if (d >= depth) continue;

        const { cites, citedBy } =
          await relationManager.getCitationRelations(itemId);
        citedByCache.set(itemId, new Set(citedBy.keys()));

        for (const [citedId] of cites) {
          this.addEdge(itemId, citedId, "cites", 0.8, edgeMap, edgeTypes);
          if (!visited.has(citedId)) {
            visited.add(citedId);
            queue.push({ itemId: citedId, d: d + 1 });
          }
        }

        for (const [citingId] of citedBy) {
          this.addEdge(citingId, itemId, "cited-by", 0.8, edgeMap, edgeTypes);
          if (!visited.has(citingId)) {
            visited.add(citingId);
            queue.push({ itemId: citingId, d: d + 1 });
          }
        }
      }
    }

    // Co-citation similarity using cached citedBy
    const nodeIds = Array.from(nodeMap.keys());
    this.addCoCitationEdges(
      nodeMap,
      nodeIds,
      edgeMap,
      citedByCache,
      similarityThreshold,
      edgeTypes,
    );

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
   *
   * @param days - 时间窗口天数
   * @param maxNodes - 节点上限（已 clamp 到 MAX_NODES_LIMIT）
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
    } catch (e) {
      Zotero.debug("[Leadero] CitationGraphBuilder: " + e);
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
    const safeMax = Math.max(1, Math.min(maxNodes, MAX_NODES_LIMIT));
    const capped = valid.slice(0, safeMax).map((v) => v.id);
    if (capped.length === 0) return { nodes: [], edges: [], seedId: 0 };

    // depth=1：最近论文引用稀疏，只取直接关系避免图爆炸
    const graph = await this.buildCollectionGraph(capped, { depth: 1, maxNodes: safeMax });
    return {
      nodes: graph.nodes,
      edges: graph.edges,
      seedId: capped[0] ?? 0,
    };
  }

  /**
   * 按 GraphScope 从 Zotero 库中筛选文献，再构图。
   *
   * 支持 sinceDays / collections / itemTypes / tags / domains / searchQuery 组合（AND）。
   * 内部先收集匹配的 itemId 列表，再按 maxNodes cap + BFS 构图。
   *
   * @param scope - 数据范围筛选条件
   * @param options - 构图参数（深度、节点上限、相似度阈值等）
   */
  async buildScopedGraph(
    scope: GraphScope,
    options?: GraphBuildOptions,
  ): Promise<PaperGraphData> {
    const resolved = this.resolveOptions(options);

    // Phase 1: 收集匹配的 itemId 列表
    const itemIds = await this.collectScopedItems(scope);
    if (itemIds.length === 0) return { nodes: [], edges: [], seedId: 0 };

    // Phase 2: 按 maxNodes cap（取前 maxNodes 个）
    const capped = itemIds.slice(0, resolved.maxNodes);

    // Phase 3: BFS 构图（depth 来自 options）
    const graph = await this.buildCollectionGraph(capped, {
      depth: resolved.depth,
      maxNodes: resolved.maxNodes,
      similarityThreshold: resolved.similarityThreshold,
      edgeTypes: resolved.edgeTypes,
    });

    return {
      nodes: graph.nodes,
      edges: graph.edges,
      seedId: capped[0] ?? 0,
    };
  }

  /**
   * 按 GraphScope 条件从 Zotero 收集匹配的 itemId 列表。
   * 条件叠加为 AND；无任何条件时返回全库 journalArticle。
   */
  private async collectScopedItems(scope: GraphScope): Promise<number[]> {
    const search = new Zotero.Search();

    // itemType：默认 journalArticle；scope.itemTypes 非空时按其过滤
    const itemTypes =
      scope.itemTypes && scope.itemTypes.length > 0
        ? scope.itemTypes
        : ["journalArticle"];
    for (const it of itemTypes) {
      search.addCondition("itemType", "is", it);
    }

    // collections
    if (scope.collections && scope.collections.length > 0) {
      for (const colId of scope.collections) {
        search.addCondition("collectionID", "is", String(colId));
      }
    }

    // tags
    if (scope.tags && scope.tags.length > 0) {
      for (const tag of scope.tags) {
        search.addCondition("tag", "is", tag);
      }
    }

    // searchQuery（Zotero 全文检索）
    if (scope.searchQuery) {
      search.addCondition("quicksearch-fields", "contains", scope.searchQuery);
    }

    let allIds: number[];
    try {
      allIds = (await search.search()) as number[];
    } catch (e) {
      Zotero.debug("[Leadero] CitationGraphBuilder: " + e);
      return [];
    }

    // sinceDays：Zotero.Search 的 dateAdded isAfter 不稳定，
    // 改为取全量后用 item.dateAdded 显式过滤（同 buildRecentGraph 模式）
    if (scope.sinceDays != null && scope.sinceDays > 0) {
      const sinceMs = Date.now() - scope.sinceDays * 86_400_000;
      const items = (await Zotero.Items.getAsync(allIds)) as any[];
      const arr = Array.isArray(items) ? items : items ? [items] : [];
      allIds = arr
        .filter((it) => {
          if (!it || !it.dateAdded) return false;
          const d = (Zotero as any).Date.sqlToDate(it.dateAdded, true);
          return d ? d.getTime() >= sinceMs : false;
        })
        .sort((a, b) => {
          // 按 dateAdded 降序（最新的在前）
          const da = (Zotero as any).Date.sqlToDate(a.dateAdded, true)?.getTime() ?? 0;
          const db = (Zotero as any).Date.sqlToDate(b.dateAdded, true)?.getTime() ?? 0;
          return db - da;
        })
        .map((it) => it.id);
    }

    // domains：Leadero domain_id 过滤。
    // 纯 Zotero.Search 无法表达此条件，需查 leadero DB 取 itemId ↔ domain 映射。
    // 当 domains 非空时，过滤出属于指定 domain 的论文。
    if (scope.domains && scope.domains.length > 0) {
      allIds = await this.filterByDomains(allIds, scope.domains);
    }

    return allIds;
  }

  /**
   * 按 Leadero domain_id 过滤 itemId 列表。
   * 查 leadero_paper_domains（或等价表）取 domain_id → itemId 映射。
   * 若表不存在或查询失败，返回原列表（降级，不阻断）。
   */
  private async filterByDomains(
    itemIds: number[],
    domainIds: string[],
  ): Promise<number[]> {
    if (itemIds.length === 0 || domainIds.length === 0) return itemIds;
    const idSet = new Set(itemIds);
    try {
      const placeholders = domainIds.map(() => "?").join(",");
      const rows = (await Zotero.DB.queryAsync(
        `SELECT DISTINCT item_id FROM leadero_paper_domains
         WHERE domain_id IN (${placeholders})`,
        domainIds,
      )) as Array<{ item_id: number }> | undefined;
      if (!rows || rows.length === 0) return [];
      return rows
        .map((r) => r.item_id)
        .filter((id) => idSet.has(id));
    } catch (e) {
      Zotero.debug("[Leadero] CitationGraphBuilder: " + e);
      // 表不存在或查询失败：降级返回原列表（不阻断构图）
      return itemIds;
    }
  }

  /**
   * Compute co-citation similarity: two papers A and B are similar
   * if they are cited by the same papers.
   *
   * Uses pre-cached citedBy data from BFS to avoid redundant queries.
   *
   * 性能策略：
   * - nodeIds ≤ CO_CITATION_FULL_PAIR_THRESHOLD（200）：全量 O(N²) 精确计算
   * - nodeIds > 200：分块近似（块内全量 + 块间不计算），降低 O(N²) 常数因子
   * - similarityThreshold：低于此值的 similar 边丢弃，减少边数
   */
  private addCoCitationEdges(
    nodeMap: Map<number, PaperNode>,
    nodeIds: number[],
    edgeMap: Map<string, PaperEdge>,
    citedByCache: Map<number, Set<number>>,
    similarityThreshold: number = DEFAULT_SIMILARITY_THRESHOLD,
    edgeTypes: string[] | null = null,
  ): void {
    // 边类型白名单不含 similar 时跳过
    if (edgeTypes && !edgeTypes.includes("similar")) return;

    if (nodeIds.length <= CO_CITATION_FULL_PAIR_THRESHOLD) {
      // 全量 O(N²) 精确计算
      this.computeCoCitationBlock(
        nodeIds,
        0,
        nodeIds.length,
        citedByCache,
        edgeMap,
        similarityThreshold,
      );
    } else {
      // 分块近似：每块内全量计算，跨块跳过
      for (let start = 0; start < nodeIds.length; start += CO_CITATION_BLOCK_SIZE) {
        const end = Math.min(start + CO_CITATION_BLOCK_SIZE, nodeIds.length);
        this.computeCoCitationBlock(
          nodeIds,
          start,
          end,
          citedByCache,
          edgeMap,
          similarityThreshold,
        );
      }
    }
  }

  /**
   * 计算 nodeIds[start..end) 范围内的两两共被引相似度。
   * 全量模式下 start=0, end=nodeIds.length。
   */
  private computeCoCitationBlock(
    nodeIds: number[],
    start: number,
    end: number,
    citedByCache: Map<number, Set<number>>,
    edgeMap: Map<string, PaperEdge>,
    threshold: number,
  ): void {
    for (let i = start; i < end; i++) {
      for (let j = i + 1; j < end; j++) {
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

        if (similarity > threshold) {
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
    edgeTypes?: string[] | null,
  ): void {
    // 边类型白名单：非空且不含当前 type 时跳过
    if (edgeTypes && !edgeTypes.includes(type)) return;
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
