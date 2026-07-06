/**
 * Safe JSON parse with fallback. Never throws.
 *
 * Returns `fallback` for null/undefined/empty input or unparseable JSON.
 * Centralizes the per-module definitions previously duplicated across stores,
 * version stores, prefs utils, and chat types.
 */
export function safeJsonParse<T>(value: string | null | undefined, fallback: T): T {
  if (!value) return fallback;
  try {
    return JSON.parse(value) as T;
  } catch {
    return fallback;
  }
}
