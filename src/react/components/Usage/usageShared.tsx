/**
 * usageShared — Usage 三仪表盘（UsageDashboard / ReadingTimeDashboard）共享
 * hooks 与小组件。
 *
 * 消除 H-2 复制粘贴漂移（docs/component-audit-2026-08-14.md）：
 *   - DAY/MONTH 键数组（原两份 ~50 行）→ chartConstants.ts + useUsageHeatmapLabels
 *   - 条目/合集名称解析 effect（原两份逐字相同）→ useUsageNames
 *   - heatmap 颜色 localStorage 读写 → useHeatmapColorPref
 *   - fetchIdRef 防抖 + range payload + Promise.all → useUsageDashboardData
 *   - usage-options-bar 分段按钮组 ×4 → SegmentedBar
 *
 * @module react/components/Usage/usageShared
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import Button from "@/components/ui/button";
import { HEATMAP_COLORS, DAY_KEYS, MONTH_KEYS } from "./chartConstants";
import { usageRequest } from "./usageRequest";

/** 范围类型（7 天 / 30 天 / 全部）。 */
export type UsageRange = "7d" | "30d" | "all";

/** Heatmap 周/月标签（getString 解析一次）。 */
export function useUsageHeatmapLabels(): {
  dayLabels: string[];
  monthLabels: string[];
} {
  const dayLabels = useMemo(() => DAY_KEYS.map((k) => (k ? getString(k) : "")), []);
  const monthLabels = useMemo(() => MONTH_KEYS.map((k) => getString(k)), []);
  return { dayLabels, monthLabels };
}

/** 名称解析：byItem/byCollection 存在时批量拉取条目/合集显示名（失败静默）。 */
export function useUsageNames<
  S extends {
    byItem?: { itemId: number }[];
    byCollection?: { collectionId: number }[];
  } | null,
>(stats: S): {
  itemNames: Record<number, string>;
  collectionNames: Record<number, string>;
} {
  const [itemNames, setItemNames] = useState<Record<number, string>>({});
  const [collectionNames, setCollectionNames] = useState<Record<number, string>>(
    {},
  );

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

  return { itemNames, collectionNames };
}

/** Heatmap 颜色偏好（localStorage 持久化，两仪表盘共享同一键）。 */
export function useHeatmapColorPref(): {
  heatmapColor: string;
  changeColor: (id: string) => void;
  colorObj: (typeof HEATMAP_COLORS)[number];
} {
  const [heatmapColor, setHeatmapColor] = useState(() => {
    try {
      return localStorage.getItem("leadero-usage-heatmap-color") || "green";
    } catch {
      return "green";
    }
  });
  const changeColor = useCallback((colorId: string) => {
    setHeatmapColor(colorId);
    try {
      localStorage.setItem("leadero-usage-heatmap-color", colorId);
    } catch {
      /* ignore */
    }
  }, []);
  const colorObj =
    HEATMAP_COLORS.find((c) => c.id === heatmapColor) || HEATMAP_COLORS[0];
  return { heatmapColor, changeColor, colorObj };
}

/**
 * 仪表盘数据获取：fetchIdRef 防抖（快速切 range 丢弃过期响应）+
 * range→{from} payload + stats/heatmap 并行拉取。
 * methods 参数化两个 RPC 名（getStats/getHeatmap vs getReadingStats/getReadingHeatmap）。
 */
export function useUsageDashboardData<Stats, HeatmapDay>(
  methods: { stats: string; heatmap: string },
  range: UsageRange,
): {
  stats: Stats | null;
  heatmap: HeatmapDay[];
  loading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
} {
  const [stats, setStats] = useState<Stats | null>(null);
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchIdRef = useRef(0);

  const fetchData = useCallback(async () => {
    const thisId = ++fetchIdRef.current;
    setLoading(true);
    setStats(null);
    setHeatmap([]);
    setError(null);
    try {
      let payload: { from?: number } | undefined = undefined;
      if (range === "7d") payload = { from: Date.now() - 7 * 86400000 };
      else if (range === "30d")
        payload = { from: Date.now() - 30 * 86400000 };

      const [s, h] = await Promise.all([
        usageRequest<Stats>(methods.stats, payload),
        usageRequest<HeatmapDay[]>(methods.heatmap),
      ]);
      if (thisId !== fetchIdRef.current) return;
      if (s) setStats(s);
      if (h) setHeatmap(h);
    } catch (e: unknown) {
      setError(friendlyErrorMessage(toErrorMessage(e)));
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- methods 为字面量常量
  }, [range]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { stats, heatmap, loading, error, fetchData };
}

/** usage-options-bar 分段按钮组（原 4 处局部实现统一）。 */
export function SegmentedBar<T extends string>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { id: T; labelKey: string }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel?: string;
}): React.ReactElement {
  return (
    <div className="usage-options-bar" role="group" aria-label={ariaLabel}>
      {options.map((t) => (
        <Button
          key={t.id}
          size="default"
          variant={value === t.id ? "secondary" : "outline"}
          aria-pressed={value === t.id}
          onClick={() => onChange(t.id)}
        >
          {getString(t.labelKey)}
        </Button>
      ))}
    </div>
  );
}

/** 时间范围选择器（usage-global-range，7d/30d/all）。 */
export function RangeBar({
  value,
  onChange,
}: {
  value: UsageRange;
  onChange: (v: UsageRange) => void;
}): React.ReactElement {
  return (
    <div className="usage-global-range">
      <SegmentedBar
        options={[
          { id: "7d" as const, labelKey: "usage-7d" },
          { id: "30d" as const, labelKey: "usage-30d" },
          { id: "all" as const, labelKey: "usage-all" },
        ]}
        value={value}
        onChange={onChange}
      />
    </div>
  );
}
