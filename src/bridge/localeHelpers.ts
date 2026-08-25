/**
 * localeHelpers — Shared locale request handling for all WindowBridge implementations.
 *
 * Centralizes the repetitive locale.* routing that was previously duplicated
 * across bridge implementations. Subclasses call handleLocaleRequest() for any
 * method starting with 'locale.'.
 *
 * @module bridge/localeHelpers
 */

import { buildLeaderoAPI } from "./LeaderoAPI";
import { resolveAllLocaleKeys } from "./localeBatch";

/**
 * Handle a locale.* request from the iframe.
 * Returns the result value, or undefined if the method is not a locale request.
 */
export function handleLocaleRequest(
  event: string,
  payload: any,
): any {
  if (event === "locale.getString") {
    const api = buildLeaderoAPI();
    return api.locale.getString(payload?.key, payload?.args);
  }
  if (event === "locale.getAll") {
    return resolveAllLocaleKeys();
  }
  if (event === "locale.formatRelativeTime") {
    const api = buildLeaderoAPI();
    return api.locale.formatRelativeTime(payload?.ts);
  }
  if (event === "locale.getLocale") {
    // BCP47 locale tag (e.g. "zh-CN") for Intl formatters inside the iframe —
    // the iframe has no Zotero global, so Intl defaults to the browser locale
    // instead of the Zotero/app locale.
    const api = buildLeaderoAPI();
    return api.locale.getLocale();
  }
  return undefined;
}
