import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getString } from '../../utils/locale';
import { ReadingTimeDashboard } from './ReadingTimeDashboard';
import { ProfileDashboard } from './ProfileDashboard';
import Button from '../ui/Button';
import { HEATMAP_COLORS, SUMMARY_PALETTE, HEATMAP_CELL_PX } from './chartConstants';
import { usageRequest } from './usageRequest';

type DashboardTab = 'tokens' | 'reading' | 'profile';
type RangeType = '7d' | '30d' | 'all';
type BreakdownView = 'model' | 'feature' | 'soul' | 'item' | 'collection';

interface HeatmapDay { date: string; totalTokens: number; count: number; }
interface ModelEntry { modelId: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number; }
interface FeatureEntry { feature: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number; }
interface SoulEntry { soulId: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number; }
interface ItemEntry { itemId: number; calls: number; tokens: number; inputTokens: number; outputTokens: number; }
interface CollectionEntry { collectionId: number; calls: number; tokens: number; inputTokens: number; outputTokens: number; }
interface UsageStats {
  totalTokens: number; totalCalls: number; todayTokens: number;
  totalInputTokens: number; totalOutputTokens: number; totalCacheReadTokens: number; totalReasoningTokens: number;
  byModel: ModelEntry[]; byFeature: FeatureEntry[]; bySoul: SoulEntry[];
  byItem: ItemEntry[]; byCollection: CollectionEntry[];
}

const DAY_KEYS = ['', 'usage-day-mon', '', 'usage-day-wed', '', 'usage-day-fri', ''];
const MONTH_KEYS = ['usage-month-jan', 'usage-month-feb', 'usage-month-mar', 'usage-month-apr', 'usage-month-may', 'usage-month-jun', 'usage-month-jul', 'usage-month-aug', 'usage-month-sep', 'usage-month-oct', 'usage-month-nov', 'usage-month-dec'];

const FEATURE_KEYS: Record<string, string> = {
  chat: 'usage-feature-chat', agent: 'usage-feature-agent', brain: 'usage-feature-brain', embedding: 'usage-feature-embedding',
  metadata: 'usage-feature-metadata', summary: 'usage-feature-summary', profile: 'usage-feature-profile',
  research: 'usage-feature-research', vision: 'usage-feature-vision',
  translation: 'usage-feature-translation', unknown: 'usage-feature-unknown',
};

function formatTokens(n: number): string {
  if (!n || !Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

function resolveRowLabel(row: any, view: BreakdownView, itemNames: Record<number, string>, collectionNames: Record<number, string>): string {
  if (view === 'feature') return getString(FEATURE_KEYS[row.feature] || row.feature);
  if (view === 'item') return itemNames[row.itemId] || `#${row.itemId}`;
  if (view === 'collection') return collectionNames[row.collectionId] || `#${row.collectionId}`;
  return row.modelId || row.soulId || '\u2014';
}

interface BarSegment { key: string; value: number; pct: number; }

function getSegments(row: any, isCostView: boolean): BarSegment[] {
  const input = row.inputTokens ?? 0;
  const output = row.outputTokens ?? 0;
  const cache = isCostView ? (row.cacheReadTokens ?? 0) : 0;
  const total = input + output + cache;
  if (total === 0) return [];
  const segs: BarSegment[] = [
    { key: 'input', value: input, pct: (input / total) * 100 },
    { key: 'output', value: output, pct: (output / total) * 100 },
  ];
  if (isCostView) {
    segs.push(
      { key: 'cache', value: cache, pct: (cache / total) * 100 },
    );
  }
  return segs.filter(s => s.value > 0);
}

export function UsageDashboard({ initialTab }: { initialTab?: string }): React.ReactElement {
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>(() => {
    if (initialTab === 'profile') return 'profile';
    if (initialTab === 'reading') return 'reading';
    return 'tokens';
  });
  const dayLabels = useMemo(() => DAY_KEYS.map(k => k ? getString(k) : ''), []);
  const monthLabels = useMemo(() => MONTH_KEYS.map(k => getString(k)), []);
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [range, setRange] = useState<RangeType>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [breakdownView, setBreakdownView] = useState<BreakdownView>('model');
  const [heatmapColor, setHeatmapColor] = useState(() => {
    try { return localStorage.getItem('leadero-usage-heatmap-color') || 'green'; }
    catch { return 'green'; }
  });
  const fetchIdRef = useRef(0);
  const [itemNames, setItemNames] = useState<Record<number, string>>({});
  const [collectionNames, setCollectionNames] = useState<Record<number, string>>({});

  useEffect(() => {
    if (!stats) return;
    if (stats.byItem?.length) {
      usageRequest<Record<number, string>>('usage.getItemNames', { ids: stats.byItem.map(e => e.itemId) })
        .then(r => { if (r) setItemNames(r); }).catch(() => {});
    }
    if (stats.byCollection?.length) {
      usageRequest<Record<number, string>>('usage.getCollectionNames', { ids: stats.byCollection.map(e => e.collectionId) })
        .then(r => { if (r) setCollectionNames(r); }).catch(() => {});
    }
  }, [stats]);

  const fetchData = useCallback(async () => {
    const thisId = ++fetchIdRef.current;
    setLoading(true);
    setStats(null);
    setHeatmap([]);
    setError(null);
    try {
      let payload: any = undefined;
      if (range === '7d') payload = { from: Date.now() - 7 * 86400000 };
      else if (range === '30d') payload = { from: Date.now() - 30 * 86400000 };

      const [s, h] = await Promise.all([
        usageRequest<UsageStats>('usage.getStats', payload),
        usageRequest<HeatmapDay[]>('usage.getHeatmap'),
      ]);
      if (thisId !== fetchIdRef.current) return;
      if (s) setStats(s);
      if (h) setHeatmap(h);
    } catch (e: any) {
      setError(e.message || 'Unknown error');
    }
    setLoading(false);
  }, [range]);

  useEffect(() => { fetchData(); }, [fetchData]);

  const changeColor = (colorId: string) => {
    setHeatmapColor(colorId);
    try { localStorage.setItem('leadero-usage-heatmap-color', colorId); } catch { /* ignore */ }
  };

  const colorObj = HEATMAP_COLORS.find(c => c.id === heatmapColor) || HEATMAP_COLORS[0];

  // ── Derived data for breakdown section (hooks must be at top level) ──
  const currentRows = stats ? (
    breakdownView === 'model' ? stats.byModel
    : breakdownView === 'feature' ? stats.byFeature
    : breakdownView === 'soul' ? stats.bySoul
    : breakdownView === 'item' ? (stats.byItem ?? [])
    : (stats.byCollection ?? [])
  ) as any[] | undefined : undefined;

  const isCostView = breakdownView === 'model' || breakdownView === 'feature' || breakdownView === 'soul';

  const summaryData = useMemo(() => {
    if (!currentRows || currentRows.length === 0) return [];
    const totalTokens = currentRows.reduce((sum: number, r: any) => sum + (r.tokens || 0), 0);
    if (totalTokens === 0) return [];
    return currentRows.map((row: any) => ({
      label: resolveRowLabel(row, breakdownView, itemNames, collectionNames),
      tokens: row.tokens || 0,
      pct: ((row.tokens || 0) / totalTokens) * 100,
    })).filter((d: any) => d.tokens > 0);
  }, [currentRows, breakdownView, itemNames, collectionNames]);

  const maxRowTokens = useMemo(() => {
    if (!currentRows) return 0;
    return Math.max(...currentRows.map((r: any) => r.tokens || 0));
  }, [currentRows]);

  return (
    <div className="usage-dashboard" style={{ '--usage-heatmap-color': colorObj.color } as React.CSSProperties}>
      {/* Top-level tab bar */}
      <div className="usage-dashboard-tabs" role="tablist" aria-label={getString('usage-title')}>
        <Button
          variant="outline"
          className={`usage-dashboard-tab ${dashboardTab === 'tokens' ? 'active' : ''}`}
          onClick={() => setDashboardTab('tokens')}
          role="tab"
          aria-selected={dashboardTab === 'tokens'}
        >
          {getString('usage-tab-tokens')}
        </Button>
        <Button
          variant="outline"
          className={`usage-dashboard-tab ${dashboardTab === 'reading' ? 'active' : ''}`}
          onClick={() => setDashboardTab('reading')}
          role="tab"
          aria-selected={dashboardTab === 'reading'}
        >
          {getString('usage-tab-reading')}
        </Button>
        <Button
          variant="outline"
          className={`usage-dashboard-tab ${dashboardTab === 'profile' ? 'active' : ''}`}
          onClick={() => setDashboardTab('profile')}
          role="tab"
          aria-selected={dashboardTab === 'profile'}
        >
          {getString('usage-tab-profile')}
        </Button>
      </div>

      {dashboardTab === 'profile' ? (
        <ProfileDashboard />
      ) : dashboardTab === 'reading' ? (
        <ReadingTimeDashboard />
      ) : loading ? (
        <div className="leadero-empty"><div className="leadero-spinner" /></div>
      ) : error ? (
        <div className="leadero-empty">
          <div className="leadero-empty-title">{getString('usage-load-error')}</div>
          <div className="leadero-empty-desc">{error}</div>
          <Button size="md" variant="outline" onClick={() => fetchData()}>{getString('usage-retry')}</Button>
        </div>
      ) : stats != null ? (
        <>
          <div className="usage-content-header">
            <h2>{getString('usage-title')}</h2>
            <p>{getString('usage-desc')}</p>
          </div>

          <UsageHeatmap data={heatmap} color={colorObj.color} onColorChange={changeColor} activeColorId={heatmapColor} dayLabels={dayLabels} monthLabels={monthLabels} />

          <div className="usage-global-range">
            {(['7d', '30d', 'all'] as RangeType[]).map(r => (
              <Button
                key={r}
                size="md"
                variant="outline"
                className={range === r ? 'active' : ''}
                onClick={() => setRange(r)}
              >
                {getString(`usage-${r}`)}
              </Button>
            ))}
          </div>

          <UsageStatsCards stats={stats} />

          {/* Breakdown toolbar */}
          <div className="usage-breakdown-toolbar">
            <div className="usage-options-bar">
              {[
                { id: 'model' as BreakdownView, labelKey: 'usage-by-model' },
                { id: 'feature' as BreakdownView, labelKey: 'usage-by-feature' },
                { id: 'soul' as BreakdownView, labelKey: 'usage-by-soul' },
                { id: 'item' as BreakdownView, labelKey: 'usage-by-item' },
                { id: 'collection' as BreakdownView, labelKey: 'usage-by-collection' },
              ].map(t => (
                <Button
                  key={t.id}
                  size="md"
                  variant="outline"
                  className={breakdownView === t.id ? 'active' : ''}
                  onClick={() => setBreakdownView(t.id)}
                >
                  {getString(t.labelKey)}
                </Button>
              ))}
            </div>
          </div>

          {!currentRows || currentRows.length === 0 ? (
            <div className="leadero-empty usage-empty-compact"><div className="leadero-empty-desc">{getString('usage-empty-tab')}</div></div>
          ) : (
            <>
              {/* Summary proportion bar */}
              <div className="usage-summary-bar">
                {summaryData.map((d: any, i: number) => (
                  <div
                    key={i}
                    className="usage-summary-segment"
                    style={{
                      width: `${Math.max(d.pct, 0.5)}%`,
                      background: SUMMARY_PALETTE[i % SUMMARY_PALETTE.length],
                    }}
                    title={`${d.label}: ${d.pct.toFixed(1)}% (${formatTokens(d.tokens)} ${getString('usage-tokens-label')})`}
                  />
                ))}
              </div>

              {/* Individual bar rows */}
              <div className="usage-bar-rows">
                {currentRows.map((row: any, i: number) => {
                  const label = resolveRowLabel(row, breakdownView, itemNames, collectionNames);
                  const segments = getSegments(row, isCostView);
                  const barWidthPct = maxRowTokens > 0 ? ((row.tokens || 0) / maxRowTokens) * 100 : 0;
                  return (
                    <div key={i} className="usage-bar-row">
                      <div className="usage-bar-label-row">
                        <span className="usage-bar-name">{label}</span>
                        <span className="usage-bar-meta">
                          {row.calls.toLocaleString()}
                          {' · '}{formatTokens(row.tokens)}
                        </span>
                      </div>
                      <div
                        className="usage-bar-track"
                        style={{ width: `${barWidthPct}%` }}
                        role="progressbar"
                        aria-valuenow={Math.round(barWidthPct)}
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-label={`${label}: ${formatTokens(row.tokens || 0)} ${getString('usage-tokens-label')}`}
                      >
                        {segments.map((seg: any, si: number) => (
                          <div
                            key={si}
                            className="usage-bar-segment"
                            data-key={seg.key}
                            style={{ width: `${seg.pct}%` }}
                            title={`${getString(`usage-col-${seg.key}`)}: ${formatTokens(seg.value)} (${seg.pct.toFixed(1)}%)`}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>

              {/* Legend */}
              <div className="usage-bar-legend">
                <span className="usage-bar-legend-item">
                  <span className="usage-bar-legend-swatch input" />
                  {getString('usage-col-input')}
                </span>
                <span className="usage-bar-legend-item">
                  <span className="usage-bar-legend-swatch output" />
                  {getString('usage-col-output')}
                </span>
                {isCostView && <>
                  <span className="usage-bar-legend-item">
                    <span className="usage-bar-legend-swatch cache" />
                    {getString('usage-col-cache')}
                  </span>
                </>}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="leadero-empty">
          <div className="leadero-empty-title">{getString('usage-no-data')}</div>
          <div className="leadero-empty-desc">{getString('usage-no-data-desc')}</div>
        </div>
      )}
    </div>
  );
}

/* ── Stats Cards ── */
const UsageStatsCards = React.memo(function UsageStatsCards({ stats }: { stats: UsageStats }): React.ReactElement {
  return (
    <div className="usage-stats-grid">
      <div className="leadero-stat-card primary">
        <span className="stat-label">{getString('usage-input-tokens')}</span>
        <span className="stat-value">{formatTokens(stats.totalInputTokens)}</span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString('usage-output-tokens')}</span>
        <span className="stat-value">{formatTokens(stats.totalOutputTokens)}</span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString('usage-cache-hit')}</span>
        <span className="stat-value">{formatTokens(stats.totalCacheReadTokens)}</span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString('usage-total-calls')}</span>
        <span className="stat-value">{stats.totalCalls.toLocaleString()}</span>
      </div>
    </div>
  );
});

/* ── Heatmap ── */
const UsageHeatmap = React.memo(function UsageHeatmap({ data, color, onColorChange, activeColorId, dayLabels, monthLabels }: {
  data: HeatmapDay[]; color: string; onColorChange: (id: string) => void; activeColorId: string; dayLabels: string[]; monthLabels: string[];
}): React.ReactElement {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDow = today.getDay();
  const endDate = new Date(today);
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (52 * 7 + todayDow));

  const dayMap = new Map<string, { totalTokens: number; count: number }>();
  for (const d of data) {
    dayMap.set(d.date, { totalTokens: d.totalTokens, count: d.count });
  }

  let maxTokens = 0;
  for (const d of data) {
    if (d.totalTokens > maxTokens) maxTokens = d.totalTokens;
  }

  const getLevel = (tokens: number): number => {
    if (tokens === 0 || maxTokens === 0) return 0;
    const ratio = tokens / maxTokens;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const cells: Array<{ date: string; level: number; tokens: number; count: number }> = [];
  const current = new Date(startDate);
  while (current <= endDate) {
    const y = current.getFullYear();
    const m = String(current.getMonth() + 1).padStart(2, '0');
    const d = String(current.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;
    const entry = dayMap.get(dateStr);
    cells.push({
      date: dateStr,
      level: entry ? getLevel(entry.totalTokens) : 0,
      tokens: entry?.totalTokens ?? 0,
      count: entry?.count || 0,
    });
    current.setDate(current.getDate() + 1);
  }

  const monthPositions: Array<{ label: string; col: number }> = [];
  let lastMonth = -1;
  for (let i = 0; i < cells.length; i += 7) {
    const cellDate = new Date(cells[i].date);
    const month = cellDate.getMonth();
    if (month !== lastMonth) {
      monthPositions.push({ label: monthLabels[month], col: Math.floor(i / 7) });
      lastMonth = month;
    }
  }

  const totalTokensSum = cells.reduce((s, c) => s + c.tokens, 0);
  const activeDays = cells.filter(c => c.tokens > 0).length;
  const heatmapAriaLabel = `${getString('usage-heatmap-title')}: ${totalTokensSum.toLocaleString()} ${getString('usage-tokens-label')}, ${activeDays} ${getString('usage-calls-label')}`;

  return (
    <div className="usage-heatmap-section">
      <div className="usage-heatmap-header">
        <span>{getString('usage-heatmap-title')}</span>
        <div className="usage-color-picker" role="radiogroup" aria-label={getString('usage-heatmap-title')}>
          {HEATMAP_COLORS.map(c => (
            <button
              key={c.id}
              className={`usage-color-dot ${activeColorId === c.id ? 'active' : ''}`}
              style={{ background: c.color }}
              onClick={() => onColorChange(c.id)}
              title={getString(c.labelKey)}
              aria-label={getString(c.labelKey)}
              role="radio"
              aria-checked={activeColorId === c.id}
            />
          ))}
        </div>
      </div>

      <div className="usage-heatmap">
        <div className="usage-heatmap-months">
          {monthPositions.map((m, i) => (
            <span key={i} style={{ position: 'absolute', left: m.col * HEATMAP_CELL_PX }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="usage-heatmap-body">
          <div className="usage-heatmap-labels">
            {dayLabels.map((label, i) => <span key={i}>{label}</span>)}
          </div>
          <div className="usage-heatmap-grid" role="img" aria-label={heatmapAriaLabel}>
            {cells.map((cell, i) => (
              <div
                key={i}
                className="usage-heatmap-cell"
                data-level={cell.level}
                title={`${cell.date}: ${cell.tokens.toLocaleString()} ${getString('usage-tokens-label')}${cell.count > 0 ? ` (${cell.count} ${getString('usage-calls-label')})` : ''}`}
              />
            ))}
          </div>
        </div>
        <div className="usage-heatmap-legend">
          <span>{getString('usage-legend-less')}</span>
          {[0, 1, 2, 3, 4].map(level => (
            <div
              key={level}
              className="usage-heatmap-legend-cell"
              style={{
                background: level === 0 ? 'var(--fill-quinary)' : color,
                opacity: level === 0 ? 1 : level * 0.25 || 0.25,
              }}
            />
          ))}
          <span>{getString('usage-legend-more')}</span>
        </div>
      </div>
    </div>
  );
});

/* ── Heatmap ── */