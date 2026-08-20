/**
 * 图谱过滤纯逻辑——包含两套模型：
 *
 * 1. GraphFilterState（Level 2：显示过滤）——把 filter 转成 dimmed 节点/边集合。
 *    设计：过滤不修改数据，只标记哪些节点/边应降低不透明度。被 dim 的节点/边
 *    仍保留在 D3 力模拟中，避免布局跳动；透明度由 UnifiedGraphCanvas 应用。
 *
 *    判定规则：
 *    - 节点：AND 组合所有启用条件；不满足任一启用条件 → dimmed。
 *      各条件按 layer 生效（knowledgeType/level 只作用于 concept，entityType 只作用于
 *      cross，yearRange 只作用于 paper），keyword 对所有层生效。
 *    - 边：edgeType 不在白名单 OR 任一端点被节点过滤 dim → dimmed。
 *      端点判定避免「两端几乎不可见而中间边仍亮」的断裂感。
 *
 * 2. GraphScope（Level 1：数据范围）——控制 fetchData 拉取什么数据。
 *    scope 变化触发网络请求（brain.getNetwork / citation.buildGraph / ...），
 *    与 filter 的纯客户端 dim 不同。scope 模型从 ScopeSelector.tsx 迁入此文件，
 *    与 GraphFilterState 同级管理。
 *
 * 字段值以 unifiedGraphTypes.ts 为准（小写代码值：method/theory/…、L1-L5、
 * researcher/journal/…），显示文案由 GraphFilterDialog 通过 locale 映射，不在此处处理。
 *
 * @module react/components/Hub/graph/graphFilter
 */

import type { GraphLayer, UnifiedGraphData, UnifiedGraphNode } from './unifiedGraphTypes';

/** 过滤状态：所有字段为空/null = 全部显示（不过滤） */
export interface GraphFilterState {
  /** concept 层 knowledgeType 白名单（值：method/theory/fact/metric/problem/tool） */
  knowledgeTypes: string[];
  /** concept 层 level 白名单（值：L1/L2/L3/L4/L5） */
  levels: string[];
  /** cross 层 entityType 白名单（值：researcher/journal/technology/… 共 15 种） */
  entityTypes: string[];
  /** paper 层年份范围 [min, max]，null = 不过滤 */
  yearRange: [number, number] | null;
  /** 关键词：匹配节点 label（大小写不敏感包含），空串 = 不过滤 */
  keyword: string;
  /** 边类型白名单（值随激活层而异，见 getActiveEdgeTypes） */
  edgeTypes: string[];
  /** concept/cross 层 domain 白名单（Leadero Domain Discovery 发现的领域标签） */
  domains: string[];
  /** 最低置信度 [0,1]，低于此值的节点 dimmed。null = 不过滤 */
  minConfidence: number | null;
  /** paper 层：true = 仅显示有 Zotero annotation 的；null = 不过滤 */
  hasAnnotations: boolean | null;
  /** paper 层：阅读状态白名单（值：unread / reading / read） */
  readStatus: string[];
  /** bibliometric 层：共现次数 / 合作篇数下限，仅作用于 tag/author 节点。null = 不过滤 */
  minCoOccurrence: number | null;
}

/** 默认过滤：全部字段空/null，即全部显示 */
export const DEFAULT_FILTER: GraphFilterState = {
  knowledgeTypes: [],
  levels: [],
  entityTypes: [],
  yearRange: null,
  keyword: '',
  edgeTypes: [],
  domains: [],
  minConfidence: null,
  hasAnnotations: null,
  readStatus: [],
  minCoOccurrence: null,
};

/** applyGraphFilter 结果：需降低不透明度的节点 id 与边索引 */
export interface GraphFilterResult {
  dimmedNodeIds: Set<string>;
  dimmedEdgeIndices: Set<number>;
}

/** 判断 filter 是否等价于默认（用于 Reset 按钮禁用态） */
export function isDefaultFilter(filter: GraphFilterState): boolean {
  return (
    filter.knowledgeTypes.length === 0 &&
    filter.levels.length === 0 &&
    filter.entityTypes.length === 0 &&
    filter.yearRange === null &&
    filter.keyword.trim() === '' &&
    filter.edgeTypes.length === 0 &&
    filter.domains.length === 0 &&
    filter.minConfidence === null &&
    filter.hasAnnotations === null &&
    filter.readStatus.length === 0 &&
    filter.minCoOccurrence === null
  );
}

/** 节点是否通过所有启用条件（AND 组合；空条件视为通过） */
function nodeMatches(node: UnifiedGraphNode, filter: GraphFilterState): boolean {
  if (node.layer === 'concept') {
    if (
      filter.knowledgeTypes.length > 0 &&
      !filter.knowledgeTypes.includes(node.knowledgeType ?? '')
    ) {
      return false;
    }
    if (filter.levels.length > 0 && !filter.levels.includes(node.level ?? '')) {
      return false;
    }
  }
  if (node.layer === 'cross' || node.layer === 'relationship') {
    if (
      filter.entityTypes.length > 0 &&
      !filter.entityTypes.includes(node.entityType ?? '')
    ) {
      return false;
    }
  }
  if (node.layer === 'paper' && filter.yearRange) {
    const [min, max] = filter.yearRange;
    if (typeof node.year !== 'number' || node.year < min || node.year > max) {
      return false;
    }
  }
  const kw = filter.keyword.trim().toLowerCase();
  if (kw && !node.label.toLowerCase().includes(kw)) {
    return false;
  }
  // domain（concept/cross 层）：Leadero Domain Discovery 发现的领域标签
  if (
    filter.domains.length > 0 &&
    node.domain &&
    !filter.domains.includes(node.domain)
  ) {
    return false;
  }
  // minConfidence（全层）：低于阈值的节点 dimmed
  if (
    filter.minConfidence != null &&
    (node.confidence ?? 0) < filter.minConfidence
  ) {
    return false;
  }
  // hasAnnotations（仅 paper 层）
  if (
    node.layer === 'paper' &&
    filter.hasAnnotations === true &&
    !node.hasAnnotations
  ) {
    return false;
  }
  // readStatus（仅 paper 层）
  if (
    node.layer === 'paper' &&
    filter.readStatus.length > 0 &&
    !filter.readStatus.includes(node.readStatus ?? '')
  ) {
    return false;
  }
  return true;
}

/**
 * 应用过滤：标记被 dim 的节点 id 与边索引。纯函数，不修改入参。
 */
export function applyGraphFilter(
  data: UnifiedGraphData,
  filter: GraphFilterState,
): GraphFilterResult {
  const dimmedNodeIds = new Set<string>();
  for (const node of data.nodes) {
    if (!nodeMatches(node, filter)) dimmedNodeIds.add(node.id);
  }

  const dimmedEdgeIndices = new Set<number>();
  const edgeTypeActive = filter.edgeTypes.length > 0;
  data.edges.forEach((edge, i) => {
    // 边 dim 来源 1：edgeType 不在白名单
    if (edgeTypeActive && !filter.edgeTypes.includes(edge.type)) {
      dimmedEdgeIndices.add(i);
      return;
    }
    // 边 dim 来源 2：minCoOccurrence（仅 bibliometric 层的 co-occurs / co-authors 边）
    //    过滤的是"边的原始权重"（两 tag 共现次数 / 两 author 合作篇数），
    //    而非节点的出现次数——与 slider 文案"最小共现次数"语义一致。
    if (
      filter.minCoOccurrence != null &&
      edge.layer === 'bibliometric' &&
      (edge.type === 'co-occurs' || edge.type === 'co-authors') &&
      (edge.rawWeight ?? 0) < filter.minCoOccurrence
    ) {
      dimmedEdgeIndices.add(i);
      return;
    }
    // 边 dim 来源 3：任一端点被节点过滤 dim
    if (dimmedNodeIds.has(edge.source) || dimmedNodeIds.has(edge.target)) {
      dimmedEdgeIndices.add(i);
    }
  });

  return { dimmedNodeIds, dimmedEdgeIndices };
}

/** 从 paper 层节点提取年份范围，供 slider 使用；无 paper 节点或都无 year 时返回 null */
export function getYearRange(data: UnifiedGraphData): [number, number] | null {
  let min = Infinity;
  let max = -Infinity;
  let found = false;
  for (const node of data.nodes) {
    if (node.layer === 'paper' && typeof node.year === 'number') {
      found = true;
      if (node.year < min) min = node.year;
      if (node.year > max) max = node.year;
    }
  }
  return found ? [min, max] : null;
}

/**
 * 收集激活层中实际出现的边类型（去重，保持出现顺序），供 Edge Type chip 显示。
 * 按层过滤：只返回 activeLayers 内的边类型，避免多层 type 混进同一组 chip。
 * cross/relationship 层按预定义顺序排序，保证图例/过滤 chip 顺序稳定。
 */
const CROSS_EDGE_TYPE_ORDER = [
  'works_at', 'collaborates_with', 'affiliated_with',
  'publishes_in', 'presented_at', 'funded_by',
  'uses_technology', 'developed_by', 'competes_with',
];

const RELATIONSHIP_EDGE_TYPE_ORDER = [
  'relation', 'authored-by', 'has-tag', 'published-in', 'published-by',
];

export function getActiveEdgeTypes(
  data: UnifiedGraphData,
  activeLayers: Set<GraphLayer>,
): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const edge of data.edges) {
    if (!activeLayers.has(edge.layer)) continue;
    if (!seen.has(edge.type)) {
      seen.add(edge.type);
      result.push(edge.type);
    }
  }
  // cross/relationship 层按预定义顺序排序，其余层保持数据出现顺序
  if (activeLayers.has('cross')) {
    const crossTypes = result.filter(t => !CROSS_EDGE_TYPE_ORDER.includes(t));
    const ordered = CROSS_EDGE_TYPE_ORDER.filter(t => result.includes(t));
    // 把未在排序表中的 cross 类型放在最后（保持原顺序）
    const remaining = crossTypes.filter(t => !ordered.includes(t));
    return [...ordered, ...remaining];
  }
  if (activeLayers.has('relationship')) {
    const relTypes = result.filter(t => !RELATIONSHIP_EDGE_TYPE_ORDER.includes(t));
    const ordered = RELATIONSHIP_EDGE_TYPE_ORDER.filter(t => result.includes(t));
    const remaining = relTypes.filter(t => !ordered.includes(t));
    return [...ordered, ...remaining];
  }
  return result;
}

// ── 数据范围（Level 1：fetch 时过滤，触发网络请求）──────────────────

/**
 * 图谱数据范围——控制 fetchData 拉取哪些节点/边。
 *
 * 与 GraphFilterState（客户端 dim）的区别：scope 变化触发 hubRequest 重新拉取，
 * 后端按 scope 参数过滤后返回数据；filter 则在已拉取数据上纯前端 dim。
 * scope 字段在 GraphFilterDialog 的「数据范围」分区编辑，即时生效（无草稿态）。
 */
export interface GraphScope {
  /** 时间窗口天数；null = 全部 */
  sinceDays: number | null;
  /** 集合 ID 白名单（Zotero collection IDs） */
  collections: number[];
  /** 文献类型白名单（journalArticle / conferencePaper / preprint / thesis） */
  itemTypes: string[];
  /** 标签白名单（Zotero tag names） */
  tags: string[];
  /** Leadero 领域白名单 */
  domains: string[];
  /** Zotero 高级检索式（兜底，其他条件不可表达时用） */
  searchQuery: string;
  /** 节点数上限（50-2048） */
  maxNodes: number;
  /** relationship 视图专用：种子条目 ID 列表 */
  seedItemIds: number[];
  /** relationship 视图专用：BFS 展开深度 */
  depth: number;
  /** relationship 视图专用：展开的关系类型白名单 */
  relationTypes: string[];
}

/** 默认数据范围：30 天、150 节点、无集合/类型/标签过滤 */
export const DEFAULT_SCOPE: GraphScope = {
  sinceDays: 30,
  collections: [],
  itemTypes: [],
  tags: [],
  domains: [],
  searchQuery: '',
  maxNodes: 150,
  seedItemIds: [],
  depth: 1,
  relationTypes: [
    "relation",
    "authored-by",
    "has-tag",
    "published-in",
    "published-by",
  ],
};

/** 判断 scope 是否等价于默认（用于漏斗按钮高亮 + Reset 按钮禁用态） */
export function isDefaultScope(scope: GraphScope): boolean {
  return (
    scope.sinceDays === DEFAULT_SCOPE.sinceDays &&
    scope.collections.length === 0 &&
    scope.itemTypes.length === 0 &&
    scope.tags.length === 0 &&
    scope.domains.length === 0 &&
    scope.maxNodes === DEFAULT_SCOPE.maxNodes &&
    scope.seedItemIds.length === 0 &&
    scope.depth === DEFAULT_SCOPE.depth &&
    scope.relationTypes.length === 0
  );
}
