/**
 * Paper Metadata Fetcher — Semantic Scholar + OpenAlex API cache
 *
 * Extracted from paper-scorer.ts for SRP.
 */

import { getPrefDynamic } from "../../../../utils/prefs";

interface PaperMetaCache {
  s2CitationCount: number;
  s2OpenAccess: boolean;
  oaJournalCitations: number;
  timestamp: number;
}

/** Unified paper metadata cache (DOI → metadata) */
export const paperMetaCache = new Map<string, PaperMetaCache>();
export const PAPER_META_CACHE_TTL = 10 * 60 * 1000; // 10 minutes
export const PAPER_META_CACHE_MAX = 500;

/**
 * Fetch paper metadata from Semantic Scholar and OpenAlex APIs.
 * Returns unified cache object.
 */
export async function fetchPaperMetadata(doi: string): Promise<PaperMetaCache> {
  const result: PaperMetaCache = { s2CitationCount: 0, s2OpenAccess: false, oaJournalCitations: 0, timestamp: Date.now() };

  // Semantic Scholar: citation count + open access
  try {
    const s2Url = `https://api.semanticscholar.org/graph/v1/paper/DOI:${encodeURIComponent(doi)}?fields=citationCount,openAccessPdf`;
    const s2Resp = await Zotero.HTTP.request("GET", s2Url, {
      headers: {
        Accept: "application/json",
        "X-Plugin-Name": "leadero",
        "X-Leadero-Version": "0.1.0",
        "X-Addon-ID": "leadero@leadero.dev",
      },
    } as any);
    if (s2Resp.status < 400) {
      const s2Data = JSON.parse(s2Resp.responseText ?? "");
      result.s2CitationCount = s2Data.citationCount || 0;
      result.s2OpenAccess = !!s2Data.openAccessPdf;
    }
  } catch {
    // S2 data optional
  }

  // OpenAlex: journal total citations as impact proxy
  try {
    const oaEmail = getPrefDynamic("apis.openalex.apiKey") as string;
    const oaHeaders: Record<string, string> = {
      Accept: "application/json",
      "X-Plugin-Name": "leadero",
      "X-Leadero-Version": "0.1.0",
      "X-Addon-ID": "leadero@leadero.dev",
    };
    if (oaEmail) {
      oaHeaders["mailto"] = oaEmail; // OpenAlex polite pool
    }
    const oaUrl = `https://api.openalex.org/works/doi:${encodeURIComponent(doi)}?select=primary_location.source.cited_by_count`;
    const oaResp = await Zotero.HTTP.request("GET", oaUrl, {
      headers: oaHeaders,
    } as any);
    if (oaResp.status < 400) {
      const oaData = JSON.parse(oaResp.responseText ?? "");
      result.oaJournalCitations = oaData?.primary_location?.source?.cited_by_count || 0;
    }
  } catch {
    // OpenAlex data optional
  }

  return result;
}
