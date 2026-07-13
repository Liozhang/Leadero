/**
 * PaperGraphWindow — Three-panel layout for standalone Paper Graph window.
 *
 * Panels:
 *   Left  : RelatedPanel — list of related items derived from graph edges
 *   Center: PaperGraph — force-directed citation graph (reused from Brain)
 *   Right : DetailPanel — item metadata and abstract
 */

import React, { useState, useEffect, useCallback, useRef } from 'react';
import PaperGraph from '../Brain/PaperGraph';
import { RelatedPanel } from './RelatedPanel';
import { DetailPanel } from './DetailPanel';
import type { PaperGraphData } from '../../../core/citation/CitationGraphBuilder';
import { bridgeRequest } from '../../utils/bridge';
import { getString } from '../../utils/locale';
import { toErrorMessage } from '../../utils/error';

type Status = 'idle' | 'building' | 'done' | 'error';

interface Props {
  seedItemId?: number | null;
}

export function PaperGraphWindow({ seedItemId }: Props): React.ReactElement {
  const [status, setStatus] = useState<Status>('idle');
  const [graphData, setGraphData] = useState<PaperGraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [selectedNodeId, setSelectedNodeId] = useState<number | null>(null);
  const versionRef = useRef(0);

  const buildGraph = useCallback(async (itemId: number, depth = 2): Promise<void> => {
    setStatus('building');
    setError(null);
    try {
      const data = await bridgeRequest<PaperGraphData>('citation.buildGraph', { itemId, depth });
      const hasNodes = !!data && (data.nodes?.length ?? 0) > 0;
      if (versionRef.current === 0 || hasNodes) {
        setGraphData(data);
        setStatus('done');
        // Auto-select seed node
        setSelectedNodeId(data ? (data.seedId ?? data.nodes[0]?.id ?? null) : null);
      } else {
        // Stale request — a newer one replaced it
      }
    } catch (e: any) {
      setError(toErrorMessage(e));
      setStatus('error');
    }
  }, []);

  // Initial graph build
  useEffect(() => {
    const seed = seedItemId ?? null;
    if (!seed) {
      // No seed: try to get the active item from Zotero
      try {
        const pane = Zotero.getActiveZoteroPane();
        const items = pane?.getSelectedItems?.() ?? [];
        const firstId = items.find((it: any) => it.isRegularItem?.())?.id ?? null;
        if (firstId) {
          const v = ++versionRef.current;
          buildGraph(firstId);
        } else {
          setStatus('done');
          setGraphData({ nodes: [], edges: [], seedId: 0 });
        }
      } catch {
        setStatus('done');
        setGraphData({ nodes: [], edges: [], seedId: 0 });
      }
      return;
    }
    const v = ++versionRef.current;
    buildGraph(seed);
  }, [seedItemId, buildGraph]);

  const handleNodeDoubleClick = useCallback((nodeId: number) => {
    const v = ++versionRef.current;
    buildGraph(nodeId);
  }, [buildGraph]);

  const handleOpenItem = useCallback((itemId: number) => {
    try {
      const pane = Zotero.getActiveZoteroPane();
      if (pane) pane.selectItem(itemId);
    } catch { /* no active pane */ }
  }, []);

  // Loading state
  if (status === 'idle' || status === 'building') {
    return (
      <div className="leadero-pg-layout">
        <div className="leadero-pg-left-panel" />
        <div className="leadero-pg-graph-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--fill-tertiary)', fontSize: 'var(--text-base)' }}>
            {getString('pg-building')}
          </div>
        </div>
        <div className="leadero-pg-right-panel leadero-scroll" />
      </div>
    );
  }

  // Error state
  if (status === 'error') {
    return (
      <div className="leadero-pg-layout">
        <div className="leadero-pg-left-panel" />
        <div className="leadero-pg-graph-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', flexDirection: 'column', gap: 'var(--space-2)' }}>
          <div style={{ color: 'var(--accent-red)' }}>{error}</div>
          <button className="leadero-pg-detail-btn leadero-pg-detail-btn-primary"
            onClick={() => seedItemId && buildGraph(seedItemId)}>
            {getString('btn-retry')}
          </button>
        </div>
        <div className="leadero-pg-right-panel leadero-scroll" />
      </div>
    );
  }

  // Empty state
  if (!graphData || graphData.nodes.length === 0) {
    return (
      <div className="leadero-pg-layout">
        <div className="leadero-pg-left-panel" />
        <div className="leadero-pg-graph-area" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ color: 'var(--fill-tertiary)', fontSize: 'var(--text-base)' }}>
            {getString('paper-graph-no-relations')}
          </div>
        </div>
        <div className="leadero-pg-right-panel leadero-scroll">
          <div className="leadero-pg-detail-empty">
            {getString('paper-graph-no-relations')}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="leadero-pg-layout">
      <RelatedPanel
        graphData={graphData}
        selectedNodeId={selectedNodeId}
        onSelect={setSelectedNodeId}
      />
      <div className="leadero-pg-graph-area">
        <PaperGraph
          nodes={graphData.nodes}
          edges={graphData.edges}
          onNodeClick={setSelectedNodeId}
          onNodeDoubleClick={handleNodeDoubleClick}
        />
      </div>
      <DetailPanel
        node={graphData.nodes.find(n => n.id === selectedNodeId) ?? null}
        onOpenItem={handleOpenItem}
      />
    </div>
  );
}
