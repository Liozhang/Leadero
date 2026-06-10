/**
 * DomainMap — Entity relationship graph visualization.
 *
 * Reuses the ForceGraph component from Brain for rendering the entity
 * relationship graph. Fetches graph data via bridge and renders nodes/edges.
 *
 * @module react/components/Discovery/DomainMap
 */

import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import { TYPE_COLORS } from './constants';
import type { EntityGraph } from '../../../types/discovery';

function getRelationLabels(): Record<string, string> {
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

interface Props {
  domainId: string;
  entityType?: string;
}

export const DomainMap: React.FC<Props> = ({ domainId, entityType }) => {
  const [graph, setGraph] = useState<EntityGraph | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedNode, setSelectedNode] = useState<string | null>(null);

  const fetchGraph = useCallback(async () => {
    setLoading(true);
    try {
      const result = await discRequest<EntityGraph>('discovery.getEntityGraph', {
        domainId,
        entityType: entityType || undefined,
      });
      if (result) setGraph(result);
    } catch { /* ignore */ }
    setLoading(false);
  }, [domainId, entityType]);

  useEffect(() => { fetchGraph(); }, [fetchGraph]);

  if (loading) {
    return (
      <div className="discovery-loading-state">
        {getString('discovery-loading') || 'Loading graph...'}
      </div>
    );
  }

  if (!graph || graph.nodes.length === 0) {
    return (
      <div className="discovery-empty-state">
        {getString('discovery-no-relations') || 'No relations discovered yet. Run mining to build the entity graph.'}
      </div>
    );
  }

  // Simple SVG-based force-like layout (static grid for now)
  const nodeCount = graph.nodes.length;
  const cols = Math.ceil(Math.sqrt(nodeCount));
  const cellW = 140;
  const cellH = 80;
  const padding = 40;
  const svgWidth = cols * cellW + padding * 2;
  const svgHeight = Math.ceil(nodeCount / cols) * cellH + padding * 2;

  const nodePositions = new Map<string, { x: number; y: number }>();
  graph.nodes.forEach((node, i) => {
    const col = i % cols;
    const row = Math.floor(i / cols);
    nodePositions.set(node.id, {
      x: padding + col * cellW + cellW / 2,
      y: padding + row * cellH + cellH / 2,
    });
  });

  const selectedEdges = selectedNode
    ? graph.edges.filter(e => e.source === selectedNode || e.target === selectedNode)
    : [];

  return (
    <div className="discovery-graph-container">
      <svg
        width="100%"
        height={Math.max(300, svgHeight)}
        viewBox={`0 0 ${svgWidth} ${svgHeight}`}
        className="discovery-graph-svg"
      >
        {/* Edges */}
        {graph.edges.map((edge, i) => {
          const src = nodePositions.get(edge.source);
          const tgt = nodePositions.get(edge.target);
          if (!src || !tgt) return null;
          const isHighlighted = selectedNode && (edge.source === selectedNode || edge.target === selectedNode);
          return (
            <g key={`edge-${i}`}>
              <line
                x1={src.x} y1={src.y} x2={tgt.x} y2={tgt.y}
                className={isHighlighted ? 'discovery-edge-highlighted' : 'discovery-edge-default'}
                strokeWidth={isHighlighted ? 2 : 0.5}
                opacity={selectedNode ? (isHighlighted ? 0.8 : 0.1) : 0.4}
              />
              {isHighlighted && (
                <text
                  x={(src.x + tgt.x) / 2}
                  y={(src.y + tgt.y) / 2 - 4}
                  textAnchor="middle"
                  fontSize={9}
                  className="discovery-edge-label"
                >
                  {getRelationLabels()[edge.relation_type] || edge.relation_type}
                </text>
              )}
            </g>
          );
        })}

        {/* Nodes */}
        {graph.nodes.map((node) => {
          const pos = nodePositions.get(node.id);
          if (!pos) return null;
          const color = TYPE_COLORS[node.type] || '#9ca3af';
          const isSelected = selectedNode === node.id;
          const isDimmed = selectedNode && !isSelected && !selectedEdges.some(
            e => e.source === node.id || e.target === node.id,
          );
          return (
            <g
              key={node.id}
              onClick={() => setSelectedNode(isSelected ? null : node.id)}
              className="discovery-graph-node"
            >
              <circle
                cx={pos.x} cy={pos.y}
                r={isSelected ? 10 : 6}
                fill={color}
                opacity={isDimmed ? 0.2 : 1}
                stroke={isSelected ? 'var(--fill-primary)' : 'none'}
                strokeWidth={isSelected ? 2 : 0}
              />
              <text
                x={pos.x} y={pos.y + 16}
                textAnchor="middle"
                fontSize={10}
                className={isDimmed ? 'discovery-node-label-dimmed' : 'discovery-node-label'}
                fontWeight={isSelected ? 600 : 400}
              >
                {node.name.length > 14 ? node.name.slice(0, 14) + '...' : node.name}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Legend */}
      <div className="discovery-graph-legend">
        {Object.entries(TYPE_COLORS).slice(0, 11).map(([type, color]) => (
          <div key={type} className="discovery-graph-legend-item">
            <span className="discovery-graph-legend-dot" style={{ background: color }} />
            {type.replace('_', ' ')}
          </div>
        ))}
      </div>
    </div>
  );
};

export default DomainMap;
