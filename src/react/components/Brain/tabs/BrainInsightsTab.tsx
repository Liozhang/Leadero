import React, { useEffect, useRef, useState } from 'react';
import { getString } from '../../../utils/locale';
import Button from '../../ui/Button';
import ForceGraph from '../ForceGraph';
import { MarkdownRenderer } from '../../Markdown/MarkdownRenderer';
import { CheckSmallIconSvg, GridViewIconSvg, ListViewIconSvg } from '../../../utils/icons';
import { ICON } from '../../../utils/iconSizes';
import {
  brainRequest,
  DEFAULT_LEVEL,
  DEFAULT_TYPE,
  LEVEL_NAMES,
  type InsightMode,
} from '../shared';
import { useTypeName } from '../hooks/useTypeName';
import EmptyState from '../../ui/EmptyState';

const DIGEST_PAGE_SIZE = 50;

const TIME_RANGE_OPTIONS: { id: 'all' | '7d' | '30d'; labelKey: string }[] = [
  { id: 'all', labelKey: 'common-all' },
  { id: '7d', labelKey: 'brain-filter-time-7d' },
  { id: '30d', labelKey: 'brain-filter-time-30d' },
];

const INSIGHT_OPTIONS: { id: InsightMode; labelKey: string }[] = [
  { id: 'network', labelKey: 'brain-insights-opt-network' },
  { id: 'browser', labelKey: 'brain-insights-opt-browser' },
];

const TYPE_ORDER = ['method', 'theory', 'fact', 'metric', 'problem', 'tool'];

/** Insights Tab (merged Network Graph + Digest Browser). */
export function BrainInsightsTab(): React.ReactElement {
  const getTypeName = useTypeName();
  const [insightMode, setInsightMode] = useState<InsightMode>('network');

  // ── Network Graph state ──
  const [graphData, setGraphData] = useState<{ nodes: any[]; edges: any[] } | null>(null);
  const [netViewMode, setNetViewMode] = useState<'graph' | 'list'>('graph');
  const [netLoading, setNetLoading] = useState(false);
  const [netError, setNetError] = useState(false);
  const [topConcepts, setTopConcepts] = useState<any[]>([]);
  const [loadError, setLoadError] = useState('');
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
      } catch {
        setLoadError(getString('brain-insights-load-failed'));
      }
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
        pageSize: DIGEST_PAGE_SIZE,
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
        lines.push(`## ${getString('common-overview')}`);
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

  const totalDigestPages = Math.ceil(totalCount / DIGEST_PAGE_SIZE);

  return (
    <>
      <div className="leadero-brain-content-header">
        <h2>{getString('brain-insights-title')}</h2>
        <p>{getString('brain-insights-desc')}</p>
      </div>

      <div className="leadero-brain-digest-options">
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
          <div className="leadero-brain-seed-section">
            <div className="leadero-brain-seed-row">
              <span className="leadero-brain-section-label">{getString('brain-seed-label')}</span>
              {selectedSeeds.length > 0 && (
                <span className="leadero-brain-seed-count">{getString('brain-seed-selected', { count: selectedSeeds.length })}</span>
              )}
            </div>
            <input
              className="leadero-brain-search-input leadero-brain-seed-search-input"
              placeholder={getString('common-search-placeholder')}
              value={seedQuery}
              onChange={e => setSeedQuery(e.target.value)}
            />
            <div className="leadero-brain-chip-row">
              {displayConcepts.map((c: any) => (
                <button
                  key={c.concept}
                  className={`leadero-brain-seed-chip ${selectedSeeds.includes(c.concept) ? 'selected' : ''}`}
                  onClick={() => toggleSeed(c.concept)}
                >
                  <CheckSmallIconSvg size={ICON.xs} />
                  {c.concept}
                </button>
              ))}
              {loadError && !seedQuery.trim() && (
                <span className="leadero-empty-desc" style={{ color: 'var(--accent-red)' }}>{loadError}</span>
              )}
              {!loadError && displayConcepts.length === 0 && seedQuery.trim() && (
                <span className="leadero-empty-desc">{getString('brain-seed-search-empty')}</span>
              )}
            </div>
          </div>
          <div className="leadero-brain-graph-toolbar">
            <Button size="md" variant="solid" onClick={buildGraph} disabled={netLoading}>
              {netLoading ? getString('progress-generating') : getString('brain-generate-graph')}
            </Button>
          </div>
          {graphData ? (
            <>
              <div className="leadero-brain-view-toggle" role="group" aria-label="Graph view">
                <button
                  className={`leadero-brain-view-toggle-btn ${netViewMode === 'graph' ? 'active' : ''}`}
                  onClick={() => setNetViewMode('graph')}
                  title="Graph view"
                  aria-label="Graph view"
                  aria-pressed={netViewMode === 'graph'}
                >
                  <GridViewIconSvg size={ICON.sm} />
                </button>
                <button
                  className={`leadero-brain-view-toggle-btn ${netViewMode === 'list' ? 'active' : ''}`}
                  onClick={() => setNetViewMode('list')}
                  title="List view"
                  aria-label="List view"
                  aria-pressed={netViewMode === 'list'}
                >
                  <ListViewIconSvg size={ICON.sm} />
                </button>
              </div>
              {netViewMode === 'graph' ? (
                <ForceGraph nodes={graphData.nodes} edges={graphData.edges} />
              ) : (
                <ul className="leadero-brain-network-list">
                  {graphData.nodes.map((n: any) => (
                    <li key={n.id} className="leadero-brain-network-list-item">
                      <span className={`leadero-brain-concept-level ${n.level || DEFAULT_LEVEL}`}>{LEVEL_NAMES(n.level || DEFAULT_LEVEL)}</span>
                      <span className="leadero-brain-network-list-label">{n.label}</span>
                    </li>
                  ))}
                </ul>
              )}
            </>
          ) : netError ? (
            <EmptyState title={getString('brain-network-empty-title')} desc={getString('brain-network-error')} />
          ) : (
            <EmptyState title={getString('brain-network-empty-title')} desc={getString('brain-network-empty-desc')} />
          )}
        </>
      )}

      {/* ── Concepts Browser Mode ── */}
      {insightMode === 'browser' && (
        <>
          <div className="leadero-brain-controls-row">
            {domains.length > 0 && (
              <select
                className="leadero-brain-filter-select"
                value={selectedDomain}
                onChange={e => setSelectedDomain(e.target.value)}
              >
                <option value="">{getString('brain-all-domains')}</option>
                {domains.map(d => <option key={d} value={d}>{d}</option>)}
              </select>
            )}
            <div className="leadero-brain-view-toggle">
              <button
                className={`leadero-brain-view-toggle-btn ${browserGroupBy === 'level' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('level')}
                title={getString('brain-group-by-level')}
              >
                {getString('brain-group-by-level')}
              </button>
              <button
                className={`leadero-brain-view-toggle-btn ${browserGroupBy === 'type' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('type')}
                title={getString('brain-group-by-type')}
              >
                {getString('brain-group-by-type')}
              </button>
              <button
                className={`leadero-brain-view-toggle-btn ${browserGroupBy === 'domain' ? 'active' : ''}`}
                onClick={() => setBrowserGroupBy('domain')}
                title={getString('brain-group-by-domain')}
              >
                {getString('brain-group-by-domain')}
              </button>
            </div>
          </div>
          <div className="leadero-brain-time-range-row">
            {TIME_RANGE_OPTIONS.map(opt => (
              <Button
                key={opt.id}
                variant={browserTimeRange === opt.id ? 'solid' : 'outline'}
                className="leadero-brain-action-btn"
                onClick={() => setBrowserTimeRange(opt.id)}
              >
                {getString(opt.labelKey)}
              </Button>
            ))}
            <Button size="md" variant="solid" onClick={() => generateDigest(1)} disabled={digestLoading}>
              {digestLoading ? getString('progress-generating') : getString('brain-generate-digest')}
            </Button>
          </div>
          {digestError && (
            <div className="leadero-brain-error-banner-custom">{digestError}</div>
          )}
          {digestLoading ? (
            <div className="leadero-brain-digest-loading"><div className="leadero-spinner" /></div>
          ) : content ? (
            <>
              <MarkdownRenderer content={content} className="leadero-brain-digest-content" />
              {totalDigestPages > 1 && (
                <div className="leadero-pagination">
                  <Button size="md" variant="outline" disabled={currentPage <= 1} onClick={() => generateDigest(currentPage - 1)}>{getString('brain-prev-page')}</Button>
                  <span>{currentPage} / {totalDigestPages}</span>
                  <Button size="md" variant="outline" disabled={currentPage >= totalDigestPages} onClick={() => generateDigest(currentPage + 1)}>{getString('brain-next-page')}</Button>
                </div>
              )}
            </>
          ) : (
            <EmptyState title={getString('brain-digest-empty-title')} desc={getString('brain-digest-empty-desc')} />
          )}
        </>
      )}
    </>
  );
}
