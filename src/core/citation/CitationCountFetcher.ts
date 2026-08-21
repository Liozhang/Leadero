/**
 * CitationCountFetcher — Fetch citation counts from S2 (primary) / Crossref (fallback).
 *
 * Module-level singleton throttle guard ensures serial execution across all callers,
 * preventing API rate-limit bans during batch backfill.
 *
 * @module core/citation/CitationCountFetcher
 */

import { getPrefDynamic } from "../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { sleep } from "../../utils/sleep";

export interface CitationResult {
  count: number;
  source: "s2" | "crossref";
}

// ── Module-level throttle state (singleton across all callers) ──
let _lastRequestAt = 0;
let _backoffUntil = 0;

/** S2 without API key: ~100 req / 5min ≈ 3000ms/req. With key: 1 req/s. */
function getThrottleMs(): number {
  const hasKey = !!(getPrefDynamic("apis.semanticScholar.apiKey") as string);
  return hasKey ? 1000 : 3000;
}

/**
 * Wait until throttle slot is available.
 * Returns false if currently in backoff window (caller should fast-fail).
 */
async function waitForSlot(): Promise<boolean> {
  if (Date.now() < _backoffUntil) return false;
  const elapsed = Date.now() - _lastRequestAt;
  const wait = getThrottleMs() - elapsed;
  if (wait > 0) await sleep(wait);
  _lastRequestAt = Date.now();
  return true;
}

/** Trigger exponential backoff on 429/5xx: 30s → 60s → 120s. */
function triggerBackoff(retry: number): void {
  const delay = 30000 * Math.pow(2, retry);
  _backoffUntil = Date.now() + delay;
  Zotero.debug(`[Leadero] CitationCountFetcher: backoff ${delay}ms (retry ${retry})`);
}

// ── Semantic Scholar ──

async function s2Count(doi: string, retry = 0): Promise<number | null> {
  const allowed = await waitForSlot();
  if (!allowed) return null;

  try {
    const url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=citationCount`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...LEADERO_HTTP_HEADERS,
    };
    const ssKey = getPrefDynamic("apis.semanticScholar.apiKey") as string;
    if (ssKey) headers["x-api-key"] = ssKey;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers,
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (resp.status === 429 || resp.status >= 500) {
      if (retry < 2) {
        triggerBackoff(retry);
        return s2Count(doi, retry + 1);
      }
      return null;
    }
    if (resp.status !== 200) return null;

    const data = JSON.parse(resp.responseText ?? "");
    const n = data?.citationCount;
    return typeof n === "number" ? n : null;
  } catch (e) {
    Zotero.debug("[Leadero] CitationCountFetcher: " + e);
    return null;
  }
}

// ── Crossref (fallback) ──

async function crossrefCount(doi: string): Promise<number | null> {
  // Share throttle with S2 (Crossref is much looser, but conservative is safer)
  const allowed = await waitForSlot();
  if (!allowed) return null;

  try {
    let url = `https://api.crossref.org/works/${encodeURIComponent(doi)}`;
    const email = getPrefDynamic("apis.unpaywall.email") as string;
    if (email) url += `?mailto=${encodeURIComponent(email)}`;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
      timeout: 15000,
      errorDelayMax: 0,
    } as any);

    if (resp.status !== 200) return null;

    const msg = JSON.parse(resp.responseText ?? "")?.message;
    const n = msg?.["is-referenced-by-count"];
    return typeof n === "number" ? n : null;
  } catch (e) {
    Zotero.debug("[Leadero] CitationCountFetcher: " + e);
    return null;
  }
}

// ── Public API ──

/**
 * Fetch citation count for a DOI.
 * Tries Semantic Scholar first, falls back to Crossref.
 * Returns null if both sources fail or DOI not found.
 */
export async function fetchCitationCount(doi: string): Promise<CitationResult | null> {
  if (!doi) return null;

  const s2n = await s2Count(doi);
  if (s2n != null) return { count: s2n, source: "s2" };

  const crn = await crossrefCount(doi);
  if (crn != null) return { count: crn, source: "crossref" };

  return null;
}

/** Test hook: reset throttle/backoff state (for unit tests). */
export function _resetThrottle(): void {
  _lastRequestAt = 0;
  _backoffUntil = 0;
}
