/** Patent search shared types and pure helpers.
 *
 * Extracted from patent-search.ts so sources/details/citations can share
 * without circular imports. Only pure functions and types live here.
 */

import type {
  PatentArticle,
  PatentLegalStatus,
  PatentSource,
} from "../../../../patent/PatentArticle";

// ── Shared types ───────────────────────────────────────────────────

export interface PatentSearchParams {
  query: string;
  assignee?: string;
  inventor?: string;
  cpcClass?: string;
  ipcClass?: string;
  legalStatus?: PatentLegalStatus;
  dateRange?: string; // "2020" or "2020-2024"
  maxResults?: number;
  sources?: PatentSource[];
}

export interface SourceResult {
  patents: PatentArticle[];
  error?: string;
}

// ── Pure helpers ──────────────────────────────────────────────────

/** Build EPO docdb doc-id: COUNTRY.NUMBER[.KIND] — EPO requires uppercase. */
export function epoDocId(parsed: {
  countryCode: string;
  number: string;
  kindCode?: string;
}): string {
  const cc = parsed.countryCode.toUpperCase();
  const num = parsed.number;
  return parsed.kindCode
    ? `${cc}.${num}.${parsed.kindCode.toUpperCase()}`
    : `${cc}.${num}`;
}

export function parseDateRange(range: string): [string, string] | [null, null] {
  const single = range.match(/^(\d{4})$/);
  if (single) {
    const y = single[1];
    return [`${y}-01-01`, `${y}-12-31`];
  }
  const pair = range.match(/^(\d{4})\s*[-–]\s*(\d{4})$/);
  if (pair) {
    return [`${pair[1]}-01-01`, `${pair[2]}-12-31`];
  }
  return [null, null];
}

// ── XML element helpers (shared by sources + citations) ───────────

/** Get trimmed text content of first descendant tag. */
export function firstText(parent: Element, tag: string): string {
  const el = parent.getElementsByTagName(tag)[0];
  return el?.textContent?.trim() || "";
}
