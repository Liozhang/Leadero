import React, { useRef, useState, useEffect, useCallback } from 'react';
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

interface Transform {
  x: number;
  y: number;
  k: number;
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
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);

  const [tick, setTick] = useState(0);
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [hovered, setHovered] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });

  // Interaction refs (no re-render)
  const isDragging = useRef(false);
  const isPanning = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const dragId = useRef<number | null>(null);

  // RAF throttle ref — coalesce physics ticks into one setTick per frame.
  const tickRafRef = useRef(0);

  // ── Measure container ──
  const sizeRef = useRef({ w: 800, h: 480 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const s = { w: e.contentRect.width, h: e.contentRect.height };
      sizeRef.current = s;
      setSize(s);
      const sim = simRef.current;
      if (sim) {
        const cf = sim.force('center');
        if (cf) { cf.x = s.w / 2; cf.y = s.h / 2; }
        sim.alpha(0.3).restart();
      }
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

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
      .on('tick', () => {
        // RAF throttle via cancel-and-reschedule: each tick cancels any pending
        // frame and re-requests, so only the final tick per frame reaches setTick.
        // (PaperGraph.tsx uses skip-if-pending instead — both yield ≤1 setTick/frame.)
        if (tickRafRef.current) cancelAnimationFrame(tickRafRef.current);
        tickRafRef.current = requestAnimationFrame(() => {
          setTick(t => t + 1);
          tickRafRef.current = 0;
        });
      });

    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => {
      sim.stop();
      if (tickRafRef.current) {
        cancelAnimationFrame(tickRafRef.current);
        tickRafRef.current = 0;
      }
    };
    // deps: nodes/edges — force simulation restart triggers on topology change
  }, [nodes, edges]);

  // ── Wheel zoom (non-passive) ──
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const factor = e.deltaY > 0 ? 0.92 : 1.08;
      const rect = svg.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setTransform(t => {
        const nk = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.k * factor));
        return { x: mx - (mx - t.x) * (nk / t.k), y: my - (my - t.y) * (nk / t.k), k: nk };
      });
    };
    svg.addEventListener('wheel', onWheel, { passive: false });
    return () => svg.removeEventListener('wheel', onWheel);
  }, []);

  // ── Mouse: pan & drag ──
  const handleBgDown = useCallback((e: React.MouseEvent) => {
    isPanning.current = true;
    lastPos.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleNodeDown = useCallback((e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    isDragging.current = true;
    dragId.current = id;
    lastPos.current = { x: e.clientX, y: e.clientY };
    const node = nodesRef.current.find(n => n.id === id);
    if (node) { node.fx = node.x; node.fy = node.y; }
    simRef.current?.alphaTarget(0.3).restart();
    setDragging(id);
  }, []);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    const dx = e.clientX - lastPos.current.x;
    const dy = e.clientY - lastPos.current.y;
    lastPos.current = { x: e.clientX, y: e.clientY };

    if (isDragging.current && dragId.current !== null) {
      const node = nodesRef.current.find(n => n.id === dragId.current);
      if (node && node.fx != null && node.fy != null) {
        node.fx += dx / transform.k;
        node.fy += dy / transform.k;
      }
      setTick(t => t + 1);
    } else if (isPanning.current) {
      setTransform(t => ({ ...t, x: t.x + dx, y: t.y + dy }));
    }
  }, [transform.k]);

  const handleMouseUp = useCallback(() => {
    if (isDragging.current && dragId.current !== null) {
      const node = nodesRef.current.find(n => n.id === dragId.current);
      if (node) { node.fx = null; node.fy = null; }
      simRef.current?.alphaTarget(0);
    }
    isDragging.current = false;
    isPanning.current = false;
    dragId.current = null;
    setDragging(null);
  }, []);

  // ── Zoom buttons ──
  const zoomBy = (factor: number) => setTransform(t => {
    const nk = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.k * factor));
    const cx = size.w / 2, cy = size.h / 2;
    return { x: cx - (cx - t.x) * (nk / t.k), y: cy - (cy - t.y) * (nk / t.k), k: nk };
  });

  // ── Hovered neighbors ──
  const neighborIds = new Set<number>();
  if (hovered !== null) {
    for (const l of linksRef.current) {
      const s = typeof l.source === 'object' ? (l.source as SimNode).id : l.source;
      const t = typeof l.target === 'object' ? (l.target as SimNode).id : l.target;
      if (s === hovered) neighborIds.add(t);
      if (t === hovered) neighborIds.add(s);
    }
  }

  // ── Tooltip data ──
  const hovNode = hovered !== null ? nodesRef.current.find(n => n.id === hovered) : null;
  let tooltipPos = { x: 0, y: 0 };
  if (hovNode && hovNode.x != null && hovNode.y != null) {
    tooltipPos = {
      x: hovNode.x * transform.k + transform.x,
      y: hovNode.y * transform.k + transform.y,
    };
  }

  // ── Render ──
  void tick; // tick drives re-render; value unused
  const sn = nodesRef.current;
  const sl = linksRef.current;
  const { x: tx, y: ty, k } = transform;

  return (
    <div
      ref={containerRef}
      className="brain-force-container"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      <div className="brain-force-toolbar">
        <button className="brain-force-btn" onClick={() => zoomBy(1.3)}>+</button>
        <button className="brain-force-btn" onClick={() => zoomBy(1 / 1.3)}>{'\u2212'}</button>
        <button className="brain-force-btn" onClick={() => setTransform({ x: 0, y: 0, k: 1 })}>1:1</button>
        <span className="brain-force-info">{nodes.length} nodes &middot; {edges.length} edges</span>
      </div>

      <svg
        ref={svgRef}
        className="brain-force-svg"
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
                  className={isHov ? 'brain-force-node hov' : 'brain-force-node'}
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
      {hovNode && (
        <div className="brain-force-tooltip"
          style={{ left: tooltipPos.x + TOOLTIP_OFFSET_X, top: tooltipPos.y + TOOLTIP_OFFSET_Y }}
        >
          <div className="brain-force-tooltip-title">{hovNode.label}</div>
          <div className="brain-force-tooltip-meta">
            {getLevelLabels()[hovNode.level] || hovNode.level}
            {hovNode.knowledgeType && <> &middot; {getTypeLabels()[hovNode.knowledgeType] || hovNode.knowledgeType}</>}
            <> &middot; {hovNode.domain || getString('brain-domain-general' as any)}</>
            <> &middot; {(hovNode.confidence * 100).toFixed(0)}%</>
          </div>
        </div>
      )}
    </div>
  );
}
