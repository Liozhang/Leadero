/**
 * DomainMap — Force-directed entity relationship graph for Domain Discovery.
 *
 * Uses d3-force for physics simulation. Supports node drag, pan, zoom,
 * hover-highlight neighbors, and tooltip. Reads entity colors from
 * CSS variables (--discovery-{type}) via getEntityColor().
 *
 * Interaction layer is shared via useForceGraphInteraction (same hook as
 * Brain/ForceGraph and Brain/PaperGraph).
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
import { useForceGraphInteraction } from '../../hooks/useForceGraphInteraction';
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
  const simRef = useRef<Simulation<SimNode, SimLink> | null>(null);
  const nodesRef = useRef<SimNode[]>([]);
  const linksRef = useRef<SimLink[]>([]);

  const [graph, setGraph] = useState<EntityGraph | null>(null);
  const [loading, setLoading] = useState(true);
  // tick drives re-render; bumped by the interaction hook on simulation/drag.
  const [tick, setTick] = useState(0);

  const {
    containerRef, svgRef, sizeRef,
    transform, setTransform, size,
    hovered, setHovered, dragging,
    handleBgDown, handleNodeDown, handleMouseMove, handleMouseUp,
    zoomBy, scheduleRender,
    neighborIds, hoveredNode, tooltipPos,
  } = useForceGraphInteraction<SimNode, SimLink, string>({
    simRef, nodesRef, linksRef,
    minZoom: MIN_ZOOM, maxZoom: MAX_ZOOM,
    defaultSize: { w: 600, h: 420 },
    onSimulationTick: () => setTick(t => t + 1),
    onDragTick: () => setTick(t => t + 1),
  });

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

    sim.on('tick', scheduleRender);
    simRef.current = sim;
    setTransform({ x: 0, y: 0, k: 1 });
    return () => { sim.stop(); };
  }, [graph, sizeRef, setTransform, scheduleRender]);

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
        <button className="discovery-force-btn" aria-label="Zoom in" onClick={() => zoomBy(1.3)}>+</button>
        <button className="discovery-force-btn" aria-label="Zoom out" onClick={() => zoomBy(1 / 1.3)}>{'−'}</button>
        <button className="discovery-force-btn" aria-label="Reset zoom" onClick={() => setTransform({ x: 0, y: 0, k: 1 })}>1:1</button>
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
            if (s.x == null || t.x == null || s.y == null || t.y == null) return null;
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
      {hoveredNode && (
        <div
          className="discovery-force-tooltip"
          style={{ left: tooltipPos.x + TOOLTIP_OFFSET_X, top: tooltipPos.y + TOOLTIP_OFFSET_Y }}
        >
          <div className="discovery-force-tooltip-title">{hoveredNode.name}</div>
          <div className="discovery-force-tooltip-meta">
            {getEntityTypeLabel(hoveredNode.entityType)}
            <> &middot; {(hoveredNode.confidence * 100).toFixed(0)}%</>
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
