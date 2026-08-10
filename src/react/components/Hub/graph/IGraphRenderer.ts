/**
 * IGraphRenderer — 图谱渲染层的共享 Props 接口。
 *
 * SVG 渲染器（UnifiedGraphCanvas）和 Canvas 渲染器（CanvasGraphCanvas）
 * 都接受相同的 Props，GraphPane 根据节点数阈值（300）自动选择。
 *
 * 设计理由：
 * - 保持 React 组件模式（而非命令式类），与现有架构一致
 * - 两种渲染器共享 simulation + interaction hook，只换渲染层
 * - Canvas 适合 >300 节点（2048 上限），SVG 适合 ≤300 节点（交互更丰富）
 *
 * @module react/components/Hub/graph/IGraphRenderer
 */

import type { UnifiedGraphData, UnifiedGraphNode } from './unifiedGraphTypes';

/**
 * GraphCanvas 的共享 Props——SVG 和 Canvas 渲染器都接受此接口。
 */
export interface GraphCanvasProps {
  /** 合并后的统一图谱数据（nodes + edges） */
  data: UnifiedGraphData;
  /** 当前选中节点 id（持久显示其文字标签）；不传 = 无选中 */
  selectedId?: string | null;
  /** 节点点击回调（drag-vs-click 由 interaction hook 消歧，250ms 延迟） */
  onNodeClick?: (node: UnifiedGraphNode) => void;
  /** 被过滤的节点 id（降低不透明度，不从布局移除）；不传 = 无过滤 */
  dimmedNodeIds?: Set<string>;
  /** 被过滤的边索引（与 data.edges 同序）；不传 = 无过滤 */
  dimmedEdgeIndices?: Set<number>;
}

/**
 * 节点数阈值：超过此值时 GraphPane 自动切换到 Canvas 渲染器。
 *
 * 选择 300 的理由：
 * - SVG + React.memo 在 ≤300 节点时维持 ≥55fps
 * - DOM 元素数（节点+边+标签）≈ nodes * 3，300 → ~900 DOM 节点，仍在浏览器舒适区
 * - 超过 300 后 SVG reconciliation 开始成为瓶颈，Canvas 的优势显现
 */
export const CANVAS_SWITCH_THRESHOLD = 300;

/**
 * 渲染器推荐的最大节点数。
 * SVG: 300（受 DOM reconciliation 限制）
 * Canvas: 2048（与后端 MAX_NODES_LIMIT 一致）
 */
export const SVG_RENDERER_MAX_NODES = 300;
export const CANVAS_RENDERER_MAX_NODES = 2048;
