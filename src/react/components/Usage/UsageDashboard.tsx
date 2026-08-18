import React, { useState, useEffect, useMemo, useRef } from "react";
import { LogIn, LogOut, Zap, Server } from "lucide-react";
import { getString } from "../../utils/locale";
import {
  ReadingStatsCards,
  ReadingBreakdown,
  computeStreak,
  type ReadingBreakdownView,
} from "./ReadingTimeDashboard";
import { ProfileDashboard } from "./ProfileDashboard";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import EmptyState from "@/components/ui/EmptyState";
import { SUMMARY_PALETTE, HeatmapView, getPairedColor } from "./chartConstants";
import { Heatmap, HeatmapDatum } from "./Heatmap";
import {
  type UsageRange,
  useUsageHeatmapLabels,
  useUsageNames,
  useUsageItemMeta,
  useHeatmapColorPref,
  useUsageStats,
  useUsageHeatmap,
  SegmentedBar,
  RangeBar,
  formatReadingTime,
} from "./usageShared";
import type {
  ReadingTimeStats,
  ReadingHeatmapDay,
} from "../../../core/reading/ReadingTimeStore";
import {
  BarChartIconSvg,
  GlobeIconSvg,
  AlertCircleIcon,
} from "../../utils/icons";
import type { HeatmapDay } from "../../../core/ai/TokenUsageStore";
import { Spinner } from "@/components/ui/Spinner";
import { ICON } from "../../utils/iconSizes";

type DashboardTab = "stats" | "profile";
type BreakdownView = "model" | "feature" | "soul" | "item" | "collection";

interface ModelEntry {
  modelId: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
interface FeatureEntry {
  feature: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
interface SoulEntry {
  soulId: string;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
interface ItemEntry {
  itemId: number;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}
interface CollectionEntry {
  collectionId: number;
  calls: number;
  tokens: number;
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  reasoningTokens: number;
}

/** Union of all breakdown-row shapes (share tokens/calls/inputTokens/outputTokens). */
type BreakdownRow =
  | ModelEntry
  | FeatureEntry
  | SoulEntry
  | ItemEntry
  | CollectionEntry;
interface UsageStats {
  totalTokens: number;
  totalCalls: number;
  todayTokens: number;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalReasoningTokens: number;
  byModel: ModelEntry[];
  byFeature: FeatureEntry[];
  bySoul: SoulEntry[];
  byItem: ItemEntry[];
  byCollection: CollectionEntry[];
  monthOverMonth?: {
    current: number;
    previous: number;
    changePercent: number;
    direction: "up" | "down" | "flat";
  };
}

const FEATURE_KEYS: Record<string, string> = {
  chat: "usage-feature-chat",
  agent: "usage-feature-agent",
  brain: "usage-feature-brain",
  embedding: "usage-feature-embedding",
  metadata: "usage-feature-metadata",
  summary: "usage-feature-summary",
  profile: "usage-feature-profile",
  research: "usage-feature-research",
  vision: "usage-feature-vision",
  translation: "usage-feature-translation",
  subagent: "usage-feature-subagent",
  unknown: "usage-feature-unknown",
};

function formatTokens(n: number): string {
  if (!n || !Number.isFinite(n)) return "0";
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "K";
  return String(n);
}

function resolveRowLabel(
  row: any,
  view: BreakdownView,
  itemNames: Record<number, string>,
  collectionNames: Record<number, string>,
): string {
  if (view === "feature")
    return getString(FEATURE_KEYS[row.feature] || row.feature);
  if (view === "item") return itemNames[row.itemId] || `#${row.itemId}`;
  if (view === "collection")
    return collectionNames[row.collectionId] || `#${row.collectionId}`;
  return row.modelId || row.soulId || "\u2014";
}

interface BarSegment {
  key: string;
  value: number;
  pct: number;
}

function getSegments(row: any, isCostView: boolean): BarSegment[] {
  const input = row.inputTokens ?? 0;
  const output = row.outputTokens ?? 0;
  const cache = isCostView ? (row.cacheReadTokens ?? 0) : 0;
  const total = input + output + cache;
  if (total === 0) return [];
  const segs: BarSegment[] = [
    { key: "input", value: input, pct: (input / total) * 100 },
    { key: "output", value: output, pct: (output / total) * 100 },
  ];
  if (isCostView) {
    segs.push({ key: "cache", value: cache, pct: (cache / total) * 100 });
  }
  return segs.filter((s) => s.value > 0);
}

export function UsageDashboard({
  initialTab,
  isActive = true,
}: {
  initialTab?: string;
  isActive?: boolean;
}): React.ReactElement {
  const [dashboardTab, setDashboardTab] = useState<DashboardTab>(() => {
    if (initialTab === "profile") return "profile";
    // "reading" 已并入 stats 合并页（2026-08-16），深链兼容归并
    return "stats";
  });
  const [range, setRange] = useState<UsageRange>("30d");
  const [breakdownView, setBreakdownView] = useState<BreakdownView>("model");
  const [heatmapView, setHeatmapView] = useState<HeatmapView>("year");
  const { dayLabels, monthLabels } = useUsageHeatmapLabels();
  const { heatmapColor, changeColor, colorObj } = useHeatmapColorPref();
  const token = useUsageStats<UsageStats>({ stats: "usage.getStats" }, range);
  const tokenHeatmap = useUsageHeatmap<HeatmapDay>({ heatmap: "usage.getHeatmap" });
  const reading = useUsageStats<ReadingTimeStats>({ stats: "usage.getReadingStats" }, range);
  const readingHeatmap = useUsageHeatmap<ReadingHeatmapDay>({ heatmap: "usage.getReadingHeatmap" });

  // Keep-alive refs：latest fetchData 缓存在 ref 中，isActive effect 仅依赖 [isActive]，
  // 避免 range 变更时 heatmap hook 被连带重取。
  const tokenFetchRef = useRef(token.fetchData);
  const tokenHeatmapFetchRef = useRef(tokenHeatmap.fetchData);
  const readingFetchRef = useRef(reading.fetchData);
  const readingHeatmapFetchRef = useRef(readingHeatmap.fetchData);

  useEffect(() => {
    tokenFetchRef.current = token.fetchData;
    tokenHeatmapFetchRef.current = tokenHeatmap.fetchData;
    readingFetchRef.current = reading.fetchData;
    readingHeatmapFetchRef.current = readingHeatmap.fetchData;
  }, [token.fetchData, tokenHeatmap.fetchData, reading.fetchData, readingHeatmap.fetchData]);

  const { itemNames, collectionNames } = useUsageNames(token.stats);
  // 阅读分布视图 + 阅读卡片依赖（streak / 条目名）——数据已在 reading hook
  const [readingView, setReadingView] = useState<ReadingBreakdownView>("item");
  const {
    itemNames: readingItemNames,
    collectionNames: readingCollectionNames,
  } = useUsageNames(reading.stats);
  // paper list 行元数据（期刊/一作/年份）——与名称解析同源同生命周期
  const readingItemMetas = useUsageItemMeta(reading.stats);
  const readingStreak = useMemo(
    () => computeStreak(readingHeatmap.heatmap),
    [readingHeatmap.heatmap],
  );
  const heatmapData = useMemo<HeatmapDatum[]>(
    () => {
      const readingMap = new Map(
        readingHeatmap.heatmap.map((d) => [d.date, d.totalMinutes]),
      );
      return tokenHeatmap.heatmap.map((d) => ({
        date: d.date,
        value: d.totalTokens,
        count: d.count,
        value2: readingMap.get(d.date) ?? 0,
      }));
    },
    [tokenHeatmap.heatmap, readingHeatmap.heatmap],
  );

  // Hub keep-alive：切回统计功能区时刷新（tokens + reading 双路 + profile）。
  // mountedRef 跳过首次 effect（mount 时上面的 effect 已 fetch），避免双重请求。
  const mountedRef = useRef(false);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isActive) {
      tokenFetchRef.current();
      tokenHeatmapFetchRef.current();
      readingFetchRef.current();
      readingHeatmapFetchRef.current();
    }
  }, [isActive]);

  // ── Derived data for breakdown section (hooks must be at top level) ──
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const currentRows = token.stats
    ? ((breakdownView === "model"
        ? token.stats.byModel
        : breakdownView === "feature"
          ? token.stats.byFeature
          : breakdownView === "soul"
            ? token.stats.bySoul
            : breakdownView === "item"
              ? (token.stats.byItem ?? [])
              : (token.stats.byCollection ?? [])) as BreakdownRow[] | undefined)
    : undefined;

  const isCostView =
    breakdownView === "model" ||
    breakdownView === "feature" ||
    breakdownView === "soul" ||
    breakdownView === "item" ||
    breakdownView === "collection";

  const summaryData = useMemo(() => {
    if (!currentRows || currentRows.length === 0) return [];
    const totalTokens = currentRows.reduce(
      (sum: number, r) => sum + (r.tokens || 0),
      0,
    );
    if (totalTokens === 0) return [];
    return currentRows
      .map((row) => ({
        label: resolveRowLabel(row, breakdownView, itemNames, collectionNames),
        tokens: row.tokens || 0,
        pct: ((row.tokens || 0) / totalTokens) * 100,
      }))
      .filter((d) => d.tokens > 0);
  }, [currentRows, breakdownView, itemNames, collectionNames]);

  const maxRowTokens = useMemo(() => {
    if (!currentRows) return 0;
    return Math.max(...currentRows.map((r) => r.tokens || 0));
  }, [currentRows]);

  return (
    <div
      className="usage-dashboard"
      style={{ "--usage-heatmap-color": colorObj.color } as React.CSSProperties}
    >
      {/* 顶层 tab：统计（token + 阅读合并页，hub-redesign 基线形态）| 用户模型 */}
      <TabBar
        variant="pill"
        activeId={dashboardTab}
        onChange={(id) => setDashboardTab(id as "stats" | "profile")}
        tabs={[
          {
            id: "stats",
            label: getString("usage-tab-stats"),
            icon: BarChartIconSvg,
          },
          {
            id: "profile",
            label: getString("usage-tab-profile"),
            icon: GlobeIconSvg,
          },
        ]}
        className="usage-dashboard-tabs"
        ariaLabel={getString("usage-title")}
      />

      {dashboardTab === "profile" ? (
        <ProfileDashboard isActive={isActive} />
      ) : (
        <>
          {/* 活动日历（合并双热图）：固定 53 周窗口，与 range 筛选器无关——
              后端 getHeatmap 两路都不接收 payload，windowNote 显式声明这一点。
              双序列斜切：左上三角 = token（可换色，选色器保留），
              右下三角 = 阅读时长（固定 accent-blue，位置+色相双重编码）。 */}
          {tokenHeatmap.loading || readingHeatmap.loading ? (
            <div className="usage-loading">
              <Spinner size={16} />
              <span>{getString("common-loading")}</span>
            </div>
          ) : (
            <>
              <Heatmap
                data={heatmapData}
                formatValue={(v) => v.toLocaleString()}
                color={colorObj.color}
                onColorChange={changeColor}
                activeColorId={heatmapColor}
                dayLabels={dayLabels}
                monthLabels={monthLabels}
                labels={{
                  titleKey: "usage-activity-calendar-title",
                  unitLabelKey: "usage-tokens-label",
                  countLabelKey: "usage-calls-label",
                }}
                color2={getPairedColor(heatmapColor)}
                formatValue2={formatReadingTime}
                seriesNames={[
                  getString("usage-section-tokens"),
                  getString("usage-section-reading"),
                ]}
                windowNote={
                  heatmapView === "year"
                    ? getString("usage-activity-calendar-note")
                    : getString("usage-heatmap-month-note")
                }
                view={heatmapView}
              />
              <SegmentedBar
                options={[
                  { id: "year", labelKey: "usage-heatmap-year" },
                  { id: "month", labelKey: "usage-heatmap-month" },
                ]}
                value={heatmapView}
                onChange={(v) => setHeatmapView(v as HeatmapView)}
                ariaLabel={getString("usage-activity-calendar-title")}
              />
            </>
          )}

          {/* 共享时间窗（合并页核心收益）：一组 range 同时驱动 token 与
              阅读两个区块——原三 tab 各持独立 range，切换页时时间窗静默漂移。
              注意：只管下方聚合数字（卡片/环形图/分布），日历在上方固定窗口 */}
          <RangeBar value={range} onChange={setRange} />

          {/* 双列卡片区（hub-redesign duo 节奏）：左 模型用量 / 右 阅读活跃。
              各列自带三态门槛（节级自理，一列失败/无数据不吞另一列） */}
          <div className="usage-cards-duo">
            <section className="usage-cards-col">
              <h3 className="usage-section-title">
                {getString("usage-section-tokens")}
              </h3>
              {token.loading ? (
                <div className="usage-loading">
                  <Spinner size={16} />
                  <span>{getString("common-loading")}</span>
                </div>
              ) : token.error ? (
                <EmptyState
                  icon={<AlertCircleIcon size={ICON.xl} />}
                  title={getString("usage-load-error")}
                  desc={token.error}
                >
                  <Button
                    size="default"
                    variant="outline"
                    disabled={token.loading}
                    loading={token.loading}
                    loadingText={getString("common-loading")}
                    onClick={() => token.fetchData()}
                  >
                    {getString("btn-retry")}
                  </Button>
                </EmptyState>
              ) : token.stats != null ? (
                <UsageStatsCards stats={token.stats} />
              ) : (
                <EmptyState
                  className="usage-empty-compact"
                  title={getString("usage-no-data")}
                  desc={getString("usage-no-data-desc")}
                />
              )}
            </section>
            <section className="usage-cards-col">
              <h3 className="usage-section-title">
                {getString("usage-section-reading")}
              </h3>
              {reading.loading ? (
                <div className="usage-loading">
                  <Spinner size={16} />
                  <span>{getString("common-loading")}</span>
                </div>
              ) : reading.error ? (
                <EmptyState
                  icon={<AlertCircleIcon size={ICON.xl} />}
                  title={getString("reading-load-error")}
                  desc={reading.error}
                >
                  <Button
                    size="default"
                    variant="outline"
                    disabled={reading.loading}
                    loading={reading.loading}
                    loadingText={getString("common-loading")}
                    onClick={() => reading.fetchData()}
                  >
                    {getString("btn-retry")}
                  </Button>
                </EmptyState>
              ) : reading.stats != null ? (
                <ReadingStatsCards
                  stats={reading.stats}
                  streak={readingStreak}
                />
              ) : (
                <EmptyState
                  className="usage-empty-compact"
                  title={getString("reading-no-data")}
                  desc={getString("reading-no-data-desc")}
                />
              )}
            </section>
          </div>

          {/* ── 分布区（全宽）：数据就绪才渲染；分段器即节头 ── */}
          {token.stats != null && (
            <>
              {/* Breakdown toolbar */}
              <div className="usage-breakdown-toolbar">
                <SegmentedBar
                  options={[
                    {
                      id: "model" as BreakdownView,
                      labelKey: "usage-by-model",
                    },
                    {
                      id: "feature" as BreakdownView,
                      labelKey: "usage-by-feature",
                    },
                    { id: "soul" as BreakdownView, labelKey: "usage-by-soul" },
                    { id: "item" as BreakdownView, labelKey: "usage-by-item" },
                    {
                      id: "collection" as BreakdownView,
                      labelKey: "usage-by-collection",
                    },
                  ]}
                  value={breakdownView}
                  onChange={setBreakdownView}
                />
              </div>

              {!currentRows || currentRows.length === 0 ? (
                <EmptyState
                  className="usage-empty-compact"
                  desc={getString("usage-empty-tab")}
                />
              ) : (
                <>
                  {/* Summary proportion bar */}
                  <div className="usage-summary-bar">
                    {summaryData.map((d, i) => (
                      <div
                        key={i}
                        className="usage-summary-segment"
                        style={{
                          flex: Math.max(d.pct, 0.5),
                          background:
                            SUMMARY_PALETTE[i % SUMMARY_PALETTE.length],
                        }}
                        title={`${d.label}: ${d.pct.toFixed(1)}% (${getString("usage-tokens-label", { count: d.tokens })})`}
                      />
                    ))}
                  </div>

                  {/* Individual rows — model 维度用表格(多维数值),其他 view 用条形图 */}
                  {breakdownView === "model" ? (
                    <div className="usage-model-table">
                      <div className="usage-model-thead">
                        <span>{getString("usage-by-model")}</span>
                        <span>{getString("usage-col-calls")}</span>
                        <span className="usage-num">
                          {getString("usage-col-input")}
                        </span>
                        <span className="usage-num">
                          {getString("usage-col-output")}
                        </span>
                        <span className="usage-num">
                          {getString("usage-col-total")}
                        </span>
                      </div>
                      {currentRows.map((row: any, i: number) => {
                        const m = row as ModelEntry;
                        const dotColor = [
                          "var(--accent-blue)",
                          "var(--accent-green)",
                          "var(--accent-yellow-text)",
                          "var(--accent-purple)",
                          "var(--accent-red)",
                        ][i % 5];
                        return (
                          <div key={i} className="usage-model-trow">
                            <span className="usage-model-name" title={m.modelId}>
                              <span
                                className="usage-model-dot"
                                style={{ background: dotColor }}
                              />
                              {m.modelId}
                            </span>
                            <span className="usage-num">
                              {(m.calls ?? 0).toLocaleString()}
                            </span>
                            <span className="usage-num">
                              {formatTokens(m.inputTokens)}
                            </span>
                            <span className="usage-num">
                              {formatTokens(m.outputTokens)}
                            </span>
                            <span className="usage-num usage-num-strong">
                              {formatTokens(m.tokens)}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="usage-bar-rows">
                      {currentRows.map((row: any, i: number) => {
                        const label = resolveRowLabel(
                          row,
                          breakdownView,
                          itemNames,
                          collectionNames,
                        );
                        const segments = getSegments(row, isCostView);
                        const barWidthPct =
                          maxRowTokens > 0
                            ? ((row.tokens || 0) / maxRowTokens) * 100
                            : 0;
                        return (
                          <div key={i} className="usage-bar-row">
                            <div className="usage-bar-label-row">
                              <span className="usage-bar-name" title={label}>{label}</span>
                              <span
                                className="usage-bar-meta"
                                title={`${(row.calls ?? 0).toLocaleString()} · ${formatTokens(row.tokens)}`}
                              >
                                {(row.calls ?? 0).toLocaleString()}
                                {" · "}
                                {formatTokens(row.tokens)}
                              </span>
                            </div>
                            <div
                              className="usage-bar-track"
                              style={{ width: `${barWidthPct}%` }}
                              role="progressbar"
                              aria-valuenow={Math.round(barWidthPct)}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={`${label}: ${getString("usage-tokens-label", { count: row.tokens || 0 })}`}
                            >
                              {segments.map((seg, si) => (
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
                  )}

                  {/* Legend */}
                  <div className="usage-bar-legend">
                    <span className="usage-bar-legend-item">
                      <span className="usage-bar-legend-swatch input" />
                      {getString("usage-col-input")}
                    </span>
                    <span className="usage-bar-legend-item">
                      <span className="usage-bar-legend-swatch output" />
                      {getString("usage-col-output")}
                    </span>
                    {isCostView && (
                      <>
                        <span className="usage-bar-legend-item">
                          <span className="usage-bar-legend-swatch cache" />
                          {getString("usage-col-cache")}
                        </span>
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          )}

          {/* 阅读分布（全宽）：与 token 分布区间隔 = 容器 gap-6 + margin-2 = 32
              （§18 分节节奏）；数据就绪才渲染 */}
          {reading.stats != null && (
            <div className="usage-section-gap">
              <ReadingBreakdown
                stats={reading.stats}
                view={readingView}
                onViewChange={setReadingView}
                itemNames={readingItemNames}
                collectionNames={readingCollectionNames}
                itemMetas={readingItemMetas}
              />
            </div>
          )}
        </>
      )}
    </div>
  );
}

/* ── Stats Cards ── */
const UsageStatsCards = React.memo(function UsageStatsCards({
  stats,
}: {
  stats: UsageStats;
}): React.ReactElement {
  // 缓存命中率 = cacheRead / (input + cacheRead)（读入总量里命中缓存的比例）
  const denom = stats.totalInputTokens + stats.totalCacheReadTokens;
  const hitRatePct = denom > 0 ? Math.round((stats.totalCacheReadTokens / denom) * 100) : null;
  const mom = stats.monthOverMonth;
  const trendArrow = mom ? (mom.direction === "up" ? "\u2191" : mom.direction === "down" ? "\u2193" : "") : "";
  return (
    <div className="usage-stats-grid">
      <div className="leadero-stat-card primary">
        <span className="stat-head">
          <LogIn aria-hidden />
          <span className="stat-label">{getString("usage-input-tokens")}</span>
        </span>
        <span className="stat-value">
          {formatTokens(stats.totalInputTokens)}
        </span>
        {mom && (
          <span className="stat-sub neutral">
            {trendArrow} {Math.abs(mom.changePercent).toFixed(0)}%{" "}
            {getString("usage-trend-vs-last-month")}
          </span>
        )}
      </div>
      <div className="leadero-stat-card">
        <span className="stat-head">
          <LogOut aria-hidden />
          <span className="stat-label">{getString("usage-output-tokens")}</span>
        </span>
        <span className="stat-value">
          {formatTokens(stats.totalOutputTokens)}
        </span>
      </div>
      <div className="leadero-stat-card">
        <span className="stat-head">
          <Zap aria-hidden />
          <span className="stat-label">{getString("usage-cache-hit")}</span>
        </span>
        <span className="stat-value">
          {formatTokens(stats.totalCacheReadTokens)}
        </span>
        {hitRatePct != null && (
          <span className="stat-sub neutral">
            {getString("usage-cache-hit-rate", { rate: hitRatePct })}
          </span>
        )}
      </div>
      <div className="leadero-stat-card">
        <span className="stat-head">
          <Server aria-hidden />
          <span className="stat-label">{getString("usage-total-calls")}</span>
        </span>
        <span className="stat-value">
          {(stats.totalCalls ?? 0).toLocaleString()}
        </span>
      </div>
    </div>
  );
});
