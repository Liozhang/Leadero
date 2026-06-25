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

/**
 * Resolve every known locale key to its formatted value in the current locale.
 *
 * Returns a map of `key → formatted string`. If a key has no translation,
 * falls back to the key name (so React's getString returns the key as-is).
 *
 * Uses a single `formatMessagesSync` batch — much faster than calling
 * `api.locale.getString` in a loop (the old per-window Bridge pattern).
 *
 * Note on Fluent selectors (e.g. `time-minutes-ago`): when called without
 * args, Fluent returns the `*[other]` branch verbatim including the
 * `{ $count }` placeholder. React's getString then interpolates the
 * placeholder client-side. This is the same behaviour as before this
 * refactor — chat-error-* and other arg-bearing keys work because their
 * FTL definitions are simple `{ $var }` placeholders, not selectors.
 */
export function resolveAllLocaleKeys(): Record<string, string> {
  const loc = (_globalThis as any).addon?.data?.locale?.current;
  if (!loc) {
    // Locale not initialised — return identity map so callers see keys,
    // matching the historical fallback behaviour.
    return Object.fromEntries(ALL_LOCALE_KEYS.map((k) => [k, k]));
  }

  const ids = ALL_LOCALE_KEYS.map((k) => ({ id: `${config.addonRef}-${k}` }));
  const msgs = loc.formatMessagesSync(ids);
  const map: Record<string, string> = {};
  for (let i = 0; i < ALL_LOCALE_KEYS.length; i++) {
    const value = msgs?.[i]?.value;
    map[ALL_LOCALE_KEYS[i]] = value || ALL_LOCALE_KEYS[i];
  }
  return map;
}
