/** Per-provider patent search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import type { PatentSearchParams, SourceResult } from "../utils";
import { firstText, parseDateRange } from "../utils";
import { normalizePatentNumber } from "../../../../../patent/PatentNumberNormalizer";
import type { PatentArticle } from "../../../../../patent/PatentArticle";

export async function searchPqai(
  args: PatentSearchParams,
): Promise<SourceResult> {
  const token = getPrefDynamic("apis.pqai.token") as string;
  if (!token) {
    return {
      patents: [],
      error:
        "PQAI requires an API token (apis.pqai.token). Request free academic token at sam@projectpq.ai.",
    };
  }
  try {
    const max = Math.min(args.maxResults ?? 10, 25);
    const params = new URLSearchParams();
    params.set("q", args.query || "");
    params.set("n", String(max));
    params.set("type", "patent");
    params.set("token", token);
    if (args.dateRange) {
      const [from, to] = parseDateRange(args.dateRange);
      if (from) params.set("after", from);
      if (to) params.set("before", to);
    }

    const url = `https://api.projectpq.ai/search/102/?${params.toString()}`;

    const result = await httpJsonGet(url);

    if (!result.ok && result.status === 401) {
      return {
        patents: [],
        error:
          "PQAI token rejected. Check apis.pqai.token (free academic token: email sam@projectpq.ai).",
      };
    }
    if (!result.ok && result.status === 429) {
      return {
        patents: [],
        error:
          "PQAI rate limit reached. Free academic tier is low; see https://projectpq.ai for paid plans.",
      };
    }
    if (!result.ok) {
      return { patents: [], error: `PQAI API error: ${result.status}` };
    }

    const data = JSON.parse(result.body);
    const rawPatents: any[] =
      data.results || data.patents || (Array.isArray(data) ? data : []);

    const patents = rawPatents
      .map((p) => mapPqaiToPatentArticle(p))
      .filter((p: any): p is PatentArticle => p !== null);
    return { patents };
  } catch (e: any) {
    return { patents: [], error: `PQAI search failed: ${e.message}` };
  }
}

export function mapPqaiToPatentArticle(p: any): PatentArticle | null {
  // PQAI returns `pn` as the canonical publication number; avoid generic `id`
  // (may be internal UUID that fails normalization and gets silently dropped).
  const rawNumber = p.pn || p.publication_number || p.patentNumber || "";
  const patentNumber = normalizePatentNumber(rawNumber);
  if (!patentNumber) return null;

  return {
    title: p.title || "",
    authors: (p.inventors || []).join(", "),
    year:
      p.year ||
      (p.publicationDate ? String(p.publicationDate).substring(0, 4) : ""),
    abstract: p.abstract || "",
    url: `https://patents.google.com/patent/${rawNumber}`,
    source: "pqai",
    patentNumber,
    patentNumberRaw: rawNumber,
    applicant: (p.assignees || [])[0] || "",
    inventors: p.inventors || [],
    country: p.country || (rawNumber ? rawNumber.substring(0, 2) : ""),
    authority: "PQAI",
    publicationDate: p.publicationDate || p.date || "",
    legalStatus: "unknown",
  };
}

// === JPO (Phase 1.5 — stub, no public search API available) ======
//
// JPO (Japan Patent Office, https://www.jpo.go.jp) does NOT expose a
// public REST search API for J-PlatPat. As of 2026-06:
//   - J-PlatPat (https://www.j-platpat.inpit.go.jp) is web-only.
//   - JPO's "Patent Information API" trial (running since 2022-01) is
//     an internal/limited program — no public registration page and
//     no stable documented endpoint for third-party search.
//   - The `apis.jpo.apiKey` preference is reserved for if/when JPO
//     opens public access; it is not currently usable.
//
// Alternatives for JP patents:
//   - EPO OPS (configure apis.epo.consumerKey/Secret) — covers JP via DocDB.
//   - Lens.org (configure apis.lens.token) — covers JP filings.
//   - Google Patents Public Datasets (BigQuery, not REST) — bulk only.

// ─── Helpers ─────────────────────────────────────────────────────────────
