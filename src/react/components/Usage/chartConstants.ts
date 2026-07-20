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
 * 数据可视化色板：分段统计图需 10 个高区分度色相，无现成语义 token 对应。
 * 刻意定制（非品牌色），用于 by-model/by-feature 等分布条形图的段区分。
 */
export const SUMMARY_PALETTE = [
  '#2c3e50', '#8e6f3e', '#2e6b5b', '#6b3a5b', '#3a5b6b',
  '#5b6b3a', '#6b5b3a', '#3a6b5b', '#5b3a6b', '#3a3a6b',
] as const;

/** Heatmap cell width in pixels */
export const HEATMAP_CELL_PX = 15;
