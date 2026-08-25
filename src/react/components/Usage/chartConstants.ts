/**
 * Heatmap color palette (user-selectable).
 * 使用 CSS var() 字符串而非硬编码 hex：inline style 接受 var()，
 * 运行时解析为当前主题的语义色 token（CLAUDE.md：禁止硬编码颜色），
 * 并自动适配亮/暗主题。
 */
export const HEATMAP_COLORS = [
  { id: 'green', color: 'var(--accent-green)', labelKey: 'usage-color-green' },
  { id: 'blue', color: 'var(--accent-blue)', labelKey: 'usage-color-blue' },
  { id: 'purple', color: 'var(--accent-purple)', labelKey: 'usage-color-purple' },
  { id: 'orange', color: 'var(--accent-orange)', labelKey: 'usage-color-orange' },
  { id: 'red', color: 'var(--accent-red)', labelKey: 'usage-color-red' },
] as const;

/**
 * Summary bar segment palette (10-color rotating).
 * 消费 --chart-c* 语义 token（tokens.css，亮 600 档 / 暗色 400 档提亮）。
 * 历史教训：曾硬编码暗哑 hex，暗色页底 #161618 上不可见
 * （docs/component-audit-2026-08-14.md V-H-1）。
 */
export const SUMMARY_PALETTE = [
  'var(--chart-c1)', 'var(--chart-c2)', 'var(--chart-c3)', 'var(--chart-c4)', 'var(--chart-c5)',
  'var(--chart-c6)', 'var(--chart-c7)', 'var(--chart-c8)', 'var(--chart-c9)', 'var(--chart-c10)',
] as const;

/**
 * Complementary pairings for dual-sequence heatmap.
 * Symmetric pairs where possible; orange has no remaining partner in a
 * 5-color set, so it maps to blue (strong contrast, colorblind-safe).
 */
export const HEATMAP_COLOR_PAIR: Record<string, (typeof HEATMAP_COLORS)[number]> = {
  green: HEATMAP_COLORS[1],   // green ↔ blue
  blue: HEATMAP_COLORS[0],    // blue ↔ green
  purple: HEATMAP_COLORS[4],  // purple ↔ red
  orange: HEATMAP_COLORS[1],  // orange → blue
  red: HEATMAP_COLORS[2],     // red ↔ purple
};

export function getPairedColor(primaryId: string): string {
  return HEATMAP_COLOR_PAIR[primaryId]?.color ?? "var(--accent-blue)";
}

/** Heatmap cell width in pixels — must match CSS grid column step
 *  (--heatmap-cell-size 13px + --space-0-5 gap 2px = 15) so month label
 *  absolute positioning stays aligned with the rendered columns.
 *  2026-08-25：17 是格子 15px 时代的旧值，逐列右漂 2px、年末漂 ~104px。 */
export const HEATMAP_CELL_PX = 15;

/** Heatmap 周/月标签 locale 键（空串 = 隔行不标注；两仪表盘共享）。 */
export const DAY_KEYS = [
  '', 'usage-day-mon', '', 'usage-day-wed', '', 'usage-day-fri', '',
];
export const MONTH_KEYS = [
  'usage-month-jan', 'usage-month-feb', 'usage-month-mar', 'usage-month-apr',
  'usage-month-may', 'usage-month-jun', 'usage-month-jul', 'usage-month-aug',
  'usage-month-sep', 'usage-month-oct', 'usage-month-nov', 'usage-month-dec',
];
