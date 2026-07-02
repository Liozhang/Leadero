import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import {
  forceSimulation,
  forceLink,
  forceManyBody,
  forceCenter,
  forceCollide,
} from 'd3-force';
import type { Simulation, SimulationNodeDatum, SimulationLinkDatum } from 'd3-force';
import { yearToColor } from '../../../core/citation/CitationGraphBuilder';
import type { PaperNode, PaperEdge } from '../../../core/citation/CitationGraphBuilder';
import { getString } from '../../utils/locale';
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from '../graphConstants';

// ── Types ──────────────────────────────────────────────────────────

interface SimPaperNode extends SimulationNodeDatum {
  id: number;
  title: string;
  year: number;
  citationCount: number;
}

interface SimPaperLink extends SimulationLinkDatum<SimPaperNode> {
  type: "cites" | "cited-by" | "similar";
  strength: number;
}

interface Transform {
  x: number;
  y: number;
  k: number;
}

// ── Visual Config ──────────────────────────────────────────────────

const MIN_NODE_R = 8;
const MAX_NODE_R = 36;
const LINK_DIST = 140;
const CHARGE = -300;
const MIN_ZOOM = 0.15;
const MAX_ZOOM = 5;

const COMPACT_MIN_NODE_R = 6;
const COMPACT_MAX_NODE_R = 22;
const COMPACT_LINK_DIST = 80;

/** Lazy CSS variable resolver — reads from .leadero-root where design tokens are defined. */
function cssVar(varName: string): string {
  try {
    const root = document.querySelector('.leadero-root') as HTMLElement | null;
    const el = root || document.documentElement;
    return getComputedStyle(el).getPropertyValue(varName).trim();
  } catch { return ''; }
}

const accentBlue = () => cssVar('--accent-blue');
const accentRed  = () => cssVar('--accent-red');
const edgeGray   = () => cssVar('--fill-quarternary');

function getEdgeStyle(type: string): { color: string; dash: string; directed: boolean } {
  switch (type) {
    case 'cites':      return { color: accentBlue(), dash: '',    directed: true };
    case 'cited-by':   return { color: accentRed(),  dash: '',    directed: true };
    case 'similar':     return { color: edgeGray(),   dash: '4,4', directed: false };
    default:            return { color: edgeGray(),   dash: '',    directed: false };
  }
}

// ── Helpers ────────────────────────────────────────────────────────

function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 2) + '..' : s;
}

function nodeRadius(citationCount: number, maxCitations: number, minR: number, maxR: number): number {
  if (maxCitations <= 0) return minR + 4;
  const t = Math.sqrt(citationCount / maxCitations); // sqrt scale for visual balance
  return minR + t * (maxR - minR);
}

function lineEndpoints(
  s: SimPaperNode, t: SimPaperNode, r1: number, r2: number, arrow: boolean,
): { x1: number; y1: number; x2: number; y2: number } {
  const sx = s.x ?? 0, sy = s.y ?? 0;
  const tx = t.x ?? 0, ty = t.y ?? 0;
  const dx = tx - sx, dy = ty - sy;
  const d = Math.sqrt(dx * dx + dy * dy);
  if (d < 1) return { x1: sx, y1: sy, x2: tx, y2: ty };
  const ux = dx / d, uy = dy / d;
  const gap = arrow ? r2 + 6 : r2;
  return { x1: sx + ux * r1, y1: sy + uy * r1, x2: tx - ux * gap, y2: ty - uy * gap };
}

// ── Component ──────────────────────────────────────────────────────

interface Props {
  nodes: PaperNode[];
  edges: PaperEdge[];
  onNodeClick?: (itemId: number) => void;
  onNodeDoubleClick?: (itemId: number) => void;
  compact?: boolean;
}

export default function PaperGraph({ nodes, edges, onNodeClick, onNodeDoubleClick, compact = false }: Props): React.ReactElement {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<Simulation<SimPaperNode, SimPaperLink> | null>(null);
  const nodesRef = useRef<SimPaperNode[]>([]);
  const linksRef = useRef<SimPaperLink[]>([]);

  const [tick, setTick] = useState(0);
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [hovered, setHovered] = useState<number | null>(null);
  const [dragging, setDragging] = useState<number | null>(null);
  const [size, setSize] = useState({ w: 800, h: 480 });

  const isDragging = useRef(false);
  const isPanning = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const dragId = useRef<number | null>(null);
  const tickRafRef = useRef(0);
  const mouseDownPos = useRef({ x: 0, y: 0 });
  const clickTimer = useRef<number | null>(null);

  // Compact config
  const nodeR = compact ? COMPACT_MIN_NODE_R : MIN_NODE_R;
  const nodeRMax = compact ? COMPACT_MAX_NODE_R : MAX_NODE_R;
  const linkDist = compact ? COMPACT_LINK_DIST : LINK_DIST;

  // Compute year range + max citation count for scaling (memoized)
  const { minYear, maxYear, maxCitations } = useMemo(() => {
    const years = nodes.map(n => n.year).filter(y => y > 0);
    return {
      minYear: years.length > 0 ? Math.min(...years) : 2000,
      maxYear: years.length > 0 ? Math.max(...years) : 2025,
      maxCitations: Math.max(1, ...nodes.map(n => n.citationCount)),
    };
  }, [nodes]);

  // ── Measure container ──
  const sizeRef = useRef({ w: 800, h: 480 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const s = { w: e.contentRect.width, h: e.contentRect.height };
      sizeRef.current = s;
      setSize(s);
      // Update center force to track container size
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

    const sn: SimPaperNode[] = nodes.map(n => ({ ...n }));
    const sl: SimPaperLink[] = edges.map(e => ({
      source: e.source, target: e.target,
      type: e.type, strength: e.strength,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    const sim = forceSimulation<SimPaperNode>(sn)
      .force('link', forceLink<SimPaperNode, SimPaperLink>(sl).id(d => d.id).distance(linkDist))
      .force('charge', forceManyBody().strength(CHARGE))
      .force('center', forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2))
      .force('collide', forceCollide<SimPaperNode>().radius(d => nodeRadius(d.citationCount, maxCitations, nodeR, nodeRMax) + 6))
      .alphaDecay(0.02)
      .on('tick', () => {
        if (!tickRafRef.current) {
          tickRafRef.current = requestAnimationFrame(() => {
            setTick(t => t + 1);
            tickRafRef.current = 0;
          });
        }
      });

    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => {
      sim.stop();
      if (tickRafRef.current) cancelAnimationFrame(tickRafRef.current);
      if (clickTimer.current) clearTimeout(clickTimer.current);
    };
    // deps: nodes/edges — force simulation restart triggers on topology change
  }, [nodes, edges]);

  // ── Wheel zoom ──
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

  // ── Mouse handlers ──
  const handleBgDown = useCallback((e: React.MouseEvent) => {
    isPanning.current = true;
    lastPos.current = { x: e.clientX, y: e.clientY };
  }, []);

  const handleNodeDown = useCallback((e: React.MouseEvent, id: number) => {
    e.stopPropagation();
    isDragging.current = true;
    dragId.current = id;
    lastPos.current = { x: e.clientX, y: e.clientY };
    mouseDownPos.current = { x: e.clientX, y: e.clientY };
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

  const handleNodeClick = useCallback((e: React.MouseEvent, id: number) => {
    // #17: ignore click if mouse moved more than 5px (drag, not click)
    const dx = e.clientX - mouseDownPos.current.x;
    const dy = e.clientY - mouseDownPos.current.y;
    if (Math.hypot(dx, dy) > 5) return;

    // #18: delay click to allow dblclick to cancel it
    clickTimer.current = window.setTimeout(() => {
      clickTimer.current = null;
      onNodeClick?.(id);
    }, 250);
  }, [onNodeClick]);

  const handleNodeDoubleClick = useCallback((id: number) => {
    // #18: cancel pending click timer
    if (clickTimer.current) {
      clearTimeout(clickTimer.current);
      clickTimer.current = null;
    }
    onNodeDoubleClick?.(id);
  }, [onNodeDoubleClick]);

  // ── Zoom buttons ──
  const zoomBy = (factor: number) => setTransform(t => {
    const nk = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, t.k * factor));
    const cx = size.w / 2, cy = size.h / 2;
    return { x: cx - (cx - t.x) * (nk / t.k), y: cy - (cy - t.y) * (nk / t.k), k: nk };
  });

  // ── Hovered neighbors (memoized) ──
  const neighborIds = useMemo(() => {
    const ids = new Set<number>();
    if (hovered !== null) {
      for (const l of linksRef.current) {
        const s = typeof l.source === 'object' ? (l.source as SimPaperNode).id : l.source;
        const t = typeof l.target === 'object' ? (l.target as SimPaperNode).id : l.target;
        if (s === hovered) ids.add(t);
        if (t === hovered) ids.add(s);
      }
    }
    return ids;
  }, [hovered]);

  // ── Tooltip ──
  const hovNode = hovered !== null ? nodesRef.current.find(n => n.id === hovered) : null;
  let tooltipPos = { x: 0, y: 0 };
  if (hovNode && hovNode.x != null && hovNode.y != null) {
    tooltipPos = {
      x: hovNode.x * transform.k + transform.x,
      y: hovNode.y * transform.k + transform.y,
    };
  }

  // ── Render ──
  void tick;
  const sn = nodesRef.current;
  const sl = linksRef.current;
  const { x: tx, y: ty, k } = transform;

  // Year gradient legend stops (skip in compact)
  const yearStops = compact ? [] : (() => {
    const stops: Array<{ year: number; color: string }> = [];
    const range = maxYear - minYear || 1;
    for (let i = 0; i <= 10; i++) {
      const y = minYear + Math.round((range * i) / 10);
      stops.push({ year: y, color: yearToColor(y, minYear, maxYear) });
    }
    return stops;
  })();

  const citesEdges = edges.filter(e => e.type === "cites").length;
  const citedByEdges = edges.filter(e => e.type === "cited-by").length;
  const similarEdges = edges.filter(e => e.type === "similar").length;

  const labelTruncLen = compact ? 10 : 16;

  return (
    <div
      ref={containerRef}
      className={`brain-force-container${compact ? ' compact' : ''}`}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Toolbar (hidden in compact) */}
      {!compact && (
      <div className="brain-force-toolbar brain-force-toolbar-wrap">
        <button className="brain-force-btn" onClick={() => zoomBy(1.3)}>+</button>
        <button className="brain-force-btn" onClick={() => zoomBy(1 / 1.3)}>{'\u2212'}</button>
        <button className="brain-force-btn" onClick={() => setTransform({ x: 0, y: 0, k: 1 })}>1:1</button>
        <span className="brain-force-info">{nodes.length} papers &middot; {edges.length} edges</span>
        {/* Year legend */}
        <div className="brain-force-year-legend">
          <span className="brain-force-year-label">{minYear}</span>
          <div
            className="brain-force-year-bar"
            style={{
              background: `linear-gradient(to right, ${yearStops.map(s => s.color).join(', ')})`,
            }}
          />
          <span className="brain-force-year-label">{maxYear}</span>
        </div>
        {/* Edge legend */}
        <div className="brain-force-edge-legend">
          <span style={{ color: accentBlue() }}>&#8212; cites ({citesEdges})</span>
          <span style={{ color: accentRed() }}>&#8212; cited-by ({citedByEdges})</span>
          <span style={{ color: edgeGray() }}>- - similar ({similarEdges})</span>
        </div>
      </div>
      )}

      <svg
        ref={svgRef}
        className="brain-force-svg"
        width={size.w}
        height={size.h}
        onMouseDown={handleBgDown}
      >
        <defs>
          <marker id="arrow-cites" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill={accentBlue()} />
          </marker>
          <marker id="arrow-cited-by" viewBox="0 0 10 10" refX="10" refY="5" markerWidth="7" markerHeight="7" orient="auto">
            <path d="M 0 1 L 10 5 L 0 9 z" fill={accentRed()} />
          </marker>
        </defs>

        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {/* Edges */}
          {sl.map((link, i) => {
            const s = link.source as SimPaperNode;
            const t = link.target as SimPaperNode;
            if (s.x == null || t.x == null) return null;
            const cfg = getEdgeStyle(link.type);
            const lit = hovered !== null && (s.id === hovered || t.id === hovered);
            const dim = hovered !== null && !lit;
            const r1 = nodeRadius(s.citationCount, maxCitations, nodeR, nodeRMax);
            const r2 = nodeRadius(t.citationCount, maxCitations, nodeR, nodeRMax);
            const ep = lineEndpoints(s, t, r1, r2, cfg.directed);
            const markerEnd = cfg.directed
              ? `url(#arrow-${link.type})`
              : undefined;
            return (
              <line key={`e${i}`}
                x1={ep.x1} y1={ep.y1} x2={ep.x2} y2={ep.y2}
                stroke={cfg.color}
                strokeWidth={lit ? 2.5 : Math.max(0.8, link.strength * 2)}
                strokeDasharray={cfg.dash || undefined}
                strokeOpacity={dim ? 0.08 : Math.max(0.15, link.strength)}
                markerEnd={markerEnd}
              />
            );
          })}

          {/* Nodes */}
          {sn.map(node => {
            if (node.x == null) return null;
            const color = yearToColor(node.year || minYear, minYear, maxYear);
            const r = nodeRadius(node.citationCount, maxCitations, nodeR, nodeRMax);
            const isHov = hovered === node.id;
            const isNb = neighborIds.has(node.id);
            const dim = hovered !== null && !isHov && !isNb;
            return (
              <g key={`n${node.id}`} transform={`translate(${node.x},${node.y})`}
                onMouseDown={e => handleNodeDown(e, node.id)}
                onClick={(e) => handleNodeClick(e, node.id)}
                onDoubleClick={() => handleNodeDoubleClick(node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: dragging === node.id ? 'grabbing' : 'pointer' }}
              >
                {isHov && <circle r={r + 4} fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.35} />}
                <circle r={r}
                  fill={color}
                  fillOpacity={dim ? 0.2 : 0.9}
                  stroke={color}
                  strokeWidth={isHov ? 2 : 0.5}
                  strokeOpacity={dim ? 0.3 : 1}
                />
                <text textAnchor="middle" dy={r + 12}
                  fontSize="var(--text-xs)"
                  fontWeight={isHov ? 600 : 400}
                  className="brain-force-node-label"
                  style={{ fill: dim ? 'var(--fill-tertiary)' : 'var(--fill-primary)' }}
                >
                  {trunc(node.title, labelTruncLen)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {hovNode && (
        <div className="brain-force-tooltip"
          style={{
            left: Math.min(tooltipPos.x + TOOLTIP_OFFSET_X, size.w - 270),
            top: Math.max(tooltipPos.y + TOOLTIP_OFFSET_Y, 4),
          }}
        >
          <div className="brain-force-tooltip-title">{hovNode.title}</div>
          <div className="brain-force-tooltip-meta">
            {hovNode.year || '?'} &middot; {hovNode.citationCount} {getString('paper-graph-citations' as any)}
          </div>
        </div>
      )}
    </div>
  );
}