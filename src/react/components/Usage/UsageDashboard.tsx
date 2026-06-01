import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getString } from '../../utils/locale';

type RangeType = '7d' | '30d' | 'all';
type BreakdownView = 'model' | 'feature' | 'soul' | 'item' | 'collection';

async function usageRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload, 10000);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

interface HeatmapDay { date: string; totalTokens: number; count: number; }
interface ModelEntry { modelId: string; calls: number; tokens: number; cost: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number; }
interface FeatureEntry { feature: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number; }
interface SoulEntry { soulId: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number; }
interface ItemEntry { itemId: number; calls: number; tokens: number; inputTokens: number; outputTokens: number; }
interface CollectionEntry { collectionId: number; calls: number; tokens: number; inputTokens: number; outputTokens: number; }
interface UsageStats {
  totalTokens: number; totalCalls: number; todayTokens: number;
  estimatedCost: number; costCurrency: string;
  totalInputTokens: number; totalOutputTokens: number; totalCacheReadTokens: number; totalReasoningTokens: number;
  byModel: ModelEntry[]; byFeature: FeatureEntry[]; bySoul: SoulEntry[];
  byItem: ItemEntry[]; byCollection: CollectionEntry[];
}

const HEATMAP_COLORS = [
  { id: 'green', color: '#39d353', labelKey: 'usage-color-green' },
  { id: 'blue', color: '#2ea8e5', labelKey: 'usage-color-blue' },
  { id: 'purple', color: '#8b5cf6', labelKey: 'usage-color-purple' },
  { id: 'orange', color: '#f97316', labelKey: 'usage-color-orange' },
  { id: 'red', color: '#ef4444', labelKey: 'usage-color-red' },
];

const DAY_KEYS = ['', 'usage-day-mon', '', 'usage-day-wed', '', 'usage-day-fri', ''];
const MONTH_KEYS = ['usage-month-jan', 'usage-month-feb', 'usage-month-mar', 'usage-month-apr', 'usage-month-may', 'usage-month-jun', 'usage-month-jul', 'usage-month-aug', 'usage-month-sep', 'usage-month-oct', 'usage-month-nov', 'usage-month-dec'];

const FEATURE_KEYS: Record<string, string> = {
  chat: 'usage-feature-chat', agent: 'usage-feature-agent', brain: 'usage-feature-brain', embedding: 'usage-feature-embedding',
  metadata: 'usage-feature-metadata', summary: 'usage-feature-summary', profile: 'usage-feature-profile',
  research: 'usage-feature-research', vision: 'usage-feature-vision', 'image-gen': 'usage-feature-image-gen',
  'image-edit': 'usage-feature-image-edit', translation: 'usage-feature-translation', unknown: 'usage-feature-unknown',
};

const SEGMENT_COLORS = {
  input: '#1a5276',
  output: '#85c1e9',
  cache: '#aab7b8',
  thinking: '#7d3c98',
} as const;

const SUMMARY_PALETTE = [
  '#2c3e50', '#8e6f3e', '#2e6b5b', '#6b3a5b', '#3a5b6b',
  '#5b6b3a', '#6b5b3a', '#3a6b5b', '#5b3a6b', '#3a3a6b',
];

function formatTokens(n: number): string {
  if (!n || !Number.isFinite(n)) return '0';
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

function formatCost(cost: number, currency: string): string {
  if (!cost || !Number.isFinite(cost)) return currency === 'CNY' ? '¥0' : '$0';
  if (currency === 'CNY') return `\u00a5${cost.toFixed(4)}`;
  return `$${cost.toFixed(4)}`;
}

function resolveRowLabel(row: any, view: BreakdownView, itemNames: Record<number, string>, collectionNames: Record<number, string>): string {
  if (view === 'feature') return getString(FEATURE_KEYS[row.feature] || row.feature);
  if (view === 'item') return itemNames[row.itemId] || `#${row.itemId}`;
  if (view === 'collection') return collectionNames[row.collectionId] || `#${row.collectionId}`;
  return row.modelId || row.soulId || '\u2014';
}

interface BarSegment { key: string; value: number; pct: number; color: string; }

function getSegments(row: any, isCostView: boolean): BarSegment[] {
  const input = row.inputTokens ?? 0;
  const output = row.outputTokens ?? 0;
  const cache = isCostView ? (row.cacheReadTokens ?? 0) : 0;
  const thinking = isCostView ? (row.reasoningTokens ?? 0) : 0;
  const total = input + output + cache + thinking;
  if (total === 0) return [];
  const segs: BarSegment[] = [
    { key: 'input', value: input, pct: (input / total) * 100, color: SEGMENT_COLORS.input },
    { key: 'output', value: output, pct: (output / total) * 100, color: SEGMENT_COLORS.output },
  ];
  if (isCostView) {
    segs.push(
      { key: 'cache', value: cache, pct: (cache / total) * 100, color: SEGMENT_COLORS.cache },
      { key: 'thinking', value: thinking, pct: (thinking / total) * 100, color: SEGMENT_COLORS.thinking },
    );
  }
  return segs.filter(s => s.value > 0);
}

export function UsageDashboard(): React.ReactElement {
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

  return (
    <div className="usage-dashboard" style={{ '--usage-heatmap-color': colorObj.color } as React.CSSProperties}>
      {loading ? (
        <div className="usage-empty"><div className="brain-spinner" /></div>
      ) : error ? (
        <div className="usage-empty">
          <div className="usage-empty-title">{getString('usage-load-error')}</div>
          <div className="usage-empty-desc">{error}</div>
          <button className="brain-btn" onClick={() => fetchData()}>{getString('usage-retry')}</button>
        </div>
      ) : stats && stats.totalCalls > 0 ? (
        <>
          <div className="usage-content-header">
            <h2>{getString('usage-title')}</h2>
            <p>{getString('usage-desc')}</p>
          </div>

          <UsageStatsCards stats={stats} />

          <div className="usage-options-bar">
            {(['7d', '30d', 'all'] as RangeType[]).map(r => (
              <button
                key={r}
                className={`brain-btn ${range === r ? 'active' : ''}`}
                onClick={() => setRange(r)}
              >
                {getString(`usage-${r}`)}
              </button>
            ))}
          </div>

          <UsageHeatmap data={heatmap} color={colorObj.color} onColorChange={changeColor} activeColorId={heatmapColor} dayLabels={dayLabels} monthLabels={monthLabels} />
          <UsageBreakdown stats={stats} view={breakdownView} onViewChange={setBreakdownView} itemNames={itemNames} collectionNames={collectionNames} />
        </>
      ) : (
        <div className="usage-empty">
          <div className="usage-empty-title">{getString('usage-no-data')}</div>
          <div className="usage-empty-desc">{getString('usage-no-data-desc')}</div>
        </div>
      )}
    </div>
  );
}

/* ── Stats Cards ── */
const UsageStatsCards = React.memo(function UsageStatsCards({ stats }: { stats: UsageStats }): React.ReactElement {
  return (
    <div className="usage-stats-grid">
      <div className="usage-stat-card primary">
        <span className="stat-label">{getString('usage-input-tokens')}</span>
        <span className="stat-value">{formatTokens(stats.totalInputTokens)}</span>
      </div>
      <div className="usage-stat-card">
        <span className="stat-label">{getString('usage-output-tokens')}</span>
        <span className="stat-value">{formatTokens(stats.totalOutputTokens)}</span>
      </div>
      <div className="usage-stat-card">
        <span className="stat-label">{getString('usage-cache-hit')}</span>
        <span className="stat-value">{formatTokens(stats.totalCacheReadTokens)}</span>
      </div>
      <div className="usage-stat-card">
        <span className="stat-label">{getString('usage-thinking')}</span>
        <span className="stat-value">{formatTokens(stats.totalReasoningTokens)}</span>
      </div>
      <div className="usage-stat-card">
        <span className="stat-label">{getString('usage-est-cost')}</span>
        <span className="stat-value">{formatCost(stats.estimatedCost, stats.costCurrency)}</span>
      </div>
      <div className="usage-stat-card">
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
  startDate.setDate(startDate.getDate() - (52 * 7 + todayDow + 6));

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
      tokens: entry?.totalTokens || 0,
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

  return (
    <div className="usage-heatmap-section">
      <div className="usage-heatmap-header">
        <span>{getString('usage-title')}</span>
        <div className="usage-color-picker">
          {HEATMAP_COLORS.map(c => (
            <button
              key={c.id}
              className={`usage-color-dot ${activeColorId === c.id ? 'active' : ''}`}
              style={{ background: c.color }}
              onClick={() => onColorChange(c.id)}
              title={getString(c.labelKey)}
            />
          ))}
        </div>
      </div>

      <div className="usage-heatmap">
        <div className="usage-heatmap-months">
          {monthPositions.map((m, i) => (
            <span key={i} style={{ position: 'absolute', left: m.col * 15 }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="usage-heatmap-body">
          <div className="usage-heatmap-labels">
            {dayLabels.map((label, i) => <span key={i}>{label}</span>)}
          </div>
          <div className="usage-heatmap-grid">
            {cells.map((cell, i) => (
              <div
                key={i}
                className="usage-heatmap-cell"
                data-level={cell.level}
                title={`${cell.date}: ${cell.tokens.toLocaleString()} tokens${cell.count > 0 ? ` (${cell.count} calls)` : ''}`}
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
                background: level === 0 ? 'var(--fill-quinary, #ebedf0)' : color,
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

/* ── Breakdown ── */
const UsageBreakdown = React.memo(function UsageBreakdown({ stats, view, onViewChange, itemNames, collectionNames }: {
  stats: UsageStats; view: BreakdownView; onViewChange: (v: BreakdownView) => void;
  itemNames: Record<number, string>; collectionNames: Record<number, string>;
}): React.ReactElement {
  const tabs: { id: BreakdownView; labelKey: string }[] = [
    { id: 'model', labelKey: 'usage-by-model' },
    { id: 'feature', labelKey: 'usage-by-feature' },
    { id: 'soul', labelKey: 'usage-by-soul' },
    { id: 'item', labelKey: 'usage-by-item' },
    { id: 'collection', labelKey: 'usage-by-collection' },
  ];

  const rows = view === 'model' ? stats.byModel
    : view === 'feature' ? stats.byFeature
    : view === 'soul' ? stats.bySoul
    : view === 'item' ? stats.byItem
    : stats.byCollection;

  const hasRows = rows && rows.length > 0;
  const isCostView = view === 'model' || view === 'feature' || view === 'soul';

  const summaryData = useMemo(() => {
    if (!hasRows) return [];
    const totalTokens = rows.reduce((sum: number, r: any) => sum + (r.tokens || 0), 0);
    if (totalTokens === 0) return [];
    return rows.map((row: any) => ({
      label: resolveRowLabel(row, view, itemNames, collectionNames),
      tokens: row.tokens || 0,
      pct: ((row.tokens || 0) / totalTokens) * 100,
    })).filter(d => d.tokens > 0);
  }, [rows, view, itemNames, collectionNames, hasRows]);

  const maxRowTokens = useMemo(() => {
    if (!hasRows) return 0;
    return Math.max(...rows.map((r: any) => r.tokens || 0));
  }, [rows, hasRows]);

  return (
    <div className="usage-breakdown">
      <div className="usage-options-bar">
        {tabs.map(t => (
          <button
            key={t.id}
            className={`brain-btn ${view === t.id ? 'active' : ''}`}
            onClick={() => onViewChange(t.id)}
          >
            {getString(t.labelKey)}
          </button>
        ))}
      </div>

      {hasRows ? (
        <>
          {/* Summary proportion bar */}
          <div className="usage-summary-bar">
            {summaryData.map((d, i) => (
              <div
                key={i}
                className="usage-summary-segment"
                style={{
                  width: `${Math.max(d.pct, 0.5)}%`,
                  background: SUMMARY_PALETTE[i % SUMMARY_PALETTE.length],
                }}
                title={`${d.label}: ${d.pct.toFixed(1)}% (${formatTokens(d.tokens)} tokens)`}
              />
            ))}
          </div>

          {/* Individual bar rows */}
          <div className="usage-bar-rows">
            {rows.map((row: any, i: number) => {
              const label = resolveRowLabel(row, view, itemNames, collectionNames);
              const segments = getSegments(row, isCostView);
              const barWidthPct = maxRowTokens > 0 ? ((row.tokens || 0) / maxRowTokens) * 100 : 0;

              return (
                <div key={i} className="usage-bar-row">
                  <div className="usage-bar-label-row">
                    <span className="usage-bar-name">{label}</span>
                    <span className="usage-bar-meta">
                      {row.calls.toLocaleString()}
                      {isCostView && row.cost != null && <> · {formatCost(row.cost, stats.costCurrency)}</>}
                      {' · '}{formatTokens(row.tokens)}
                    </span>
                  </div>
                  <div className="usage-bar-track" style={{ width: `${barWidthPct}%` }}>
                    {segments.map((seg, si) => (
                      <div
                        key={si}
                        className="usage-bar-segment"
                        style={{ width: `${seg.pct}%`, background: seg.color }}
                        title={`${getString(`usage-col-${seg.key === 'thinking' ? 'thinking' : seg.key}`)}: ${formatTokens(seg.value)} (${seg.pct.toFixed(1)}%)`}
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
              <span className="usage-bar-legend-swatch" style={{ background: SEGMENT_COLORS.input }} />
              {getString('usage-col-input')}
            </span>
            <span className="usage-bar-legend-item">
              <span className="usage-bar-legend-swatch" style={{ background: SEGMENT_COLORS.output }} />
              {getString('usage-col-output')}
            </span>
            {isCostView && <>
              <span className="usage-bar-legend-item">
                <span className="usage-bar-legend-swatch" style={{ background: SEGMENT_COLORS.cache }} />
                {getString('usage-col-cache')}
              </span>
              <span className="usage-bar-legend-item">
                <span className="usage-bar-legend-swatch" style={{ background: SEGMENT_COLORS.thinking }} />
                {getString('usage-col-thinking')}
              </span>
            </>}
          </div>
        </>
      ) : (
        <div className="usage-empty" style={{ minHeight: 80 }}>
          <div className="usage-empty-desc">{getString('usage-empty-tab')}</div>
        </div>
      )}
    </div>
  );
});
