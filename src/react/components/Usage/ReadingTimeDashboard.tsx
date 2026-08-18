import React, { useState, useMemo } from "react";
import { Clock, CalendarDays, Layers, Flame } from "lucide-react";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import Button from "@/components/ui/button";
import {
  useUsageNames,
  type UsageItemMeta,
  SegmentedBar,
  formatReadingTime,
} from "./usageShared";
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

/* ── Paper List（item 视图）──
   行解剖：迷你条（分钟/最长，归一化同条形图）→ 标题 → 期刊·一作·年份 →
   右侧 次数·时长。mockup 的 60% 进度/Done 徽章无数据源，不做。 */
const PAPER_PREVIEW_COUNT = 5;

const PaperList = React.memo(function PaperList({
  rows,
  itemNames,
  metas,
}: {
  rows: { itemId: number; minutes: number; sessions: number }[];
  itemNames: Record<number, string>;
  metas: Record<number, UsageItemMeta>;
}): React.ReactElement {
  const [expanded, setExpanded] = useState(false);
  const maxMinutes = useMemo(
    () => Math.max(...rows.map((r) => r.minutes || 0), 1),
    [rows],
  );
  // byItem 已按总分钟降序（后端 ORDER BY total DESC）——截断即 Top-N
  const visible = expanded ? rows : rows.slice(0, PAPER_PREVIEW_COUNT);
  const hiddenCount = rows.length - PAPER_PREVIEW_COUNT;

  return (
    <>
      <div className="usage-paper-list">
        {visible.map((row) => {
          const meta = metas[row.itemId];
          const title = meta?.title || itemNames[row.itemId] || `#${row.itemId}`;
          const metaLine = meta
            ? [meta.publicationTitle, meta.firstCreator, meta.year]
                .filter(Boolean)
                .join(" \u00b7 ")
            : "";
          const pct = Math.round(((row.minutes || 0) / maxMinutes) * 100);
          return (
            <div key={row.itemId} className="usage-paper-row">
              <div
                className="usage-paper-bar"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label={`${title}: ${formatReadingTime(row.minutes ?? 0)}`}
              >
                <div
                  className="usage-paper-bar-fill"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <div className="usage-paper-main">
                <div className="usage-paper-title" title={title}>
                  {title}
                </div>
                {metaLine && (
                  <div className="usage-paper-meta" title={metaLine}>
                    {metaLine}
                  </div>
                )}
              </div>
              <div className="usage-paper-side">
                {(row.sessions ?? 0).toLocaleString()}
                {" \u00b7 "}
                {formatReadingTime(row.minutes ?? 0)}
              </div>
            </div>
          );
        })}
      </div>
      {hiddenCount > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="usage-paper-expand"
          onClick={() => setExpanded((v) => !v)}
        >
          {expanded
            ? getString("usage-show-less")
            : getString("usage-show-all", { count: rows.length })}
        </Button>
      )}
    </>
  );
});

/* ── Breakdown ── */
export const ReadingBreakdown = React.memo(function ReadingBreakdown({
  stats,
  view,
  onViewChange,
  itemNames,
  collectionNames,
  itemMetas,
}: {
  stats: ReadingTimeStats;
  view: ReadingBreakdownView;
  onViewChange: (v: ReadingBreakdownView) => void;
  itemNames: Record<number, string>;
  collectionNames: Record<number, string>;
  itemMetas: Record<number, UsageItemMeta>;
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

      {!hasRows ? (
        <EmptyState
          className="usage-empty-compact"
          desc={getString("reading-no-data")}
        />
      ) : view === "item" ? (
        // item 视图 = paper list 富列表行（标题/期刊/一作/年份）
        <PaperList
          rows={stats.byItem}
          itemNames={itemNames}
          metas={itemMetas}
        />
      ) : (
        // collection 视图保持条形行（集合无论文元数据）
        <div className="usage-bar-rows">
          {rows.map((row: ReadingBreakdownRow, i: number) => {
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
      )}
    </>
  );
});
