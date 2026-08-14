/**
 * Relative time formatting with i18n support.
 *
 * Lives on the React side because it depends on the iframe locale cache
 * (populated asynchronously at init time). Callers must invoke formatTimeAgo
 * from within a function/component body — never at module top level — so the
 * cache is loaded by the time the call runs.
 */

import { getString } from "./locale";
import { formatDate } from "./format";

/**
 * Relative time with i18n. Falls back to absolute date for old timestamps.
 *
 * IMPORTANT: callers must invoke this from within a function/component body
 * (not at module top level) so the locale cache is loaded by then.
 */
export function formatTimeAgo(ts: number): string {
  if (!ts) return "";
  const diff = Date.now() - ts;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return getString("time-just-now");
  if (minutes < 60) return getString("time-minutes-ago", { count: minutes });
  if (hours < 24) return getString("time-hours-ago", { count: hours });
  if (days < 7) return getString("time-days-ago", { count: days });
  return formatDate(ts);
}
