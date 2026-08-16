/**
 * 统一图谱数据模型——把 Brain/PaperGraph/CrossDomain 3 套节点/边统一为带 layer 标识的模型。
 * layer 用于图层 toggle 过滤 + 渲染策略选择。
 */

/** 图层类型：concept=Brain 知识图谱，paper=PaperGraph 引用图谱，cross=CrossDomain/Discovery 实体图谱，relationship=文献关系图(item/author/tag/journal/publisher) */
export type GraphLayer = 'concept' | 'paper' | 'cross' | 'relationship';

/** 统一节点（id 统一 string，number id 转换为 string） */
export interface UnifiedGraphNode {
  id: string;
  layer: GraphLayer;
  label: string;
  confidence: number;
  // concept (Brain) 特有
  level?: string;
  knowledgeType?: string;
  domain?: string;
  // paper (PaperGraph) 特有
  year?: number;
  citationCount?: number;
  doi?: string;
  /** Zotero itemType（paper 层；journalArticle / conferencePaper / preprint / thesis…） */
  itemType?: string;
  /** Zotero 标签数组（paper 层） */
  tags?: string[];
  /** 阅读状态：unread / reading / read（paper 层） */
  readStatus?: string;
  /** 是否有 Zotero annotation（paper 层） */
  hasAnnotations?: boolean;
  /** Zotero collection IDs（paper 层） */
  collections?: number[];
  // cross (DomainMap) 特有
  entityType?: string;
}

/** 统一边 */
export interface UnifiedGraphEdge {
  source: string;
  target: string;
  layer: GraphLayer;
  type: string;
  strength: number;
  directed?: boolean;
}

export interface UnifiedGraphData {
  nodes: UnifiedGraphNode[];
  edges: UnifiedGraphEdge[];
}
