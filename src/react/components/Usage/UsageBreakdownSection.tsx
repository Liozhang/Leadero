/**
 * UsageBreakdownSection — token 用量分布区（全宽）。
 *
 * 维度分段器（model/feature/soul/item/collection）即节头；model 维度
 * 表格化（多维数值），其余维度条形图（input/output/cache 分段）。
 * view 状态与派生数据（currentRows/summaryData/maxRowTokens）内聚。
 * 从 UsageDashboard.tsx 拆出（2026-08-22 组件复杂度整理批），逐字保留。
 *
 * @module react/components/Usage/UsageBreakdownSection
 */

import React, { useMemo, useState } from "react";
import { getString } from "../../utils/locale";
import EmptyState from "@/components/ui/EmptyState";
import { SUMMARY_PALETTE } from "./chartConstants";
import { SegmentedBar } from "./usageShared";
import {
  type BreakdownRow,
  type BreakdownView,
  type ModelEntry,
  type UsageStats,
  formatTokens,
  resolveRowLabel,
  getSegments,
} from "./usageDashboardTypes";

export function UsageBreakdownSection({
  stats,
  itemNames,
  collectionNames,
}: {
  stats: UsageStats;
  itemNames: Record<number, string>;
  collectionNames: Record<number, string>;
}): React.ReactElement {
  const [breakdownView, setBreakdownView] = useState<BreakdownView>("model");

  // ── Derived data for breakdown section ──
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const currentRows = stats
    ? ((breakdownView === "model"
        ? stats.byModel
        : breakdownView === "feature"
          ? stats.byFeature
          : breakdownView === "soul"
            ? stats.bySoul
            : breakdownView === "item"
              ? (stats.byItem ?? [])
              : (stats.byCollection ?? [])) as BreakdownRow[] | undefined)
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
                  background: SUMMARY_PALETTE[i % SUMMARY_PALETTE.length],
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
                    <span
                      className="usage-model-name"
                      title={m.modelId}
                    >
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
                      <span className="usage-bar-name" title={label}>
                        {label}
                      </span>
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
  );
}
