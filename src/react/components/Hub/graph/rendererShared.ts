/**
 * rendererShared — 双渲染器共享层（v1.53 审计批 D1）。
 *
 * GraphPane 维持双渲染器策略（合并为伪收益——重复的是参数与纯函数，不是渲染管线）：
 *  - UnifiedGraphCanvas（SVG）：≤300 节点。文字清晰、CSS 主题直染、a11y 可达。
 *  - CanvasGraphCanvas（Canvas 2D）：≥300 节点。批量绘制性能 + 空间索引 hit-test。
 *  - 切换由 useGraphData 滞回控制（>320 切 Canvas，<280 切 SVG，中间保持——
 *    避免阈值附近反复 mount/unmount 丢失 pan/zoom/选中态）。
 *
 * 本模块承载两边必须一致的部分：力导物理参数、透明度/缩放边界、
 * simulation 节点模型、tooltip 副信息。改这里即两边同步，杜绝漂移。
 */

import type {
  SimulationNodeDatum,
  SimulationLinkDatum,
} from "d3-force";
import { getString } from "../../../utils/locale";
import { formatCount } from "../../../utils/format";
import type { UnifiedGraphNode, UnifiedGraphEdge } from "./unifiedGraphTypes";

// ── 力导物理参数（两渲染器同值，改这里即同步） ─────────────────────

/** 连边目标距离 */
export const LINK_DIST = 130;
/** 斥力强度 */
export const CHARGE = -280;

// ── 缩放边界 ────────────────────────────────────────────────────────

export const MIN_ZOOM = 0.3;
export const MAX_ZOOM = 3;

/** paper 矩形高度系数（宽=2r，高=1.4r） */
export const RECT_HEIGHT_FACTOR = 1.4;

// ── 透明度常量（过滤/悬停/常态） ────────────────────────────────────

export const EDGE_OPACITY_FILTER_DIM = 0.08;
export const EDGE_OPACITY_HOVER_DIM = 0.15;
export const EDGE_OPACITY_NORMAL = 0.8;
export const NODE_FILL_FILTER_DIM = 0.08;
export const NODE_FILL_HOVER_DIM = 0.25;

// ── 共享空 Set：dimmed* props 缺省时复用，has() 恒 false，零分配 ────

export const EMPTY_STR_SET: Set<string> = new Set();
export const EMPTY_NUM_SET: Set<number> = new Set();

// ── Simulation 节点模型 ─────────────────────────────────────────────

/** 节点 simulation 节点：携带原始 UnifiedGraphNode 数据 */
export interface GraphSimNode extends SimulationNodeDatum {
  id: string;
  data: UnifiedGraphNode;
}

/** 边 simulation 节点：source/target 由 SimulationLinkDatum 提供（存 string id） */
export interface GraphSimEdge extends SimulationLinkDatum<GraphSimNode> {
  data: UnifiedGraphEdge;
}

// ── Tooltip 副信息：按 layer 选有代表性的属性展示 ──────────────────

export function tooltipSubtitle(node: UnifiedGraphNode): string {
  switch (node.layer) {
    case "concept": {
      const parts: string[] = [];
      if (node.knowledgeType) parts.push(node.knowledgeType);
      if (node.level) parts.push(`L${node.level}`);
      if (node.confidence != null)
        parts.push(`${Math.round(node.confidence * 100)}%`);
      return parts.join(" · ");
    }
    case "paper": {
      const parts: string[] = [];
      if (node.year) parts.push(String(node.year));
      if (node.citationCount != null)
        parts.push(
          `${getString("recommend-category-citations")} ${formatCount(node.citationCount)}`,
        );
      return parts.join(" · ");
    }
    case "cross": {
      const parts: string[] = [];
      if (node.entityType) parts.push(node.entityType);
      if (node.confidence != null)
        parts.push(`${Math.round(node.confidence * 100)}%`);
      return parts.join(" · ");
    }
    default:
      return "";
  }
}
