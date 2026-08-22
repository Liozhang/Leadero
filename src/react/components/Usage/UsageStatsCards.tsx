/**
 * UsageStatsCards — token 用量统计卡组（输入/输出/缓存命中/总调用）。
 *
 * 从 UsageDashboard.tsx 拆出（2026-08-22 组件复杂度整理批），逐字保留。
 *
 * @module react/components/Usage/UsageStatsCards
 */

import React from "react";
import { getString } from "../../utils/locale";
import StatCard from "@/components/ui/stat-card";
import { type UsageStats, formatTokens } from "./usageDashboardTypes";

export const UsageStatsCards = React.memo(function UsageStatsCards({
  stats,
}: {
  stats: UsageStats;
}): React.ReactElement {
  // 缓存命中率 = cacheRead / (input + cacheRead)（读入总量里命中缓存的比例）
  const denom = stats.totalInputTokens + stats.totalCacheReadTokens;
  const hitRatePct =
    denom > 0 ? Math.round((stats.totalCacheReadTokens / denom) * 100) : null;
  const mom = stats.monthOverMonth;
  return (
    <div className="usage-stats-grid">
      <StatCard
        primary
        label={getString("usage-input-tokens")}
        value={formatTokens(stats.totalInputTokens)}
        sub={
          mom && (
            <>
              {mom.direction === "up"
                ? "\u2191"
                : mom.direction === "down"
                  ? "\u2193"
                  : ""}{" "}
              {Math.abs(mom.changePercent).toFixed(0)}%{" "}
              {getString("usage-trend-vs-last-month")}
            </>
          )
        }
        subTone="neutral"
      />
      <StatCard
        label={getString("usage-output-tokens")}
        value={formatTokens(stats.totalOutputTokens)}
      />
      <StatCard
        label={getString("usage-cache-hit")}
        value={formatTokens(stats.totalCacheReadTokens)}
        sub={
          hitRatePct != null
            ? getString("usage-cache-hit-rate", { rate: hitRatePct })
            : undefined
        }
        subTone="neutral"
      />
      <StatCard
        label={getString("usage-total-calls")}
        value={(stats.totalCalls ?? 0).toLocaleString()}
      />
    </div>
  );
});
