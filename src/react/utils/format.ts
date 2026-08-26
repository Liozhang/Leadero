/**
 * 数字 + 时间格式化工具。
 *
 * formatCount：紧凑记法（1.2K / 1.2万），适合卡片角标、统计摘要、tooltip
 * formatNumber：千分位（12,345），适合需要精确读数的场景（如表格、详情）
 * formatDate：仅日期（2024-01-15），适合 lastSeen、dateAdded 等
 * formatDateTime：日期+时间（2024-01-15 14:30），适合 createdAt、completedAt 等
 *
 * 按应用 locale（Zotero.locale / bridge locale.getLocale）自动选择记法
 * （zh* → 万/亿，其他 → K/M/B）。
 *
 * P1 修复（2026-08-24）：原实现模块加载时直接读 `Zotero.locale`——React 树
 * 跑在 iframe 里，没有 Zotero 全局，导致中文界面下日期永远显示美式格式
 * （08/24/2026, 05:04 PM）。现在改为懒解析：首次格式化时经 getLocaleTag()
 * 取标签（iframe bridge 缓存 → leaderoAPI → Zotero 全局 → en-US 兜底）。
 *
 * @module react/utils/format
 */

import { getLocaleTag } from "./locale";

function resolveLocale(): string {
  return getLocaleTag() || "en-US";
}

/** 紧凑记法 formatter（lazy 初始化，按 locale 标签缓存） */
const compactCache = new Map<string, Intl.NumberFormat>();
const plainCache = new Map<string, Intl.NumberFormat>();

function getCompact(): Intl.NumberFormat {
  const locale = resolveLocale();
  let f = compactCache.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(locale, {
      notation: "compact",
      maximumFractionDigits: 1,
    });
    compactCache.set(locale, f);
  }
  return f;
}

function getPlain(): Intl.NumberFormat {
  const locale = resolveLocale();
  let f = plainCache.get(locale);
  if (!f) {
    f = new Intl.NumberFormat(locale);
    plainCache.set(locale, f);
  }
  return f;
}

/**
 * 紧凑记法格式化：1234 → "1.2K"（en）/ "1234"（zh 不用 K，万起步）。
 * 用于不需要精确值的展示场景（角标、摘要、tooltip）。
 */
export function formatCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "0";
  return getCompact().format(n);
}

/**
 * 千分位格式化：12345 → "12,345"。
 * 用于需要精确读数的展示场景。
 */
export function formatNumber(n: number | null | undefined): string {
  if (n == null) return "0";
  return getPlain().format(n);
}

// ── Time formatting ──────────────────────────────────────────────

/** Date+time formatter (e.g. "2024-01-15 14:30") */
const dateTimeCache = new Map<string, Intl.DateTimeFormat>();

function getDateTime(): Intl.DateTimeFormat {
  const locale = resolveLocale();
  let f = dateTimeCache.get(locale);
  if (!f) {
    // hourCycle h23：统一 24h 制（v1.70 用户裁决 2026-08-26）——不指定时
    // en-US 默认 12h+AM/PM，与本族文档承诺 "2024-01-15 14:30" 相悖
    // （与 formatDate 手工 ISO 同一歧义教训，formatDate 2026-08-24 修）。
    f = new Intl.DateTimeFormat(locale, {
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    });
    dateTimeCache.set(locale, f);
  }
  return f;
}

/**
 * 仅日期格式化：ms 时间戳 → "2024-01-15"（固定 ISO，不随 locale 漂移）。
 * 用于 lastSeen、dateAdded、lastMined 等不需要时分的场景。
 *
 * 2026-08-24 审计修正：原实现走 Intl.DateTimeFormat(locale)，en-US 下渲染
 * "07/09/2026"（M/D/YYYY）——与本函数文档承诺的 ISO 相悖，且月日歧义
 * （7月9日 vs 9月7日）。日期无歧义优先于本地化习惯，手工拼 ISO。
 */
export function formatDate(ms: number | null | undefined): string {
  if (!ms) return "";
  const d = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/**
 * 日期+时间格式化：ms 时间戳 → "2024-01-15 14:30"。
 * 用于 createdAt、completedAt、detectedAt 等需要精确时分的场景。
 */
export function formatDateTime(ms: number | null | undefined): string {
  if (!ms) return "";
  return getDateTime().format(new Date(ms));
}
