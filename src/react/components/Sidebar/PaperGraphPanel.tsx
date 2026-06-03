/**
 * PaperGraphPanel — Connected Papers-style citation graph for reader sidebar.
 *
 * Displays the PaperGraph d3-force visualization for the current PDF.
 * Calls citation.resolve() and citation.buildGraph() via API bridge.
 */

import React, { useEffect, useState, useCallback } from 'react';
import { useAtomValue } from 'jotai';
import { readerItemAtom } from '../../atoms/reader';
import { getString } from '../../utils/locale';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import type { PaperGraphData } from '../../../core/citation/CitationGraphBuilder';
import type { ResolutionSummary } from '../../../core/citation/CitationResolver';

type BuildStatus = 'idle' | 'resolving' | 'building' | 'done' | 'error';

export function PaperGraphPanel({ itemId: propItemId }: { itemId?: number | null }) {
  const api = useLeaderoAPI();
  const readerItemIdFromAtom = useAtomValue(readerItemAtom);
  const readerItemId = propItemId ?? readerItemIdFromAtom;
  const [status, setStatus] = useState<BuildStatus>('idle');
  const [summary, setSummary] = useState<ResolutionSummary | null>(null);
  const [graph, setGraph] = useState<PaperGraphData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [paperTitle, setPaperTitle] = useState<string>('');

  // Read paper title from Zotero
  useEffect(() => {
    if (!readerItemId) return;
    try {
      const item = (window as any).Zotero?.Items?.get(readerItemId);
      if (item) {
        setPaperTitle(item.getField('title') || `Item ${readerItemId}`);
      }
    } catch {}
  }, [readerItemId]);

  const buildGraph = useCallback(async (force = false) => {
    if (!api?.citation || !readerItemId) return;

    setStatus('resolving');
    setError(null);
    setSummary(null);
    setGraph(null);

    try {
      // Step 1: Resolve citations (force=true on retry to bypass existing-relations guard)
      const res = await api.citation.resolve(readerItemId, force);
      setSummary(res);

      // Step 2: Build graph
      setStatus('building');
      const g = await api.citation.buildGraph(readerItemId, 2);
      setGraph(g);
      setStatus('done');
    } catch (e: any) {
      setError(e?.message || String(e));
      setStatus('error');
    }
  }, [api, readerItemId]);

  // Lazy-load PaperGraph component on demand
  const [PaperGraphComp, setPaperGraphComp] = useState<React.ComponentType<{ nodes: import('../../../core/citation/CitationGraphBuilder').PaperNode[]; edges: import('../../../core/citation/CitationGraphBuilder').PaperEdge[] }> | null>(null);

  useEffect(() => {
    if (status === 'building' || status === 'done') {
      if (!PaperGraphComp) {
        import('../Brain/PaperGraph').then(mod => {
          setPaperGraphComp(() => mod.default);
        }).catch((err) => {
          setError(err?.message || String(err));
          setStatus('error');
        });
      }
    }
  }, [status, PaperGraphComp]);

  if (!readerItemId) {
    return (
      <div className="paper-graph-panel">
        <div className="paper-graph-empty">
          {getString('paper-graph-no-pdf')}
        </div>
      </div>
    );
  }

  return (
    <div className="paper-graph-panel">
      {/* Header info */}
      <div className="paper-graph-header">
        <div className="paper-graph-paper-title">{paperTitle}</div>
      </div>

      {/* Controls */}
      <div className="paper-graph-controls">
        <button
          className="paper-graph-build-btn"
          onClick={() => buildGraph(status !== 'idle')}
          disabled={status === 'resolving' || status === 'building'}
        >
          {status === 'resolving' ? getString('paper-graph-resolving')
            : status === 'building' ? getString('paper-graph-building')
            : status === 'done' ? getString('paper-graph-build')
            : getString('paper-graph-build')}
        </button>
      </div>

      {/* Status messages */}
      {status === 'resolving' && (
        <div className="paper-graph-status">{getString('paper-graph-resolving-desc')}</div>
      )}
      {status === 'building' && (
        <div className="paper-graph-status">{getString('paper-graph-building-desc')}</div>
      )}

      {/* Resolution summary */}
      {summary && (
        <div className="paper-graph-summary">
          <div className="paper-graph-summary-title">{getString('paper-graph-summary')}</div>
          <div className="paper-graph-summary-grid">
            <span>{getString('paper-graph-total-refs')}: {summary.totalReferences}</span>
            <span>{getString('paper-graph-resolved-local')}: {summary.resolvedLocal}</span>
            <span>{getString('paper-graph-resolved-remote')}: {summary.resolvedRemote}</span>
            <span>{getString('paper-graph-relations-created')}: {summary.relationsCreated}</span>
          </div>
        </div>
      )}

      {/* Error */}
      {status === 'error' && (
        <div className="paper-graph-error">
          <span>{error}</span>
          <button className="paper-graph-retry-btn" onClick={() => buildGraph(true)}>
            {getString('paper-graph-retry')}
          </button>
        </div>
      )}

      {/* Graph visualization */}
      {graph && graph.nodes.length > 0 && PaperGraphComp && (
        <div className="paper-graph-viz-container">
          <PaperGraphComp nodes={graph.nodes} edges={graph.edges} />
        </div>
      )}

      {graph && graph.nodes.length === 0 && status === 'done' && (
        <div className="paper-graph-empty">
          {getString('paper-graph-no-relations')}
        </div>
      )}
    </div>
  );
}