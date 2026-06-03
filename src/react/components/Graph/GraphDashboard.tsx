import React, { useState, useEffect, useCallback } from 'react';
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
  const canBuild = mode === 'collection' ? !!selectedCollection : !!selectedItem;

  return (
    <div className="brain-graph-dashboard">
      {/* ── Header ── */}
      <div className="brain-graph-header">
        <div className="brain-graph-title-row">
          <h2>
            {getString('graph-dashboard-title' as any) || 'Paper Graph'}
          </h2>
          {/* Mode toggle — reuses brain-view-toggle */}
          <div className="brain-view-toggle">
            <button
              className={`brain-view-toggle-btn ${mode === 'collection' ? 'active' : ''}`}
              onClick={() => setMode('collection')}
            >
              {getString('graph-collection-mode' as any) || 'Collection'}
            </button>
            <button
              className={`brain-view-toggle-btn ${mode === 'single' ? 'active' : ''}`}
              onClick={() => setMode('single')}
            >
              {getString('graph-single-mode' as any) || 'Single Paper'}
            </button>
          </div>
        </div>

        {/* Controls row */}
        <div className="brain-graph-controls">
          {mode === 'collection' ? (
            <select
              className="brain-filter-select"
              value={selectedCollection || ''}
              onChange={e => {
                const v = e.target.value;
                handleCollectionChange(v ? Number(v) : null);
              }}
              style={{ maxWidth: 350 }}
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
            <div className={`brain-graph-paper-info ${!selectedItem ? 'empty' : ''}`}>
              {selectedItem
                ? `${selectedItem.firstCreator} — ${selectedItem.title} (${selectedItem.year || '?'})`
                : (getString('graph-select-paper' as any) || 'No paper selected')
              }
            </div>
          )}

          <button
            className="brain-btn brain-btn-primary"
            onClick={handleBuild}
            disabled={building || !canBuild}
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
          <div className="brain-empty">
            <div className="brain-empty-title">
              {autoDetectedId
                ? (getString('graph-building' as any) || 'Loading...')
                : (getString('graph-no-selection' as any) || 'Select a collection or paper to build graph')
              }
            </div>
          </div>
        )}

        {error && (
          <div className="brain-empty">
            <div className="brain-empty-title" style={{ color: 'var(--accent-red, #e5534b)' }}>
              {getString('graph-load-error' as any) || 'Error loading graph'}
            </div>
            <div className="brain-empty-desc">{error}</div>
            <button className="brain-btn" onClick={handleBuild} style={{ marginTop: 'var(--space-3)' }}>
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
        <div className="brain-graph-statusbar">
          <span>{getString('graph-nodes-count' as any) || 'Nodes'}: {nodes.length}</span>
          <span>{getString('graph-edges-count' as any) || 'Edges'}: {edges.length}</span>
        </div>
      )}
    </div>
  );
}

export default GraphDashboard;
