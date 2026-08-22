/**
 * graphPaneConfig — GraphPane 静态配置：视图元信息、图例映射、原始 payload 类型。
 *
 * 从 GraphPane.tsx 拆出（2026-08-22 组件复杂度整理批），内容逐字保留。
 *
 * @module react/components/Hub/graph/graphPaneConfig
 */

import type {
  GraphLayer,
  UnifiedGraphData,
} from "./unifiedGraphTypes";

// ── Layer config ───────────────────────────────────────────────────

export interface LayerConfig {
  key: GraphLayer;
  /** i10n key for the chip label */
  labelKey: string;
  /** CSS color variable for the chip dot — matches nodeRender palette */
  dotVar: string;
  /** Tooltip key explaining what the layer shows (native title attr on the chip). */
  titleKey: string;
}

/**
 * 四视图元信息。dotVar 取 nodeRender 中各 layer 的代表色 token：
 * - concept → --type-theory（concept 节点最鲜明的知识类型色）
 * - paper   → --graph-node-default（P2 paper 统一色）
 * - cross   → --discovery-researcher（cross 最常见实体色）
 * - relationship → --graph-node-default（relationship 默认节点色）
 */
export const VIEW_MODES: LayerConfig[] = [
  {
    key: "concept",
    labelKey: "hub-graph-layer-concept",
    dotVar: "var(--type-theory)",
    titleKey: "ux3-misc-hub-graph-layer-concept-tip",
  },
  {
    key: "paper",
    labelKey: "hub-graph-layer-paper",
    dotVar: "var(--graph-node-default)",
    titleKey: "ux3-misc-hub-graph-layer-paper-tip",
  },
  {
    key: "cross",
    labelKey: "hub-graph-layer-cross",
    dotVar: "var(--discovery-researcher)",
    titleKey: "ux3-misc-hub-graph-layer-cross-tip",
  },
  {
    key: "relationship",
    labelKey: "hub-graph-layer-relationship",
    dotVar: "var(--discovery-researcher)",
    titleKey: "ux3-misc-hub-graph-layer-relationship-tip",
  },
  {
    key: "bibliometric",
    labelKey: "hub-graph-layer-bibliometric",
    dotVar: "var(--type-tool)",
    titleKey: "ux3-misc-hub-graph-layer-bibliometric-tip",
  },
];

// ── Graph legend ───────────────────────────────────────────────────
//
// 图例：把各激活图层的边类型 → 颜色映射展示给用户。颜色取自 nodeRender 的
// getEdgeColorVar（与画布渲染完全一致），虚线由 isEdgeDashed 决定。label 不
// 引入 per-type locale（与 GraphFilterDialog 的 prettifyEdgeType 策略一致：
// related_to → "Related To"），保持单点维护。

export interface LegendEntry {
  type: string;
  layer: GraphLayer;
  directed?: boolean;
}

export const LEGEND: Record<GraphLayer, LegendEntry[]> = {
  concept: [
    { type: "extends", layer: "concept" },
    { type: "uses", layer: "concept" },
    { type: "contradicts", layer: "concept" },
    { type: "prerequisite", layer: "concept" },
    { type: "alternative_to", layer: "concept" },
    { type: "related_to", layer: "concept" },
  ],
  paper: [
    { type: "cites", layer: "paper", directed: true },
    { type: "cited-by", layer: "paper", directed: true },
    { type: "similar", layer: "paper" },
  ],
  cross: [
    { type: "works_at", layer: "cross" },
    { type: "collaborates_with", layer: "cross" },
    { type: "affiliated_with", layer: "cross" },
    { type: "publishes_in", layer: "cross" },
    { type: "presented_at", layer: "cross" },
    { type: "funded_by", layer: "cross" },
    { type: "uses_technology", layer: "cross" },
    { type: "developed_by", layer: "cross" },
    { type: "competes_with", layer: "cross" },
  ],
  relationship: [
    { type: "relation", layer: "relationship" },
    { type: "authored-by", layer: "relationship" },
    { type: "has-tag", layer: "relationship" },
    { type: "published-in", layer: "relationship" },
    { type: "published-by", layer: "relationship" },
  ],
  bibliometric: [
    { type: "co-occurs", layer: "bibliometric" },
    { type: "co-authors", layer: "bibliometric" },
    { type: "cites", layer: "bibliometric", directed: true },
    { type: "cited-by", layer: "bibliometric", directed: true },
    { type: "similar", layer: "bibliometric" },
  ],
};

// ── Raw payload types（与 adapters 输入对齐） ──────────────────────

export interface BrainNetworkGraph {
  nodes: Array<{
    id: number;
    label: string;
    level?: string;
    knowledgeType?: string | null;
    domain?: string | null;
    confidence?: number;
  }>;
  edges: Array<{
    source: number;
    target: number;
    type: string;
    strength?: number;
  }>;
}

export interface PaperGraph {
  nodes: Array<{
    id: number;
    title: string;
    year?: number;
    citationCount?: number;
    doi?: string;
  }>;
  edges: Array<{
    source: number;
    target: number;
    type: string;
    strength?: number;
  }>;
}

export interface EntityGraph {
  nodes: Array<{
    id: string;
    name: string;
    type?: string;
    confidence?: number;
  }>;
  edges: Array<{
    source: string;
    target: string;
    relation_type?: string;
    type?: string;
    strength?: number;
  }>;
}

export interface RelationshipGraphPayload {
  totalNodes: number;
  totalEdges: number;
  nodes: Array<{ id: string; title: string; type?: string }>;
  edges: Array<{
    source: string;
    target: string;
    type: string;
    weight?: number;
  }>;
}

export const EMPTY_DATA: UnifiedGraphData = { nodes: [], edges: [] };
