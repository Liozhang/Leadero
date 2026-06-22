import React, { useState, useEffect, useCallback, useMemo, useRef } from 'react';
import { getString, friendlyErrorMessage } from '../../utils/locale';
import Button from '../ui/Button';
import { HEATMAP_COLORS } from './chartConstants';
import { Heatmap, HeatmapDatum } from './Heatmap';
import { usageRequest } from './usageRequest';
import type { ReadingTimeStats, ReadingHeatmapDay } from '../../../core/reading/ReadingTimeStore';

type ReadingRangeType = '7d' | '30d' | 'all';
type ReadingBreakdownView = 'item' | 'collection';

type ReadingBreakdownRow =
  | { itemId: number; minutes: number; sessions: number }
  | { collectionId: number; minutes: number; sessions: number };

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
  const heatmapData = useMemo<HeatmapDatum[]>(() => heatmap.map(d => ({ date: d.date, value: d.totalMinutes, count: d.sessions })), [heatmap]);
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
      let payload: { from?: number } | undefined = undefined;
      if (range === '7d') payload = { from: Date.now() - 7 * 86400000 };
      else if (range === '30d') payload = { from: Date.now() - 30 * 86400000 };

      const [s, h] = await Promise.all([
        usageRequest<ReadingTimeStats>('usage.getReadingStats', payload),
        usageRequest<ReadingHeatmapDay[]>('usage.getReadingHeatmap'),
      ]);
      if (thisId !== fetchIdRef.current) return;
      if (s) setStats(s);
      if (h) setHeatmap(h);
    } catch (e: unknown) {
      setError(friendlyErrorMessage(e instanceof Error ? e.message : String(e)));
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

          <Heatmap
            data={heatmapData}
            formatValue={formatReadingTime}
            color={colorObj.color}
            onColorChange={changeColor}
            activeColorId={heatmapColor}
            dayLabels={dayLabels}
            monthLabels={monthLabels}
            labels={{ titleKey: 'reading-heatmap-title', unitLabelKey: '', countLabelKey: 'reading-sessions-other' }}
          />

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

/* ── Breakdown ── */
const ReadingBreakdown = React.memo(function ReadingBreakdown({ stats, view, onViewChange, itemNames, collectionNames }: {
  stats: ReadingTimeStats; view: ReadingBreakdownView; onViewChange: (v: ReadingBreakdownView) => void;
  itemNames: Record<number, string>; collectionNames: Record<number, string>;
}): React.ReactElement {
  const tabs: { id: ReadingBreakdownView; labelKey: string }[] = [
    { id: 'item', labelKey: 'reading-by-item' },
    { id: 'collection', labelKey: 'reading-by-collection' },
  ];

  const rows: ReadingBreakdownRow[] = view === 'item' ? stats.byItem : stats.byCollection;
  const hasRows = rows && rows.length > 0;

  const maxMinutes = useMemo(() => {
    if (!hasRows) return 0;
    return Math.max(...rows.map((r: ReadingBreakdownRow) => r.minutes || 0));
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
          {rows.map((row: ReadingBreakdownRow, i: number) => {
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
                <div
                  className="usage-bar-track"
                  style={{ width: `${barWidthPct}%` }}
                  role="progressbar"
                  aria-valuenow={Math.round(barWidthPct)}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${label}: ${formatReadingTime(row.minutes ?? 0)}`}
                >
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
