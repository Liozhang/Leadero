import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getString } from '../../utils/locale';
import Button from '../ui/Button';
import { HEATMAP_COLORS, HEATMAP_CELL_PX } from './chartConstants';

type ReadingRangeType = '7d' | '30d' | 'all';
type ReadingBreakdownView = 'item' | 'collection';

async function usageRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload, 10000);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}

interface ReadingTimeStats {
  totalMinutes: number;
  todayMinutes: number;
  totalSessions: number;
  byItem: Array<{ itemId: number; minutes: number; sessions: number }>;
  byCollection: Array<{ collectionId: number; minutes: number; sessions: number }>;
}

interface ReadingHeatmapDay {
  date: string;
  totalMinutes: number;
  sessions: number;
}

const DAY_KEYS = ['', 'usage-day-mon', '', 'usage-day-wed', '', 'usage-day-fri', ''];
const MONTH_KEYS = ['usage-month-jan', 'usage-month-feb', 'usage-month-mar', 'usage-month-apr', 'usage-month-may', 'usage-month-jun', 'usage-month-jul', 'usage-month-aug', 'usage-month-sep', 'usage-month-oct', 'usage-month-nov', 'usage-month-dec'];

function formatReadingTime(minutes: number): string {
  if (!minutes || !Number.isFinite(minutes)) return '0m';
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${Math.round(minutes)}m`;
}

function computeStreak(heatmap: ReadingHeatmapDay[]): number {
  if (!heatmap || heatmap.length === 0) return 0;
  const dayMap = new Map<string, number>();
  for (const d of heatmap) {
    dayMap.set(d.date, d.totalMinutes);
  }
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  let streak = 0;
  const current = new Date(today);
  while (true) {
    const y = current.getFullYear();
    const m = String(current.getMonth() + 1).padStart(2, '0');
    const d = String(current.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;
    if ((dayMap.get(dateStr) || 0) > 0) {
      streak++;
      current.setDate(current.getDate() - 1);
    } else {
      break;
    }
  }
  return streak;
}

export function ReadingTimeDashboard(): React.ReactElement {
  const dayLabels = useMemo(() => DAY_KEYS.map(k => k ? getString(k) : ''), []);
  const monthLabels = useMemo(() => MONTH_KEYS.map(k => getString(k)), []);
  const [stats, setStats] = useState<ReadingTimeStats | null>(null);
  const [heatmap, setHeatmap] = useState<ReadingHeatmapDay[]>([]);
  const [range, setRange] = useState<ReadingRangeType>('30d');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [breakdownView, setBreakdownView] = useState<ReadingBreakdownView>('item');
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
        usageRequest<ReadingTimeStats>('usage.getReadingStats', payload),
        usageRequest<ReadingHeatmapDay[]>('usage.getReadingHeatmap'),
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
  const streak = useMemo(() => computeStreak(heatmap), [heatmap]);

  return (
    <div style={{ '--usage-heatmap-color': colorObj.color } as React.CSSProperties}>
      {loading ? (
        <div className="leadero-empty"><div className="leadero-spinner" /></div>
      ) : error ? (
        <div className="leadero-empty">
          <div className="leadero-empty-title">{getString('reading-load-error')}</div>
          <div className="leadero-empty-desc">{error}</div>
          <Button size="md" variant="outline" onClick={() => fetchData()}>{getString('reading-retry')}</Button>
        </div>
      ) : stats != null ? (
        <>
          <div className="usage-content-header">
            <h2>{getString('usage-tab-reading')}</h2>
          </div>

          <ReadingHeatmap data={heatmap} color={colorObj.color} onColorChange={changeColor} activeColorId={heatmapColor} dayLabels={dayLabels} monthLabels={monthLabels} />

          <div className="usage-global-range">
            {(['7d', '30d', 'all'] as ReadingRangeType[]).map(r => (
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

          <ReadingStatsCards stats={stats} streak={streak} />

          <ReadingBreakdown
            stats={stats}
            view={breakdownView}
            onViewChange={setBreakdownView}
            itemNames={itemNames}
            collectionNames={collectionNames}
          />
        </>
      ) : (
        <div className="leadero-empty">
          <div className="leadero-empty-title">{getString('reading-no-data')}</div>
          <div className="leadero-empty-desc">{getString('reading-no-data-desc')}</div>
        </div>
      )}
    </div>
  );
}

/* ── Stats Cards ── */
const ReadingStatsCards = React.memo(function ReadingStatsCards({ stats, streak }: {
  stats: ReadingTimeStats; streak: number;
}): React.ReactElement {
  return (
    <div className="reading-stats-grid">
      <div className="leadero-stat-card primary">
        <span className="stat-label">{getString('reading-total-time')}</span>
        <span className="stat-value">{formatReadingTime(stats.totalMinutes)}</span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString('reading-today-time')}</span>
        <span className="stat-value">{formatReadingTime(stats.todayMinutes)}</span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString('reading-total-sessions')}</span>
        <span className="stat-value">{stats.totalSessions.toLocaleString()}</span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString('reading-streak')}</span>
        <span className="stat-value">{streak}</span>
      </div>
    </div>
  );
});

/* ── Heatmap ── */
const ReadingHeatmap = React.memo(function ReadingHeatmap({ data, color, onColorChange, activeColorId, dayLabels, monthLabels }: {
  data: ReadingHeatmapDay[]; color: string; onColorChange: (id: string) => void; activeColorId: string; dayLabels: string[]; monthLabels: string[];
}): React.ReactElement {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const todayDow = today.getDay();
  const endDate = new Date(today);
  const startDate = new Date(endDate);
  startDate.setDate(startDate.getDate() - (52 * 7 + todayDow));

  const dayMap = new Map<string, { totalMinutes: number; sessions: number }>();
  for (const d of data) {
    dayMap.set(d.date, { totalMinutes: d.totalMinutes, sessions: d.sessions });
  }

  let maxMinutes = 0;
  for (const d of data) {
    if (d.totalMinutes > maxMinutes) maxMinutes = d.totalMinutes;
  }

  const getLevel = (minutes: number): number => {
    if (minutes === 0 || maxMinutes === 0) return 0;
    const ratio = minutes / maxMinutes;
    if (ratio <= 0.25) return 1;
    if (ratio <= 0.5) return 2;
    if (ratio <= 0.75) return 3;
    return 4;
  };

  const cells: Array<{ date: string; level: number; minutes: number; sessions: number }> = [];
  const current = new Date(startDate);
  while (current <= endDate) {
    const y = current.getFullYear();
    const m = String(current.getMonth() + 1).padStart(2, '0');
    const d = String(current.getDate()).padStart(2, '0');
    const dateStr = `${y}-${m}-${d}`;
    const entry = dayMap.get(dateStr);
    cells.push({
      date: dateStr,
      level: entry ? getLevel(entry.totalMinutes) : 0,
      minutes: entry?.totalMinutes || 0,
      sessions: entry?.sessions || 0,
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

  const totalMinutesSum = cells.reduce((s, c) => s + c.minutes, 0);
  const activeDays = cells.filter(c => c.minutes > 0).length;
  const heatmapAriaLabel = `${getString('reading-heatmap-title')}: ${formatReadingTime(totalMinutesSum)}, ${activeDays} ${getString('reading-sessions')}`;

  return (
    <div className="usage-heatmap-section">
      <div className="usage-heatmap-header">
        <span>{getString('reading-heatmap-title')}</span>
        <div className="usage-color-picker" role="radiogroup" aria-label={getString('reading-heatmap-title')}>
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
                title={`${cell.date}: ${formatReadingTime(cell.minutes)}${cell.sessions > 0 ? ` (${cell.sessions} ${getString('reading-sessions')})` : ''}`}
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

/* ── Breakdown ── */
const ReadingBreakdown = React.memo(function ReadingBreakdown({ stats, view, onViewChange, itemNames, collectionNames }: {
  stats: ReadingTimeStats; view: ReadingBreakdownView; onViewChange: (v: ReadingBreakdownView) => void;
  itemNames: Record<number, string>; collectionNames: Record<number, string>;
}): React.ReactElement {
  const tabs: { id: ReadingBreakdownView; labelKey: string }[] = [
    { id: 'item', labelKey: 'reading-by-item' },
    { id: 'collection', labelKey: 'reading-by-collection' },
  ];

  const rows = view === 'item' ? stats.byItem : stats.byCollection;
  const hasRows = rows && rows.length > 0;

  const maxMinutes = useMemo(() => {
    if (!hasRows) return 0;
    return Math.max(...rows.map((r: any) => r.minutes || 0));
  }, [rows, hasRows]);

  return (
    <div className="usage-breakdown">
      <div className="usage-breakdown-toolbar">
        <div className="usage-options-bar">
          {tabs.map(t => (
            <Button
              key={t.id}
              size="md"
              variant="outline"
              className={view === t.id ? 'active' : ''}
              onClick={() => onViewChange(t.id)}
            >
              {getString(t.labelKey)}
            </Button>
          ))}
        </div>
      </div>

      {hasRows ? (
        <div className="usage-bar-rows">
          {rows.map((row: any, i: number) => {
            const label = view === 'item'
              ? (itemNames[row.itemId] || `#${row.itemId}`)
              : (collectionNames[row.collectionId] || `#${row.collectionId}`);
            const barWidthPct = maxMinutes > 0 ? ((row.minutes || 0) / maxMinutes) * 100 : 0;

            return (
              <div key={i} className="usage-bar-row">
                <div className="usage-bar-label-row">
                  <span className="usage-bar-name">{label}</span>
                  <span className="usage-bar-meta">
                    {(row.sessions ?? 0).toLocaleString()}
                    {' \u00b7 '}{formatReadingTime(row.minutes ?? 0)}
                  </span>
                </div>
                <div className="usage-bar-track" style={{ width: `${barWidthPct}%` }}>
                  <div
                    className="reading-bar-segment reading-bar-segment-full"
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="leadero-empty usage-empty-compact">
          <div className="leadero-empty-desc">{getString('reading-no-data')}</div>
        </div>
      )}
    </div>
  );
});
