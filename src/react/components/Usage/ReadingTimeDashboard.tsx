import React, { useState, useMemo } from "react";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";
import EmptyState from "@/components/ui/EmptyState";
import { Heatmap, HeatmapDatum } from "./Heatmap";
import {
  type UsageRange,
  useUsageHeatmapLabels,
  useUsageNames,
  useHeatmapColorPref,
  useUsageDashboardData,
  SegmentedBar,
  RangeBar,
} from "./usageShared";
import { AlertCircleIcon } from "../../utils/icons";
import type {
  ReadingTimeStats,
  ReadingHeatmapDay,
} from "../../../core/reading/ReadingTimeStore";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";

type ReadingBreakdownView = "item" | "collection";

type ReadingBreakdownRow =
  | { itemId: number; minutes: number; sessions: number }
  | { collectionId: number; minutes: number; sessions: number };

function formatReadingTime(minutes: number): string {
  if (!minutes || !Number.isFinite(minutes)) return "0m";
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

export function ReadingTimeDashboard({
  range: rangeProp,
}: {
  /** 受控模式（Hub 统计合并页）：共享外层时间窗，不渲染自己的 RangeBar。
   *  缺省 = 独立模式（自有 range 状态 + RangeBar），独立窗口场景不变。 */
  range?: UsageRange;
}): React.ReactElement {
  const [ownRange, setOwnRange] = useState<UsageRange>("30d");
  const range = rangeProp ?? ownRange;
  const [breakdownView, setBreakdownView] =
    useState<ReadingBreakdownView>("item");
  const { dayLabels, monthLabels } = useUsageHeatmapLabels();
  const { heatmapColor, changeColor, colorObj } = useHeatmapColorPref();
  const { stats, heatmap, loading, error, fetchData } =
    useUsageDashboardData<ReadingTimeStats, ReadingHeatmapDay>(
      { stats: "usage.getReadingStats", heatmap: "usage.getReadingHeatmap" },
      range,
    );
  const { itemNames, collectionNames } = useUsageNames(stats);
  const heatmapData = useMemo<HeatmapDatum[]>(
    () =>
      heatmap.map((d) => ({
        date: d.date,
        value: d.totalMinutes,
        count: d.sessions,
      })),
    [heatmap],
  );
  const streak = useMemo(() => computeStreak(heatmap), [heatmap]);

  return (
    <div
      className="usage-tab-panel"
      style={{ "--usage-heatmap-color": colorObj.color } as React.CSSProperties}
    >
      {loading ? (
        <EmptyState icon={<Spinner size={ICON.md} />} busy />
      ) : error ? (
        <EmptyState
          icon={<AlertCircleIcon size={ICON.xl} />}
          title={getString("reading-load-error")}
          desc={error}
        >
          <Button
            size="default"
            variant="outline"
            disabled={!!error && loading}
            loading={!!error && loading}
            loadingText={getString("common-loading")}
            onClick={() => fetchData()}
          >
            {getString("btn-retry")}
          </Button>
        </EmptyState>
      ) : stats != null ? (
        <>
          <div className="usage-content-header">
            <h2>{getString("usage-tab-reading")}</h2>
            <p>{getString("reading-desc")}</p>
          </div>

          <Heatmap
            data={heatmapData}
            formatValue={formatReadingTime}
            color={colorObj.color}
            onColorChange={changeColor}
            activeColorId={heatmapColor}
            dayLabels={dayLabels}
            monthLabels={monthLabels}
            labels={{
              titleKey: "reading-heatmap-title",
              unitLabelKey: "",
              countLabelKey: "reading-sessions-other",
            }}
          />

          {rangeProp == null && (
            <RangeBar value={ownRange} onChange={setOwnRange} />
          )}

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
        <EmptyState
          title={getString("reading-no-data")}
          desc={getString("reading-no-data-desc")}
        />
      )}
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
