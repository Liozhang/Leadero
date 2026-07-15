/**
 * 数字格式化工具。
 *
 * formatCount：紧凑记法（1.2K / 1.2万），适合卡片角标、统计摘要、tooltip
 * formatNumber：千分位（12,345），适合需要精确读数的场景（如表格、详情）
 *
 * 按 Zotero.locale 自动选择记法（zh* → 万/亿，其他 → K/M/B）。
 *
 * @module react/utils/format
 */

const locale = (typeof Zotero !== 'undefined' && Zotero.locale) || 'en-US';

/** 紧凑记法 formatter（lazy 初始化） */
let compactFormatter: Intl.NumberFormat | null = null;
let plainFormatter: Intl.NumberFormat | null = null;

function getCompact(): Intl.NumberFormat {
  if (!compactFormatter) {
    compactFormatter = new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 });
  }
  return compactFormatter;
}

function getPlain(): Intl.NumberFormat {
  if (!plainFormatter) {
    plainFormatter = new Intl.NumberFormat(locale);
  }
  return plainFormatter;
}

/**
 * 紧凑记法格式化：1234 → "1.2K"（en）/ "1234"（zh 不用 K，万起步）。
 * 用于不需要精确值的展示场景（角标、摘要、tooltip）。
 */
export function formatCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '0';
  return getCompact().format(n);
}

/**
 * 千分位格式化：12345 → "12,345"。
 * 用于需要精确读数的场景。
 */
export function formatNumber(n: number | null | undefined): string {
  if (n == null) return '0';
  return getPlain().format(n);
}
