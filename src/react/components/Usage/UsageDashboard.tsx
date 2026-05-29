import React, { useState, useEffect, useCallback } from 'react';
import { PostMessageBridge } from '../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';

type RangeType = '7d' | '30d' | 'all';
type BreakdownView = 'model' | 'feature' | 'soul';

const bridge = (): PostMessageBridge => (window as any).__bridge;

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
interface UsageStats {
  totalTokens: number; totalCalls: number; todayTokens: number;
  estimatedCost: number; costCurrency: string;
  totalInputTokens: number; totalOutputTokens: number; totalCacheReadTokens: number; totalReasoningTokens: number;
  byModel: ModelEntry[]; byFeature: FeatureEntry[]; bySoul: SoulEntry[];
}

const HEATMAP_COLORS = [
  { id: 'green', color: '#39d353', label: 'Green' },
  { id: 'blue', color: '#2ea8e5', label: 'Blue' },
  { id: 'purple', color: '#8b5cf6', label: 'Purple' },
  { id: 'orange', color: '#f97316', label: 'Orange' },
  { id: 'red', color: '#ef4444', label: 'Red' },
];

const DAY_LABELS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];
const MONTH_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const FEATURE_LABELS: Record<string, string> = {
  chat: 'Chat', agent: 'Agent', brain: 'Brain', embedding: 'Embedding',
  metadata: 'Metadata', summary: 'Summary', profile: 'Profile',
  research: 'Research', vision: 'Vision', 'image-gen': 'Image Gen',
  'image-edit': 'Image Edit', translation: 'Translation', unknown: 'Other',
};

function formatTokens(n: number): string {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1) + 'K';
  return String(n);
}

function formatCost(cost: number, currency: string): string {
  if (currency === 'CNY') return `¥${cost.toFixed(4)}`;
  return `$${cost.toFixed(4)}`;
}

export function UsageDashboard(): React.ReactElement {
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [range, setRange] = useState<RangeType>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [breakdownView, setBreakdownView] = useState<BreakdownView>('model');
  const [heatmapColor, setHeatmapColor] = useState(() => {
    try {
      return (Zotero as any)?.Prefs?.get('extensions.zotero.leadero.usageHeatmapColor', true) as string || 'green';
    } catch { return 'green'; }
  });

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      let payload: any = undefined;
      if (range === '7d') payload = { from: Date.now() - 7 * 86400000 };
      else if (range === '30d') payload = { from: Date.now() - 30 * 86400000 };

      const [s, h] = await Promise.all([
        usageRequest<UsageStats>('usage.getStats', payload),
        usageRequest<HeatmapDay[]>('usage.getHeatmap'),
      ]);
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
    try {
      (Zotero as any)?.Prefs?.set('extensions.zotero.leadero.usageHeatmapColor', colorId, true);
    } catch { /* ignore */ }
  };

  const colorObj = HEATMAP_COLORS.find(c => c.id === heatmapColor) || HEATMAP_COLORS[0];

  return (
    <div className="usage-dashboard" style={{ '--usage-heatmap-color': colorObj.color } as React.CSSProperties}>
      <div className="usage-header">
        <h2>{getString('usage-title')}</h2>
        <p>{getString('usage-desc')}</p>
      </div>

      <div className="usage-range-bar">
        {(['7d', '30d', 'all'] as RangeType[]).map(r => (
          <button
            key={r}
            className={`usage-range-btn ${range === r ? 'active' : ''}`}
            onClick={() => setRange(r)}
          >
            {getString(`usage-${r}`)}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="usage-empty"><div className="brain-spinner" /></div>
      ) : error ? (
        <div className="usage-empty">
          <div className="usage-empty-title">{getString('usage-load-error')}</div>
          <div className="usage-empty-desc">{error}</div>
          <button className="usage-retry-btn" onClick={() => fetchData()}>{getString('usage-retry')}</button>
        </div>
      ) : stats && stats.totalCalls > 0 ? (
        <>
          <UsageStatsCards stats={stats} />
          <UsageHeatmap data={heatmap} color={colorObj.color} onColorChange={changeColor} activeColorId={heatmapColor} />
          <UsageBreakdown stats={stats} view={breakdownView} onViewChange={setBreakdownView} />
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
function UsageStatsCards({ stats }: { stats: UsageStats }): React.ReactElement {
  return (
    <div className="usage-stats-grid">
      <div className="usage-stat-card">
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
}

/* ── Heatmap ── */
function UsageHeatmap({ data, color, onColorChange, activeColorId }: {
  data: HeatmapDay[]; color: string; onColorChange: (id: string) => void; activeColorId: string;
}): React.ReactElement {
  // Build 53 weeks × 7 days grid
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDow = today.getDay(); // 0=Sun
  const endDate = new Date(today);
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (52 * 7 + todayDow + 6));

  // Map date→tokens
  const dayMap = new Map<string, { totalTokens: number; count: number }>();
  for (const d of data) {
    dayMap.set(d.date, { totalTokens: d.totalTokens, count: d.count });
  }

  // Calculate max for level scaling
  let maxTokens = 0;
  for (const d of data) {
    if (d.totalTokens > maxTokens) maxTokens = d.totalTokens;
  }

  const getLevel = (tokens: number): number => {
    if (tokens === 0) return 0;
    const ratio = tokens / maxTokens;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  // Generate cells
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

  // Month labels
  const monthPositions: Array<{ label: string; col: number }> = [];
  let lastMonth = -1;
  for (let i = 0; i < cells.length; i += 7) {
    const cellDate = new Date(cells[i].date);
    const month = cellDate.getMonth();
    if (month !== lastMonth) {
      monthPositions.push({ label: MONTH_LABELS[month], col: Math.floor(i / 7) });
      lastMonth = month;
    }
  }

  return (
    <div className="usage-heatmap-section">
      <div className="usage-heatmap-header">
        <span style={{ fontSize: 13, fontWeight: 600 }}>
          Token Usage
        </span>
        <div className="usage-color-picker">
          {HEATMAP_COLORS.map(c => (
            <button
              key={c.id}
              className={`usage-color-dot ${activeColorId === c.id ? 'active' : ''}`}
              style={{ background: c.color }}
              onClick={() => onColorChange(c.id)}
              title={c.label}
            />
          ))}
        </div>
      </div>

      <div className="usage-heatmap">
        <div className="usage-heatmap-months">
          {monthPositions.map((m, i) => (
            <span key={i} style={{ position: 'absolute', left: m.col * 16 }}>
              {m.label}
            </span>
          ))}
        </div>
        <div style={{ position: 'relative', height: 16, marginBottom: 4 }}>
          {monthPositions.map((m, i) => (
            <span key={i} style={{ position: 'absolute', left: 32 + m.col * 16, fontSize: 10, color: '#999' }}>
              {m.label}
            </span>
          ))}
        </div>
        <div className="usage-heatmap-body">
          <div className="usage-heatmap-labels">
            {DAY_LABELS.map((label, i) => <span key={i}>{label}</span>)}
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
          <span>Less</span>
          {[0, 1, 2, 3, 4].map(level => (
            <div
              key={level}
              className="usage-heatmap-legend-cell"
              style={{
                background: level === 0 ? '#ebedf0' : color,
                opacity: level === 0 ? 1 : level * 0.25 || 0.25,
              }}
            />
          ))}
          <span>More</span>
        </div>
      </div>
    </div>
  );
}

/* ── Breakdown ── */
function UsageBreakdown({ stats, view, onViewChange }: {
  stats: UsageStats; view: BreakdownView; onViewChange: (v: BreakdownView) => void;
}): React.ReactElement {
  const tabs: { id: BreakdownView; labelKey: string }[] = [
    { id: 'model', labelKey: 'usage-by-model' },
    { id: 'feature', labelKey: 'usage-by-feature' },
    { id: 'soul', labelKey: 'usage-by-soul' },
  ];

  const rows = view === 'model' ? stats.byModel
    : view === 'feature' ? stats.byFeature
    : stats.bySoul;

  if (!rows || rows.length === 0) return <></>;

  return (
    <div className="usage-breakdown">
      <div className="usage-breakdown-tabs">
        {tabs.map(t => (
          <button
            key={t.id}
            className={`usage-breakdown-tab ${view === t.id ? 'active' : ''}`}
            onClick={() => onViewChange(t.id)}
          >
            {getString(t.labelKey)}
          </button>
        ))}
      </div>

      <div className="usage-table-header">
        <span>{getString('usage-col-name')}</span>
        <span>{getString('usage-col-calls')}</span>
        <span>{getString('usage-col-input')}</span>
        <span>{getString('usage-col-output')}</span>
        <span>{getString('usage-col-cache')}</span>
        <span>{getString('usage-col-thinking')}</span>
        <span>{getString('usage-col-total')}</span>
        <span>{getString('usage-col-cost')}</span>
      </div>

      {rows.map((row: any, i: number) => (
        <div key={i} className="usage-table-row">
          <span>{view === 'feature' ? (FEATURE_LABELS[row.feature] || row.feature) : (row.modelId || row.soulId || '—')}</span>
          <span>{row.calls}</span>
          <span>{formatTokens(row.inputTokens ?? 0)}</span>
          <span>{formatTokens(row.outputTokens ?? 0)}</span>
          <span>{formatTokens(row.cacheReadTokens ?? 0)}</span>
          <span>{formatTokens(row.reasoningTokens ?? 0)}</span>
          <span>{formatTokens(row.tokens)}</span>
          <span className="cost-cell">
            {row.cost != null ? formatCost(row.cost, stats.costCurrency) : '—'}
          </span>
        </div>
      ))}
    </div>
  );
}
