import React, { useState, useMemo } from "react";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import { useUsageNames, SegmentedBar, formatReadingTime } from "./usageShared";
import type {
  ReadingTimeStats,
  ReadingHeatmapDay,
} from "../../../core/reading/ReadingTimeStore";

type ReadingBreakdownView = "item" | "collection";

type ReadingBreakdownRow =
  | { itemId: number; minutes: number; sessions: number }
  | { collectionId: number; minutes: number; sessions: number };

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

/**
 * ReadingTimeDashboard — 阅读区展示组件（统计合并页的第二节）。
 *
 * 2026-08-17 重构：数据获取/热图/RangeBar 全部上提到 UsageDashboard——
 * 阅读热图已并入页顶「活动日历」（双序列斜切格），range 由父级共享；
 * loading/error/空态由父级节级门槛处理。本组件只渲染卡片 + 分布。
 */
export function ReadingTimeDashboard({
  stats,
  heatmap,
}: {
  stats: ReadingTimeStats;
  heatmap: ReadingHeatmapDay[];
}): React.ReactElement {
  const [breakdownView, setBreakdownView] =
    useState<ReadingBreakdownView>("item");
  const { itemNames, collectionNames } = useUsageNames(stats);
  const streak = useMemo(() => computeStreak(heatmap), [heatmap]);

  return (
    <div className="usage-tab-panel">
      <ReadingStatsCards stats={stats} streak={streak} />

      <ReadingBreakdown
        stats={stats}
        view={breakdownView}
        onViewChange={setBreakdownView}
        itemNames={itemNames}
        collectionNames={collectionNames}
      />
    </div>
  );
}

/* ── Stats Cards ── */
const ReadingStatsCards = React.memo(function ReadingStatsCards({
  stats,
  streak,
}: {
  stats: ReadingTimeStats;
  streak: number;
}): React.ReactElement {
  return (
    <div className="usage-stats-grid">
      <div className="leadero-stat-card primary">
        <span className="stat-label">{getString("reading-total-time")}</span>
        <span className="stat-value">
          {formatReadingTime(stats.totalMinutes)}
        </span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString("common-today")}</span>
        <span className="stat-value">
          {formatReadingTime(stats.todayMinutes)}
        </span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">
          {getString("reading-total-sessions")}
        </span>
        <span className="stat-value">
          {stats.totalSessions.toLocaleString()}
        </span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString("reading-streak")}</span>
        <span className="stat-value">{streak}</span>
      </div>
    </div>
  );
});

/* ── Breakdown ── */
const ReadingBreakdown = React.memo(function ReadingBreakdown({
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
                  <span className="usage-bar-name">{label}</span>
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
