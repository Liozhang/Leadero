/**
 * Batch-resolve all locale keys via Fluent for Bridge locale.getAll handlers.
 *
 * Replaces per-window XXX_LOCALE_KEYS arrays. Reads the generated ALL_LOCALE_KEYS
 * list (derived at build time from typings/i10n.d.ts) so Bridges never miss a key.
 *
 * @module bridge/localeBatch
 */

import { config } from '../../package.json';
import { ALL_LOCALE_KEYS } from '../locale-keys.generated';

/** Locale keys that are Fluent selectors (need a count arg to resolve to a concrete string) */
const PLURAL_KEYS = new Set([
  'time-minutes-ago', 'time-hours-ago', 'time-days-ago',
  'codeblock-show-all', 'arg-badge-items', 'arg-badge-more', 'arg-badge-fields',
  'btn-show-more-results', 'drop-item-count', 'status-tokens',
  'tool-result-pages',
]);

/**
 * Resolve every known locale key to its formatted value in the current locale.
 *
 * @param pluralKeys - Keys that are Fluent selectors requiring a count arg.
 *   When provided, these keys are pre-resolved with count=1 so consumers
 *   receive a concrete string instead of a template placeholder.
 */
export function resolveAllLocaleKeys(pluralKeys: Set<string> = PLURAL_KEYS): Record<string, string> {
  let loc = (_globalThis as any).addon?.data?.locale?.current;
  if (!loc) {
    // Child windows (brain, usage, research, etc.) no longer load leadero.js,
    // so addon is not in their global scope.  Fallback: create a standalone
    // Localization instance — Zotero.getGlobal("Localization") is always
    // available in chrome:// context.
    const Loc = typeof Localization !== "undefined"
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
  return map;
}
