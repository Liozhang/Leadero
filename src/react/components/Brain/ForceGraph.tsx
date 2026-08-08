import React, { useMemo, useRef, useState, useEffect } from 'react';
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
} from 'd3-force';
import type { Simulation, SimulationNodeDatum, SimulationLinkDatum } from 'd3-force';
import { getString } from '../../utils/locale';
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from '../graphConstants';
import { useForceGraphInteraction } from '../../hooks/useForceGraphInteraction';
import Button from '../ui/button';

// ── Types ──────────────────────────────────────────────────────────

interface GraphNode {
  id: number;
  label: string;
  level: string;
  knowledgeType: string | null;
  domain: string | null;
  confidence: number;
}

interface GraphEdge {
  source: number;
  target: number;
  type: string;
  strength: number;
}

interface SimNode extends SimulationNodeDatum {
  id: number;
  label: string;
  level: string;
  knowledgeType: string | null;
  domain: string | null;
  confidence: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  type: string;
  strength: number;
}

// ── Visual Config ──────────────────────────────────────────────────

/** Lazy CSS variable resolver — reads from .leadero-root where design tokens are defined. */
function cssVar(varName: string): string {
  try {
    const root = document.querySelector('.leadero-root') as HTMLElement | null;
    const el = root || document.documentElement;
    return getComputedStyle(el).getPropertyValue(varName).trim();
  } catch { return ''; }
}

function getLevelColor(level: string): string {
  return cssVar('--level-' + level);
}

function getTypeColor(type: string): string {
  return cssVar('--type-' + type);
}

function getNodeDefaultColor(): string {
  return cssVar('--graph-node-default');
}

function getEdgeConfig(type: string): { color: string; dash: string; directed: boolean } {
  const safeName = type.replace(/_/g, '');
  const color = cssVar('--edge-' + safeName);
  switch (type) {
    case 'contradicts':
    case 'alternative_to':
      return { color, dash: '6,3', directed: type === 'contradicts' };
    case 'related_to':
      return { color, dash: '', directed: false };
    default:
      return { color, dash: '', directed: true };
  }
}

function getLevelLabels(): Record<string, string> {
  return {
    L1: getString('brain-level-L1' as any),
    L2: getString('brain-level-L2' as any),
    L3: getString('brain-level-L3' as any),
    L4: getString('brain-level-L4' as any),
    L5: getString('brain-level-L5' as any),
  };
}

function getTypeLabels(): Record<string, string> {
  return {
    method: getString('brain-knowledge-type-method' as any),
    theory: getString('brain-knowledge-type-theory' as any),
    fact: getString('brain-knowledge-type-fact' as any),
    metric: getString('brain-knowledge-type-metric' as any),
    problem: getString('brain-knowledge-type-problem' as any),
    tool: getString('brain-knowledge-type-tool' as any),
  };
}

const NODE_R = 20;
const LINK_DIST = 130;
const CHARGE = -280;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 5;

// ── Helpers ────────────────────────────────────────────────────────

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 2) + '..' : s;
}

function lineEndpoints(
  s: SimNode, t: SimNode, r: number, arrow: boolean,
): { x1: number; y1: number; x2: number; y2: number } {
  const sx = s.x ?? 0, sy = s.y ?? 0;
  const tx = t.x ?? 0, ty = t.y ?? 0;
  const dx = tx - sx, dy = ty - sy;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return { x1: sx, y1: sy, x2: tx, y2: ty };
  const ux = dx / d, uy = dy / d;
  const gap = arrow ? r + 6 : r;
  return { x1: sx + ux * r, y1: sy + uy * r, x2: tx - ux * gap, y2: ty - uy * gap };
}

// ── Component ──────────────────────────────────────────────────────

interface Props {
  nodes: GraphNode[];
  edges: GraphEdge[];
}

export default function ForceGraph({ nodes, edges }: Props): React.ReactElement {
  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);

  // tick drives re-render; bumped by the interaction hook on simulation/drag.
  const [tick, setTick] = useState(0);

  const {
    containerRef, svgRef, sizeRef,
    transform, setTransform, size,
    hovered, setHovered, dragging,
    handleBgDown, handleNodeDown, handleMouseMove, handleMouseUp,
    zoomBy, scheduleRender,
    neighborIds, hoveredNode, tooltipPos,
  } = useForceGraphInteraction<SimNode, SimLink, number>({
    simRef, nodesRef, linksRef,
    minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM,
    onSimulationTick: () => setTick(t => t + 1),
    onDragTick: () => setTick(t => t + 1),
  });

  // ── Simulation ──
  useEffect(() => {
    simRef.current?.stop();

    const sn: SimNode[] = nodes.map(n => ({ ...n }));
    const sl: SimLink[] = edges.map(e => ({
      source: e.source, target: e.target,
      type: e.type, strength: e.strength,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    const sim = forceSimulation<SimNode>(sn)
      .force('link', forceLink<SimNode, SimLink>(sl).id(d => d.id).distance(LINK_DIST))
      .force('charge', forceManyBody().strength(CHARGE))
      .force('center', forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2))
      .force('collide', forceCollide<SimNode>().radius(NODE_R + 10))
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

  // Legend: collect knowledge types + levels actually present in the graph
  const legend = useMemo(() => {
    const types = new Set<string>();
    const levels = new Set<string>();
    for (const n of nodes) {
      if (n.knowledgeType) types.add(n.knowledgeType);
      else levels.add(n.level);
    }
    return { types: Array.from(types), levels: Array.from(levels) };
  }, [nodes]);

  return (
    <div
      ref={containerRef}
      className="leadero-brain-force-container"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <div className="leadero-brain-force-toolbar">
        <Button variant="ghost" size="icon" className="leadero-brain-force-btn" aria-label="Zoom in" onClick={() => zoomBy(1.3)}>+</Button>
        <Button variant="ghost" size="icon" className="leadero-brain-force-btn" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.3)}>{'−'}</Button>
        <Button variant="ghost" size="icon" className="leadero-brain-force-btn" aria-label="Reset zoom" onClick={() => setTransform({ x: 0, y: 0, k: 1 })}>1:1</Button>
        <span className="leadero-brain-force-info">{nodes.length} nodes &middot; {edges.length} edges</span>
      </div>

      <svg
        ref={svgRef}
        className="leadero-brain-force-svg"
        width={size.w}
        height={size.h}
        onMouseDown={handleBgDown}
      >
        {/* Arrow markers */}
        <defs>
          {Object.entries({ extends: getEdgeConfig('extends'), contradicts: getEdgeConfig('contradicts'), uses: getEdgeConfig('uses'), alternative_to: getEdgeConfig('alternative_to'), prerequisite: getEdgeConfig('prerequisite') }).filter(([, v]) => v.directed).map(([type, cfg]) => (
            <marker
              key={type}
              id={`arrow-${type}`}
              viewBox="0 0 10 10"
              refX="10" refY="5"
              markerWidth="7" markerHeight="7"
              orient="auto"
            >
              <path d="M 0 1 L 10 5 L 0 9 z" fill={cfg.color} />
            </marker>
          ))}
        </defs>

        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {/* Edges */}
          {sl.map((link, i) => {
            const s = link.source as SimNode;
            const t = link.target as SimNode;
            if (s.x == null || t.x == null) return null;
            const cfg = getEdgeConfig(link.type) || getEdgeConfig('related_to');
            const lit = hovered !== null && (s.id === hovered || t.id === hovered);
            const dim = hovered !== null && !lit;
            const ep = lineEndpoints(s, t, NODE_R, cfg.directed);
            return (
              <line key={`e${i}`}
                x1={ep.x1} y1={ep.y1} x2={ep.x2} y2={ep.y2}
                stroke={cfg.color}
                strokeWidth={lit ? 2.5 : 1.5}
                strokeDasharray={cfg.dash || undefined}
                strokeOpacity={dim ? 0.15 : 0.8}
                markerEnd={cfg.directed ? `url(#arrow-${link.type})` : undefined}
              />
            );
          })}

          {/* Nodes */}
          {sn.map(node => {
            if (node.x == null) return null;
            const color = node.knowledgeType
              ? (getTypeColor(node.knowledgeType) || getNodeDefaultColor())
              : (getLevelColor(node.level) || getNodeDefaultColor());
            const isHov = hovered === node.id;
            const isNb = neighborIds.has(node.id);
            const dim = hovered !== null && !isHov && !isNb;
            return (
              <g key={`n${node.id}`} transform={`translate(${node.x},${node.y})`}
                onMouseDown={e => handleNodeDown(e, node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: dragging === node.id ? 'grabbing' : 'grab' }}
              >
                {/* Hover ring */}
                {isHov && <circle r={NODE_R + 5} fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.35} />}
                {/* Node body */}
                <circle r={NODE_R}
                  fill={color}
                  fillOpacity={dim ? 0.25 : 1}
                  strokeWidth={isHov ? 2.5 : 1}
                  className={isHov ? 'leadero-brain-force-node hov' : 'leadero-brain-force-node'}
                />
                {/* Label */}
                <text textAnchor="middle" dy={NODE_R + 14}
                  fontSize="var(--text-2xs)"
                  fontWeight={isHov ? 600 : 400}
                  style={{ pointerEvents: 'none', userSelect: 'none', fill: dim ? 'var(--fill-tertiary)' : 'var(--fill-primary)' }}
                >
                  {trunc(node.label, 18)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {hoveredNode && (
        <div className="leadero-brain-force-tooltip"
          style={{ left: tooltipPos.x + TOOLTIP_OFFSET_X, top: tooltipPos.y + TOOLTIP_OFFSET_Y }}
        >
          <div className="leadero-brain-force-tooltip-title">{hoveredNode.label}</div>
          <div className="leadero-brain-force-tooltip-meta">
            {getLevelLabels()[hoveredNode.level] || hoveredNode.level}
            {hoveredNode.knowledgeType && <> &middot; {getTypeLabels()[hoveredNode.knowledgeType] || hoveredNode.knowledgeType}</>}
            <> &middot; {hoveredNode.domain || getString('brain-domain-general' as any)}</>
            <> &middot; {(hoveredNode.confidence * 100).toFixed(0)}%</>
          </div>
        </div>
      )}

      {/* Legend — color key for node types/levels present in the graph */}
      {(legend.types.length > 0 || legend.levels.length > 0) && (
        <div className="leadero-brain-force-legend">
          {legend.types.map(t => (
            <div key={`t${t}`} className="leadero-brain-force-legend-item">
              <span className="leadero-brain-force-legend-dot" style={{ background: getTypeColor(t) || getNodeDefaultColor() }} />
              <span>{getTypeLabels()[t] || t}</span>
            </div>
          ))}
          {legend.levels.map(l => (
            <div key={`l${l}`} className="leadero-brain-force-legend-item">
              <span className="leadero-brain-force-legend-dot" style={{ background: getLevelColor(l) || getNodeDefaultColor() }} />
              <span>{getLevelLabels()[l] || l}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
