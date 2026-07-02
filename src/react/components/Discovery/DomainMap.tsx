/**
 * DomainMap — Force-directed entity relationship graph for Domain Discovery.
 *
 * Uses d3-force for physics simulation. Supports node drag, pan, zoom,
 * hover-highlight neighbors, and tooltip. Reads entity colors from
 * CSS variables (--discovery-{type}) via getEntityColor().
 *
 * Reuses interaction patterns from Brain/ForceGraph.tsx.
 *
 * @module react/components/Discovery/DomainMap
 */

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
import { discRequest } from '../../utils/discoveryBridge';
import { getEntityColor, getEntityTypeLabel } from './constants';
import EmptyState from '../ui/EmptyState';
import { TOOLTIP_OFFSET_X, TOOLTIP_OFFSET_Y } from '../graphConstants';
import type { EntityGraph, EntityType, RelationType } from '../../../types/discovery';

// ── Types ──

interface SimNode extends SimulationNodeDatum {
  id: string;
  name: string;
  entityType: EntityType;
  confidence: number;
}

interface SimLink extends SimulationLinkDatum<SimNode> {
  relationType: RelationType;
  strength: number;
}

interface Transform {
  x: number;
  y: number;
  k: number;
}

// ── Config ──

const LINK_DIST = 80;
const CHARGE = -150;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 4;

/** Map confidence (0–1) to node radius. */
function nodeRadius(confidence: number): number {
  const c = confidence ?? 0.5;
  return 6 + (Number.isFinite(c) ? c : 0.5) * 6; // 6px–12px
}

/** Truncate string with ellipsis. */
function trunc(s: string, n: number): string {
  return s.length > n ? s.slice(0, n - 2) + '..' : s;
}

function getRelationLabels(): Record<string, string> {
  // Rebuild on every call: getString() caches internally, and module-level cache
  // would freeze stale values if iframe locale isn't loaded yet on first call.
  return {
    works_at: getString('discovery-relation-works_at'),
    publishes_in: getString('discovery-relation-publishes_in'),
    uses_technology: getString('discovery-relation-uses_technology'),
    competes_with: getString('discovery-relation-competes_with'),
    collaborates_with: getString('discovery-relation-collaborates_with'),
    funded_by: getString('discovery-relation-funded_by'),
    developed_by: getString('discovery-relation-developed_by'),
    presented_at: getString('discovery-relation-presented_at'),
    affiliated_with: getString('discovery-relation-affiliated_with'),
  };
}

// ── Component ──

interface Props {
  domainId: string;
}

export const DomainMap: React.FC<Props> = ({ domainId }) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);

  const [graph, setGraph] = useState<EntityGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [tick, setTick] = useState(0);
  const [transform, setTransform] = useState<Transform>({ x: 0, y: 0, k: 1 });
  const [hovered, setHovered] = useState<string | null>(null);
  const [dragging, setDragging] = useState<string | null>(null);
  const [size, setSize] = useState({ w: 600, h: 420 });

  // Interaction refs (no re-render)
  const isDragging = useRef(false);
  const isPanning = useRef(false);
  const lastPos = useRef({ x: 0, y: 0 });
  const dragId = useRef<string | null>(null);
  const sizeRef = useRef({ w: 600, h: 420 });

  // RAF throttle refs — declared at top level (NOT inside useEffect) so they
  // persist across effect re-runs and aren't recreated on each graph change.
  const pendingTickRef = useRef(false);
  const rafRef = useRef<number | null>(null);

  // ── Fetch graph data ──
  const fetchGraph = useCallback(async () => {
    setLoading(true);
    try {
      const result = await discRequest<EntityGraph>('discovery.getEntityGraph', { domainId });
      if (result) setGraph(result);
    } catch { /* ignore */ }
    setLoading(false);
  }, [domainId]);

  useEffect(() => { fetchGraph(); }, [fetchGraph]);

  // ── Measure container ──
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
    if (!graph || graph.nodes.length === 0) return;
    simRef.current?.stop();

    const sn: SimNode[] = graph.nodes.map(n => ({
      id: n.id,
      name: n.name,
      entityType: n.type,  // EntityGraph uses `type`; SimNode uses `entityType`
      confidence: n.confidence ?? 0.5,
      x: undefined as unknown as number,
      y: undefined as unknown as number,
    }));
    const sl: SimLink[] = graph.edges.map(e => ({
      source: e.source, target: e.target,
      relationType: e.relation_type, strength: e.strength || 0.5,
    }));
    nodesRef.current = sn;
    linksRef.current = sl;

    const sim = forceSimulation<SimNode>(sn)
      .force('link', forceLink<SimNode, SimLink>(sl).id(d => d.id).distance(LINK_DIST))
      .force('charge', forceManyBody().strength(CHARGE))
      .force('center', forceCenter(sizeRef.current.w / 2, sizeRef.current.h / 2))
      .force('collide', forceCollide<SimNode>().radius(d => nodeRadius(d.confidence) + 4))
      .alphaDecay(0.02);

    // RAF throttle: avoid multiple setTick calls per frame.
    // pendingTickRef/rafRef are top-level refs (see component body).
    const scheduleRender = () => {
      if (pendingTickRef.current) return;
      pendingTickRef.current = true;
      rafRef.current = requestAnimationFrame(() => {
        pendingTickRef.current = false;
        setTick(t => t + 1);
      });
    };
    sim.on('tick', scheduleRender);

    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => {
      sim.stop();
      if (rafRef.current !== null) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
      pendingTickRef.current = false;
    };
  }, [graph]);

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

  const handleNodeDown = useCallback((e: React.MouseEvent, id: string) => {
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
  const neighborIds = new Set<string>();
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

  // ── Legend: only entity types present in the graph ──
  const legendTypes = new Map<string, string>();
  if (graph) {
    for (const n of graph.nodes) {
      if (!legendTypes.has(n.type)) {
        legendTypes.set(n.type, getEntityTypeLabel(n.type));
      }
    }
  }

  // ── Loading ──
  if (loading) {
    return (
      <EmptyState icon={<div className="leadero-spinner" />} title={getString('common-loading')} />
    );
  }

  // ── Empty ──
  if (!graph || graph.nodes.length === 0) {
    return (
      <EmptyState desc={getString('discovery-no-relations')} />
    );
  }

  // ── Render ──
  void tick; // tick drives re-render; value unused
  const sn = nodesRef.current;
  const sl = linksRef.current;
  const { x: tx, y: ty, k } = transform;
  const relLabels = getRelationLabels();

  return (
    <div
      ref={containerRef}
      className="discovery-force-container"
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
    >
      {/* Toolbar */}
      <div className="discovery-force-toolbar">
        <button className="discovery-force-btn" onClick={() => zoomBy(1.3)}>+</button>
        <button className="discovery-force-btn" onClick={() => zoomBy(1 / 1.3)}>{'\u2212'}</button>
        <button className="discovery-force-btn" onClick={() => setTransform({ x: 0, y: 0, k: 1 })}>1:1</button>
        <span className="discovery-force-info">{graph.nodes.length} nodes &middot; {graph.edges.length} edges</span>
      </div>

      {/* SVG */}
      <svg
        ref={svgRef}
        className="discovery-force-svg"
        width={size.w}
        height={size.h}
        onMouseDown={handleBgDown}
      >
        <g transform={`translate(${tx},${ty}) scale(${k})`}>
          {/* Edges */}
          {sl.map((link, i) => {
            const s = link.source as SimNode;
            const t = link.target as SimNode;
            if (s.x == null || t.x == null) return null;
            const isHighlighted = hovered !== null && (s.id === hovered || t.id === hovered);
            const dim = hovered !== null && !isHighlighted;
            const sw = 0.5 + (link.strength || 0.5) * 1.5;
            return (
              <g key={`e${i}`}>
                <line
                  x1={s.x} y1={s.y} x2={t.x} y2={t.y}
                  stroke={isHighlighted ? 'var(--discovery-edge-highlight)' : 'var(--discovery-edge-default)'}
                  strokeWidth={isHighlighted ? sw + 1 : sw}
                  strokeOpacity={dim ? 0.1 : 0.5}
                />
                {isHighlighted && (
                  <text
                    x={(s.x + t.x) / 2}
                    y={(s.y + t.y) / 2 - 4}
                    textAnchor="middle"
                    fontSize="var(--text-3xs)"
                    fill="var(--discovery-edge-highlight)"
                    style={{ pointerEvents: 'none' }}
                  >
                    {relLabels[link.relationType] || link.relationType}
                  </text>
                )}
              </g>
            );
          })}

          {/* Nodes */}
          {sn.map(node => {
            if (node.x == null) return null;
            const r = nodeRadius(node.confidence);
            const color = getEntityColor(node.entityType);
            const isHov = hovered === node.id;
            const isNb = neighborIds.has(node.id);
            const dim = hovered !== null && !isHov && !isNb;
            return (
              <g
                key={node.id}
                transform={`translate(${node.x},${node.y})`}
                onMouseDown={e => handleNodeDown(e, node.id)}
                onMouseEnter={() => setHovered(node.id)}
                onMouseLeave={() => setHovered(null)}
                style={{ cursor: dragging === node.id ? 'grabbing' : 'grab' }}
              >
                {/* Hover ring */}
                {isHov && <circle r={r + 4} fill="none" stroke={color} strokeWidth={2} strokeOpacity={0.35} />}
                {/* Node body */}
                <circle
                  r={r}
                  fill={color}
                  fillOpacity={dim ? 0.2 : 0.85}
                  className={isHov ? 'discovery-force-node hov' : 'discovery-force-node'}
                />
                {/* Label */}
                <text
                  textAnchor="middle"
                  dy={r + 13}
                  fontSize="var(--text-xs)"
                  fontWeight={isHov ? 600 : 400}
                  style={{
                    pointerEvents: 'none',
                    userSelect: 'none',
                    fill: dim ? 'var(--fill-quinary)' : 'var(--fill-primary)',
                  }}
                >
                  {trunc(node.name, 14)}
                </text>
              </g>
            );
          })}
        </g>
      </svg>

      {/* Tooltip */}
      {hovNode && (
        <div
          className="discovery-force-tooltip"
          style={{ left: tooltipPos.x + TOOLTIP_OFFSET_X, top: tooltipPos.y + TOOLTIP_OFFSET_Y }}
        >
          <div className="discovery-force-tooltip-title">{hovNode.name}</div>
          <div className="discovery-force-tooltip-meta">
            {getEntityTypeLabel(hovNode.entityType)}
            <> &middot; {(hovNode.confidence * 100).toFixed(0)}%</>
          </div>
        </div>
      )}

      {/* Legend */}
      {legendTypes.size > 0 && (
        <div className="discovery-force-legend">
          {Array.from(legendTypes.entries()).map(([type, label]) => (
            <div key={type} className="discovery-force-legend-item">
              <span className="discovery-force-legend-dot" style={{ background: getEntityColor(type) }} />
              {label}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default DomainMap;
