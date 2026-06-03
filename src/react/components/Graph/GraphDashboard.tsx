import React, { useState, useEffect, useCallback, useRef } from 'react';
import { getString } from '../../utils/locale';
import PaperGraph from '../Brain/PaperGraph';
import type { PaperNode, PaperEdge } from '../../../core/citation/CitationGraphBuilder';

// ── Types ──────────────────────────────────────────────────────────

interface CollectionInfo {
  id: number;
  name: string;
  numItems: number;
}

interface ItemInfo {
  id: number;
  title: string;
  firstCreator: string;
  date: string;
  year: number;
  doi: string;
}

type GraphMode = 'collection' | 'single';

// ── Bridge helper (same pattern as BrainDashboard) ─────────────────

async function graphRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

// ── Component ────────────────────────────────────────────────────────

export function GraphDashboard() {
  const [mode, setMode] = useState<GraphMode>('single');
  const [collections, setCollections] = useState<CollectionInfo[]>([]);
  const [selectedCollection, setSelectedCollection] = useState<number | null>(null);
  const [collectionItems, setCollectionItems] = useState<ItemInfo[]>([]);
  const [selectedItem, setSelectedItem] = useState<ItemInfo | null>(null);
  const [autoDetectedId, setAutoDetectedId] = useState<number | null>(null);
  const [nodes, setNodes] = useState<PaperNode[]>([]);
  const [edges, setEdges] = useState<PaperEdge[]>([]);
  const [building, setBuilding] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [initialized, setInitialized] = useState(false);

  // ── Load collections on mount ──
  useEffect(() => {
    graphRequest<CollectionInfo[]>('graph.getCollections').then(cols => {
      if (cols) setCollections(cols);
    }).catch(() => {});
  }, []);

  // ── Auto-detect selected item ──
  useEffect(() => {
    graphRequest<number>('graph.getSelectedItemId').then(id => {
      if (id) {
        setAutoDetectedId(id);
        // Auto-load graph for selected item
        graphRequest<ItemInfo>('graph.getItemInfo', { itemId: id }).then(info => {
          if (info) {
            setSelectedItem(info);
            buildSingleGraph(id);
          }
        }).catch(() => {});
      }
      setInitialized(true);
    }).catch(() => setInitialized(true));
  }, []);

  // ── Build graph for single paper ──
  const buildSingleGraph = useCallback(async (itemId: number) => {
    setBuilding(true);
    setError(null);
    try {
      const data = await graphRequest<{ nodes: PaperNode[]; edges: PaperEdge[] }>(
        'citation.buildGraph', { itemId, depth: 2 },
      );
      if (data) {
        setNodes(data.nodes);
        setEdges(data.edges);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setBuilding(false);
    }
  }, []);

  // ── Build graph for collection ──
  const buildCollectionGraph = useCallback(async () => {
    if (!selectedCollection) return;
    setBuilding(true);
    setError(null);
    try {
      const items = await graphRequest<ItemInfo[]>(
        'graph.getCollectionItems', { collectionId: selectedCollection },
      );
      if (items && items.length > 0) {
        setCollectionItems(items);
        const itemIds = items.map(i => i.id);
        const data = await graphRequest<{ nodes: PaperNode[]; edges: PaperEdge[] }>(
          'citation.buildCollectionGraph', { itemIds, depth: 2 },
        );
        if (data) {
          setNodes(data.nodes);
          setEdges(data.edges);
        }
      } else {
        setNodes([]);
        setEdges([]);
        setCollectionItems([]);
      }
    } catch (e: any) {
      setError(e.message || String(e));
    } finally {
      setBuilding(false);
    }
  }, [selectedCollection]);

  // ── Handle collection change ──
  const handleCollectionChange = useCallback((colId: number) => {
    setSelectedCollection(colId);
    setNodes([]);
    setEdges([]);
    setCollectionItems([]);
  }, []);

  // ── Handle build button ──
  const handleBuild = useCallback(() => {
    if (mode === 'collection' && selectedCollection) {
      buildCollectionGraph();
    } else if (mode === 'single' && selectedItem) {
      buildSingleGraph(selectedItem.id);
    }
  }, [mode, selectedCollection, selectedItem, buildCollectionGraph, buildSingleGraph]);

  // ── Handle node click — load that paper as seed ──
  const handleNodeClick = useCallback((itemId: number) => {
    setMode('single');
    graphRequest<ItemInfo>('graph.getItemInfo', { itemId }).then(info => {
      if (info) {
        setSelectedItem(info);
        buildSingleGraph(itemId);
      }
    }).catch(() => {});
  }, [buildSingleGraph]);

  // ── Render ──
  const hasGraph = nodes.length > 0;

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
        background: 'var(--material-sidepane, #fff)',
      }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
          <h2 style={{ margin: 0, fontSize: 15, fontWeight: 600, color: 'var(--fill-primary, #1a1a1a)' }}>
            {getString('graph-dashboard-title' as any) || 'Paper Graph'}
          </h2>
          {/* Mode toggle */}
          <div style={{ display: 'flex', gap: 4, fontSize: 12 }}>
            <button
              onClick={() => setMode('collection')}
              style={{
                padding: '4px 12px',
                borderRadius: 4,
                border: mode === 'collection' ? '1px solid var(--accent-blue, #2ea8e5)' : '1px solid var(--color-border, #e0e0e0)',
                background: mode === 'collection' ? 'var(--accent-blue, #2ea8e5)' : 'transparent',
                color: mode === 'collection' ? '#fff' : 'var(--fill-secondary, #666)',
                cursor: 'pointer',
                fontWeight: mode === 'collection' ? 600 : 400,
              }}
            >
              {getString('graph-collection-mode' as any) || 'Collection'}
            </button>
            <button
              onClick={() => setMode('single')}
              style={{
                padding: '4px 12px',
                borderRadius: 4,
                border: mode === 'single' ? '1px solid var(--accent-blue, #2ea8e5)' : '1px solid var(--color-border, #e0e0e0)',
                background: mode === 'single' ? 'var(--accent-blue, #2ea8e5)' : 'transparent',
                color: mode === 'single' ? '#fff' : 'var(--fill-secondary, #666)',
                cursor: 'pointer',
                fontWeight: mode === 'single' ? 600 : 400,
              }}
            >
              {getString('graph-single-mode' as any) || 'Single Paper'}
            </button>
          </div>
        </div>

        {/* Controls row */}
        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          {mode === 'collection' ? (
            <select
              value={selectedCollection || ''}
              onChange={e => {
                const v = e.target.value;
                handleCollectionChange(v ? Number(v) : null);
              }}
              style={{
                flex: 1,
                padding: '6px 10px',
                borderRadius: 4,
                border: '1px solid var(--color-border, #e0e0e0)',
                background: 'var(--material-sidepane, #fff)',
                color: 'var(--fill-primary, #1a1a1a)',
                fontSize: 13,
                maxWidth: 350,
              }}
            >
              <option value="">
                {getString('graph-select-collection' as any) || 'Select collection...'}
              </option>
              {collections.map(col => (
                <option key={col.id} value={col.id}>
                  {col.name} ({col.numItems})
                </option>
              ))}
            </select>
          ) : (
            <div style={{
              flex: 1,
              padding: '6px 10px',
              borderRadius: 4,
              border: '1px solid var(--color-border, #e0e0e0)',
              background: 'var(--material-inputfield, #f9f9f9)',
              fontSize: 13,
              maxWidth: 350,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              color: selectedItem ? 'var(--fill-primary, #1a1a1a)' : 'var(--fill-tertiary, #999)',
            }}>
              {selectedItem
                ? `${selectedItem.firstCreator} — ${selectedItem.title} (${selectedItem.year || '?'})`
                : (getString('graph-select-paper' as any) || 'No paper selected')
              }
            </div>
          )}

          <button
            onClick={handleBuild}
            disabled={building || (mode === 'collection' ? !selectedCollection : !selectedItem)}
            style={{
              padding: '6px 16px',
              borderRadius: 4,
              border: 'none',
              background: building || (mode === 'collection' ? !selectedCollection : !selectedItem)
                ? 'var(--fill-quaternary, #ccc)' : 'var(--accent-blue, #2ea8e5)',
              color: building || (mode === 'collection' ? !selectedCollection : !selectedItem)
                ? 'var(--fill-tertiary, #999)' : '#fff',
              cursor: building || (mode === 'collection' ? !selectedCollection : !selectedItem)
                ? 'not-allowed' : 'pointer',
              fontSize: 13,
              fontWeight: 600,
              whiteSpace: 'nowrap',
            }}
          >
            {building
              ? (getString('graph-building' as any) || 'Building...')
              : (getString('graph-build-graph' as any) || 'Build Graph')
            }
          </button>
        </div>
      </div>

      {/* ── Graph area ── */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {!hasGraph && !building && !error && initialized && (
          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'var(--fill-tertiary, #999)', fontSize: 14,
          }}>
            {autoDetectedId
              ? (getString('graph-building' as any) || 'Loading...')
              : (getString('graph-no-selection' as any) || 'Select a collection or paper to build graph')
            }
          </div>
        )}

        {error && (
          <div style={{
            position: 'absolute', inset: 0,
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: 8,
          }}>
            <span style={{ color: '#dc2626', fontSize: 13 }}>{getString('graph-load-error' as any) || 'Error loading graph'}</span>
            <span style={{ color: 'var(--fill-secondary, #666)', fontSize: 12 }}>{error}</span>
            <button
              onClick={handleBuild}
              style={{
                padding: '4px 12px', borderRadius: 4, border: '1px solid var(--color-border, #e0e0e0)',
                background: 'transparent', cursor: 'pointer', fontSize: 12,
                color: 'var(--fill-primary, #1a1a1a)',
              }}
            >
              {getString('graph-retry' as any) || 'Retry'}
            </button>
          </div>
        )}

        {hasGraph && (
          <PaperGraph nodes={nodes} edges={edges} onNodeClick={handleNodeClick} />
        )}
      </div>

      {/* ── Status bar ── */}
      {hasGraph && (
        <div style={{
          flexShrink: 0,
          borderTop: '1px solid var(--color-border, #e0e0e0)',
          padding: '6px 16px',
          fontSize: 11,
          color: 'var(--fill-secondary, #666)',
          display: 'flex',
          alignItems: 'center',
          gap: 16,
          background: 'var(--material-sidepane, #fff)',
        }}>
          <span>{getString('graph-nodes-count' as any) || 'Nodes'}: {nodes.length}</span>
          <span>{getString('graph-edges-count' as any) || 'Edges'}: {edges.length}</span>
        </div>
      )}
    </div>
  );
}

export default GraphDashboard;
