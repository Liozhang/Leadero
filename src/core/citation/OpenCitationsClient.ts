/**
 * OpenCitationsClient — Fetch citation-direction data from OpenCitations COCI.
 *
 * COCI (OpenCitations Index of Crossref open DOI-to-DOI citations) is the open
 * counterpart to subscription citation indexes. It provides the *directional*
 * citation graph that Semantic Scholar / Crossref citation *counts* cannot:
 *   - "who cited this DOI"  (forward citations / citing)
 *   - "what this DOI cites" (backward references / referenced)
 *
 * This fills the E3 gap (purposes-spec.md): CitationCountFetcher only returns a
 * number; this client returns the actual citing/referenced DOI list with years,
 * enabling "who引用了我" / upstream-downstream chain tracing.
 *
 * Throttle/backoff model mirrors CitationCountFetcher: module-level singleton
 * guard ensures serial execution across callers, preventing API bans during
 * batch backfill. COCI has no documented hard rate limit but asks for polite
 * usage; we use a conservative 1 req/s default.
 *
 * @module core/citation/OpenCitationsClient
 */

import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { sleep } from "../../utils/sleep";

/** A single directional citation edge from COCI. */
export interface OpenCitationEdge {
  /** The citing DOI (for /citations: this is "who cited the target"). */
  citing: string;
  /** The cited DOI (the target itself, or — for /references — what the target cites). */
  cited: string;
  /** Publication year of the citing (or cited) work, when COCI records it. */
  creation?: string;
}

/** Result of a directional citation lookup. */
export interface OpenCitationResult {
  /** Direction queried. */
  direction: "citing" | "referenced";
  /** The DOI that was queried. */
  doi: string;
  edges: OpenCitationEdge[];
  source: "opencitations";
}

const COCI_BASE = "https://opencitations.net/index/coci/api/v1";

// ── Module-level throttle state (singleton across all callers) ──
let _lastRequestAt = 0;
let _backoffUntil = 0;

/** COCI: conservative 1000ms/req (no documented hard limit; polite default). */
const THROTTLE_MS = 1000;

/**
 * Wait until throttle slot is available.
 * Returns false if currently in backoff window (caller should fast-fail).
 */
async function waitForSlot(): Promise<boolean> {
  if (Date.now() < _backoffUntil) return false;
  const elapsed = Date.now() - _lastRequestAt;
  const wait = THROTTLE_MS - elapsed;
  if (wait > 0) await sleep(wait);
  _lastRequestAt = Date.now();
  return true;
}

/** Trigger exponential backoff on 429/5xx: 10s → 20s → 40s. */
function triggerBackoff(retry: number): void {
  const delay = 10000 * Math.pow(2, retry);
  _backoffUntil = Date.now() + delay;
  Zotero.debug(`[Leadero] OpenCitationsClient: backoff ${delay}ms (retry ${retry})`);
}

/**
 * Raw COCI query. Returns parsed edges or null on failure.
 *
 * @param path  "citations" (who cited doi) or "references" (what doi cites)
 * @param doi   Target DOI (without the "doi:" scheme prefix)
 * @param retry internal retry counter
 */
async function cociQuery(
  path: "citations" | "references",
  doi: string,
  retry = 0,
): Promise<OpenCitationEdge[] | null> {
  const allowed = await waitForSlot();
  if (!allowed) return null;

  try {
    const url = `${COCI_BASE}/${path}/${encodeURIComponent(doi)}`;
    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (resp.status === 429 || resp.status >= 500) {
      if (retry < 2) {
        triggerBackoff(retry);
        return cociQuery(path, doi, retry + 1);
      }
      return null;
    }
    if (resp.status !== 200) return null;

    const data = JSON.parse(resp.responseText ?? "");
    if (!Array.isArray(data)) return null;

    // Normalize COCI records. Each record has {citing, cited, creation}.
    // For /citations: each record's `citing` is a DOI that cited the target.
    // For /references: each record's `cited` is a DOI the target cites.
    return data.map((rec: any) => ({
      citing: String(rec?.citing ?? "").toLowerCase(),
      cited: String(rec?.cited ?? "").toLowerCase(),
      creation: rec?.creation ? String(rec.creation) : undefined,
    }));
  } catch (e) {
    Zotero.debug("[Leadero] OpenCitationsClient: " + e);
    return null;
  }
}

// ── Public API ──

/**
 * Fetch the list of DOIs that cited the given DOI (forward citations).
 *
 * Answers E3-a ("我的论文被谁引用了"): returns the actual citing DOIs with
 * years, not just a count. Returns null if COCI is unavailable or DOI unknown.
 *
 * @param doi Target DOI (bare, e.g. "10.1000/xyz")
 */
export async function fetchCiting(doi: string): Promise<OpenCitationResult | null> {
  if (!doi) return null;
  const edges = await cociQuery("citations", doi);
  if (!edges) return null;
  return { direction: "citing", doi: doi.toLowerCase(), edges, source: "opencitations" };
}

/**
 * Fetch the list of DOIs that the given DOI cites (backward references).
 *
 * Answers E3-c upstream chain ("这篇引用了哪些上游文献").
 *
 * @param doi Target DOI (bare, e.g. "10.1000/xyz")
 */
export async function fetchReferenced(doi: string): Promise<OpenCitationResult | null> {
  if (!doi) return null;
  const edges = await cociQuery("references", doi);
  if (!edges) return null;
  return { direction: "referenced", doi: doi.toLowerCase(), edges, source: "opencitations" };
}
