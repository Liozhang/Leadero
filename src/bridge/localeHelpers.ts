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
  return undefined;
}
