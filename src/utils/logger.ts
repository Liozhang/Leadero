/**
 * Lightweight logger wrapping Zotero.debug.
 * In production, only logs when debug mode is enabled in prefs.
 */

export function log(...args: any[]) {
  const debugEnabled = Zotero.Prefs.get(
    "extensions.zotero.leadero.advanced.debugLog",
    true,
  ) as boolean;
  if (__env__ === "development" || debugEnabled) {
    Zotero.debug(`[Leadero] ${args.map(String).join(" ")}`);
  }
}

export function logError(...args: any[]) {
  Zotero.debug(`[Leadero ERROR] ${args.map(String).join(" ")}`, 2);
}
