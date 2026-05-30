import React, { useState, useEffect, useCallback, useRef } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import ForceGraph from './ForceGraph';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';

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

/* ── Inline SVG icons (Lucide 16px, XUL-safe) ── */
const BarChartIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
    <line x1="12" x2="12" y1="20" y2="10" /><line x1="18" x2="18" y1="20" y2="4" /><line x1="6" x2="6" y1="20" y2="16" />
  </svg>
);

const LightbulbIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
    <path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5" /><path d="M9 18h6" /><path d="M10 22h4" />
  </svg>
);

const ShareNetworkIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
    <circle cx="18" cy="5" r="3" /><circle cx="6" cy="12" r="3" /><circle cx="18" cy="19" r="3" /><line x1="8.59" x2="15.42" y1="13.51" y2="17.49" /><line x1="15.41" x2="8.59" y1="6.51" y2="10.49" />
  </svg>
);

const GridViewIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
    <rect width="7" height="7" x="3" y="3" rx="1" /><rect width="7" height="7" x="14" y="3" rx="1" /><rect width="7" height="7" x="3" y="14" rx="1" /><rect width="7" height="7" x="14" y="14" rx="1" />
  </svg>
);

const ListViewIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle' }}>
    <line x1="8" x2="21" y1="6" y2="6" /><line x1="8" x2="21" y1="12" y2="12" /><line x1="8" x2="21" y1="18" y2="18" /><line x1="3" x2="3.01" y1="6" y2="6" /><line x1="3" x2="3.01" y1="12" y2="12" /><line x1="3" x2="3.01" y1="18" y2="18" />
  </svg>
);

const CheckSmallIcon = () => (
  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
    <polyline points="20 6 9 17 4 12" />
  </svg>
);

const NAV_ITEMS: { id: ViewType; icon: React.FC; labelKey: string }[] = [
  { id: 'overview', icon: BarChartIcon, labelKey: 'brain-nav-overview' },
  { id: 'concepts', icon: LightbulbIcon, labelKey: 'brain-nav-concepts' },
  { id: 'insights', icon: ShareNetworkIcon, labelKey: 'brain-nav-insights' },
];

const LEVEL_NAMES = (level: string): string => {
  const val = getString(`brain-level-${level}` as any);
  // getString returns the raw key when locale not ready — fall back to level code
  return val.startsWith('leadero-brain-level-') ? level : val;
};

export function BrainDashboard(): React.ReactElement {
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
        <div className="brain-nav-header">Academic Brain</div>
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
            <div className="brain-spinner" style={{ width: 12, height: 12, borderWidth: 2 }} />
            {extractionProgress.done}/{extractionProgress.total}
          </div>
        )}
      </nav>

      <main className="brain-content">
        {loading ? (
          <div className="brain-empty">
            <div className="brain-spinner" />
            <div style={{ marginTop: 'var(--space-3)' }}>{getString('brain-loading')}</div>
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
  const l3plus = (s.byLevel?.L3 || 0) + (s.byLevel?.L4 || 0) + (s.byLevel?.L5 || 0);
  const pct = s.totalKnowledge > 0 ? Math.round((l3plus / s.totalKnowledge) * 100) : 0;
  const domainCount = Object.keys(s.byDomain || {}).length;

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-overview-title')}</h2>
        <p>{getString('brain-overview-desc')}</p>
      </div>

      <div className="brain-stats-grid">
        <div className="brain-stat-card primary">
          <span className="stat-label">{getString('brain-stat-total')}</span>
          <span className="stat-value">{s.totalKnowledge}</span>
          <span className="stat-sub">{getString('brain-stat-recent-new', { count: s.recentNew })}</span>
        </div>
        <div className="brain-stat-card">
          <span className="stat-label">{getString('brain-stat-relations')}</span>
          <span className="stat-value">{s.totalRelations}</span>
          <span className="stat-sub">{getString('brain-stat-domains-count', { count: domainCount })}</span>
        </div>
        <div className="brain-stat-card">
          <span className="stat-label">{getString('brain-stat-processed')}</span>
          <span className="stat-value">{s.processedItems}</span>
          <span className="stat-sub">{getString('brain-stat-total-items', { count: s.totalLibraryItems })}</span>
        </div>
        <div className="brain-stat-card">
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
        <button className="brain-btn brain-btn-primary" onClick={() => onNavigate('concepts')}>
          {getString('brain-browse-all')}
        </button>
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
    return <div className="brain-empty-desc">{getString('brain-no-extractions')}</div>;
  }

  return (
    <div className="brain-activity-list">
      {concepts.map(c => (
        <div key={c.id} className="brain-activity-item">
          <div className={`brain-activity-dot level-${c.level || 'L3'}`} />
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
  const [excludeTarget, setExcludeTarget] = useState<any>(null);
  const [detailTarget, setDetailTarget] = useState<any>(null);
  const [detailData, setDetailData] = useState<any>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const pageSize = 12;

  const search = useCallback(async (q: string, d: string, p: number, fItemId?: number, fColId?: number) => {
    try {
      const filters: Record<string, any> = {};
      if (d) filters.domain = d;
      if (fItemId != null) filters.itemId = fItemId;
      if (fColId != null) filters.collectionId = fColId;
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
    const timer = setTimeout(() => { search(query, domain, page, filterItemId, filterCollectionId); }, 300);
    return () => clearTimeout(timer);
  }, [query, domain, page, filterItemId, filterCollectionId, search]);

  const totalPages = Math.ceil(total / pageSize);

  const handleExclude = async (addToExclusion: boolean) => {
    if (!excludeTarget) return;
    try {
      const res = await brainRequest<{ success: boolean }>('brain.excludeConcept', {
        conceptId: excludeTarget.id,
        addToExclusion,
      });
      if (res) {
        setExcludeTarget(null);
        search(query, domain, page, filterItemId, filterCollectionId);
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
        search(query, domain, page, filterItemId, filterCollectionId);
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
        <select
          className="brain-filter-select"
          value={filterItemId != null ? String(filterItemId) : ''}
          onChange={e => {
            const v = e.target.value;
            setFilterItemId(v ? Number(v) : undefined);
            setFilterCollectionId(undefined);
            setPage(1);
          }}
        >
          <option value="">{getString('brain-filter-all')}</option>
          {processedItems.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
        </select>
        <select
          className="brain-filter-select"
          value={filterCollectionId != null ? String(filterCollectionId) : ''}
          onChange={e => {
            const v = e.target.value;
            setFilterCollectionId(v ? Number(v) : undefined);
            setFilterItemId(undefined);
            setPage(1);
          }}
        >
          <option value="">{getString('brain-filter-all')}</option>
          {collections.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        <div className="brain-view-toggle">
          <button
            className={`brain-view-toggle-btn ${viewMode === 'card' ? 'active' : ''}`}
            onClick={() => setViewMode('card')}
            title={getString('brain-view-card')}
          >
            <GridViewIcon />
          </button>
          <button
            className={`brain-view-toggle-btn ${viewMode === 'table' ? 'active' : ''}`}
            onClick={() => setViewMode('table')}
            title={getString('brain-view-table')}
          >
            <ListViewIcon />
          </button>
        </div>
      </div>

      {/* Batch actions bar */}
      {selected.size > 0 && (
        <div className="brain-cm-toolbar">
          <label className="brain-checkbox-label">
            <input type="checkbox" checked={selected.size === items.length && items.length > 0} onChange={toggleAll} />
            {getString('brain-selected-count', { count: selected.size })}
          </label>
          <button className="brain-btn brain-btn-danger" onClick={deleteSelected}>
            {getString('brain-remove-selected')}
          </button>
          <button className="brain-btn" onClick={exportSelected}>
            {getString('brain-export')}
          </button>
          <span style={{ flex: 1 }} />
          <span className="brain-total-count">{getString('brain-total-count', { count: total })}</span>
        </div>
      )}

      {items.length === 0 ? (
        <div className="brain-empty">
          <div className="brain-empty-title">{getString('brain-no-concepts')}</div>
          <div className="brain-empty-desc">{getString('brain-no-concepts-desc')}</div>
        </div>
      ) : viewMode === 'card' ? (
        /* ── Card View ── */
        <div className="brain-concept-grid">
          {items.map(c => (
            <div key={c.id} className="brain-concept-card" style={{ position: 'relative' }} onClick={() => openDetail(c)}>
              <div style={{ position: 'absolute', top: 8, right: 8 }} onClick={e => e.stopPropagation()}>
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} />
              </div>
              <div className="brain-concept-header">
                <span className="brain-concept-name">{c.concept}</span>
                <span className={`brain-concept-level ${c.level || 'L3'}`}>
                  {c.level || 'L3'} · {LEVEL_NAMES(c.level || 'L3')}
                </span>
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
                <button className="brain-btn brain-btn-danger" onClick={() => setExcludeTarget(c)}>
                  {getString('brain-ignore')}
                </button>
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
                className={`brain-cm-row ${selected.has(c.id) ? 'selected' : ''}`}
                onClick={() => openDetail(c)}
              >
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggleSelect(c.id)} onClick={e => e.stopPropagation()} />
                <span className="cm-name">{c.concept}</span>
                <span className="cm-domain">{c.domain || '—'}</span>
                <span className="cm-level">{c.level || 'L3'}</span>
              </div>
            ))}
          </div>
        </>
      )}

      {totalPages > 1 && (
        <div className="brain-pagination">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{getString('brain-prev-page')}</button>
          <span className="brain-pagination-info">{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>{getString('brain-next-page')}</button>
        </div>
      )}

      {excludeTarget && (
        <div className="brain-dialog-overlay" onClick={() => setExcludeTarget(null)}>
          <div className="brain-dialog" onClick={e => e.stopPropagation()}>
            <h3>{getString('brain-ignore-title')}</h3>
            <p>{getString('brain-ignore-confirm', { concept: excludeTarget.concept })}</p>
            <label className="brain-checkbox-label">
              <input type="checkbox" id="brain-exclude-add" defaultChecked />
              {getString('brain-ignore-exclude-future')}
            </label>
            <div className="brain-dialog-actions">
              <button className="brain-btn" onClick={() => setExcludeTarget(null)}>{getString('brain-cancel')}</button>
              <button
                className="brain-btn brain-btn-danger"
                onClick={() => {
                  const el = document.getElementById('brain-exclude-add') as HTMLInputElement;
                  handleExclude(el?.checked ?? false);
                }}
              >
                {getString('brain-confirm-remove')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Concept Detail Dialog ── */}
      {detailTarget && (
        <div className="brain-dialog-overlay" onClick={() => { setDetailTarget(null); setDetailData(null); }}>
          <div className="brain-dialog brain-detail-dialog" onClick={e => e.stopPropagation()}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
              <h3 style={{ flex: 1 }}>{detailTarget.concept}</h3>
              <button className="brain-btn" style={{ minWidth: 'auto', padding: '2px 8px', fontSize: 'var(--text-xs)' }} onClick={() => { setDetailTarget(null); setDetailData(null); }}>✕</button>
            </div>
            <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 'var(--space-3)' }}>
              <span className={`brain-concept-level ${detailTarget.level || 'L3'}`}>
                {detailTarget.level || 'L3'} · {LEVEL_NAMES(detailTarget.level || 'L3')}
              </span>
              {detailTarget.domain && <span className="brain-concept-domain">{detailTarget.domain}</span>}
              {detailTarget.confidence != null && (
                <span className="brain-concept-confidence">
                  {getString('brain-confidence')} {(detailTarget.confidence * 100).toFixed(0)}%
                </span>
              )}
            </div>
            {detailTarget.description && (
              <p style={{ lineHeight: 1.6 }}>{detailTarget.description}</p>
            )}
            {detailTarget.keywords?.length > 0 && (
              <div style={{ marginBottom: 'var(--space-3)' }}>
                <span style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-secondary, #666)', marginRight: 6 }}>
                  {getString('brain-detail-keywords')}:
                </span>
                {detailTarget.keywords.map((k: string) => (
                  <span key={k} className="brain-seed-chip" style={{ fontSize: 11, padding: '2px 8px', margin: '0 3px 3px 0' }}>{k}</span>
                ))}
              </div>
            )}
            {detailTarget.createdAt && (
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary, #999)', marginBottom: 'var(--space-3)' }}>
                {getString('brain-detail-created')}: {new Date(detailTarget.createdAt).toLocaleDateString()}
              </div>
            )}
            {detailLoading ? (
              <div style={{ padding: '12px 0', textAlign: 'center' }}><div className="brain-spinner" /></div>
            ) : detailData?.relations?.length > 0 ? (
              <div>
                <div style={{ fontSize: 'var(--text-sm)', fontWeight: 600, marginBottom: 'var(--space-2)' }}>
                  {getString('brain-detail-relations')} ({detailData.relations.length})
                </div>
                <div className="brain-relation-list">
                  {detailData.relations.map((r: any) => (
                    <div key={r.id} className="brain-relation-item" onClick={() => openDetail({ id: r.sourceId === detailTarget.id ? r.targetId : r.sourceId, concept: r.conceptName, level: r.conceptLevel })} style={{ cursor: 'pointer' }}>
                      <span className="brain-relation-type">{r.relationType?.replace(/_/g, ' ')}</span>
                      <span className="brain-relation-name">{r.conceptName}</span>
                      {r.conceptLevel && <span className={`brain-concept-level ${r.conceptLevel}`} style={{ fontSize: 10 }}>{r.conceptLevel}</span>}
                    </div>
                  ))}
                </div>
              </div>
            ) : !detailLoading && (
              <div style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-tertiary, #999)' }}>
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
  const [browserGroupBy, setBrowserGroupBy] = useState<'level' | 'domain'>('level');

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
      });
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
          const lv = c.level || 'L3';
          if (!byLevel[lv]) byLevel[lv] = [];
          byLevel[lv].push(c);
        }
        for (const level of ['L1', 'L2', 'L3', 'L4', 'L5']) {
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
            lines.push(`- **${c.concept}** (${c.level || 'L3'}${c.confidence != null ? `, ${getString('brain-confidence')} ${Math.round(c.confidence * 100)}%` : ''})`);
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
          <button
            key={opt.id}
            className={`brain-btn ${insightMode === opt.id ? 'brain-btn-primary' : ''}`}
            onClick={() => { setInsightMode(opt.id); setContent(''); setDigestError(''); }}
          >
            {getString(opt.labelKey)}
          </button>
        ))}
      </div>

      {/* ── Network Graph Mode ── */}
      {insightMode === 'network' && (
        <>
          <div style={{ marginBottom: 'var(--space-3)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-2)' }}>
              <span className="brain-section-label">{getString('brain-seed-label')}</span>
              {selectedSeeds.length > 0 && (
                <span className="brain-seed-count">{getString('brain-seed-selected', { count: selectedSeeds.length })}</span>
              )}
            </div>
            <input
              className="brain-search-input"
              style={{ width: '100%', marginBottom: 'var(--space-2, 8px)' }}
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
                  <CheckSmallIcon />
                  {c.concept}
                </button>
              ))}
              {displayConcepts.length === 0 && seedQuery.trim() && (
                <span className="brain-empty-desc">{getString('brain-seed-search-empty')}</span>
              )}
            </div>
          </div>
          <div className="brain-graph-toolbar">
            <button className="brain-btn brain-btn-primary" onClick={buildGraph} disabled={netLoading}>
              {netLoading ? getString('brain-generating') : getString('brain-generate-graph')}
            </button>
          </div>
          {graphData ? (
            <ForceGraph nodes={graphData.nodes} edges={graphData.edges} />
          ) : netError ? (
            <div className="brain-empty">
              <div className="brain-empty-title">{getString('brain-network-empty-title')}</div>
              <div className="brain-empty-desc">{getString('brain-network-error')}</div>
            </div>
          ) : (
            <div className="brain-empty">
              <div className="brain-empty-title">{getString('brain-network-empty-title')}</div>
              <div className="brain-empty-desc">{getString('brain-network-empty-desc')}</div>
            </div>
          )}
        </>
      )}

      {/* ── Concepts Browser Mode ── */}
      {insightMode === 'browser' && (
        <>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', marginBottom: 8, flexWrap: 'wrap' }}>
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
                className={`brain-view-toggle-btn ${browserGroupBy === 'domain' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('domain')}
                title={getString('brain-group-by-domain')}
              >
                {getString('brain-group-by-domain')}
              </button>
            </div>
          </div>
          <div style={{ display: 'flex', gap: 6, alignItems: 'center', marginBottom: 'var(--space-3)', flexWrap: 'wrap' }}>
            {TIME_RANGE_OPTIONS.map(opt => (
              <button
                key={opt.id}
                className={`brain-btn ${browserTimeRange === opt.id ? 'brain-btn-primary' : ''}`}
                style={{ fontSize: 12, padding: '4px 10px' }}
                onClick={() => setBrowserTimeRange(opt.id)}
              >
                {getString(opt.labelKey)}
              </button>
            ))}
            <button className="brain-btn brain-btn-primary" onClick={() => generateDigest(1)} disabled={digestLoading}>
              {digestLoading ? getString('brain-generating') : getString('brain-generate-digest')}
            </button>
          </div>
          {digestError && (
            <div style={{ color: 'var(--text-error, #dc3545)', padding: '12px', margin: '8px 0' }}>{digestError}</div>
          )}
          {digestLoading ? (
            <div className="brain-digest-loading"><div className="brain-spinner" /></div>
          ) : content ? (
            <>
              <MarkdownRenderer content={content} className="brain-digest-content" />
              {totalDigestPages > 1 && (
                <div className="brain-pagination">
                  <button className="brain-btn" disabled={currentPage <= 1} onClick={() => generateDigest(currentPage - 1)}>{getString('brain-prev-page')}</button>
                  <span>{currentPage} / {totalDigestPages}</span>
                  <button className="brain-btn" disabled={currentPage >= totalDigestPages} onClick={() => generateDigest(currentPage + 1)}>{getString('brain-next-page')}</button>
                </div>
              )}
            </>
          ) : (
            <div className="brain-empty">
              <div className="brain-empty-title">{getString('brain-digest-empty-title')}</div>
              <div className="brain-empty-desc">{getString('brain-digest-empty-desc')}</div>
            </div>
          )}
        </>
      )}
    </>
  );
}

/* ── Extraction Panel ── */

type ExtractionMode = 'all' | 'collections' | 'unprocessed';

const PlayIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" stroke="none" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: 4 }}>
    <polygon points="5 3 19 12 5 21 5 3" />
  </svg>
);

const StopCircleIcon = () => (
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', marginRight: 4 }}>
    <circle cx="12" cy="12" r="10" /><rect x="9" y="9" width="6" height="6" />
  </svg>
);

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
        <div className="brain-error-banner" onClick={() => setExtractionError('')}>
          {extractionError}
        </div>
      )}
      <div className="brain-extraction-header">
        <h3>{getString('brain-extraction-title')}</h3>
        {isRunning ? (
          <button className="brain-btn brain-btn-danger" onClick={handleCancel}>
            <StopCircleIcon />
            {getString('brain-extraction-stop')}
          </button>
        ) : (
          <button
            className="brain-btn brain-btn-primary"
            onClick={handleStart}
            disabled={mode === 'collections' && selectedIds.size === 0}
          >
            <PlayIcon />
            {getString('brain-extraction-start')}
          </button>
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
            <div style={{ marginTop: 6, padding: '6px 8px', background: 'var(--material-background)', borderRadius: 4, fontSize: 12, lineHeight: 1.5, color: '#666', maxHeight: 150, overflowY: 'auto' }}>
              {result.failReasons.map((r, i) => <div key={i}>{r}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
