/**
 * UnifiedGraphCanvas — 统一图谱画布。
 *
 * 复用 useForceGraphInteraction（pan/zoom/drag/hover/tooltip 都由 hook 提供），
 * 按 GraphLayer 选节点形状/颜色/大小（concept=circle / paper=rect / cross=diamond）。
 * 渲染策略委托 nodeRender 模块；数据模型用 UnifiedGraphData（Task 1）。
 *
 * 与 ForceGraph 的差异：泛型 id 为 string、3 种节点形状、按 layer 着色/取大小；
 * 其余（simulation 初始化、交互绑定、tooltip、缩放按钮）跟随 ForceGraph 范式。
 *
 * @module react/components/Hub/graph/UnifiedGraphCanvas
 */

import React, { useEffect, useRef, useState } from "react";
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
} from "d3-force";
import type {
  Simulation,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from "d3-force";
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from "../../graphConstants";
import { useForceGraphInteraction } from "../../../hooks/useForceGraphInteraction";
import { getString } from "../../../utils/locale";
import { formatCount } from "../../../utils/format";
import type {
  UnifiedGraphData,
  UnifiedGraphNode,
  UnifiedGraphEdge,
} from "./unifiedGraphTypes";
import {
  getNodeShape,
  getNodeColorVar,
  getNodeRadius,
  getNodeCollideRadius,
  getEdgeColorVar,
  isEdgeDashed,
  getEdgeStrokeWidth,
} from "./nodeRender";
import Button from "@/components/ui/button";

// ── Types ──────────────────────────────────────────────────────────

/** 节点 simulation 节点：携带原始 UnifiedGraphNode 数据 */
interface UnifiedSimNode extends SimulationNodeDatum {
  id: string;
  data: UnifiedGraphNode;
}

/** 边 simulation 节点：source/target 由 SimulationLinkDatum 提供（存 string id） */
interface UnifiedSimEdge extends SimulationLinkDatum<UnifiedSimNode> {
  data: UnifiedGraphEdge;
}

// ── Visual Config ──────────────────────────────────────────────────

const LINK_DIST = 130;
const CHARGE = -280;
/** hover ring 相对节点半径的额外间距 */
const HOVER_RING_GAP = 5;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 3;

/** paper 矩形高度系数（宽=2r，高=1.4r） */
const RECT_HEIGHT_FACTOR = 1.4;

// ── SVG Visual Constants ──────────────────────────────
const HOVER_RING_STROKE_WIDTH = 2;
const HOVER_RING_STROKE_OPACITY = 0.35;
const NODE_HOVER_STROKE_WIDTH = 2.5;
/** 选中节点持久描边宽度（略粗于 hover，区分两种状态） */
const NODE_SELECTED_STROKE_WIDTH = 2.5;
const EDGE_OPACITY_FILTER_DIM = 0.08;
const EDGE_OPACITY_HOVER_DIM = 0.15;
const EDGE_OPACITY_NORMAL = 0.8;
const NODE_FILL_FILTER_DIM = 0.08;
const NODE_FILL_HOVER_DIM = 0.25;

/** 共享空 Set：dimmed* props 缺省时复用，has() 恒为 false（无过滤），零分配 */
const EMPTY_STR_SET: Set<string> = new Set();
const EMPTY_NUM_SET: Set<number> = new Set();

// ── Helpers ────────────────────────────────────────────────────────

/** Tooltip 副信息：按 layer 选有代表性的属性展示 */
function tooltipSubtitle(node: UnifiedGraphNode): string {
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

// ── Component ──────────────────────────────────────────────────────

interface Props {
  data: UnifiedGraphData;
  /** 当前选中节点 id（持久显示其文字标签）；不传 = 无选中 */
  selectedId?: string | null;
  /** 节点点击回调（drag-vs-click 由 useForceGraphInteraction 消歧，250ms 延迟）。 */
  onNodeClick?: (node: UnifiedGraphNode) => void;
  /** 被过滤的节点 id（降低不透明度，不从布局移除）；不传 = 无过滤 */
  dimmedNodeIds?: Set<string>;
  /** 被过滤的边索引（与 data.edges 同序）；不传 = 无过滤 */
  dimmedEdgeIndices?: Set<number>;
}

export default function UnifiedGraphCanvas({
  data,
  selectedId,
  onNodeClick,
  dimmedNodeIds,
  dimmedEdgeIndices,
}: Props): React.ReactElement {
  const { nodes, edges } = data;
  // 缺省复用空 Set，has() 恒为 false（无过滤）
  const nodeDimIds = dimmedNodeIds ?? EMPTY_STR_SET;
  const edgeDimIdx = dimmedEdgeIndices ?? EMPTY_NUM_SET;

  const simRef = useRef<Simulation<UnifiedSimNode, UnifiedSimEdge> | null>(
    null,
  );
  const nodesRef = useRef<UnifiedSimNode[]>([]);
  const linksRef = useRef<UnifiedSimEdge[]>([]);

  // tick drives re-render; bumped by the interaction hook on simulation/drag.
  const [tick, setTick] = useState(0);

  const {
    containerRef,
    svgRef,
    sizeRef,
    transform,
    setTransform,
    size,
    hovered,
    setHovered,
    dragging,
    handleBgDown,
    handleNodeDown,
    handleMouseMove,
    handleMouseUp,
    handleNodeClick,
    zoomBy,
    scheduleRender,
    neighborIds,
    hoveredNode,
    tooltipPos,
  } = useForceGraphInteraction<UnifiedSimNode, UnifiedSimEdge, string>({
    simRef,
    nodesRef,
    linksRef,
    minZoom: MIN_ZOOM,
    maxZoom: MAX_ZOOM,
    onSimulationTick: () => setTick((t) => t + 1),
    onDragTick: () => setTick((t) => t + 1),
    // 仅当上层提供回调时启用点击（hook 内部 drag-vs-click 消歧 + 250ms 延迟）。
    // 把 id 映射回 UnifiedGraphNode，让上层直接拿节点数据。
    onNodeClick: onNodeClick
      ? (id) => {
          const sn = nodesRef.current.find((n) => n.id === id);
          if (sn) onNodeClick(sn.data);
        }
      : undefined,
  });

  // ── Simulation ──
  useEffect(() => {
    simRef.current?.stop();

    const sn: UnifiedSimNode[] = nodes.map((n) => ({ id: n.id, data: n }));
    const sl: UnifiedSimEdge[] = edges.map((e) => ({
      source: e.source,
      target: e.target,
      data: e,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    // collide radius：每节点独立半径 + padding，避免大小不一的节点碰撞
    const sim = forceSimulation<UnifiedSimNode>(sn)
      .force(
        "link",
        forceLink<UnifiedSimNode, UnifiedSimEdge>(sl)
          .id((d) => d.id)
          .distance(LINK_DIST),
      )
      .force("charge", forceManyBody().strength(CHARGE))
      .force(
        "center",
        forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2),
      )
      .force(
        "collide",
        forceCollide<UnifiedSimNode>().radius((d) =>
          getNodeCollideRadius(d.data),
        ),
      )
      .alphaDecay(0.02)
      .on("tick", scheduleRender);

    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => {
      sim.stop();
    };
    // deps: nodes/edges — force simulation restart triggers on topology change
  }, [nodes, edges, sizeRef, setTransform, scheduleRender]);

  // ── Render ──
  void tick; // tick drives re-render; value unused
  const sn = nodesRef.current;
  const sl = linksRef.current;
  const { x: tx, y: ty, k } = transform;

  return (
    <div
      ref={containerRef}
      className="hub-graph-canvas"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <div className="hub-graph-zoom">
        <Button
          variant="ghost"
          size="icon"
          aria-label={getString("hub-graph-zoom-in")}
          tooltip={getString("hub-graph-zoom-in")}
          disabled={transform.k >= MAX_ZOOM - 0.01}
          onClick={() => zoomBy(1.2)}
        >
          +
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={getString("hub-graph-zoom-out")}
          tooltip={getString("hub-graph-zoom-out")}
          disabled={transform.k <= MIN_ZOOM + 0.01}
          onClick={() => zoomBy(1 / 1.2)}
        >
          {"−"}
        </Button>
        <Button
          variant="ghost"
          size="icon"
          aria-label={getString("hub-graph-zoom-reset")}
          tooltip={getString("hub-graph-zoom-reset")}
          disabled={
            Math.abs(transform.k - 1) < 0.01 &&
            transform.x === 0 &&
            transform.y === 0
          }
          onClick={() => setTransform({ x: 0, y: 0, k: 1 })}
        >
          1:1
        </Button>
      </div>

      <svg
        ref={svgRef}
        className="hub-graph-svg"
        width={size.w}
        height={size.h}
        onMouseDown={handleBgDown}
        role="img"
        aria-label={getString("hub-graph-layers")}
      >
        {/* 有向边箭头（paper cites/cited-by）：fill 用 var()，Gecko 解析（同 GlobeSpinner）。
            id 加 hub- 前缀，避免与 Brain pane 内 ForceGraph 的 arrow-* 同文档冲突。 */}
        <defs>
          <marker
            id="hub-arrow-cites"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent-blue)" />
          </marker>
          <marker
            id="hub-arrow-cited-by"
            viewBox="0 0 10 10"
            refX="10"
            refY="5"
            markerWidth="7"
            markerHeight="7"
            orient="auto"
          >
            <path d="M 0 1 L 10 5 L 0 9 z" fill="var(--accent-red)" />
          </marker>
        </defs>
        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {/* Edges — memoized GraphEdge sub-component.
              hover/filter 状态变化时，只有受影响的边重渲染。 */}
          {sl.map((link, i) => {
            const s = link.source as UnifiedSimNode;
            const t = link.target as UnifiedSimNode;
            const lit =
              hovered !== null && (s.id === hovered || t.id === hovered);
            const hoverDim = hovered !== null && !lit;
            const filterDim = edgeDimIdx.has(i);
            return (
              <GraphEdge
                key={`e${i}`}
                link={link}
                isLit={lit}
                isHoverDim={hoverDim}
                isFilterDim={filterDim}
              />
            );
          })}

          {/* Nodes — memoized GraphNode sub-component.
              Each node only re-renders when its x/y or interaction state
              changes; hover/filter flips no longer rebuild all N nodes. */}
          {sn.map((node) => {
            const isHov = hovered === node.id;
            const isSel = selectedId != null && selectedId === node.id;
            const showLabel = isHov || isSel || nodes.length <= 15;
            const isNb = neighborIds.has(node.id);
            const hoverDim = hovered !== null && !isHov && !isNb;
            const filterDim = nodeDimIds.has(node.id);
            return (
              <GraphNode
                key={`n${node.id}`}
                node={node}
                isHovered={isHov}
                isSelected={isSel}
                isNeighbor={isNb}
                isHoverDim={hoverDim}
                isFilterDim={filterDim}
                showLabel={showLabel}
                isDragging={dragging === node.id}
                lowDensity={nodes.length <= 15}
                onMouseDown={(e) => handleNodeDown(e, node.id)}
                onClick={(e) => handleNodeClick(e, node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                onFocus={() => setHovered(node.id)}
                onBlur={() => setHovered(null)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    if (onNodeClick) {
                      const sn = nodesRef.current.find((n) => n.id === node.id);
                      if (sn) onNodeClick(sn.data);
                    }
                  }
                }}
              />
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {hoveredNode && (
        <div
          className="hub-graph-tooltip"
          style={{
            left: Math.min(tooltipPos.x + TOOLTIP_OFFSET_X, size.w - 270),
            top: Math.min(
              Math.max(tooltipPos.y + TOOLTIP_OFFSET_Y, 4),
              size.h - 60,
            ),
          }}
        >
          <div className="hub-graph-tooltip-title">
            {hoveredNode.data.label}
          </div>
          <div className="hub-graph-tooltip-meta">
            {getString(`hub-graph-layer-${hoveredNode.data.layer}`)}
            {tooltipSubtitle(hoveredNode.data) && (
              <> &middot; {tooltipSubtitle(hoveredNode.data)}</>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

// ── GraphNode: memoized node sub-component ──────────────────────────
// Extracted from the inline map to enable React.memo. Without memo, every
// simulation tick (up to 60fps) rebuilds all N nodes' JSX even though most
// nodes' visual properties (shape/color/label) didn't change — only their
// x/y transform did. With memo + a custom comparator, a node only re-renders
// when its transform or interaction state actually changes.
//
// The comparator deliberately checks primitive props only (x, y, booleans),
// not object identity, so it short-circuits correctly under the parent's
// frequent re-renders.

interface GraphNodeProps {
  node: UnifiedSimNode;
  isHovered: boolean;
  isSelected: boolean;
  isNeighbor: boolean;
  isHoverDim: boolean;
  isFilterDim: boolean;
  showLabel: boolean;
  isDragging: boolean;
  lowDensity: boolean;
  onMouseDown: (e: React.MouseEvent<any>) => void;
  onClick: (e: React.MouseEvent<any>) => void;
  onMouseEnter: () => void;
  onMouseLeave: () => void;
  onFocus: () => void;
  onBlur: () => void;
  onKeyDown: (e: React.KeyboardEvent<any>) => void;
}

function nodeAreEqual(prev: GraphNodeProps, next: GraphNodeProps): boolean {
  // Re-render only when something visible changed. x/y change every tick
  // (unavoidable for position), but interaction flags change rarely — so
  // memo still saves the expensive shape/color/label recomputation when
  // only a hover state flips (1 node changes, N-1 skip).
  return (
    prev.node.x === next.node.x &&
    prev.node.y === next.node.y &&
    prev.isHovered === next.isHovered &&
    prev.isSelected === next.isSelected &&
    prev.isNeighbor === next.isNeighbor &&
    prev.isHoverDim === next.isHoverDim &&
    prev.isFilterDim === next.isFilterDim &&
    prev.showLabel === next.showLabel &&
    prev.isDragging === next.isDragging &&
    // node.data identity changes only when the whole dataset is replaced
    prev.node.data === next.node.data
  );
}

const GraphNode = React.memo(function GraphNode({
  node,
  isHovered,
  isSelected,
  isNeighbor: _isNeighbor,
  isHoverDim,
  isFilterDim,
  showLabel,
  isDragging,
  lowDensity: _lowDensity,
  onMouseDown,
  onClick,
  onMouseEnter,
  onMouseLeave,
  onFocus,
  onBlur,
  onKeyDown,
}: GraphNodeProps): React.ReactElement | null {
  if (node.x == null || node.y == null) return null;
  const r = getNodeRadius(node.data);
  const shape = getNodeShape(node.data.layer, node.data.nodeType);
  const color = getNodeColorVar(node.data);
  // 三档：filterDim(0.08) > hoverDim(0.25) > 正常(1)；过滤优先级最高。
  const fillOpacity = isFilterDim
    ? NODE_FILL_FILTER_DIM
    : isHoverDim
      ? NODE_FILL_HOVER_DIM
      : 1;
  const selStroke = isSelected
    ? {
        stroke: "var(--leadero-brand)" as const,
        strokeWidth: NODE_SELECTED_STROKE_WIDTH,
      }
    : isHovered
      ? {
          stroke: "var(--accent-blue)" as const,
          strokeWidth: NODE_HOVER_STROKE_WIDTH,
        }
      : undefined;

  return (
    <g
      key={`n${node.id}`}
      className="graph-node-enter"
      transform={`translate(${node.x},${node.y})`}
      tabIndex={0}
      role="button"
      aria-label={node.data.label}
      onMouseDown={onMouseDown}
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
      onFocus={onFocus}
      onBlur={onBlur}
      onKeyDown={onKeyDown}
      style={{ cursor: isDragging ? "grabbing" : "grab" }}
    >
      {isHovered && (
        <circle
          r={r + HOVER_RING_GAP}
          fill="none"
          style={{
            stroke: color,
            strokeWidth: HOVER_RING_STROKE_WIDTH,
            strokeOpacity: HOVER_RING_STROKE_OPACITY,
          }}
        />
      )}
      {shape === "circle" && (
        <circle
          r={r}
          fill={color}
          fillOpacity={fillOpacity}
          style={selStroke}
        />
      )}
      {shape === "rect" && (
        <rect
          x={-r}
          y={(-r * RECT_HEIGHT_FACTOR) / 2}
          width={r * 2}
          height={r * RECT_HEIGHT_FACTOR}
          rx={4}
          ry={4}
          fill={color}
          fillOpacity={fillOpacity}
          style={selStroke}
        />
      )}
      {shape === "diamond" && (
        <rect
          x={-r}
          y={-r}
          width={r * 2}
          height={r * 2}
          transform="rotate(45)"
          fill={color}
          fillOpacity={fillOpacity}
          style={selStroke}
        />
      )}
      {showLabel && (
        <text y={r + 12} textAnchor="middle" className="hub-graph-node-label">
          {node.data.label}
        </text>
      )}
    </g>
  );
}, nodeAreEqual);

// ── GraphEdge: memoized edge sub-component ─────────────────────────
// 提取自内联 map，启用 React.memo。simulation tick 时只有端点坐标变化的边
// 重渲染；hover/filter 状态变化时只有受影响的边重渲染。

interface GraphEdgeProps {
  link: UnifiedSimEdge;
  isLit: boolean;
  isHoverDim: boolean;
  isFilterDim: boolean;
}

function edgeAreEqual(prev: GraphEdgeProps, next: GraphEdgeProps): boolean {
  const ps = prev.link.source as UnifiedSimNode;
  const pt = prev.link.target as UnifiedSimNode;
  const ns = next.link.source as UnifiedSimNode;
  const nt = next.link.target as UnifiedSimNode;
  return (
    ps.x === ns.x &&
    ps.y === ns.y &&
    pt.x === nt.x &&
    pt.y === nt.y &&
    prev.isLit === next.isLit &&
    prev.isHoverDim === next.isHoverDim &&
    prev.isFilterDim === next.isFilterDim &&
    // data 引用变化只在拓扑替换时发生
    prev.link.data === next.link.data
  );
}

const GraphEdge = React.memo(function GraphEdge({
  link,
  isLit,
  isHoverDim,
  isFilterDim,
}: GraphEdgeProps): React.ReactElement | null {
  const s = link.source as UnifiedSimNode;
  const t = link.target as UnifiedSimNode;
  if (s.x == null || s.y == null || t.x == null || t.y == null) return null;

  const color = getEdgeColorVar(link.data);
  const dashed = isEdgeDashed(link.data);
  const edgeWidth = getEdgeStrokeWidth(link.data);
  const directed = link.data.directed === true;

  // directed 边端点缩短到节点边缘
  let x1 = s.x,
    y1 = s.y,
    x2 = t.x,
    y2 = t.y;
  if (directed) {
    const r1 = getNodeRadius(s.data);
    const r2 = getNodeRadius(t.data);
    const dx = t.x - s.x,
      dy = t.y - s.y;
    const dist = Math.hypot(dx, dy) || 1;
    x1 = s.x + (dx / dist) * r1;
    y1 = s.y + (dy / dist) * r1;
    x2 = t.x - (dx / dist) * r2;
    y2 = t.y - (dy / dist) * r2;
  }

  return (
    <line
      x1={x1}
      y1={y1}
      x2={x2}
      y2={y2}
      stroke={color}
      strokeWidth={isLit ? edgeWidth * 1.7 : edgeWidth}
      strokeDasharray={dashed ? "6,3" : undefined}
      strokeOpacity={
        isFilterDim
          ? EDGE_OPACITY_FILTER_DIM
          : isHoverDim
            ? EDGE_OPACITY_HOVER_DIM
            : EDGE_OPACITY_NORMAL
      }
      markerEnd={directed ? `url(#hub-arrow-${link.data.type})` : undefined}
    />
  );
}, edgeAreEqual);
