import React, { useState, useEffect, useMemo, useRef } from "react";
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
import { HeatmapView, getPairedColor } from "./chartConstants";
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
import { type DashboardTab, type UsageStats } from "./usageDashboardTypes";
import { UsageStatsCards } from "./UsageStatsCards";
import { UsageBreakdownSection } from "./UsageBreakdownSection";

/**
 * UsageDashboard — 统计页（统计 | 用户模型 双 tab）。
 *
 * 统计 tab：活动日历（双热图合并）+ 共享 range + 双列卡片（token/阅读）
 * + token 分布（UsageBreakdownSection）+ 阅读分布。
 * 类型/纯工具在 usageDashboardTypes；统计卡与分布区各自独立组件。
 */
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
  const [heatmapView, setHeatmapView] = useState<HeatmapView>("year");
  const { dayLabels, monthLabels } = useUsageHeatmapLabels();
  const { heatmapColor, changeColor, colorObj } = useHeatmapColorPref();
  const token = useUsageStats<UsageStats>({ stats: "usage.getStats" }, range);
  const tokenHeatmap = useUsageHeatmap<HeatmapDay>({
    heatmap: "usage.getHeatmap",
  });
  const reading = useUsageStats<ReadingTimeStats>(
    { stats: "usage.getReadingStats" },
    range,
  );
  const readingHeatmap = useUsageHeatmap<ReadingHeatmapDay>({
    heatmap: "usage.getReadingHeatmap",
  });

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
  }, [
    token.fetchData,
    tokenHeatmap.fetchData,
    reading.fetchData,
    readingHeatmap.fetchData,
  ]);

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
  const heatmapData = useMemo<HeatmapDatum[]>(() => {
    const readingMap = new Map(
      readingHeatmap.heatmap.map((d) => [d.date, d.totalMinutes]),
    );
    return tokenHeatmap.heatmap.map((d) => ({
      date: d.date,
      value: d.totalTokens,
      count: d.count,
      value2: readingMap.get(d.date) ?? 0,
    }));
  }, [tokenHeatmap.heatmap, readingHeatmap.heatmap]);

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

  return (
    <div
      className="usage-dashboard"
      style={{ "--usage-heatmap-color": colorObj.color } as React.CSSProperties}
    >
      {/* 顶层 tab：统计（token + 阅读合并页，hub-redesign 基线形态）| 用户模型 */}
      <TabBar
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

          {/* ── token 分布区（全宽）：数据就绪才渲染；分段器即节头 ── */}
          {token.stats != null && (
            <UsageBreakdownSection
              stats={token.stats}
              itemNames={itemNames}
              collectionNames={collectionNames}
            />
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
