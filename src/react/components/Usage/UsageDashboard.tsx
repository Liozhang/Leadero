import React, {
  useState,
  useEffect,
  useCallback,
  useMemo,
  useRef,
} from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { ReadingTimeDashboard } from "./ReadingTimeDashboard";
import { ProfileDashboard } from "./ProfileDashboard";
import Button from "@/components/ui/button";
import { TabBar } from "@/components/ui/tabs";
import EmptyState from "@/components/ui/EmptyState";
import { Donut } from "@/components/ui/Donut";
import { HEATMAP_COLORS, SUMMARY_PALETTE } from "./chartConstants";
import { Heatmap, HeatmapDatum } from "./Heatmap";
import { usageRequest } from "./usageRequest";
import {
  BarChartIconSvg,
  BookOpenIconSvg,
  GlobeIconSvg,
  AlertCircleIcon,
} from "../../utils/icons";
import type { HeatmapDay } from "../../../core/ai/TokenUsageStore";
import { Spinner } from "@/components/ui/Spinner";

type DashboardTab = "tokens" | "reading" | "profile";
type RangeType = "7d" | "30d" | "all";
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

const DAY_KEYS = [
  "",
  "usage-day-mon",
  "",
  "usage-day-wed",
  "",
  "usage-day-fri",
  "",
];
const MONTH_KEYS = [
  "usage-month-jan",
  "usage-month-feb",
  "usage-month-mar",
  "usage-month-apr",
  "usage-month-may",
  "usage-month-jun",
  "usage-month-jul",
  "usage-month-aug",
  "usage-month-sep",
  "usage-month-oct",
  "usage-month-nov",
  "usage-month-dec",
];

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
    if (initialTab === "reading") return "reading";
    return "tokens";
  });
  const dayLabels = useMemo(
    () => DAY_KEYS.map((k) => (k ? getString(k) : "")),
    [],
  );
  const monthLabels = useMemo(() => MONTH_KEYS.map((k) => getString(k)), []);
  const [stats, setStats] = useState<UsageStats | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const heatmapData = useMemo<HeatmapDatum[]>(
    () =>
      heatmap.map((d) => ({
        date: d.date,
        value: d.totalTokens,
        count: d.count,
      })),
    [heatmap],
  );
  const [range, setRange] = useState<RangeType>("30d");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [breakdownView, setBreakdownView] = useState<BreakdownView>("model");
  const [heatmapColor, setHeatmapColor] = useState(() => {
    try {
      return localStorage.getItem("leadero-usage-heatmap-color") || "green";
    } catch {
      return "green";
    }
  });
  const fetchIdRef = useRef(0);
  const [itemNames, setItemNames] = useState<Record<number, string>>({});
  const [collectionNames, setCollectionNames] = useState<
    Record<number, string>
  >({});

  useEffect(() => {
    if (!stats) return;
    if (stats.byItem?.length) {
      usageRequest<Record<number, string>>("usage.getItemNames", {
        ids: stats.byItem.map((e) => e.itemId),
      })
        .then((r) => {
          if (r) setItemNames(r);
        })
        .catch(() => {});
    }
    if (stats.byCollection?.length) {
      usageRequest<Record<number, string>>("usage.getCollectionNames", {
        ids: stats.byCollection.map((e) => e.collectionId),
      })
        .then((r) => {
          if (r) setCollectionNames(r);
        })
        .catch(() => {});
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
      if (range === "7d") payload = { from: Date.now() - 7 * 86400000 };
      else if (range === "30d") payload = { from: Date.now() - 30 * 86400000 };

      const [s, h] = await Promise.all([
        usageRequest<UsageStats>("usage.getStats", payload),
        usageRequest<HeatmapDay[]>("usage.getHeatmap"),
      ]);
      if (thisId !== fetchIdRef.current) return;
      if (s) setStats(s);
      if (h) setHeatmap(h);
    } catch (e: unknown) {
      setError(friendlyErrorMessage(toErrorMessage(e)));
    }
    setLoading(false);
  }, [range]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  // Hub keep-alive：切回统计功能区时刷新。
  // mountedRef 跳过首次 effect（mount 时上面的 effect 已 fetch），避免双重请求。
  // activeTick 自增驱动 profile/reading 子仪表板 remount（它们无 isActive prop，
  // 用 key 强制刷新）。tokens tab 由上面的 fetchData 直接刷新。
  const mountedRef = useRef(false);
  const [activeTick, setActiveTick] = useState(0);
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isActive) {
      fetchData();
      setActiveTick((t) => t + 1);
    }
  }, [isActive, fetchData]);

  const changeColor = (colorId: string) => {
    setHeatmapColor(colorId);
    try {
      localStorage.setItem("leadero-usage-heatmap-color", colorId);
    } catch {
      /* ignore */
    }
  };

  const colorObj =
    HEATMAP_COLORS.find((c) => c.id === heatmapColor) || HEATMAP_COLORS[0];

  // ── Derived data for breakdown section (hooks must be at top level) ──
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
    <div
      className="usage-dashboard"
      style={{ "--usage-heatmap-color": colorObj.color } as React.CSSProperties}
    >
      {/* Top-level tab bar */}
      <TabBar
        variant="underline"
        activeId={dashboardTab}
        onChange={(id) =>
          setDashboardTab(id as "tokens" | "reading" | "profile")
        }
        tabs={[
          {
            id: "tokens",
            label: getString("usage-tab-tokens"),
            icon: BarChartIconSvg,
          },
          {
            id: "reading",
            label: getString("usage-tab-reading"),
            icon: BookOpenIconSvg,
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
        // key 绑定 activeTick：Hub keep-alive 切回 stats func 时（isActive false→true）
        // activeTick 自增 → 子组件 remount → 重新 fetch。这两个子仪表板无 isActive
        // prop，用 key 强制刷新是最低侵入的方式（不改子组件签名）。
        <ProfileDashboard key={`profile-${activeTick}`} />
      ) : dashboardTab === "reading" ? (
        <ReadingTimeDashboard key={`reading-${activeTick}`} />
      ) : loading ? (
        <div className="usage-loading">
          <Spinner size={16} />
          <span>{getString("common-loading")}</span>
        </div>
      ) : error ? (
        <EmptyState
          icon={<AlertCircleIcon size={24} />}
          title={getString("usage-load-error")}
          desc={error}
        >
          <Button
            size="default"
            variant="outline"
            disabled={loading}
            loading={loading}
            loadingText={getString("common-loading")}
            onClick={() => fetchData()}
          >
            {getString("btn-retry")}
          </Button>
        </EmptyState>
      ) : stats != null ? (
        <>
          <div className="usage-content-header">
            <h2>{getString("usage-title")}</h2>
            <p>{getString("usage-desc")}</p>
          </div>

          <Heatmap
            data={heatmapData}
            formatValue={(v) => v.toLocaleString()}
            color={colorObj.color}
            onColorChange={changeColor}
            activeColorId={heatmapColor}
            dayLabels={dayLabels}
            monthLabels={monthLabels}
            labels={{
              titleKey: "usage-heatmap-title",
              unitLabelKey: "usage-tokens-label",
              countLabelKey: "usage-calls-label",
            }}
          />

          <div className="usage-global-range">
            {(["7d", "30d", "all"] as RangeType[]).map((r) => (
              <Button
                key={r}
                size="default"
                variant="outline"
                className={range === r ? "active" : ""}
                onClick={() => setRange(r)}
              >
                {getString(`usage-${r}`)}
              </Button>
            ))}
          </div>

          <UsageStatsCards stats={stats} heatmap={heatmap} />

          {/* 按模型分布环形图（对齐 mockup 的 donut + legend）。
              byModel 已含 modelId/tokens，无需新 RPC。仅当有多模型数据时显示。 */}
          {stats.byModel && stats.byModel.length > 0 && (
            <UsageModelDonut
              byModel={stats.byModel}
              totalTokens={stats.totalTokens}
            />
          )}

          {/* Breakdown toolbar */}
          <div className="usage-breakdown-toolbar">
            <div className="usage-options-bar">
              {[
                { id: "model" as BreakdownView, labelKey: "usage-by-model" },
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
              ].map((t) => (
                <Button
                  key={t.id}
                  size="default"
                  variant="outline"
                  className={breakdownView === t.id ? "active" : ""}
                  onClick={() => setBreakdownView(t.id)}
                >
                  {getString(t.labelKey)}
                </Button>
              ))}
            </div>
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
                      width: `${Math.max(d.pct, 0.5)}%`,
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
                        <span className="usage-model-name">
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
                          <span className="usage-bar-name">{label}</span>
                          <span className="usage-bar-meta">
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
      ) : (
        <EmptyState
          title={getString("usage-no-data")}
          desc={getString("usage-no-data-desc")}
        />
      )}
    </div>
  );
}

/* ── Stats Cards ── */
/** 取最近 N 天的 totalTokens 做迷你柱（对齐 mockup 的 spark） */
function useSparkData(heatmap: HeatmapDay[], days = 7): number[] {
  return useMemo(() => {
    if (!heatmap || heatmap.length === 0) return [];
    // heatmap 按 date 升序，取最后 N 天
    const recent = heatmap.slice(-days);
    return recent.map((d) => d.totalTokens || 0);
  }, [heatmap, days]);
}

/** 迷你柱状图（spark bars），高度按 max 归一化 */
function SparkBars({
  data,
  color,
}: {
  data: number[];
  color: string;
}): React.ReactElement | null {
  if (data.length === 0) return null;
  const max = Math.max(...data, 1);
  return (
    <div className="usage-spark" aria-hidden="true">
      {data.map((v, i) => (
        <span
          key={i}
          className="usage-spark-bar"
          style={{
            height: `${Math.max((v / max) * 100, 4)}%`,
            background: color,
          }}
        />
      ))}
    </div>
  );
}

const UsageStatsCards = React.memo(function UsageStatsCards({
  stats,
  heatmap,
}: {
  stats: UsageStats;
  heatmap: HeatmapDay[];
}): React.ReactElement {
  const spark = useSparkData(heatmap);
  return (
    <div className="usage-stats-grid">
      <div className="leadero-stat-card primary">
        <span className="stat-label">{getString("usage-input-tokens")}</span>
        <span className="stat-value">
          {formatTokens(stats.totalInputTokens)}
        </span>
        {stats.monthOverMonth && (
          <span className={`stat-sub mom-${stats.monthOverMonth.direction}`}>
            {stats.monthOverMonth.direction === "up"
              ? "↑"
              : stats.monthOverMonth.direction === "down"
                ? "↓"
                : "→"}
            {Math.abs(stats.monthOverMonth.changePercent).toFixed(1)}%
          </span>
        )}
        <SparkBars data={spark} color="var(--leadero-brand)" />
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString("usage-output-tokens")}</span>
        <span className="stat-value">
          {formatTokens(stats.totalOutputTokens)}
        </span>
        <SparkBars data={spark} color="var(--accent-blue)" />
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString("usage-cache-hit")}</span>
        <span className="stat-value">
          {formatTokens(stats.totalCacheReadTokens)}
        </span>
        <SparkBars data={spark} color="var(--accent-green)" />
      </div>
      <div className="leadero-stat-card">
        <span className="stat-label">{getString("usage-total-calls")}</span>
        <span className="stat-value">
          {(stats.totalCalls ?? 0).toLocaleString()}
        </span>
        <SparkBars data={spark} color="var(--accent-yellow-text)" />
      </div>
    </div>
  );
});

/**
 * 按模型分布的环形图 + 图例（对齐 mockup 的 donut + legend）。
 * 取 top 5 模型，其余聚合为 "Other"，避免过多段视觉噪点。
 */
const USAGE_MODEL_COLORS = [
  "var(--leadero-brand)",
  "var(--accent-blue)",
  "var(--accent-green)",
  "var(--accent-purple)",
  "var(--accent-yellow-text)",
  "var(--fill-tertiary)", // Other
];

function UsageModelDonut({
  byModel,
  totalTokens,
}: {
  byModel: ModelEntry[];
  totalTokens: number;
}): React.ReactElement {
  // 按 tokens 降序，top 5 + Other 聚合
  const sorted = [...byModel].sort((a, b) => b.tokens - a.tokens);
  const top = sorted.slice(0, 5);
  const otherTokens = sorted.slice(5).reduce((sum, m) => sum + m.tokens, 0);
  const segments = [
    ...top.map((m, i) => ({
      value: m.tokens,
      color: USAGE_MODEL_COLORS[i % 5],
      label: m.modelId,
    })),
    ...(otherTokens > 0
      ? [
          {
            value: otherTokens,
            color: USAGE_MODEL_COLORS[5],
            label: getString("common-other"),
          },
        ]
      : []),
  ].filter((s) => s.value > 0);

  return (
    <div className="usage-model-donut-card">
      <div className="usage-model-donut-title">
        {getString("usage-by-model")}
      </div>
      <div className="usage-model-donut-body">
        <Donut
          segments={segments}
          size={140}
          strokeWidth={18}
          ariaLabel={getString("usage-by-model")}
        >
          <span className="usage-model-donut-total">
            {formatTokens(totalTokens)}
          </span>
          <span className="usage-model-donut-total-label">
            {getString("usage-tokens-label")}
          </span>
        </Donut>
        <div className="usage-model-donut-legend">
          {segments.map((s, i) => (
            <div key={i} className="usage-model-donut-legend-row">
              <span
                className="usage-model-donut-swatch"
                style={{ background: s.color }}
              />
              <span className="usage-model-donut-legend-label">{s.label}</span>
              <span className="usage-model-donut-legend-pct">
                {totalTokens > 0
                  ? ((s.value / totalTokens) * 100).toFixed(0)
                  : 0}
                %
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
