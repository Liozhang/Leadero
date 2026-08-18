import React, { useState, useMemo } from "react";
import { Clock, CalendarDays, Layers, Flame } from "lucide-react";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import { useUsageNames, SegmentedBar, formatReadingTime } from "./usageShared";
import type {
  ReadingTimeStats,
  ReadingHeatmapDay,
} from "../../../core/reading/ReadingTimeStore";

export type ReadingBreakdownView = "item" | "collection";

type ReadingBreakdownRow =
  | { itemId: number; minutes: number; sessions: number }
  | { collectionId: number; minutes: number; sessions: number };

export function computeStreak(heatmap: ReadingHeatmapDay[]): number {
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
    const m = String(current.getMonth() + 1).padStart(2, "0");
    const d = String(current.getDate()).padStart(2, "0");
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


/* ── Stats Cards ── */
export const ReadingStatsCards = React.memo(function ReadingStatsCards({
  stats,
  streak,
}: {
  stats: ReadingTimeStats;
  streak: number;
}): React.ReactElement {
  // 零状态劝学：0 显示 "—" + 引导文案，而非刺眼的 0（数值留灰，不做负面暗示）
  const noToday = (stats.todayMinutes ?? 0) === 0;
  const noStreak = streak === 0;
  return (
    <div className="usage-stats-grid">
      <div className="leadero-stat-card primary">
        <span className="stat-head">
          <Clock aria-hidden />
          <span className="stat-label">{getString("reading-total-time")}</span>
        </span>
        <span className="stat-value">
          {formatReadingTime(stats.totalMinutes)}
        </span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-head">
          <CalendarDays aria-hidden />
          <span className="stat-label">{getString("common-today")}</span>
        </span>
        <span className="stat-value">{noToday ? "\u2014" : formatReadingTime(stats.todayMinutes)}</span>
        {noToday && (
          <span className="stat-sub neutral">{getString("reading-no-reading-yet")}</span>
        )}
      </div>
      <div className="leadero-stat-card">
        <span className="stat-head">
          <Layers aria-hidden />
          <span className="stat-label">
            {getString("reading-total-sessions")}
          </span>
        </span>
        <span className="stat-value">
          {stats.totalSessions.toLocaleString()}
        </span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-head">
          <Flame aria-hidden />
          <span className="stat-label">{getString("reading-streak")}</span>
        </span>
        <span className="stat-value">{noStreak ? "\u2014" : streak}</span>
        {noStreak && (
          <span className="stat-sub neutral">{getString("reading-start-today")}</span>
        )}
      </div>
    </div>
  );
});

/* ── Breakdown ── */
export const ReadingBreakdown = React.memo(function ReadingBreakdown({
  stats,
  view,
  onViewChange,
  itemNames,
  collectionNames,
}: {
  stats: ReadingTimeStats;
  view: ReadingBreakdownView;
  onViewChange: (v: ReadingBreakdownView) => void;
  itemNames: Record<number, string>;
  collectionNames: Record<number, string>;
}): React.ReactElement {
  const tabs: { id: ReadingBreakdownView; labelKey: string }[] = [
    { id: "item", labelKey: "reading-by-item" },
    { id: "collection", labelKey: "reading-by-collection" },
  ];

  const rows: ReadingBreakdownRow[] =
    view === "item" ? stats.byItem : stats.byCollection;
  const hasRows = rows && rows.length > 0;

  const maxMinutes = useMemo(() => {
    if (!hasRows) return 0;
    return Math.max(...rows.map((r: ReadingBreakdownRow) => r.minutes || 0));
  }, [rows, hasRows]);

  return (
    <>
      <div className="usage-breakdown-toolbar">
        <SegmentedBar options={tabs} value={view} onChange={onViewChange} />
      </div>

      {hasRows ? (
        <div className="usage-bar-rows">
          {rows.map((row: ReadingBreakdownRow, i: number) => {
            // Narrow the union via 'in' — TS can't correlate `view` string with row variant.
            const label =
              "itemId" in row
                ? itemNames[row.itemId] || `#${row.itemId}`
                : collectionNames[row.collectionId] || `#${row.collectionId}`;
            const barWidthPct =
              maxMinutes > 0 ? ((row.minutes || 0) / maxMinutes) * 100 : 0;

            return (
              <div key={i} className="usage-bar-row">
                <div className="usage-bar-label-row">
                  <span className="usage-bar-name" title={label}>{label}</span>
                  <span className="usage-bar-meta">
                    {(row.sessions ?? 0).toLocaleString()}
                    {" \u00b7 "}
                    {formatReadingTime(row.minutes ?? 0)}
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
                    className="usage-bar-segment"
                    data-key="reading"
                    style={{ width: "100%" }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <EmptyState
          className="usage-empty-compact"
          desc={getString("reading-no-data")}
        />
      )}
    </>
  );
});
