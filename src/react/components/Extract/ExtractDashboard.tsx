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
    <div style={{
      height: '100%',
      display: 'flex',
      flexDirection: 'column',
      background: 'var(--material-sidepane, #fff)',
      fontFamily: "'Segoe UI', system-ui, -apple-system, sans-serif",
    }}>
      {/* ── Header ── */}
      <div style={{
        flexShrink: 0,
        borderBottom: '1px solid var(--color-border, #e0e0e0)',
        padding: '12px 16px',
      }}>
        <h2 style={{
          margin: '0 0 10px 0',
          fontSize: 15,
          fontWeight: 600,
          color: 'var(--fill-primary, #1a1a1a)',
        }}>
          {getString('extract-dashboard-title' as any) || 'Extract References'}
        </h2>

        {/* Selected items */}
        <div style={{
          marginBottom: 10,
          padding: '8px 10px',
          borderRadius: 4,
          background: 'var(--material-inputfield, #f9f9f9)',
          border: '1px solid var(--color-border, #e0e0e0)',
          fontSize: 12,
          color: 'var(--fill-secondary, #666)',
          maxHeight: 60,
          overflow: 'auto',
        }}>
          {selectedItems.length > 0
            ? selectedItems.map((item, i) => (
              <div key={item.id}>
                {item.firstCreator} — {item.title} ({item.year || '?'})
                {i < selectedItems.length - 1 && <span style={{ color: 'var(--fill-quaternary, #ccc)' }}>, </span>}
              </div>
            ))
            : <span style={{ color: 'var(--fill-tertiary, #999)' }}>
                {getString('extract-selected-papers' as any) || 'Select papers in Zotero library'}
              </span>
          }
        </div>

        {/* Run button */}
        <button
          onClick={handleRun}
          disabled={running || selectedItems.length === 0}
          style={{
            padding: '6px 16px',
            borderRadius: 4,
            border: 'none',
            background: running || selectedItems.length === 0
              ? 'var(--fill-quarternary, #ccc)' : 'var(--accent-blue, #2ea8e5)',
            color: running || selectedItems.length === 0
              ? 'var(--fill-tertiary, #999)' : '#fff',
            cursor: running || selectedItems.length === 0 ? 'not-allowed' : 'pointer',
            fontSize: 13,
            fontWeight: 600,
          }}
        >
          {running
            ? (getString('extract-progress' as any) || 'Extracting...')
            : (getString('extract-btn-run' as any) || 'Extract & Relate')
          }
        </button>
      </div>

      {/* ── Results area ── */}
      <div style={{ flex: 1, overflow: 'auto', padding: '0 16px' }}>
        {error && (
          <div style={{ padding: '12px 0', color: '#dc2626', fontSize: 13 }}>
            {error}
          </div>
        )}

        {running && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            padding: 40, color: 'var(--fill-secondary, #666)', fontSize: 14,
          }}>
            {getString('extract-progress' as any) || 'Extracting references...'}
          </div>
        )}

        {summary && !running && (
          <div style={{ padding: '12px 0' }}>
            {/* Summary bar */}
            <div style={{
              display: 'flex', gap: 16, marginBottom: 12,
              padding: '8px 12px', borderRadius: 4,
              background: 'var(--material-inputfield, #f9f9f9)',
              fontSize: 12,
              color: 'var(--fill-secondary, #666)',
              borderBottom: '1px solid var(--color-border, #e0e0e0)',
            }}>
              <span>{getString('extract-matched' as any) || 'Matched'}: <b>{summary.matched}</b></span>
              <span style={{ color: 'var(--accent-green, #16a34a)' }}>
                {getString('extract-new-related' as any) || 'New'}: <b>{summary.newlyRelated}</b>
              </span>
              <span style={{ color: 'var(--fill-tertiary, #999)' }}>
                {getString('extract-already-related' as any) || 'Existed'}: <b>{summary.alreadyRelated}</b>
              </span>
            </div>

            {/* Result list */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
              {results.map((r, i) => (
                <div key={`${r.sourceItemId}-${r.targetItemId}-${i}`}
                  style={{
                    display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    padding: '8px 10px', borderRadius: 4,
                    border: '1px solid var(--color-border, #e0e0e0)',
                    fontSize: 12,
                  }}
                >
                  <div style={{ flex: 1, overflow: 'hidden' }}>
                    <span style={{ color: 'var(--fill-primary, #1a1a1a)', fontWeight: 500 }}>
                      {r.targetTitle}
                    </span>
                    {r.targetDOI && (
                      <span style={{ marginLeft: 8, color: 'var(--fill-tertiary, #999)', fontSize: 11 }}>
                        DOI: {r.targetDOI}
                      </span>
                    )}
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexShrink: 0 }}>
                    {r.wasAlreadyRelated ? (
                      <span style={{ color: 'var(--fill-tertiary, #999)', fontSize: 11 }}>
                        {getString('extract-already-related' as any) || 'Already related'}
                      </span>
                    ) : (
                      <span style={{ color: 'var(--accent-green, #16a34a)', fontSize: 11 }}>
                        {getString('extract-new-related' as any) || 'New related'}
                      </span>
                    )}
                    <button
                      onClick={() => handleRemoveRelated(r.sourceItemId, r.targetItemId)}
                      style={{
                        padding: '2px 8px', borderRadius: 3,
                        border: '1px solid var(--color-border, #e0e0e0)',
                        background: 'transparent', cursor: 'pointer',
                        fontSize: 11, color: '#dc2626',
                      }}
                    >
                      {getString('extract-remove-related' as any) || 'Remove'}
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {!running && !summary && !error && initialized && selectedItems.length === 0 && (
          <div style={{
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            height: '100%', color: 'var(--fill-tertiary, #999)', fontSize: 14,
          }}>
            {getString('extract-selected-papers' as any) || 'Select papers in Zotero library to extract references'}
          </div>
        )}
      </div>
    </div>
  );
}

export default ExtractDashboard;
