/**
 * Locale utility — wraps getString() via bridge API.
 * Falls back to the key itself if API is not available.
 *
 * In iframe mode: uses a pre-populated locale cache (sync read).
 * In legacy mode: delegates to window.leaderoAPI.locale (sync).
 */

import { runningInIframe } from './bridge';

/** Locale cache populated at init time in iframe mode */
let _localeCache: Map<string, string> | null = null;
let _localeLoaded = false;

/**
 * Initialize locale cache from bridge (iframe mode).
 * Called once from index.tsx after bridge is set up.
 */
export async function initLocaleCache(): Promise<void> {
  if (!runningInIframe() || _localeLoaded) return;

  try {
    const bridge = (window as any).__bridge;
    if (!bridge) return;

    // Fetch all locale strings used in the React UI
    // The backend returns a map of key → translated string
    const result = await bridge.request('locale.getAll');
    if (result?.success && result?.data && typeof result.data === 'object') {
      _localeCache = new Map(Object.entries(result.data));
    }
  } catch {
    // Locale cache unavailable — fallback to keys
  }
  _localeLoaded = true;
}

/** Check if locale cache is ready (iframe mode) */
export function isLocaleReady(): boolean {
  if (!runningInIframe()) return true;
  return _localeLoaded;
}

function getFromCache(key: string, args?: Record<string, unknown>): string {
  if (!_localeCache) return key;
  let value = _localeCache.get(key);
  if (value === undefined) return key;

  // Simple interpolation for {var} and Fluent { $var } placeholders
  if (args) {
    for (const [k, v] of Object.entries(args)) {
      value = value.replace(new RegExp(`\\{\\s*\\$?\\s*${k}\\s*\\}`, 'g'), String(v));
    }
  }
  return value;
}

export function getString(key: string, args?: Record<string, unknown>): string {
  try {
    if (runningInIframe()) {
      return getFromCache(key, args);
    }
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
    if (runningInIframe()) {
      // Use cached locale strings for relative time
      const diff = Date.now() - timestamp;
      const minutes = Math.floor(diff / 60000);
      const hours = Math.floor(diff / 3600000);
      const days = Math.floor(diff / 86400000);
      if (minutes < 1) return getFromCache('time-just-now');
      if (minutes < 60) return getFromCache('time-minutes-ago', { count: minutes });
      if (hours < 24) return getFromCache('time-hours-ago', { count: hours });
      if (days < 7) return getFromCache('time-days-ago', { count: days });
      return new Date(timestamp).toLocaleDateString();
    }
    const api = (window as any).leaderoAPI;
    if (api?.locale?.formatRelativeTime) {
      return api.locale.formatRelativeTime(timestamp);
    }
  } catch {
    // API not available
  }
  return new Date(timestamp).toLocaleString();
}
