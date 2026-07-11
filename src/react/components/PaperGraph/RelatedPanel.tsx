/**
 * RelatedPanel — Left panel: list of items related to the selected node.
 *
 * Derives related items from graphData.edges by finding all edges
 * that touch the selected node, then showing the "other" node in each edge.
 */

import React, { useMemo } from 'react';
import type { PaperGraphData, PaperNode, PaperEdge } from '../../../core/citation/CitationGraphBuilder';
import { getString } from '../../utils/locale';

interface Props {
  graphData: PaperGraphData;
  selectedNodeId: number | null;
  onSelect: (nodeId: number) => void;
}

type EdgeType = 'cites' | 'cited-by' | 'similar';

interface RelatedItem {
  node: PaperNode;
  edgeType: EdgeType;
  edgeStrength: number;
}

export function RelatedPanel({ graphData, selectedNodeId, onSelect }: Props): React.ReactElement {
  const relatedItems: RelatedItem[] = useMemo(() => {
    if (selectedNodeId === null) return [];
    const items: RelatedItem[] = [];
    for (const edge of graphData.edges) {
      if (edge.source === selectedNodeId && edge.target !== selectedNodeId) {
        const node = graphData.nodes.find(n => n.id === edge.target);
        if (node) items.push({ node, edgeType: edge.type, edgeStrength: edge.strength });
      } else if (edge.target === selectedNodeId && edge.source !== selectedNodeId) {
        const node = graphData.nodes.find(n => n.id === edge.source);
        if (node) items.push({ node, edgeType: edge.type, edgeStrength: edge.strength });
      }
    }
    // Sort: cites/cited-by first (stronger), then similar; within group by strength desc
    items.sort((a, b) => {
      const typeOrder: Record<EdgeType, number> = { cites: 0, 'cited-by': 1, similar: 2 };
      const t = typeOrder[a.edgeType] - typeOrder[b.edgeType];
      if (t !== 0) return t;
      return b.edgeStrength - a.edgeStrength;
    });
    return items;
  }, [graphData, selectedNodeId]);

  const selectedNode = useMemo(
    () => graphData.nodes.find(n => n.id === selectedNodeId) ?? null,
    [graphData, selectedNodeId],
  );

  // 边类型标签：组件内 useMemo（CLAUDE.md 禁止模块顶层 getString——iframe locale 缓存异步加载，模块加载时为空）
  const edgeLabel: Record<EdgeType, string> = useMemo(() => ({
    cites: getString('pg-edge-cites'),
    'cited-by': getString('pg-edge-cited-by'),
    similar: getString('pg-edge-similar'),
  }), []);

  return (
    <div className="leadero-pg-left-panel">
      <div className="leadero-pg-left-header">
        <div className="leadero-pg-left-title">{getString('pg-related-title')}</div>
        <div className="leadero-pg-left-count">
          {selectedNode
            ? getString('pg-related-count-selected', { title: selectedNode.title, count: relatedItems.length })
            : getString('pg-related-count-overview', { papers: graphData.nodes.length, relations: graphData.edges.length })}
        </div>
      </div>
      <div className="leadero-pg-related-list leadero-scroll">
        {relatedItems.length === 0 && selectedNodeId !== null && (
          <div style={{ padding: 'var(--space-4)', color: 'var(--fill-tertiary)', fontSize: 'var(--text-sm)', textAlign: 'center' }}>
            {getString('pg-related-no-direct')}
          </div>
        )}
        {relatedItems.map((item) => (
          <div
            key={item.node.id}
            className={`leadero-pg-related-item${item.node.id === selectedNodeId ? ' is-selected' : ''}`}
            onClick={() => onSelect(item.node.id)}
          >
            <div className="leadero-pg-related-title">{item.node.title}</div>
            <div className="leadero-pg-related-meta">
              {getString('pg-related-item-meta', { year: item.node.year || '?', count: item.node.citationCount })}
            </div>
            <span className={`leadero-pg-related-badge ${item.edgeType}`}>
              {edgeLabel[item.edgeType]}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
