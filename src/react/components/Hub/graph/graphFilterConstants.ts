/**
 * graphFilterConstants — GraphFilterDialog 的选项常量与纯工具。
 *
 * 从 GraphFilterDialog.tsx 拆出（2026-08-22 组件复杂度整理批）：
 * chip/preset 配置与 scope/filter 无关，纯数据；toggleInArray/clampYear/
 * entityTypeDot 为无状态工具。过滤逻辑本体见 graphFilter.ts。
 *
 * @module react/components/Hub/graph/graphFilterConstants
 */

/** concept 层 knowledgeType chip 配置（value=小写代码值，dot=nodeRender 调色板色） */
export const KT_CHIPS = [
  {
    value: "method",
    labelKey: "hub-graph-filter-kt-method",
    dot: "var(--type-method)",
  },
  {
    value: "theory",
    labelKey: "hub-graph-filter-kt-theory",
    dot: "var(--type-theory)",
  },
  {
    value: "fact",
    labelKey: "hub-graph-filter-kt-fact",
    dot: "var(--type-fact)",
  },
  {
    value: "metric",
    labelKey: "hub-graph-filter-kt-metric",
    dot: "var(--type-metric)",
  },
  {
    value: "problem",
    labelKey: "hub-graph-filter-kt-problem",
    dot: "var(--type-problem)",
  },
  {
    value: "tool",
    labelKey: "hub-graph-filter-kt-tool",
    dot: "var(--type-tool)",
  },
] as const;

/** concept 层 level chip 配置（value=L1-L5 代码值） */
export const LEVEL_CHIPS = [
  {
    value: "L1",
    labelKey: "hub-graph-filter-level-l1",
    dot: "var(--level-L1)",
  },
  {
    value: "L2",
    labelKey: "hub-graph-filter-level-l2",
    dot: "var(--level-L2)",
  },
  {
    value: "L3",
    labelKey: "hub-graph-filter-level-l3",
    dot: "var(--level-L3)",
  },
  {
    value: "L4",
    labelKey: "hub-graph-filter-level-l4",
    dot: "var(--level-L4)",
  },
  {
    value: "L5",
    labelKey: "hub-graph-filter-level-l5",
    dot: "var(--level-L5)",
  },
] as const;

/** 时间范围预设（scope.sinceDays） */
export const TIME_PRESETS: ReadonlyArray<{
  value: string;
  key: string;
  days: number | null;
}> = [
  { value: "7", key: "hub-graph-scope-time-7d", days: 7 },
  { value: "30", key: "hub-graph-scope-time-30d", days: 30 },
  { value: "90", key: "hub-graph-scope-time-90d", days: 90 },
  { value: "365", key: "hub-graph-scope-time-1y", days: 365 },
  { value: "all", key: "hub-graph-scope-time-all", days: null },
];

/** 文献类型选项（scope.itemTypes） */
export const ITEM_TYPE_OPTIONS = [
  "journalArticle",
  "conferencePaper",
  "preprint",
  "thesis",
];

/**
 * 出版年份快捷预设。锚点为数据中的最新年份（fullRange[1]）而非当前年份——
 * 图谱过滤的是用户库内实际存在的文献，锚定最新文献年份可保证"近 N 年"永远
 * 命中数据（锚定当前年份时，若库内最新文献较旧会得到空范围）。
 * years=null 表示"全部"（yearRange 置 null，不过滤）。
 */
export const YEAR_PRESETS: ReadonlyArray<{ key: string; years: number | null }> = [
  { key: "hub-graph-filter-year-5y", years: 5 },
  { key: "hub-graph-filter-year-10y", years: 10 },
  { key: "hub-graph-filter-year-all", years: null },
];

export function toggleInArray(arr: string[], value: string): string[] {
  return arr.includes(value) ? arr.filter((v) => v !== value) : [...arr, value];
}

/** 将年份归一为 [min, max] 内的整数（NumberField 输入可能为空或越界）。 */
export function clampYear(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.round(v)));
}

/** cross / relationship 层 entityType → CSS 颜色变量 */
export function entityTypeDot(et: string): string {
  if (["item", "author", "tag", "journal", "publisher"].includes(et)) {
    // relationship entityTypes
    switch (et) {
      case "item":
        return "var(--graph-node-default)";
      case "author":
        return "var(--discovery-researcher)";
      case "tag":
        /* v1.52 二轮：原 var(--type-tool) 与知识层 method/tool chip 撞色——标签=主题语义走 discovery 族 */
        return "var(--discovery-technology)";
      case "journal":
        return "var(--discovery-journal)";
      case "publisher":
        return "var(--discovery-institution)";
    }
  }
  // cross entityTypes（下划线转 kebab）
  return `var(--discovery-${et.replace(/_/g, "-")})`;
}
