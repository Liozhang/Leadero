/** Heatmap color palette (user-selectable) */
export const HEATMAP_COLORS = [
  { id: 'green', color: '#39d353', labelKey: 'usage-color-green' },
  { id: 'blue', color: '#2ea8e5', labelKey: 'usage-color-blue' },
  { id: 'purple', color: '#8b5cf6', labelKey: 'usage-color-purple' },
  { id: 'orange', color: '#f97316', labelKey: 'usage-color-orange' },
  { id: 'red', color: '#ef4444', labelKey: 'usage-color-red' },
] as const;

/** Summary bar segment palette (10-color rotating) */
export const SUMMARY_PALETTE = [
  '#2c3e50', '#8e6f3e', '#2e6b5b', '#6b3a5b', '#3a5b6b',
  '#5b6b3a', '#6b5b3a', '#3a6b5b', '#5b3a6b', '#3a3a6b',
] as const;

/** Heatmap cell width in pixels */
export const HEATMAP_CELL_PX = 15;
