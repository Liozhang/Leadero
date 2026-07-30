import { config } from "../../package.json";

type PluginPrefsMap = _ZoteroTypes.Prefs["PluginPrefsMap"];

const PREFS_PREFIX = config.prefsPrefix;

export function getPref<K extends keyof PluginPrefsMap>(key: K) {
  return Zotero.Prefs.get(`${PREFS_PREFIX}.${key}`, true) as PluginPrefsMap[K];
}

export function setPref<K extends keyof PluginPrefsMap>(
  key: K,
  value: PluginPrefsMap[K],
) {
  return Zotero.Prefs.set(`${PREFS_PREFIX}.${key}`, value, true);
}

/**
 * Set a preference without type checking (for dynamic/string keys not in PluginPrefsMap)
 */
export function setPrefDynamic(key: string, value: string | number | boolean) {
  return Zotero.Prefs.set(`${PREFS_PREFIX}.${key}`, value, true);
}

export function getPrefDynamic(key: string) {
  if (typeof Zotero === "undefined" || !Zotero?.Prefs) return undefined;
  return Zotero.Prefs.get(`${PREFS_PREFIX}.${key}`, true);
}
