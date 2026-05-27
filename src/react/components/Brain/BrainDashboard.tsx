import React, { useState, useEffect, useCallback, useRef } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';

type ViewType = 'overview' | 'concepts' | 'network' | 'content' | 'digest';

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

const FolderCogIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
    <path d="M10 20H4a2 2 0 0 1-2-2V5c0-1.1.9-2 2-2h3.93a2 2 0 0 1 1.66.9l.82 1.2a2 2 0 0 0 1.66.9H20a2 2 0 0 1 2 2v2" /><circle cx="17" cy="17" r="3" /><path d="m20.5 20.5-1-1" />
  </svg>
);

const ClipboardListIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ display: 'inline-block', verticalAlign: 'middle', flexShrink: 0 }}>
    <rect width="8" height="4" x="8" y="2" rx="1" ry="1" /><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" /><path d="M12 11h4" /><path d="M12 16h4" /><path d="M8 11h.01" /><path d="M8 16h.01" />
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
  { id: 'network', icon: ShareNetworkIcon, labelKey: 'brain-nav-network' },
  { id: 'content', icon: FolderCogIcon, labelKey: 'brain-nav-content' },
  { id: 'digest', icon: ClipboardListIcon, labelKey: 'brain-nav-digest' },
];

const LEVEL_NAMES: Record<string, string> = {
  L1: getString('brain-level-L1'),
  L2: getString('brain-level-L2'),
  L3: getString('brain-level-L3'),
  L4: getString('brain-level-L4'),
  L5: getString('brain-level-L5'),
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
            {view === 'concepts' && <BrainConceptBrowser />}
            {view === 'network' && <BrainNetworkGraph />}
            {view === 'content' && <BrainContentManager onRefresh={fetchStats} />}
            {view === 'digest' && <BrainDigestView />}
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

/* ── Concept Browser ── */
function BrainConceptBrowser(): React.ReactElement {
  const [query, setQuery] = useState('');
  const [domain, setDomain] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [items, setItems] = useState<any[]>([]);
  const [domains, setDomains] = useState<string[]>([]);
  const [excludeTarget, setExcludeTarget] = useState<any>(null);
  const pageSize = 12;

  const search = useCallback(async (q: string, d: string, p: number) => {
    try {
      const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
        query: q,
        filters: d ? { domain: d } : {},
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
        const d = await brainRequest<any[]>('brain.getAllDomains');
        if (Array.isArray(d)) setDomains(d.map((x: any) => x.domain || x));
      } catch { /* silent */ }
    })();
  }, []);

  // Debounced search: wait 300ms after last keystroke
  useEffect(() => {
    const timer = setTimeout(() => { search(query, domain, page); }, 300);
    return () => clearTimeout(timer);
  }, [query, domain, page, search]);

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
        search(query, domain, page);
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
      </div>

      {items.length === 0 ? (
        <div className="brain-empty">
          <div className="brain-empty-title">{getString('brain-no-concepts')}</div>
          <div className="brain-empty-desc">{getString('brain-no-concepts-desc')}</div>
        </div>
      ) : (
        <div className="brain-concept-grid">
          {items.map(c => (
            <div key={c.id} className="brain-concept-card">
              <div className="brain-concept-header">
                <span className="brain-concept-name">{c.concept}</span>
                <span className={`brain-concept-level ${c.level || 'L3'}`}>
                  {c.level || 'L3'} · {LEVEL_NAMES[c.level || 'L3'] || ''}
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
              <div className="brain-concept-actions">
                <button
                  className="brain-btn brain-btn-danger"
                  onClick={() => setExcludeTarget(c)}
                >
                  {getString('brain-ignore')}
                </button>
              </div>
            </div>
          ))}
        </div>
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
    </>
  );
}

/* ── Network Graph ── */
function BrainNetworkGraph(): React.ReactElement {
  const [mermaidSrc, setMermaidSrc] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [topConcepts, setTopConcepts] = useState<any[]>([]);
  const [selectedSeeds, setSelectedSeeds] = useState<string[]>([]);

  useEffect(() => {
    (async () => {
      try {
        const result = await brainRequest<any[]>('brain.getTopConcepts', { limit: 15 });
        if (Array.isArray(result)) setTopConcepts(result);
      } catch { /* silent */ }
    })();
  }, []);

  const buildGraph = async () => {
    if (selectedSeeds.length === 0 && topConcepts.length === 0) return;
    setLoading(true);
    setError(false);
    try {
      const seeds = selectedSeeds.length > 0
        ? selectedSeeds
        : topConcepts.slice(0, 5).map((c: any) => c.concept);
      const result = await brainRequest<{ nodes: any[]; edges: any[] }>('brain.getNetwork', {
        seedConcepts: seeds,
        depth: 2,
        maxNodes: 25,
      });
      if (result?.nodes && result.nodes.length > 0) {
        const nodeMap = new Map<number, string>();
        const lines: string[] = ['graph LR'];
        for (const n of result.nodes) {
          const safeId = `N${n.id}`;
          nodeMap.set(n.id, safeId);
          const label = (n.label || '').replace(/[[\]"]/g, '').slice(0, 30);
          lines.push(`  ${safeId}["${label}"]`);
        }
        const edgeStyles: Record<string, string> = {
          related_to: '---', extends: '-->', contradicts: '-.->', uses: '==>',
          alternative_to: '-.->', prerequisite: '-->',
        };
        for (const e of result.edges) {
          const src = nodeMap.get(e.source);
          const tgt = nodeMap.get(e.target);
          if (src && tgt) {
            const arrow = edgeStyles[e.type] || '---';
            lines.push(`  ${src} ${arrow} ${tgt}`);
          }
        }
        setMermaidSrc(lines.join('\n'));
      }
    } catch {
      setError(true);
      setMermaidSrc('');
    }
    setLoading(false);
  };

  const toggleSeed = (concept: string) => {
    setSelectedSeeds(prev =>
      prev.includes(concept)
        ? prev.filter(s => s !== concept)
        : [...prev, concept]
    );
  };

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-network-title')}</h2>
        <p>{getString('brain-network-desc')}</p>
      </div>

      <div style={{ marginBottom: 'var(--space-3)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 'var(--space-2)' }}>
          <span className="brain-section-label">{getString('brain-seed-label')}</span>
          {selectedSeeds.length > 0 && (
            <span className="brain-seed-count">{getString('brain-seed-selected', { count: selectedSeeds.length })}</span>
          )}
        </div>
        <div className="brain-chip-row">
          {topConcepts.map((c: any) => (
            <button
              key={c.concept}
              className={`brain-seed-chip ${selectedSeeds.includes(c.concept) ? 'selected' : ''}`}
              onClick={() => toggleSeed(c.concept)}
            >
              <CheckSmallIcon />
              {c.concept}
            </button>
          ))}
        </div>
      </div>

      <div className="brain-graph-toolbar">
        <button className="brain-btn brain-btn-primary" onClick={buildGraph} disabled={loading}>
          {loading ? getString('brain-generating') : getString('brain-generate-graph')}
        </button>
      </div>

      {mermaidSrc ? (
        <div className="brain-graph-container">
          <MermaidRenderer src={mermaidSrc} />
        </div>
      ) : error ? (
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
  );
}

function MermaidRenderer({ src }: { src: string }): React.ReactElement {
  const [svg, setSvg] = useState<string>('');

  useEffect(() => {
    (async () => {
      try {
        if (typeof (window as any).mermaid !== 'undefined') {
          const { svg: rendered } = await (window as any).mermaid.render(
            `brain-graph-${Date.now()}`, src,
          );
          setSvg(rendered);
        }
      } catch {
        const escaped = src.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
        setSvg(`<pre style="padding:20px;color:#666;font-size:12px;">${escaped}</pre>`);
      }
    })();
  }, [src]);

  return (
    <div className="brain-graph-mermaid" dangerouslySetInnerHTML={{ __html: svg }} />
  );
}

/* ── Content Manager ── */
function BrainContentManager({ onRefresh }: { onRefresh: () => void }): React.ReactElement {
  const [items, setItems] = useState<any[]>([]);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const pageSize = 20;

  const load = useCallback(async (p: number) => {
    try {
      const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
        query: '',
        filters: {},
        page: p,
        pageSize,
      });
      if (result) {
        setItems(result.items || []);
        setTotal(result.total || 0);
      }
    } catch { /* silent */ }
  }, []);

  useEffect(() => { load(page); }, [page, load]);

  const toggleSelect = (id: number) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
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
        load(page);
        onRefresh();
      }
    } catch { /* silent */ }
  };

  const exportSelected = async () => {
    try {
      const ids = selected.size > 0 ? Array.from(selected) : undefined;
      const result = await brainRequest<any>('brain.exportKnowledge', {
        ids,
        format: 'json',
      });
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

  const totalPages = Math.ceil(total / pageSize);

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-content-title')}</h2>
        <p>{getString('brain-content-desc')}</p>
      </div>

      <div className="brain-cm-toolbar">
        <label className="brain-checkbox-label">
          <input
            type="checkbox"
            checked={selected.size === items.length && items.length > 0}
            onChange={toggleAll}
          />
          {getString('brain-select-all')}
        </label>
        <button className="brain-btn brain-btn-danger" onClick={deleteSelected} disabled={selected.size === 0}>
          {getString('brain-delete-selected', { count: selected.size })}
        </button>
        <button className="brain-btn" onClick={exportSelected}>
          {getString('brain-export', { count: selected.size })}
        </button>
        <span style={{ flex: 1 }} />
        <span className="brain-total-count">{getString('brain-total-count', { count: total })}</span>
      </div>

      <div className="brain-cm-header">
        <span className="cmh-check" />
        <span className="cmh-name">{getString('brain-col-concept')}</span>
        <span className="cmh-domain">{getString('brain-col-domain')}</span>
        <span className="cmh-level">{getString('brain-col-level')}</span>
      </div>

      <div className="brain-cm-list">
        {items.map(c => (
          <div
            key={c.id}
            className={`brain-cm-row ${selected.has(c.id) ? 'selected' : ''}`}
            onClick={() => toggleSelect(c.id)}
          >
            <input
              type="checkbox"
              checked={selected.has(c.id)}
              onChange={() => toggleSelect(c.id)}
              onClick={e => e.stopPropagation()}
            />
            <span className="cm-name">{c.concept}</span>
            <span className="cm-domain">{c.domain || '—'}</span>
            <span className="cm-level">{c.level || 'L3'}</span>
          </div>
        ))}
      </div>

      {totalPages > 1 && (
        <div className="brain-pagination">
          <button disabled={page <= 1} onClick={() => setPage(p => p - 1)}>{getString('brain-prev-page')}</button>
          <span className="brain-pagination-info">{page} / {totalPages}</span>
          <button disabled={page >= totalPages} onClick={() => setPage(p => p + 1)}>{getString('brain-next-page')}</button>
        </div>
      )}
    </>
  );
}

/* ── Digest View ── */
function BrainDigestView(): React.ReactElement {
  const [digestType, setDigestType] = useState<string>('weekly');
  const [content, setContent] = useState('');
  const [loading, setLoading] = useState(false);

  const generate = async () => {
    setLoading(true);
    setContent('');
    try {
      const result = await brainRequest<{ items: any[]; total: number }>('brain.searchKnowledge', {
        query: '',
        filters: {},
        page: 1,
        pageSize: 30,
      });
      if (result?.items) {
        const items = result.items as any[];
        let text = '';

        if (digestType === 'weekly') {
          // Weekly: concepts grouped by level, full descriptions
          text += `# ${getString('brain-digest-weekly-title')}\n\n`;
          text += `## ${getString('brain-digest-overview')}\n${getString('brain-digest-summary', { total: result.total, shown: items.length })}\n\n`;

          const byLevel = items.reduce((acc: Record<string, any[]>, c: any) => {
            const lv = c.level || 'L3';
            if (!acc[lv]) acc[lv] = [];
            acc[lv].push(c);
            return acc;
          }, {});

          for (const [level, concepts] of Object.entries(byLevel)) {
            text += `## ${LEVEL_NAMES[level] || level} (${concepts.length})\n\n`;
            for (const c of concepts) {
              text += `### ${c.concept}\n`;
              if (c.description) text += `${c.description}\n`;
              if (c.domain) text += `${getString('brain-col-domain')}: ${c.domain}\n`;
              text += '\n';
            }
          }
        } else if (digestType === 'domain_overview') {
          // Domain overview: grouped by domain, compact listing
          text += `# ${getString('brain-digest-overview-title')}\n\n`;
          text += `## ${getString('brain-digest-overview')}\n${getString('brain-digest-summary', { total: result.total, shown: items.length })}\n\n`;

          const byDomain: Record<string, any[]> = {};
          for (const c of items) {
            const d = c.domain || 'general';
            if (!byDomain[d]) byDomain[d] = [];
            byDomain[d].push(c);
          }

          for (const [domain, concepts] of Object.entries(byDomain)) {
            text += `## ${domain} (${concepts.length})\n\n`;
            for (const c of concepts) {
              text += `- **${c.concept}** (${c.level || 'L3'}${c.confidence != null ? `, ${getString('brain-confidence')} ${(c.confidence * 100).toFixed(0)}%` : ''})\n`;
              if (c.description) text += `  ${c.description}\n`;
            }
            text += '\n';
          }
        } else {
          // Concept map: hierarchical by level, sorted by confidence
          text += `# ${getString('brain-digest-overview-title')}\n\n`;

          const byLevel: Record<string, any[]> = {};
          for (const c of items) {
            const lv = c.level || 'L3';
            if (!byLevel[lv]) byLevel[lv] = [];
            byLevel[lv].push(c);
          }

          const levelOrder = ['L1', 'L2', 'L3', 'L4', 'L5'];
          for (const level of levelOrder) {
            const concepts = byLevel[level];
            if (!concepts || concepts.length === 0) continue;
            text += `## ${LEVEL_NAMES[level] || level} (${concepts.length})\n\n`;
            const sorted = [...concepts].sort((a, b) => (b.confidence || 0) - (a.confidence || 0));
            for (const c of sorted) {
              text += `- **${c.concept}** (${getString('brain-confidence')} ${(c.confidence * 100).toFixed(0)}%)`;
              if (c.domain) text += ` — ${c.domain}`;
              text += '\n';
              if (c.description) text += `  ${c.description}\n`;
            }
            text += '\n';
          }
        }
        setContent(text);
      }
    } catch { /* ignore */ }
    setLoading(false);
  };

  const DIGEST_OPTIONS = [
    { id: 'weekly', labelKey: 'brain-digest-opt-weekly' },
    { id: 'domain_overview', labelKey: 'brain-digest-opt-domain' },
    { id: 'concept_map', labelKey: 'brain-digest-opt-map' },
  ];

  return (
    <>
      <div className="brain-content-header">
        <h2>{getString('brain-digest-title')}</h2>
        <p>{getString('brain-digest-desc')}</p>
      </div>

      <div className="brain-digest-options">
        {DIGEST_OPTIONS.map(opt => (
          <button
            key={opt.id}
            className={`brain-btn ${digestType === opt.id ? 'brain-btn-primary' : ''}`}
            onClick={() => setDigestType(opt.id)}
          >
            {getString(opt.labelKey)}
          </button>
        ))}
        <button className="brain-btn brain-btn-primary" onClick={generate} disabled={loading}>
          {loading ? getString('brain-generating') : getString('brain-generate-digest')}
        </button>
      </div>

      {loading ? (
        <div className="brain-digest-loading"><div className="brain-spinner" /></div>
      ) : content ? (
        <div className="brain-digest-content" style={{ whiteSpace: 'pre-wrap' }}>{content}</div>
      ) : (
        <div className="brain-empty">
          <div className="brain-empty-title">{getString('brain-digest-empty-title')}</div>
          <div className="brain-empty-desc">{getString('brain-digest-empty-desc')}</div>
        </div>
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
            <div style={{ marginTop: 6, padding: '6px 8px', background: 'var(--material-background)', borderRadius: 4, fontSize: 11, fontFamily: 'monospace', color: '#d32f2f', maxHeight: 120, overflowY: 'auto' }}>
              {result.failReasons.map((r, i) => <div key={i}>{r}</div>)}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
