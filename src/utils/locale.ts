import { config } from "../../package.json";
import { FluentMessageId } from "../../typings/i10n";

export { initLocale, getString, getLocaleID, formatRelativeTime };

function initLocale() {
  const l10n = new (
    typeof Localization === "undefined"
      ? Zotero.getGlobal("Localization")
      : Localization
  )([`${config.addonRef}-addon.ftl`, `${config.addonRef}-preferences.ftl`], true);
    _globalThis.addon.data.locale = {
    current: l10n,
  };
}

function getString(localString: FluentMessageId): string;
function getString(localString: FluentMessageId, branch: string): string;
function getString(
  localeString: FluentMessageId,
  options: { branch?: string | undefined; args?: Record<string, unknown>; fallback?: string },
): string;
function getString(...inputs: any[]) {
  if (inputs.length === 1) {
    return _getString(inputs[0]);
  } else if (inputs.length === 2) {
    if (typeof inputs[1] === "string") {
      return _getString(inputs[0], { branch: inputs[1] });
    } else {
      return _getString(inputs[0], inputs[1]);
    }
  } else {
    throw new Error("Invalid arguments");
  }
}

function _getString(
  localeString: FluentMessageId,
  options: { branch?: string | undefined; args?: Record<string, unknown>; fallback?: string } = {},
): string {
  const localStringWithPrefix = `${config.addonRef}-${localeString}`;
  const { branch, args, fallback } = options;
    const pattern = _globalThis.addon.data.locale?.current.formatMessagesSync([
    { id: localStringWithPrefix, args },
  ])[0];

  // No translation found or empty pattern
  if (!pattern) {
    return fallback || localStringWithPrefix;
  }

  if (branch && pattern.attributes) {
    for (const attr of pattern.attributes) {
      if (attr.name === branch) {
        return attr.value;
      }
    }
    return pattern.attributes[branch] || fallback || localStringWithPrefix;
  } else {
    // pattern.value can be empty string for multi-line FTL values; treat as missing if so
    const value = pattern.value;
    if (value) return value;
    // FTL messages may store placeholder text in a .placeholder attribute when
    // the message value is intentionally left empty (e.g. pref-*-placeholder keys).
    if (pattern.attributes) {
      for (const attr of pattern.attributes) {
        if (attr.name === "placeholder") {
          return attr.value;
        }
      }
    }
    return fallback || localStringWithPrefix;
  }
}

function getLocaleID(id: FluentMessageId) {
  return `${config.addonRef}-${id}`;
}

function formatRelativeTime(timestamp: number): string {
  const diff = Date.now() - timestamp;
  const minutes = Math.floor(diff / 60000);
  const hours = Math.floor(diff / 3600000);
  const days = Math.floor(diff / 86400000);
  if (minutes < 1) return getString("time-just-now");
  if (minutes < 60) return getString("time-minutes-ago", { args: { count: minutes } });
  if (hours < 24) return getString("time-hours-ago", { args: { count: hours } });
  if (days < 7) return getString("time-days-ago", { args: { count: days } });
  return new Date(timestamp).toLocaleDateString();
}
