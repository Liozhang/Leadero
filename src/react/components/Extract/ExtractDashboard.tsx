import React, { useState, useEffect, useCallback } from 'react';
import { getString } from '../../utils/locale';

// ── Types ──────────────────────────────────────────────────────────

interface ItemInfo {
  id: number;
  title: string;
  firstCreator: string;
  date: string;
  year: number;
  doi: string;
}

interface ExtractResult {
  sourceItemId: number;
  targetItemId: number;
  targetTitle: string;
  targetDOI?: string;
  wasAlreadyRelated: boolean;
}

interface ExtractSummary {
  totalReferences: number;
  matched: number;
  newlyRelated: number;
  alreadyRelated: number;
  results: ExtractResult[];
}

// ── Bridge helper ──────────────────────────────────────────────────

async function extractRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

// ── Component ──────────────────────────────────────────────────────

export function ExtractDashboard() {
  const [selectedItems, setSelectedItems] = useState<ItemInfo[]>([]);
  const [results, setResults] = useState<ExtractResult[]>([]);
  const [summary, setSummary] = useState<ExtractSummary | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  // ── Load selected items on mount ──
  useEffect(() => {
    extractRequest<ItemInfo[]>('extract.get').then(items => {
      if (items) setSelectedItems(items);
      setInitialized(true);
    }).catch(() => setInitialized(true));
  }, []);

  // ── Run extraction ──
  const handleRun = useCallback(async () => {
    if (selectedItems.length === 0) return;
    setRunning(true);
    setError(null);
    setResults([]);
    setSummary(null);
    try {
      const itemIds = selectedItems.map(i => i.id);
      const data = await extractRequest<ExtractSummary>('extract.run', { itemIds });
      if (data) {
        setSummary(data);
        setResults(data.results);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setRunning(false);
    }
  }, [selectedItems]);

  // ── Remove related link ──
  const handleRemoveRelated = useCallback(async (sourceId: number, targetId: number) => {
    try {
      const ok = await extractRequest<boolean>('extract.removeRelated', { sourceId, targetId });
      if (ok) {
        setResults(prev => prev.map(r =>
          r.sourceItemId === sourceId && r.targetItemId === targetId
            ? { ...r, wasAlreadyRelated: false }
            : r,
        ));
      }
    } catch (e: any) {
      setError(e.message || String(e));
    }
  }, []);

  // ── Render ──
  return (
    <div className="brain-extract-dashboard">
      {/* ── Header ── */}
      <div className="brain-extract-header">
        <h2>
          {getString('extract-dashboard-title' as any) || 'Extract References'}
        </h2>

        {/* Selected items */}
        <div className="brain-extract-selected">
          {selectedItems.length > 0
            ? selectedItems.map((item, i) => (
              <span key={item.id}>
                {item.firstCreator} — {item.title} ({item.year || '?'})
                {i < selectedItems.length - 1 && <span className="extract-item-sep">, </span>}
              </span>
            ))
            : <span className="extract-empty-hint">
                {getString('extract-selected-papers' as any) || 'Select papers in Zotero library'}
              </span>
          }
        </div>

        {/* Run button */}
        <button
          className="brain-btn brain-btn-primary"
          onClick={handleRun}
          disabled={running || selectedItems.length === 0}
        >
          {running
            ? (getString('extract-progress' as any) || 'Extracting...')
            : (getString('extract-btn-run' as any) || 'Extract & Relate')
          }
        </button>
      </div>

      {/* ── Results area ── */}
      <div className="brain-extract-content">
        {error && (
          <div className="brain-error-banner" onClick={() => setError(null)}>
            {error}
          </div>
        )}

        {running && (
          <div className="brain-empty">
            <div className="brain-spinner" />
            <div style={{ marginTop: 'var(--space-3)' }}>
              {getString('extract-progress' as any) || 'Extracting references...'}
            </div>
          </div>
        )}

        {summary && !running && (
          <>
            {/* Summary bar */}
            <div className="brain-extract-summary">
              <span>{getString('extract-matched' as any) || 'Matched'}: <b>{summary.matched}</b></span>
              <span className="new-related">
                {getString('extract-new-related' as any) || 'New'}: <b>{summary.newlyRelated}</b>
              </span>
              <span className="already-related">
                {getString('extract-already-related' as any) || 'Existed'}: <b>{summary.alreadyRelated}</b>
              </span>
            </div>

            {/* Result list */}
            <div className="brain-extract-results">
              {results.map((r, i) => (
                <div key={`${r.sourceItemId}-${r.targetItemId}-${i}`} className="brain-extract-result-row">
                  <div className="brain-extract-result-info">
                    <span className="brain-extract-result-title">{r.targetTitle}</span>
                    {r.targetDOI && (
                      <span className="brain-extract-result-doi">DOI: {r.targetDOI}</span>
                    )}
                  </div>
                  <div className="brain-extract-result-actions">
                    <span className={`brain-extract-status-chip ${r.wasAlreadyRelated ? 'existed' : 'new'}`}>
                      {r.wasAlreadyRelated
                        ? (getString('extract-already-related' as any) || 'Already related')
                        : (getString('extract-new-related' as any) || 'New related')
                      }
                    </span>
                    <button
                      className="brain-btn brain-btn-danger"
                      onClick={() => handleRemoveRelated(r.sourceItemId, r.targetItemId)}
                      style={{ padding: 'var(--space-0-5) var(--space-2)', fontSize: 'var(--text-2xs)' }}
                    >
                      {getString('extract-remove-related' as any) || 'Remove'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}

        {!running && !summary && !error && initialized && selectedItems.length === 0 && (
          <div className="brain-empty">
            <div className="brain-empty-title">
              {getString('extract-selected-papers' as any) || 'Select papers in Zotero library to extract references'}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ExtractDashboard;
