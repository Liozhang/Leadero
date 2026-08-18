/**
 * usageShared — Usage 三仪表盘（UsageDashboard / ReadingTimeDashboard）共享
 * hooks 与小组件。
 *
 * 消除 H-2 复制粘贴漂移（docs/component-audit-2026-08-14.md）：
 *   - DAY/MONTH 键数组（原两份 ~50 行）→ chartConstants.ts + useUsageHeatmapLabels
 *   - 条目/合集名称解析 effect（原两份逐字相同）→ useUsageNames
 *   - heatmap 颜色 localStorage 读写 → useHeatmapColorPref
 *   - stats 与 heatmap 拆分独立 hook（useUsageStats / useUsageHeatmap），
 *     heatmap 固定 53 周窗口不受 range 驱动，range 变更不再触发热图重算
 *   - usage-options-bar 分段按钮组 ×4 → SegmentedBar
 *
 * @module react/components/Usage/usageShared
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { TabBar } from "@/components/ui/tabs";
import { HEATMAP_COLORS, DAY_KEYS, MONTH_KEYS } from "./chartConstants";
import { usageRequest } from "./usageRequest";

/** 范围类型（7 天 / 30 天 / 全部）。 */
export type UsageRange = "7d" | "30d" | "all";

/** 阅读分钟 → "1h 23m" 短格式（合并活动日历 tooltip / 阅读卡片共用）。 */
export function formatReadingTime(minutes: number): string {
  if (!minutes || !Number.isFinite(minutes)) return "0m";
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m > 0 ? `${h}h ${m}m` : `${h}h`;
  }
  return `${Math.round(minutes)}m`;
}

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

/** Heatmap 阅读颜色偏好（localStorage 持久化，默认 blue）。 */
export function useReadingHeatmapColorPref(): {
  readingHeatmapColor: string;
  changeReadingColor: (id: string) => void;
  colorObj: (typeof HEATMAP_COLORS)[number];
} {
  const [readingHeatmapColor, setReadingHeatmapColor] = useState(() => {
    try {
      return localStorage.getItem("leadero-usage-heatmap-reading-color") || "blue";
    } catch {
      return "blue";
    }
  });
  const changeReadingColor = useCallback((colorId: string) => {
    setReadingHeatmapColor(colorId);
    try {
      localStorage.setItem("leadero-usage-heatmap-reading-color", colorId);
    } catch {
      /* ignore */
    }
  }, []);
  const colorObj =
    HEATMAP_COLORS.find((c) => c.id === readingHeatmapColor) || HEATMAP_COLORS[1];
  return { readingHeatmapColor, changeReadingColor, colorObj };
}

/**
 * 统计聚合数据（受 range 驱动）：
 *   - range 变更 → 重新请求后端 getStats 并带上 {from} payload
 *   - 与 useUsageHeatmap 独立，range 切换不触发热图重算
 */
export function useUsageStats<Stats>(
  methods: { stats: string },
  range: UsageRange,
): {
  stats: Stats | null;
  loading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
} {
  const [stats, setStats] = useState<Stats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchIdRef = useRef(0);

  const fetchData = useCallback(async () => {
    const thisId = ++fetchIdRef.current;
    setLoading(true);
    setStats(null);
    setError(null);
    try {
      let payload: { from?: number } | undefined = undefined;
      if (range === "7d") payload = { from: Date.now() - 7 * 86400000 };
      else if (range === "30d")
        payload = { from: Date.now() - 30 * 86400000 };

      const s = await usageRequest<Stats>(methods.stats, payload);
      if (thisId !== fetchIdRef.current) return;
      if (s) setStats(s);
    } catch (e: unknown) {
      setError(friendlyErrorMessage(toErrorMessage(e)));
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- methods.stats 为字面量常量
  }, [range, methods.stats]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { stats, loading, error, fetchData };
}

/**
 * 热图数据（固定 53 周窗口，与 range 无关）：
 *   - 仅在 mount / 显式 fetchData 时请求后端 getHeatmap（不传 payload）
 *   - range 变更不触发本 hook 重取
 */
export function useUsageHeatmap<HeatmapDay>(
  methods: { heatmap: string },
): {
  heatmap: HeatmapDay[];
  loading: boolean;
  error: string | null;
  fetchData: () => Promise<void>;
} {
  const [heatmap, setHeatmap] = useState<HeatmapDay[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const fetchIdRef = useRef(0);

  const fetchData = useCallback(async () => {
    const thisId = ++fetchIdRef.current;
    setLoading(true);
    setHeatmap([]);
    setError(null);
    try {
      const h = await usageRequest<HeatmapDay[]>(methods.heatmap);
      if (thisId !== fetchIdRef.current) return;
      if (h) setHeatmap(h);
    } catch (e: unknown) {
      setError(friendlyErrorMessage(toErrorMessage(e)));
    }
    setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- methods.heatmap 为字面量常量
  }, [methods.heatmap]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return { heatmap, loading, error, fetchData };
}

/** usage 分段选择组（原 4 处局部实现统一）。2026-08-15 起形态并入
 * TabBar pill——Hub 全域分段器唯一形态（顶层 tab / 语义 mode / 期刊 mode
 * / usage range / breakdown / reading 视图全部同款）。语义仍是筛选器：
 * 选项切换下方视图，Tabs 的 tablist 语义与方向键导航均适用。
 * API 不变（options/value/onChange/ariaLabel），消费方零改动。 */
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
    <TabBar
      variant="pill"
      activeId={value}
      onChange={(id) => onChange(id as T)}
      tabs={options.map((t) => ({ id: t.id as string, label: getString(t.labelKey) }))}
      ariaLabel={ariaLabel}
    />
  );
}

/** 时间范围选择器（7d/30d/all）。 */
export function RangeBar({
  value,
  onChange,
}: {
  value: UsageRange;
  onChange: (v: UsageRange) => void;
}): React.ReactElement {
  return (
    <SegmentedBar
      options={[
        { id: "7d" as const, labelKey: "usage-7d" },
        { id: "30d" as const, labelKey: "usage-30d" },
        { id: "all" as const, labelKey: "usage-all" },
      ]}
      value={value}
      onChange={onChange}
    />
  );
}
