/**
 * Locale utility — wraps getString() via bridge API.
 * Falls back to the key itself if API is not available.
 *
 * In iframe mode: uses a pre-populated locale cache (sync read).
 * In legacy mode: delegates to window.leaderoAPI.locale (sync).
 */

import { runningInIframe } from "./bridge";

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
    const result = await bridge.request("locale.getAll");
    if (result?.success && result?.data && typeof result.data === "object") {
      _localeCache = new Map(Object.entries(result.data));
    }
  } catch {
    // Locale cache unavailable — fallback to keys
  }
  _localeLoaded = true;
}

function getFromCache(key: string, args?: Record<string, unknown>): string {
  if (!_localeCache) return key;
  let value = _localeCache.get(key);
  if (value === undefined) return key;

  // Simple interpolation for {var} and Fluent { $var } placeholders
  // Supports both flat args: { count: 5 } and Zotero-style wrapped: { args: { count: 5 } }
  if (args) {
    const flatArgs =
      (args as any).args && typeof (args as any).args === "object"
        ? (args as any).args
        : args;
    for (const [k, v] of Object.entries(flatArgs as Record<string, unknown>)) {
      value = value.replace(
        new RegExp(`\\{\\s*\\$?\\s*${k}\\s*\\}`, "g"),
        String(v),
      );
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
      if (minutes < 1) return getFromCache("time-just-now");
      if (minutes < 60)
        return getFromCache("time-minutes-ago", { count: minutes });
      if (hours < 24) return getFromCache("time-hours-ago", { count: hours });
      if (days < 7) return getFromCache("time-days-ago", { count: days });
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

/**
 * Get localized soul/agent name. Tries 'soul-name-<id>' locale key first,
 * falls back to the original English name.
 */
export function getSoulName(soulId: string, fallback: string): string {
  const localized = getString(`soul-name-${soulId}`);
  // getString 在 key 缺失时返回 key 本身，但形态因运行环境而异：
  //   - iframe（react getFromCache）：返回无前缀 'soul-name-<id>'
  //   - XUL sidebar（主进程 _getString）：返回带 addon 前缀 'leadero-soul-name-<id>'
  // 两种 miss 形态都要识别，否则会把裸 key 当成名字渲染。
  const key = `soul-name-${soulId}`;
  return localized === key || localized === `leadero-${key}`
    ? fallback
    : localized;
}

/**
 * Convert raw API error messages into user-friendly localized messages.
 * Maps common HTTP status codes and error patterns to readable strings.
 */
export function friendlyErrorMessage(rawError: string): string {
  if (!rawError) return getString("chat-error-generic");
  const msg = rawError.toLowerCase();
  const code = parseInt(rawError, 10);

  // HTTP status code patterns
  if (
    code === 401 ||
    msg.includes("unauthorized") ||
    msg.includes("invalid api key") ||
    msg.includes("invalid x-api-key") ||
    msg.includes("authentication")
  )
    return getString("chat-error-auth");
  if (code === 403 || msg.includes("forbidden"))
    return getString("chat-error-forbidden");
  if (
    code === 429 ||
    msg.includes("rate limit") ||
    msg.includes("too many requests") ||
    msg.includes("quota")
  )
    return getString("chat-error-rate-limit");
  if (code === 500 || msg.includes("internal server error"))
    return getString("chat-error-server");
  if (
    code === 502 ||
    code === 503 ||
    msg.includes("service unavailable") ||
    msg.includes("bad gateway")
  )
    return getString("chat-error-unavailable");
  if (
    msg.includes("context_length_exceeded") ||
    /max[_ ]?token/.test(msg) ||
    msg.includes("token limit") ||
    msg.includes("too many tokens")
  )
    return getString("chat-error-token-limit");
  if (
    msg.includes("network") ||
    msg.includes("fetch") ||
    msg.includes("econnrefused") ||
    msg.includes("timeout")
  )
    return getString("chat-error-network");
  if (msg.includes("abort") || msg.includes("cancel"))
    return getString("chat-error-cancelled");

  // Return truncated raw error with prefix if no pattern matched
  return getString("chat-error-with-detail", { error: rawError.slice(0, 120) });
}
