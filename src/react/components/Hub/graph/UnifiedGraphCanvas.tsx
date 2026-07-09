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

import React, { useEffect, useRef, useState } from 'react';
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
} from 'd3-force';
import type {
  Simulation,
  SimulationNodeDatum,
  SimulationLinkDatum,
} from 'd3-force';
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from '../../graphConstants';
import { useForceGraphInteraction } from '../../../hooks/useForceGraphInteraction';
import { getString } from '../../../utils/locale';
import type { FluentMessageId } from '../../../../../typings/i10n';
import type {
  UnifiedGraphData,
  UnifiedGraphNode,
  UnifiedGraphEdge,
} from './unifiedGraphTypes';
import {
  getNodeShape,
  getNodeColorVar,
  getNodeRadius,
  getEdgeColorVar,
  isEdgeDashed,
} from './nodeRender';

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
/** 节点 collide 半径 padding（取各 layer 最大半径 + 此值作为 collide radius） */
const COLLIDE_PADDING = 8;
/** hover ring 相对节点半径的额外间距 */
const HOVER_RING_GAP = 5;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 3;

/** paper 矩形高度系数（宽=2r，高=1.4r） */
const RECT_HEIGHT_FACTOR = 1.4;

// ── Helpers ────────────────────────────────────────────────────────

/** Tooltip 副信息：按 layer 选一个有代表性的属性展示 */
function tooltipSubtitle(node: UnifiedGraphNode): string {
  switch (node.layer) {
    case 'concept':
      return node.knowledgeType ?? node.level ?? node.domain ?? '';
    case 'paper':
      return node.year != null ? String(node.year) : '';
    case 'cross':
      return node.entityType ?? '';
  }
}

// ── Component ──────────────────────────────────────────────────────

interface Props {
  data: UnifiedGraphData;
  /** 节点点击回调（drag-vs-click 由 useForceGraphInteraction 消歧，250ms 延迟）。 */
  onNodeClick?: (node: UnifiedGraphNode) => void;
}

export default function UnifiedGraphCanvas({ data, onNodeClick }: Props): React.ReactElement {
  const { nodes, edges } = data;

  const simRef = useRef<Simulation<UnifiedSimNode, UnifiedSimEdge> | null>(null);
  const nodesRef = useRef<UnifiedSimNode[]>([]);
  const linksRef = useRef<UnifiedSimEdge[]>([]);

  // tick drives re-render; bumped by the interaction hook on simulation/drag.
  const [tick, setTick] = useState(0);

  const {
    containerRef, svgRef, sizeRef,
    transform, setTransform, size,
    hovered, setHovered, dragging,
    handleBgDown, handleNodeDown, handleMouseMove, handleMouseUp,
    handleNodeClick,
    zoomBy, scheduleRender,
    neighborIds, hoveredNode, tooltipPos,
  } = useForceGraphInteraction<UnifiedSimNode, UnifiedSimEdge, string>({
    simRef, nodesRef, linksRef,
    minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM,
    onSimulationTick: () => setTick(t => t + 1),
    onDragTick: () => setTick(t => t + 1),
    // 仅当上层提供回调时启用点击（hook 内部 drag-vs-click 消歧 + 250ms 延迟）。
    // 把 id 映射回 UnifiedGraphNode，让上层直接拿节点数据。
    onNodeClick: onNodeClick ? (id) => {
      const sn = nodesRef.current.find(n => n.id === id);
      if (sn) onNodeClick(sn.data);
    } : undefined,
  });

  // ── Simulation ──
  useEffect(() => {
    simRef.current?.stop();

    const sn: UnifiedSimNode[] = nodes.map(n => ({ id: n.id, data: n }));
    const sl: UnifiedSimEdge[] = edges.map(e => ({
      source: e.source,
      target: e.target,
      data: e,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    // collide radius：取所有节点最大半径 + padding，避免形状碰撞重叠
    const maxR = sn.reduce((m, n) => Math.max(m, getNodeRadius(n.data)), 0);

    const sim = forceSimulation<UnifiedSimNode>(sn)
      .force('link', forceLink<UnifiedSimNode, UnifiedSimEdge>(sl).id(d => d.id).distance(LINK_DIST))
      .force('charge', forceManyBody().strength(CHARGE))
      .force('center', forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2))
      .force('collide', forceCollide<UnifiedSimNode>().radius(maxR + COLLIDE_PADDING))
      .alphaDecay(0.02)
      .on('tick', scheduleRender);

    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => { sim.stop(); };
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
        <button className="hub-graph-zoom-btn" aria-label={getString('hub-graph-zoom-in')} onClick={() => zoomBy(1.2)}>+</button>
        <button className="hub-graph-zoom-btn" aria-label={getString('hub-graph-zoom-out')} onClick={() => zoomBy(1 / 1.2)}>{'−'}</button>
        <button className="hub-graph-zoom-btn" aria-label={getString('hub-graph-zoom-reset')} onClick={() => setTransform({ x: 0, y: 0, k: 1 })}>1:1</button>
      </div>

      <svg
        ref={svgRef}
        className="hub-graph-svg"
        width={size.w}
        height={size.h}
        onMouseDown={handleBgDown}
      >
        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {/* Edges */}
          {sl.map((link, i) => {
            const s = link.source as UnifiedSimNode;
            const t = link.target as UnifiedSimNode;
            if (s.x == null || t.x == null) return null;
            const color = getEdgeColorVar(link.data);
            const dashed = isEdgeDashed(link.data);
            const lit = hovered !== null && (s.id === hovered || t.id === hovered);
            const dim = hovered !== null && !lit;
            return (
              <line key={`e${i}`}
                x1={s.x} y1={s.y} x2={t.x} y2={t.y}
                stroke={color}
                strokeWidth={lit ? 2.5 : 1.5}
                strokeDasharray={dashed ? '6,3' : undefined}
                strokeOpacity={dim ? 0.15 : 0.8}
              />
            );
          })}

          {/* Nodes */}
          {sn.map(node => {
            if (node.x == null || node.y == null) return null;
            const r = getNodeRadius(node.data);
            const shape = getNodeShape(node.data.layer);
            const color = getNodeColorVar(node.data);
            const isHov = hovered === node.id;
            const isNb = neighborIds.has(node.id);
            const dim = hovered !== null && !isHov && !isNb;
            const fillOpacity = dim ? 0.25 : 1;
            return (
              <g key={`n${node.id}`} transform={`translate(${node.x},${node.y})`}
                onMouseDown={e => handleNodeDown(e, node.id)}
                onClick={e => handleNodeClick(e, node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: dragging === node.id ? 'grabbing' : 'grab' }}
              >
                {/* Hover ring */}
                {isHov && (
                  <circle r={r + HOVER_RING_GAP} fill="none"
                    style={{ stroke: color, strokeWidth: 2, strokeOpacity: 0.35 }} />
                )}
                {/* Node body — 按 layer 选形状 */}
                {shape === 'circle' && (
                  <circle r={r}
                    fill={color}
                    fillOpacity={fillOpacity}
                    style={isHov ? { stroke: 'var(--accent-blue)', strokeWidth: 2.5 } : undefined}
                  />
                )}
                {shape === 'rect' && (
                  <rect
                    x={-r} y={-r * RECT_HEIGHT_FACTOR / 2}
                    width={r * 2} height={r * RECT_HEIGHT_FACTOR}
                    rx={4} ry={4}
                    fill={color}
                    fillOpacity={fillOpacity}
                    style={isHov ? { stroke: 'var(--accent-blue)', strokeWidth: 2.5 } : undefined}
                  />
                )}
                {shape === 'diamond' && (
                  <rect
                    x={-r} y={-r}
                    width={r * 2} height={r * 2}
                    transform="rotate(45)"
                    fill={color}
                    fillOpacity={fillOpacity}
                    style={isHov ? { stroke: 'var(--accent-blue)', strokeWidth: 2.5 } : undefined}
                  />
                )}
              </g>
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {hoveredNode && (
        <div className="hub-graph-tooltip"
          style={{ left: tooltipPos.x + TOOLTIP_OFFSET_X, top: tooltipPos.y + TOOLTIP_OFFSET_Y }}
        >
          <div className="hub-graph-tooltip-title">{hoveredNode.data.label}</div>
          <div className="hub-graph-tooltip-meta">
            {getString(`hub-graph-layer-${hoveredNode.data.layer}` as FluentMessageId)}
            {tooltipSubtitle(hoveredNode.data) && <> &middot; {tooltipSubtitle(hoveredNode.data)}</>}
          </div>
        </div>
      )}
    </div>
  );
}
