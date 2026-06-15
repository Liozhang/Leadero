import React, { useState, useEffect, useCallback, useRef } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import { SearchableSelect } from '../ui/SearchableSelect';
import Button from '../ui/Button';
import ForceGraph from './ForceGraph';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';
import {
  BarChartIconSvg, LightbulbIconSvg, ShareNetworkIconSvg,
  GridViewIconSvg, ListViewIconSvg, CheckSmallIconSvg,
  PlayFillIconSvg, StopCircleIconSvg, XIconSvg,
} from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';

type ViewType = 'overview' | 'concepts' | 'insights';

interface BrainStats {
  totalKnowledge: number;
  totalRelations: number;
  processedItems: number;
  totalLibraryItems: number;
  recentNew: number;
  byDomain: Record<string, number>;
  byLevel: Record<string, number>;
}

const bridge = (): PostMessageBridge => (window as any).__bridge;

/** Unwrap bridge response: { success, data } → data, or null on failure.
 *  Throws with error string if bridge returns an explicit error. */
async function brainRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

const NAV_ITEMS: { id: ViewType; icon: React.FC; labelKey: string }[] = [
  { id: 'overview', icon: BarChartIconSvg, labelKey: 'brain-nav-overview' },
  { id: 'concepts', icon: LightbulbIconSvg, labelKey: 'brain-nav-concepts' },
  { id: 'insights', icon: ShareNetworkIconSvg, labelKey: 'brain-nav-insights' },
];

const LEVEL_NAMES = (level: string): string => level;

const LEVEL_TOOLTIPS: Record<string, string> = {
  L1: 'L1 — Instance',
  L2: 'L2 — Concept',
  L3: 'L3 — Pattern',
  L4: 'L4 — Paradigm',
};

/** Hook wrapper that defers getString to render phase (avoids module-top-level locale issue). */
function useTypeName(): (type: string) => string {
  return useCallback((type: string): string => {
    const val = getString(`brain-knowledge-type-${type}` as any);
    return val.startsWith('leadero-brain-knowledge-type-') ? type : val;
  }, []);
}

const DEFAULT_LEVEL = 'L2';
const DEFAULT_TYPE = 'method';

export function BrainDashboard(): React.ReactElement {
  const getTypeName = useTypeName();
  const [view, setView] = useState<ViewType>('overview');
  const [stats, setStats] = useState<BrainStats | null>(null);
  const [loading, setLoading] = useState(true);

  // Lifted extraction state — survives tab switches
  const [extractionStatus, setExtractionStatus] = useState<'idle' | 'running' | 'complete'>('idle');
  const [extractionProgress, setExtractionProgress] = useState({ done: 0, total: 0 });
  const [extractionResult, setExtractionResult] = useState<{ processed: number; failed: number; newConcepts: number; partial?: number; failReasons?: string[] } | null>(null);

  const fetchStats = useCallback(async () => {
    try {
      const result = await brainRequest<BrainStats>('brain.getStats');
      if (result) setStats(result);
    } catch { /* bridge error */ }
    setLoading(false);
  }, []);

  useEffect(() => { fetchStats(); }, [fetchStats]);

  // Subscribe to extraction progress at dashboard level (survives tab switches)
  useEffect(() => {
    const unsubProgress = bridge().on('brain.extractionProgress', (payload: any) => {
      setExtractionProgress({ done: payload.done, total: payload.total });
    });

    const unsubComplete = bridge().on('brain.extractionComplete', (payload: any) => {
      setExtractionStatus('complete');
      setExtractionResult(payload);
      fetchStats();
    });

    return () => { unsubProgress(); unsubComplete(); };
  }, [fetchStats]);

  return (
    <div className="brain-dashboard">
      <nav className="brain-nav">
        <div className="brain-nav-header">{getString('brain-dash-title')}</div>
        {NAV_ITEMS.map(item => (
          <button
            key={item.id}
            className={`brain-nav-item ${view === item.id ? 'active' : ''}`}
            onClick={() => setView(item.id)}
          >
            <item.icon />
            <span>{getString(item.labelKey)}</span>
          </button>
        ))}
        <div className="brain-nav-spacer" />
        {stats && (
          <div className="brain-nav-stats">
            {stats.totalKnowledge} {getString('brain-stats-concepts')} · {stats.totalRelations} {getString('brain-stats-relations')} · {Object.keys(stats.byDomain).length} {getString('brain-stats-domains')}
          </div>
        )}
        {extractionStatus === 'running' && (
          <div className="brain-nav-extraction-badge">
            <div className="leadero-spinner leadero-spinner-sm" />
            {extractionProgress.done}/{extractionProgress.total}
          </div>
        )}
      </nav>

      <main className="brain-content">
        {loading ? (
          <div className="leadero-empty">
            <div className="leadero-spinner" />
            <div className="brain-loading-text">{getString('brain-loading')}</div>
          </div>
        ) : (
          <>
            {view === 'overview' && (
              <BrainOverview
                stats={stats}
                onNavigate={setView}
                onRefresh={fetchStats}
                extractionStatus={extractionStatus}
                extractionProgress={extractionProgress}
                extractionResult={extractionResult}
                onSetExtractionStatus={setExtractionStatus}
                onSetExtractionProgress={setExtractionProgress}
                onSetExtractionResult={setExtractionResult}
              />
            )}
            {view === 'concepts' && <BrainConceptsTab />}
            {view === 'insights' && <BrainInsightsTab />}
          </>
        )}
      </main>
    </div>
  );
}

/* ── Overview ── */
function BrainOverview({ stats, onNavigate, onRefresh, extractionStatus, extractionProgress, extractionResult, onSetExtractionStatus, onSetExtractionProgress, onSetExtractionResult }: {
  stats: BrainStats | null;
  onNavigate: (v: ViewType) => void;
  onRefresh: () => void;
  extractionStatus: 'idle' | 'running' | 'complete';
  extractionProgress: { done: number; total: number };
  extractionResult: { processed: number; failed: number; newConcepts: number; partial?: number; failReasons?: string[] } | null;
  onSetExtractionStatus: (s: 'idle' | 'running' | 'complete') => void;
  onSetExtractionProgress: (p: { done: number; total: number }) => void;
  onSetExtractionResult: (r: { processed: number; failed: number; newConcepts: number; partial?: number; failReasons?: string[] } | null) => void;
}): React.ReactElement {
  const s = stats ?? { totalKnowledge: 0, totalRelations: 0, processedItems: 0, totalLibraryItems: 0, recentNew: 0, byDomain: {}, byLevel: {} };
  const l3plus = (s.byLevel?.L3 || 0) + (s.byLevel?.L4 || 0);
  const pct = s.totalKnowledge > 0 ? Math.round((l3plus / s.totalKnowledge) * 100) : 0;
  const domainCount = Object.keys(s.byDomain || {}).length;

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-overview-title')}</h2>
        <p>{getString('brain-overview-desc')}</p>
      </div>

      <div className="brain-stats-grid">
        <div className="leadero-stat-card primary">
          <span className="stat-label">{getString('brain-stat-total')}</span>
          <span className="stat-value">{s.totalKnowledge}</span>
          <span className="stat-sub">{getString('brain-stat-recent-new', { count: s.recentNew })}</span>
        </div>
        <div className="leadero-stat-card">
          <span className="stat-label">{getString('brain-stat-relations')}</span>
          <span className="stat-value">{s.totalRelations}</span>
          <span className="stat-sub">{getString('brain-stat-domains-count', { count: domainCount })}</span>
        </div>
        <div className="leadero-stat-card">
          <span className="stat-label">{getString('brain-stat-processed')}</span>
          <span className="stat-value">{s.processedItems}</span>
          <span className="stat-sub">{getString('brain-stat-total-items', { count: s.totalLibraryItems })}</span>
        </div>
        <div className="leadero-stat-card">
          <span className="stat-label">{getString('brain-stat-abstract')}</span>
          <span className="stat-value">{l3plus}</span>
          <span className="stat-sub">L3+ {pct}%</span>
        </div>
      </div>

      <div className="brain-progress-section">
        <div className="brain-progress-label">
          <span>{getString('brain-progress-label')}</span>
          <span>L3+ {pct}%</span>
        </div>
        <div className="brain-progress-bar">
          <div className="brain-progress-fill" style={{ width: `${pct}%` }} />
        </div>
      </div>

      <div className="brain-activity-section">
        <h3>{getString('brain-recent-extractions')}</h3>
        <BrainRecentActivity />
      </div>

      <ExtractionPanel
        stats={s}
        onRefresh={onRefresh}
        status={extractionStatus}
        progress={extractionProgress}
        result={extractionResult}
        onSetStatus={onSetExtractionStatus}
        onSetProgress={onSetExtractionProgress}
        onSetResult={onSetExtractionResult}
      />

      <div className="brain-cta-area">
        <Button size="md" variant="solid" onClick={() => onNavigate('concepts')}>
          {getString('brain-browse-all')}
        </Button>
      </div>
    </>
  );
}

function BrainRecentActivity(): React.ReactElement {
  const [concepts, setConcepts] = useState<any[]>([]);
  useEffect(() => {
    (async () => {
      try {
        const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
          query: '',
          filters: {},
          page: 1,
          pageSize: 8,
        });
        if (result?.items) setConcepts(result.items);
      } catch { /* silent */ }
    })();
  }, []);

  if (concepts.length === 0) {
    return <div className="leadero-empty-desc">{getString('brain-no-extractions')}</div>;
  }

  return (
    <div className="brain-activity-list">
      {concepts.map(c => (
        <div key={c.id} className="brain-activity-item">
          <div className={`brain-activity-dot level-${c.level || DEFAULT_LEVEL}`} />
          <span className="brain-activity-concept">{c.concept}</span>
          <span className="brain-activity-domain">{c.domain || '—'}</span>
          <span className="brain-activity-time">
            {c.createdAt ? new Date(c.createdAt).toLocaleDateString() : ''}
          </span>
        </div>
      ))}
    </div>
  );
}

/* ── Concepts Tab (merged Concept Browser + Content Manager) ── */
function BrainConceptsTab(): React.ReactElement {
  const getTypeName = useTypeName();
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('');
  const [filterItemId, setFilterItemId] = useState<number | undefined>(undefined);
  const [filterCollectionId, setFilterCollectionId] = useState<number | undefined>(undefined);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<any[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [processedItems, setProcessedItems] = useState<Array<{ id: number; title: string }>>([]);
  const [collections, setCollections] = useState<Array<{ id: number; name: string }>>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [viewMode, setViewMode] = useState<'card' | 'table'>('card');
  const [showHidden, setShowHidden] = useState(false);
  const [detailTarget, setDetailTarget] = useState<any>(null);
  const [detailData, setDetailData] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const pageSize = 12;

  const search = useCallback(async (q: string, d: string, p: number, fItemId?: number, fColId?: number, hidden?: boolean) => {
    try {
      const filters: Record<string, any> = {};
      if (d) filters.domain = d;
      if (fItemId != null) filters.itemId = fItemId;
      if (fColId != null) filters.collectionId = fColId;
      if (hidden) filters.showHidden = true;
      const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
        query: q,
        filters,
        page: p,
        pageSize,
      });
      if (result) {
        setItems(result.items || []);
        setTotal(result.total || 0);
      }
    } catch { /* silent */ }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        const d = await brainRequest<string[]>('brain.getAllDomains');
        if (Array.isArray(d)) setDomains(d.map((x: any) => x.domain || x));
      } catch { /* silent */ }
      try {
        const pi = await brainRequest<Array<{ id: number; title: string }>>('brain.getProcessedItems');
        if (Array.isArray(pi)) setProcessedItems(pi);
      } catch { /* silent */ }
      try {
        const c = await brainRequest<Array<{ id: number; name: string }>>('brain.getCollections');
        if (Array.isArray(c)) setCollections(c);
      } catch { /* silent */ }
    })();
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => { search(query, domain, page, filterItemId, filterCollectionId, showHidden); }, 300);
    return () => clearTimeout(timer);
  }, [query, domain, page, filterItemId, filterCollectionId, showHidden, search]);

  const totalPages = Math.ceil(total / pageSize);

  const handleToggleHidden = async (id: number, hidden: boolean) => {
    try {
      const res = await brainRequest<{ success: boolean }>('brain.toggleHidden', { id, hidden });
      if (res) {
        setItems(prev => prev.map(c => c.id === id ? { ...c, isHidden: hidden } : c));
      }
    } catch { /* silent */ }
  };

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const openDetail = async (concept: any) => {
    setDetailTarget(concept);
    setDetailData(null);
    setDetailLoading(true);
    try {
      const result = await brainRequest<any>('brain.getConceptDetail', { id: concept.id });
      if (result) setDetailData(result);
    } catch { /* silent */ }
    setDetailLoading(false);
  };

  const toggleAll = () => {
    if (selected.size === items.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(items.map(i => i.id)));
    }
  };

  const deleteSelected = async () => {
    if (selected.size === 0) return;
    try {
      const res = await brainRequest<{ success: boolean }>('brain.deleteKnowledge', { ids: Array.from(selected) });
      if (res) {
        setSelected(new Set());
        search(query, domain, page, filterItemId, filterCollectionId, showHidden);
      }
    } catch { /* silent */ }
  };

  const exportSelected = async () => {
    try {
      const ids = selected.size > 0 ? Array.from(selected) : undefined;
      const result = await brainRequest<any>('brain.exportKnowledge', { ids, format: 'json' });
      if (result) {
        const dataStr = typeof result === 'string' ? result : JSON.stringify(result, null, 2);
        const blob = new Blob([dataStr], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `brain-export-${Date.now()}.json`;
        a.click();
        URL.revokeObjectURL(url);
      }
    } catch { /* silent */ }
  };

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-concepts-title')}</h2>
        <p>{getString('brain-concepts-desc')}</p>
      </div>

      <div className="brain-search-bar">
        <input
          className="brain-search-input"
          placeholder={getString('brain-search-placeholder')}
          value={query}
          onChange={e => { setQuery(e.target.value); setPage(1); }}
        />
        <select
          className="brain-filter-select"
          value={domain}
          onChange={e => { setDomain(e.target.value); setPage(1); }}
        >
          <option value="">{getString('brain-all-domains')}</option>
          {domains.map(d => <option key={d} value={d}>{d}</option>)}
        </select>
        <SearchableSelect
          options={processedItems.map(item => ({ id: item.id, label: item.title }))}
          value={filterItemId}
          onChange={v => { setFilterItemId(v as number | undefined); setFilterCollectionId(undefined); setPage(1); }}
          placeholder={getString('brain-filter-item')}
        />
        <SearchableSelect
          options={collections.map(c => ({ id: c.id, label: c.name }))}
          value={filterCollectionId}
          onChange={v => { setFilterCollectionId(v as number | undefined); setFilterItemId(undefined); setPage(1); }}
          placeholder={getString('brain-filter-collection')}
        />
        <div className="brain-view-toggle">
          <button
            className={`brain-view-toggle-btn ${viewMode === 'card' ? 'active' : ''}`}
            onClick={() => setViewMode('card')}
            title={getString('brain-view-card')}
          >
            <GridViewIconSvg size={ICON.sm} />
          </button>
          <button
            className={`brain-view-toggle-btn ${viewMode === 'table' ? 'active' : ''}`}
            onClick={() => setViewMode('table')}
            title={getString('brain-view-table')}
          >
            <ListViewIconSvg size={ICON.sm} />
          </button>
        </div>
        <label className="brain-checkbox-label brain-show-hidden-toggle">
          <input type="checkbox" checked={showHidden} onChange={e => { setShowHidden(e.target.checked); setPage(1); }} />
          {getString('brain-show-hidden')}
        </label>
      </div>
      {selected.size > 0 && (
        <div className="brain-cm-toolbar">
          <label className="brain-checkbox-label">
            <input type="checkbox" checked={selected.size === items.length && items.length > 0} onChange={toggleAll} />
            {getString('brain-selected-count', { count: selected.size })}
          </label>
          <Button size="md" variant="outline" className="danger" onClick={deleteSelected}>
            {getString('brain-remove-selected')}
          </Button>
          <Button size="md" variant="outline" onClick={exportSelected}>
            {getString('brain-export')}
          </Button>
          <span className="brain-flex-1" />
          <span className="brain-total-count">{getString('brain-total-count', { count: total })}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="leadero-empty">
          <div className="leadero-empty-title">{getString('brain-no-concepts')}</div>
          <div className="leadero-empty-desc">{getString('brain-no-concepts-desc')}</div>
        </div>
      ) : viewMode === 'card' ? (
        /* ── Card View ── */
        <div className="brain-concept-grid">
          {items.map(c => (
            <div key={c.id} className={`brain-concept-card ${c.isHidden ? 'brain-concept-hidden' : ''}`} onClick={() => openDetail(c)}>
              <div className="brain-insights-close" onClick={e => e.stopPropagation()}>
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
              </div>
              <div className="brain-concept-header">
                <span className="brain-concept-name">{c.concept}</span>
                <span className={`brain-concept-level ${c.level || DEFAULT_LEVEL}`} title={LEVEL_TOOLTIPS[c.level || DEFAULT_LEVEL] || c.level}>
                  {c.level || DEFAULT_LEVEL}
                </span>
                {(c as any).knowledgeType && (
                  <span className={`brain-concept-type type-${(c as any).knowledgeType}`} title={getTypeName((c as any).knowledgeType)}>
                    {getTypeName((c as any).knowledgeType)}
                  </span>
                )}
              </div>
              {c.description && <div className="brain-concept-desc">{c.description}</div>}
              <div className="brain-concept-meta">
                {c.domain && <span className="brain-concept-domain">{c.domain}</span>}
                {c.confidence != null && (
                  <span className="brain-concept-confidence">
                    {getString('brain-confidence')} {(c.confidence * 100).toFixed(0)}%
                  </span>
                )}
                {c.sourceTitle && (
                  <span className="brain-concept-source">{getString('brain-source')}: {c.sourceTitle}</span>
                )}
              </div>
              <div className="brain-concept-actions" onClick={e => e.stopPropagation()}>
                <Button size="md" variant="outline" onClick={() => handleToggleHidden(c.id, !c.isHidden)}>
                  {c.isHidden ? getString('brain-unhide') : getString('brain-hide')}
                </Button>
              </div>
            </div>
          ))}
        </div>
      ) : (
        /* ── Table View ── */
        <>
          <div className="brain-cm-header">
            <span className="cmh-check">
              <input type="checkbox" checked={selected.size === items.length && items.length > 0} onChange={toggleAll} />
            </span>
            <span className="cmh-name">{getString('brain-col-concept')}</span>
            <span className="cmh-domain">{getString('brain-col-domain')}</span>
            <span className="cmh-level">{getString('brain-col-level')}</span>
          </div>
          <div className="brain-cm-list">
            {items.map(c => (
              <div
                key={c.id}
                className={`brain-cm-row ${selected.has(c.id) ? 'selected' : ''} ${c.isHidden ? 'brain-concept-hidden' : ''}`}
                onClick={() => openDetail(c)}
              >
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} onClick={e => e.stopPropagation()} />
                <span className="cm-name">{c.concept}</span>
                <span className="cm-domain">{c.domain || '—'}</span>
                <span className="cm-level" title={LEVEL_TOOLTIPS[c.level || DEFAULT_LEVEL] || c.level}>{c.level || DEFAULT_LEVEL}</span>
                <span className={`cm-type type-${(c as any).knowledgeType || DEFAULT_TYPE}`} title={getTypeName((c as any).knowledgeType || DEFAULT_TYPE)}>{getTypeName((c as any).knowledgeType || DEFAULT_TYPE)}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {totalPages > 1 && (
        <div className="leadero-pagination">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{getString('brain-prev-page')}</button>
          <span className="leadero-pagination-info">{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>{getString('brain-next-page')}</button>
        </div>
      )}

      {/* ── Concept Detail Dialog ── */}
      {detailTarget && (
        <div className="leadero-dialog-overlay" onClick={() => { setDetailTarget(null); setDetailData(null); }}>
          <div className="leadero-dialog brain-detail-dialog" onClick={e => e.stopPropagation()}>
            <div className="brain-row-between">
              <h3 className="brain-flex-1">{detailTarget.concept}</h3>
              <Button variant="outline" className="brain-insights-tab" onClick={() => { setDetailTarget(null); setDetailData(null); }} title={getString('brain-detail-close')}><XIconSvg size={ICON.sm} /></Button>
            </div>
            <div className="brain-concept-stats">
              <span className={`brain-concept-level ${detailTarget.level || DEFAULT_LEVEL}`}>
                {LEVEL_NAMES(detailTarget.level || DEFAULT_LEVEL)}
              </span>
              {(detailTarget as any).knowledgeType && (
                <span className={`brain-concept-type type-${(detailTarget as any).knowledgeType}`}>
                  {getTypeName((detailTarget as any).knowledgeType)}
                </span>
              )}
              {detailTarget.domain && <span className="brain-concept-domain">{detailTarget.domain}</span>}
              {detailTarget.confidence != null && (
                <span className="brain-concept-confidence">
                  {getString('brain-confidence')} {(detailTarget.confidence * 100).toFixed(0)}%
                </span>
              )}
            </div>
            {detailTarget.description && (
              <p className="brain-detail-desc">{detailTarget.description}</p>
            )}
            {detailTarget.keywords?.length > 0 && (
              <div className="brain-detail-keywords-section">
                <span className="brain-label-secondary">
                  {getString('brain-detail-keywords')}:
                </span>
                {detailTarget.keywords.map((k: string) => (
                  <span key={k} className="brain-seed-chip brain-domain-tag">{k}</span>
                ))}
              </div>
            )}
            {detailTarget.createdAt && (
              <div className="brain-detail-date">
                {getString('brain-detail-created')}: {new Date(detailTarget.createdAt).toLocaleDateString()}
              </div>
            )}
            {detailLoading ? (
              <div className="brain-concept-center"><div className="leadero-spinner" /></div>
            ) : detailData?.relations?.length > 0 ? (
              <div>
                <div className="brain-section-title">
                  {getString('brain-detail-relations')} ({detailData.relations.length})
                </div>
                <div className="brain-relation-list">
                  {detailData.relations.map((r: any) => (
                    <div key={r.id} className="brain-relation-item" onClick={() => openDetail({ id: r.sourceId === detailTarget.id ? r.targetId : r.sourceId, concept: r.conceptName, level: r.conceptLevel })}>
                      <span className="brain-relation-type">{r.relationType?.replace(/_/g, ' ')}</span>
                      <span className="brain-relation-name">{r.conceptName}</span>
                      {r.conceptLevel && <span className={`brain-concept-level ${r.conceptLevel} brain-text-2xs`}>{LEVEL_NAMES(r.conceptLevel)}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ) : !detailLoading && (
              <div className="brain-detail-no-relations">
                {getString('brain-detail-no-relations')}
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}

/* ── Insights Tab (merged Network Graph + Digest) ── */
type InsightMode = 'network' | 'browser';

function BrainInsightsTab(): React.ReactElement {
  const getTypeName = useTypeName();
  const [insightMode, setInsightMode] = useState<InsightMode>('network');

  // ── Network Graph state ──
  const [graphData, setGraphData] = useState<{ nodes: any[]; edges: any[] } | null>(null);
  const [netLoading, setNetLoading] = useState(false);
  const [netError, setNetError] = useState(false);
  const [topConcepts, setTopConcepts] = useState<any[]>([]);
  const [selectedSeeds, setSelectedSeeds] = useState<string[]>([]);
  const [seedQuery, setSeedQuery] = useState('');
  const [searchResults, setSearchResults] = useState<any[] | null>(null);
  const searchReqRef = useRef(0);

  // ── Browser state ──
  const [content, setContent] = useState('');
  const [digestLoading, setDigestLoading] = useState(false);
  const [digestError, setDigestError] = useState('');
  const [currentPage, setCurrentPage] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const digestPageSize = 50;
  const [selectedDomain, setSelectedDomain] = useState('');
  const [domains, setDomains] = useState<string[]>([]);
  const [browserTimeRange, setBrowserTimeRange] = useState<'all' | '7d' | '30d'>('all');
  const [browserGroupBy, setBrowserGroupBy] = useState<'level' | 'domain' | 'type'>('level');

  // Load top concepts on mount
  useEffect(() => {
    (async () => {
      try {
        const result = await brainRequest<any[]>('brain.getTopConcepts', { limit: 15 });
        if (Array.isArray(result)) setTopConcepts(result);
      } catch { /* silent */ }
    })();
  }, []);

  // Debounced seed concept search
  useEffect(() => {
    if (!seedQuery.trim()) { setSearchResults(null); return; }
    const reqId = ++searchReqRef.current;
    const timer = setTimeout(async () => {
      try {
        const res = await brainRequest<{ items: any[] }>('brain.searchKnowledge', {
          query: seedQuery, page: 1, pageSize: 15,
        });
        if (reqId !== searchReqRef.current) return;
        if (res?.items) {
          setSearchResults(res.items.sort((a: any, b: any) => (b.confidence ?? 0) - (a.confidence ?? 0)));
        }
      } catch { /* silent */ }
    }, 300);
    return () => clearTimeout(timer);
  }, [seedQuery]);

  const displayConcepts = searchResults ?? topConcepts;

  // Load domains when switching to browser mode
  useEffect(() => {
    if (insightMode === 'browser') {
      brainRequest<string[]>('brain.getAllDomains').then(d => {
        if (d) setDomains(d);
      }).catch(() => {});
    }
  }, [insightMode]);

  // ── Network Graph handlers ──
  const buildGraph = async () => {
    if (selectedSeeds.length === 0 && displayConcepts.length === 0) return;
    setNetLoading(true);
    setNetError(false);
    try {
      const seeds = selectedSeeds.length > 0
        ? selectedSeeds
        : displayConcepts.slice(0, 5).map((c: any) => c.concept);
      const result = await brainRequest<{ nodes: any[]; edges: any[] }>('brain.getNetwork', {
        seedConcepts: seeds,
        depth: 2,
        maxNodes: 25,
      });
      if (result?.nodes && result.nodes.length > 0) {
        const seen = new Set<string>();
        const deduped = result.edges.filter((e: any) => {
          const key = [e.source, e.target].sort().join('-');
          if (seen.has(key)) return false;
          seen.add(key);
          return true;
        });
        setGraphData({ nodes: result.nodes, edges: deduped });
      }
    } catch {
      setNetError(true);
      setGraphData(null);
    }
    setNetLoading(false);
  };

  const toggleSeed = (concept: string) => {
    setSelectedSeeds(prev =>
      prev.includes(concept) ? prev.filter(s => s !== concept) : [...prev, concept]
    );
  };

  // ── Browser generate ──
  const TIME_RANGE_OPTIONS: { id: 'all' | '7d' | '30d'; labelKey: string }[] = [
    { id: 'all', labelKey: 'brain-filter-time-all' },
    { id: '7d', labelKey: 'brain-filter-time-7d' },
    { id: '30d', labelKey: 'brain-filter-time-30d' },
  ];

  const generateDigest = async (page = 1) => {
    setDigestLoading(true);
    setContent('');
    setDigestError('');
    try {
      // Determine dateFrom based on time range
      let dateFrom: number | undefined;
      if (browserTimeRange === '7d') dateFrom = Date.now() - 7 * 24 * 60 * 60 * 1000;
      else if (browserTimeRange === '30d') dateFrom = Date.now() - 30 * 24 * 60 * 60 * 1000;

      const digestType = dateFrom ? 'weekly' : 'domain_overview';
      const result = await brainRequest<any>('brain.generateDigest', {
        type: digestType,
        domain: selectedDomain || undefined,
        since: dateFrom,
        page,
        pageSize: digestPageSize,
      });

      if (!result) { setDigestError('No response'); return; }
      if (!result.success) { setDigestError(result.error || 'Unknown error'); return; }

      setCurrentPage(page);
      setTotalCount(result.total || 0);
      const concepts = result.concepts || [];

      const lines: string[] = [];
      const domainLabel = selectedDomain ? `: ${selectedDomain}` : '';
      const timeLabel = dateFrom
        ? ` (${browserTimeRange === '7d' ? getString('brain-filter-time-7d') : getString('brain-filter-time-30d')})`
        : '';
      lines.push(`# ${getString('brain-digest-overview-title')}${domainLabel}${timeLabel}\n`);

      const stats = result.stats;
      if (stats) {
        lines.push(`## ${getString('brain-digest-overview')}`);
        lines.push(`${getString('brain-digest-summary', { total: result.total || 0, shown: concepts.length })}\n`);
      }

      if (result.topDomains && result.topDomains.length > 0) {
        lines.push(`## ${getString('brain-col-domain')}`);
        for (const d of result.topDomains.slice(0, 8)) {
          lines.push(`- ${d.domain}: ${d.count}`);
        }
        lines.push('');
      }

      // Group by selected dimension
      if (browserGroupBy === 'level') {
        const byLevel: Record<string, any[]> = {};
        for (const c of concepts) {
          const lv = c.level || DEFAULT_LEVEL;
          if (!byLevel[lv]) byLevel[lv] = [];
          byLevel[lv].push(c);
        }
        for (const level of ['L1', 'L2', 'L3', 'L4']) {
          const lvItems = byLevel[level];
          if (!lvItems || lvItems.length === 0) continue;
          lines.push(`## ${LEVEL_NAMES(level)} (${lvItems.length})\n`);
          for (const c of lvItems) {
            lines.push(`### ${c.concept}`);
            if (c.description) lines.push(c.description);
            if (c.domain) lines.push(`${getString('brain-col-domain')}: ${c.domain}`);
            lines.push('');
          }
        }
      } else if (browserGroupBy === 'type') {
        const byType: Record<string, any[]> = {};
        for (const c of concepts) {
          const t = (c as any).knowledgeType || DEFAULT_TYPE;
          if (!byType[t]) byType[t] = [];
          byType[t].push(c);
        }
        const TYPE_ORDER = ['method', 'theory', 'fact', 'metric', 'problem', 'tool'];
        for (const type of TYPE_ORDER) {
          const items = byType[type];
          if (!items || items.length === 0) continue;
          lines.push(`## ${getTypeName(type)} (${items.length})\n`);
          for (const c of items) {
            lines.push(`- **${c.concept}** (${LEVEL_NAMES(c.level || DEFAULT_LEVEL)}${c.confidence != null ? `, ${getString('brain-confidence')} ${Math.round(c.confidence * 100)}%` : ''})`);
            if (c.description) lines.push(`  ${c.description}`);
          }
          lines.push('');
        }
      } else {
        const byDomain: Record<string, any[]> = {};
        for (const c of concepts) {
          const d = c.domain || 'general';
          if (!byDomain[d]) byDomain[d] = [];
          byDomain[d].push(c);
        }
        for (const [dom, domItems] of Object.entries(byDomain)) {
          lines.push(`## ${dom} (${domItems.length})\n`);
          for (const c of domItems) {
            lines.push(`- **${c.concept}** (${LEVEL_NAMES(c.level || DEFAULT_LEVEL)}${c.confidence != null ? `, ${getString('brain-confidence')} ${Math.round(c.confidence * 100)}%` : ''})`);
            if (c.description) lines.push(`  ${c.description}`);
          }
          lines.push('');
        }
      }

      setContent(lines.join('\n'));
    } catch (e: any) {
      setDigestError(e.message || 'Failed to generate');
    }
    setDigestLoading(false);
  };

  const totalDigestPages = Math.ceil(totalCount / digestPageSize);

  const INSIGHT_OPTIONS: { id: InsightMode; labelKey: string }[] = [
    { id: 'network', labelKey: 'brain-insights-opt-network' },
    { id: 'browser', labelKey: 'brain-insights-opt-browser' },
  ];

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-insights-title')}</h2>
        <p>{getString('brain-insights-desc')}</p>
      </div>

      <div className="brain-digest-options">
        {INSIGHT_OPTIONS.map(opt => (
          <Button
            key={opt.id}
            size="md"
            variant={insightMode === opt.id ? 'solid' : 'outline'}
            onClick={() => { setInsightMode(opt.id); setContent(''); setDigestError(''); }}
          >
            {getString(opt.labelKey)}
          </Button>
        ))}
      </div>

      {/* ── Network Graph Mode ── */}
      {insightMode === 'network' && (
        <>
          <div className="brain-seed-section">
            <div className="brain-seed-row">
              <span className="brain-section-label">{getString('brain-seed-label')}</span>
              {selectedSeeds.length > 0 && (
                <span className="brain-seed-count">{getString('brain-seed-selected', { count: selectedSeeds.length })}</span>
              )}
            </div>
            <input
              className="brain-search-input brain-seed-search-input"
              placeholder={getString('brain-seed-search-placeholder')}
              value={seedQuery}
              onChange={e => setSeedQuery(e.target.value)}
            />
            <div className="brain-chip-row">
              {displayConcepts.map((c: any) => (
                <button
                  key={c.concept}
                  className={`brain-seed-chip ${selectedSeeds.includes(c.concept) ? 'selected' : ''}`}
                  onClick={() => toggleSeed(c.concept)}
                >
                  <CheckSmallIconSvg size={ICON.xs} />
                  {c.concept}
                </button>
              ))}
              {displayConcepts.length === 0 && seedQuery.trim() && (
                <span className="leadero-empty-desc">{getString('brain-seed-search-empty')}</span>
              )}
            </div>
          </div>
          <div className="brain-graph-toolbar">
            <Button size="md" variant="solid" onClick={buildGraph} disabled={netLoading}>
              {netLoading ? getString('brain-generating') : getString('brain-generate-graph')}
            </Button>
          </div>
          {graphData ? (
            <ForceGraph nodes={graphData.nodes} edges={graphData.edges} />
          ) : netError ? (
            <div className="leadero-empty">
              <div className="leadero-empty-title">{getString('brain-network-empty-title')}</div>
              <div className="leadero-empty-desc">{getString('brain-network-error')}</div>
            </div>
          ) : (
            <div className="leadero-empty">
              <div className="leadero-empty-title">{getString('brain-network-empty-title')}</div>
              <div className="leadero-empty-desc">{getString('brain-network-empty-desc')}</div>
            </div>
          )}
        </>
      )}

      {/* ── Concepts Browser Mode ── */}
      {insightMode === 'browser' && (
        <>
          <div className="brain-controls-row">
            {domains.length > 0 && (
              <select
                className="brain-filter-select"
                value={selectedDomain}
                onChange={e => setSelectedDomain(e.target.value)}
              >
                <option value="">{getString('brain-all-domains')}</option>
                {domains.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            )}
            <div className="brain-view-toggle">
              <button
                className={`brain-view-toggle-btn ${browserGroupBy === 'level' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('level')}
                title={getString('brain-group-by-level')}
              >
                {getString('brain-group-by-level')}
              </button>
              <button
                className={`brain-view-toggle-btn ${browserGroupBy === 'type' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('type')}
                title={getString('brain-group-by-type')}
              >
                {getString('brain-group-by-type')}
              </button>
              <button
                className={`brain-view-toggle-btn ${browserGroupBy === 'domain' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('domain')}
                title={getString('brain-group-by-domain')}
              >
                {getString('brain-group-by-domain')}
              </button>
            </div>
          </div>
          <div className="brain-time-range-row">
            {TIME_RANGE_OPTIONS.map(opt => (
              <Button
                key={opt.id}
                variant={browserTimeRange === opt.id ? 'solid' : 'outline'}
                className="brain-action-btn"
                onClick={() => setBrowserTimeRange(opt.id)}
              >
                {getString(opt.labelKey)}
              </Button>
            ))}
            <Button size="md" variant="solid" onClick={() => generateDigest(1)} disabled={digestLoading}>
              {digestLoading ? getString('brain-generating') : getString('brain-generate-digest')}
            </Button>
          </div>
          {digestError && (
            <div className="brain-error-banner-custom">{digestError}</div>
          )}
          {digestLoading ? (
            <div className="brain-digest-loading"><div className="leadero-spinner" /></div>
          ) : content ? (
            <>
              <MarkdownRenderer content={content} className="brain-digest-content" />
              {totalDigestPages > 1 && (
                <div className="leadero-pagination">
                  <Button size="md" variant="outline" disabled={currentPage <= 1} onClick={() => generateDigest(currentPage - 1)}>{getString('brain-prev-page')}</Button>
                  <span>{currentPage} / {totalDigestPages}</span>
                  <Button size="md" variant="outline" disabled={currentPage >= totalDigestPages} onClick={() => generateDigest(currentPage + 1)}>{getString('brain-next-page')}</Button>
                </div>
              )}
            </>
          ) : (
            <div className="leadero-empty">
              <div className="leadero-empty-title">{getString('brain-digest-empty-title')}</div>
              <div className="leadero-empty-desc">{getString('brain-digest-empty-desc')}</div>
            </div>
          )}
        </>
      )}
    </>
  );
}

/* ── Extraction Panel ── */

type ExtractionMode = 'all' | 'collections' | 'unprocessed';

function ExtractionPanel({ stats, onRefresh, status, progress, result, onSetStatus, onSetProgress, onSetResult }: {
  stats: BrainStats;
  onRefresh: () => void;
  status: 'idle' | 'running' | 'complete';
  progress: { done: number; total: number };
  result: { processed: number; failed: number; newConcepts: number; partial?: number; failReasons?: string[] } | null;
  onSetStatus: (s: 'idle' | 'running' | 'complete') => void;
  onSetProgress: (p: { done: number; total: number }) => void;
  onSetResult: (r: { processed: number; failed: number; newConcepts: number } | null) => void;
}): React.ReactElement {
  const [mode, setMode] = useState<ExtractionMode>('all');
  const [collections, setCollections] = useState<Array<{
    id: number; name: string; itemCount: number; parentId: number | null;
    unprocessed?: number;
  }>>([]);
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [extractionError, setExtractionError] = useState('');
  const prevStatusRef = useRef<string>(status);

  const loadCollections = useCallback(async () => {
    try {
      const cols = await brainRequest<Array<{
        id: number; name: string; itemCount: number; parentId: number | null;
      }>>('brain.getCollections');
      if (!cols) return;

      // Single batch query instead of N+1 individual calls
      const statsMap = await brainRequest<Record<number, { total: number; processed: number; unprocessed: number }>>(
        'brain.getBatchCollectionStats', { collections: cols },
      );
      const enriched = cols.map(c => ({
        ...c,
        unprocessed: statsMap?.[c.id]?.unprocessed ?? 0,
      }));
      setCollections(enriched.filter(c => c.itemCount > 0));
    } catch { /* silent */ }
  }, []);

  // Load collections on mount
  useEffect(() => { loadCollections(); }, [loadCollections]);

  // Refresh collection stats when extraction transitions to 'complete'
  useEffect(() => {
    if (status === 'complete' && prevStatusRef.current !== 'complete') {
      loadCollections();
    }
    prevStatusRef.current = status;
  }, [status, loadCollections]);

  const toggleCollection = (id: number) => {
    setSelectedIds(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };

  const handleStart = async () => {
    onSetProgress({ done: 0, total: 0 });
    onSetResult(null);
    setExtractionError('');
    onSetStatus('running');

    try {
      if (mode === 'collections') {
        if (selectedIds.size === 0) { onSetStatus('idle'); return; }
        await brainRequest('brain.startExtraction', {
          collectionIds: Array.from(selectedIds),
          skipProcessed: true,
        });
      } else if (mode === 'unprocessed') {
        await brainRequest('brain.startExtraction', { skipProcessed: true });
      } else {
        await brainRequest('brain.startExtraction', { skipProcessed: false, force: true });
      }
    } catch (e: any) {
      onSetStatus('idle');
      const msg = e?.message || '';
      if (msg === 'brain.notEnabled') {
        setExtractionError(getString('brain-extraction-not-enabled'));
      } else if (msg === 'brain.alreadyExtracting') {
        setExtractionError(getString('brain-extraction-already-running'));
      } else if (msg === 'brain.queueBusy') {
        setExtractionError(getString('brain-extraction-queue-busy'));
      } else if (msg === 'brain.noAgentModel') {
        setExtractionError(getString('brain-extraction-no-agent-model'));
      } else {
        setExtractionError(getString('brain-extraction-error', { message: msg || String(e) }));
      }
    }
  };

  const handleCancel = async () => {
    try { await brainRequest('brain.cancelExtraction'); } catch { /* silent */ }
  };

  const unprocessedCount = stats.totalLibraryItems - stats.processedItems;

  const isRunning = status === 'running';

  return (
    <div className="brain-extraction-panel">
      {extractionError && (
        <div className="leadero-error-banner" onClick={() => setExtractionError('')}>
          {extractionError}
        </div>
      )}
      <div className="brain-extraction-header">
        <h3>{getString('brain-extraction-title')}</h3>
        {isRunning ? (
          <Button size="md" variant="outline" className="danger" onClick={handleCancel}>
            <StopCircleIconSvg size={ICON.sm} />
            {getString('brain-extraction-stop')}
          </Button>
        ) : (
          <Button
            size="md"
            variant="solid"
            onClick={handleStart}
            disabled={mode === 'collections' && selectedIds.size === 0}
          >
            <PlayFillIconSvg size={ICON.sm} />
            {getString('brain-extraction-start')}
          </Button>
        )}
      </div>

      <div className="brain-extraction-modes">
        <label className={`brain-extraction-mode ${mode === 'all' ? 'active' : ''}`}>
          <input
            type="radio" name="extraction-mode" value="all"
            checked={mode === 'all'} onChange={() => setMode('all')}
            disabled={isRunning}
          />
          <span className="brain-radio-label">
            {getString('brain-extraction-mode-all')}
            <span className="brain-extraction-count">
              {stats.processedItems}/{stats.totalLibraryItems}
            </span>
          </span>
        </label>

        <label className={`brain-extraction-mode ${mode === 'unprocessed' ? 'active' : ''}`}>
          <input
            type="radio" name="extraction-mode" value="unprocessed"
            checked={mode === 'unprocessed'} onChange={() => setMode('unprocessed')}
            disabled={isRunning}
          />
          <span className="brain-radio-label">
            {getString('brain-extraction-mode-unprocessed')}
            <span className="brain-extraction-count">{unprocessedCount}</span>
          </span>
        </label>

        <label className={`brain-extraction-mode ${mode === 'collections' ? 'active' : ''}`}>
          <input
            type="radio" name="extraction-mode" value="collections"
            checked={mode === 'collections'} onChange={() => setMode('collections')}
            disabled={isRunning}
          />
          <span className="brain-radio-label">
            {getString('brain-extraction-mode-collection')}
          </span>
        </label>
      </div>

      {mode === 'collections' && (
        <div className="brain-extraction-collections">
          {collections.length === 0 ? (
            <div className="brain-extraction-empty">{getString('brain-extraction-no-items')}</div>
          ) : (
            collections.map(c => (
              <label key={c.id} className={`brain-extraction-collection-item ${selectedIds.has(c.id) ? 'selected' : ''}`}>
                <input
                  type="checkbox"
                  checked={selectedIds.has(c.id)}
                  onChange={() => toggleCollection(c.id)}
                  disabled={isRunning}
                />
                <span className="brain-collection-name">{c.name}</span>
                <span className="brain-collection-stats">
                  {c.itemCount} · {c.unprocessed ?? '?'} {getString('brain-extraction-unprocessed-count')}
                </span>
              </label>
            ))
          )}
        </div>
      )}

      {(isRunning || status === 'complete') && (
        <div className="brain-extraction-progress">
          <div className="brain-extraction-progress-bar">
            <div
              className="brain-extraction-progress-fill"
              style={{ width: progress.total > 0 ? `${(progress.done / progress.total) * 100}%` : '0%' }}
            />
          </div>
          <div className="brain-extraction-progress-text">
            {isRunning
              ? `${progress.done}/${progress.total} — ${getString('brain-extraction-running')}`
              : result
                ? getString('brain-extraction-complete') +
                  ` (${result.processed} ${getString('brain-extraction-processed-count')}` +
                  (result.failed > 0 ? `, ${result.failed} ${getString('brain-extraction-failed-count')}` : '') +
                  (result.partial ? `, ${result.partial} partial` : '') +
                  `, ${result.newConcepts} ${getString('brain-extraction-new-concepts')})`
                : getString('brain-extraction-complete')
            }
          </div>
          {status === 'complete' && result?.failReasons && result.failReasons.length > 0 && (
            <div className="brain-knowledge-item">
              {result.failReasons.map((r, i) => <div key={i}>{r}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
