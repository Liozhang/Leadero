/**
 * Batch-resolve all locale keys via Fluent for Bridge locale.getAll handlers.
 *
 * Replaces per-window XXX_LOCALE_KEYS arrays. Reads the generated ALL_LOCALE_KEYS
 * list (derived at build time from typings/i10n.d.ts) so Bridges never miss a key.
 *
 * @module bridge/localeBatch
 */

import { config } from "../../package.json";
import { ALL_LOCALE_KEYS } from "../locale-keys.generated";

/**
 * Locale keys that are Fluent selectors (need a count arg to resolve to a
 * concrete string). When these are batch-resolved via locale.getAll without a
 * count arg, Fluent falls through to the `*[other]` branch with `$count`
 * rendered as empty — producing broken strings like " citations" or
 * "Export ()". Registering them here injects count=1 at pre-resolution time.
 *
 * Note: `codeblock-show-all`, `arg-badge-*`, `btn-show-more-results`,
 * `drop-item-count`, `status-tokens` are not real selectors but plain
 * `{ $count }` placeholders; they're kept here so the count=1 injection makes
 * their batch snapshot show a sensible placeholder (e.g. "Show all (1)").
 */
const PLURAL_KEYS = new Set([
  // Real Fluent selectors ({$count -> ...})
  "time-minutes-ago",
  "time-hours-ago",
  "time-days-ago",
  "brain-export",
  "itemtree-items-count",
  "paper-graph-citations",
  "research-warnings-title",
  "tracker-state-n-unread",
  "usage-calls-label",
  "usage-tokens-label",
  // Plain {$count} placeholders (count=1 injection intentional)
  "codeblock-show-all",
  "arg-badge-items",
  "arg-badge-more",
  "arg-badge-fields",
  "btn-show-more-results",
  "drop-item-count",
  "status-tokens",
]);

/**
 * Resolve every known locale key to its formatted value in the current locale.
 *
 * Fast path: 若主窗口 onStartup 已预热 cacheSnapshot，直接返回，避免每次重新
 * 加载 FTL + 解析 2290 个 key（这是各 dashboard 打开慢的根因之一）。
 *
 * @param pluralKeys - Keys that are Fluent selectors requiring a count arg.
 *   When provided, these keys are pre-resolved with count=1 so consumers
 *   receive a concrete string instead of a template placeholder.
 */
export function resolveAllLocaleKeys(
  pluralKeys: Set<string> = PLURAL_KEYS,
): Record<string, string> {
  // 通过 Zotero 全局获取 addon 实例（跨 realm 可靠）。
  // 不能用 _globalThis.addon：bridge 实例方法被 XPCNativeWrapper 跨 realm
  // 调用时，_globalThis 可能解析到子窗口 ctx 而非主窗口，读不到预热的 snapshot。
  // Zotero[addonInstance] 是 Zotero 全局对象属性，所有 chrome window 共享。
  const addonInstance =
    (Zotero as any)[config.addonInstance] ?? (_globalThis as any).addon;

  // Fast path: 返回预热的 snapshot（主窗口 onStartup 时构建）
  const snapshot = addonInstance?.data?.locale?.cacheSnapshot;
  if (snapshot) return snapshot;

  let loc = addonInstance?.data?.locale?.current;
  if (!loc) {
    // Child windows (brain, usage, research, etc.) no longer load leadero.js,
    // so addon is not in their global scope.  Fallback: create a standalone
    // Localization instance — Zotero.getGlobal("Localization") is always
    // available in chrome:// context.
    const Loc =
      typeof Localization !== "undefined"
        ? Localization
        : Zotero.getGlobal("Localization");
    loc = new Loc(
      [`${config.addonRef}-addon.ftl`, `${config.addonRef}-preferences.ftl`],
      true,
    );
  }

  const ids = ALL_LOCALE_KEYS.map((k) => ({
    id: `${config.addonRef}-${k}`,
    args: pluralKeys.has(k) ? { $count: 1 } : undefined,
  }));
  const msgs = loc.formatMessagesSync(ids);
  const map: Record<string, string> = {};
  for (let i = 0; i < ALL_LOCALE_KEYS.length; i++) {
    const value = msgs?.[i]?.value;
    map[ALL_LOCALE_KEYS[i]] = value || ALL_LOCALE_KEYS[i];
  }
  // Cache the freshly built map so subsequent calls (and child windows reading
  // the same addon instance) hit the fast path — this replaces the synchronous
  // startup-time preload, deferring the 2290-key parse to first child-window use.
  try {
    if (addonInstance?.data?.locale) {
      addonInstance.data.locale.cacheSnapshot = map;
    }
  } catch {
    /* cross-realm write is best-effort */
  }
  return map;
}
