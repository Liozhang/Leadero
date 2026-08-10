/**
 * Pure (non-i18n) time formatting utilities.
 *
 * - formatTimestamp: absolute "YYYY-MM-DD HH:MM" for legacy/UI displays.
 * - formatDate: localized short date ("Jun 19, 2026").
 *
 * For relative time with i18n (formatTimeAgo), see react/utils/formatTime.ts —
 * that variant depends on the React locale cache and must live on the React side.
 */

/** "YYYY-MM-DD HH:MM" — absolute timestamp (legacy-compatible). */
export function formatTimestamp(ts: number): string {
  if (!ts) return '';
  const d = new Date(ts);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  const hh = String(d.getHours()).padStart(2, '0');
  const mi = String(d.getMinutes()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd} ${hh}:${mi}`;
}

/** Localized short date — e.g. "Jun 19, 2026". */
export function formatDate(ts: number): string {
  if (!ts) return '';
  return new Date(ts).toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}
