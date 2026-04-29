/**
 * Locale utility — wraps getString() via bridge API.
 * Falls back to the key itself if API is not available.
 */

export function getString(key: string, args?: Record<string, unknown>): string {
  try {
    const api = (window as any).leaderoAPI;
    if (api?.locale?.getString) {
      return api.locale.getString(key, args);
    }
  } catch {
    // API not available
  }
  return key;
}

export function formatRelativeTime(timestamp: number): string {
  try {
    const api = (window as any).leaderoAPI;
    if (api?.locale?.formatRelativeTime) {
      return api.locale.formatRelativeTime(timestamp);
    }
  } catch {
    // API not available
  }
  return new Date(timestamp).toLocaleString();
}
