/**
 * PaperGraphSection — Citation graph for item pane section.
 *
 * Runs in main XUL window (not iframe). Uses useLeaderoAPI() directly.
 * Compact mode for small section body.
 */

import React, { useEffect, useState, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import PaperGraph from '../Brain/PaperGraph';
import type { PaperGraphData } from '../../../core/citation/CitationGraphBuilder';

type Status = 'idle' | 'building' | 'done' | 'error';

interface Props {
  itemId: number;
}

export function PaperGraphSection({ itemId }: Props) {
  const api = useLeaderoAPI();
  const [status, setStatus] = useState<Status>('idle');
  const [graphData, setGraphData] = useState<PaperGraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  const buildGraph = useCallback(async (id: number) => {
    if (!api?.citation) return;
    setStatus('building');
    setError(null);
    try {
      const data = await api.citation.buildGraph(id, 2);
      if (!mountedRef.current) return;
      setGraphData(data);
      setStatus('done');
    } catch (e: any) {
      if (!mountedRef.current) return;
      setError(e?.message || String(e));
      setStatus('error');
    }
  }, [api]);

  useEffect(() => {
    mountedRef.current = true;
    buildGraph(itemId);
    return () => { mountedRef.current = false; };
  }, [itemId, buildGraph]);

  const handleNodeClick = useCallback((nodeId: number) => {
    try {
      const pane = Zotero.getActiveZoteroPane();
      if (pane) pane.selectItem(nodeId);
    } catch { /* no active pane */ }
  }, []);

  const handleNodeDoubleClick = useCallback((nodeId: number) => {
    buildGraph(nodeId);
  }, [buildGraph]);

  const handleRetry = useCallback(() => {
    buildGraph(itemId);
  }, [itemId, buildGraph]);

  const handleOpenFull = useCallback(() => {
    try {
      api?.graphWindow?.openGraph();
    } catch { /* ignore */ }
  }, [api]);

  if (status === 'idle' || status === 'building') {
    return (
      <div className="pg-section-loading">
        <div className="pg-section-spinner" />
        <span>{getString('paper-graph-building' as any)}</span>
      </div>
    );
  }

  if (status === 'error') {
    return (
      <div className="pg-section-error">
        <span>{error}</span>
        <button className="pg-section-retry" onClick={handleRetry}>
          {getString('paper-graph-retry' as any)}
        </button>
      </div>
    );
  }

  if (!graphData || graphData.nodes.length === 0) {
    return (
      <div className="pg-section-empty">
        {getString('paper-graph-no-relations' as any)}
      </div>
    );
  }

  return (
    <div className="pg-section-root">
      <div className="pg-section-toolbar">
        <span className="pg-section-info">
          {graphData.nodes.length} papers &middot; {graphData.edges.length} edges
        </span>
        <button className="pg-section-full-btn" onClick={handleOpenFull}>
          {getString('graph-section-open-full' as any)}
        </button>
      </div>
      <PaperGraph
        nodes={graphData.nodes}
        edges={graphData.edges}
        onNodeClick={handleNodeClick}
        onNodeDoubleClick={handleNodeDoubleClick}
        compact
      />
    </div>
  );
}
