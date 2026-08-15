/** Per-provider patent search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import type { PatentSearchParams, SourceResult } from "../utils";
import { normalizePatentNumber } from "../../../../../patent/PatentNumberNormalizer";
import type { PatentArticle } from "../../../../../patent/PatentArticle";

export async function searchLens(
  args: PatentSearchParams,
): Promise<SourceResult> {
  const token = getPrefDynamic("apis.lens.token") as string;
  if (!token) {
    return {
      patents: [],
      error:
        "Lens.org requires an API token. Set apis.lens.token in preferences.",
    };
  }
  try {
    const max = Math.min(args.maxResults || 25, 50);

    const must: any[] = [];
    if (args.query) {
      must.push({ match: { "biblio.title": args.query } });
    }
    if (args.assignee) {
      must.push({ match: { "biblio.parties.owners.name": args.assignee } });
    }

    const body = JSON.stringify({
      query: { bool: { must: must.length ? must : [{ match_all: {} }] } },
      size: max,
      include: [
        "lens_id",
        "biblio.publication_date",
        "biblio.title",
        "abstract.text",
        "biblio.parties.inventors.name",
        "biblio.parties.owners.name",
        "biblio.classifications.ipc.class",
        "biblio.classifications.cpc.class",
        "biblio.jurisdiction",
        "biblio.kind_code",
      ],
    });

    // request() rejects on non-2xx — read status from the exception
    let response: any;
    try {
      response = await Zotero.HTTP.request(
        "POST",
        "https://api.lens.org/patent/search",
        {
          headers: {
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          body,
          timeout: 30000,
          errorDelayMax: 0,
        } as any,
      );
    } catch (e: any) {
      const status = (e as any)?.status ?? 0;
      if (status === 401 || status === 403) {
        return {
          patents: [],
          error: `Lens.org auth failed: ${status}. Check token.`,
        };
      }
      if (status === 429) {
        return {
          patents: [],
          error: "Lens.org rate limit reached (free tier: 10/min).",
        };
      }
      return { patents: [], error: `Lens search failed: ${status || e.message}` };
    }

    const data = JSON.parse(response.responseText ?? "");
    const rawPatents: any[] = data.data || [];

    const patents = rawPatents
      .map((p) => mapLensToPatentArticle(p))
      .filter((p: any): p is PatentArticle => p !== null);
    return { patents };
  } catch (e: any) {
    return { patents: [], error: `Lens search failed: ${e.message}` };
  }
}

export function mapLensToPatentArticle(p: any): PatentArticle | null {
  const biblio = p.biblio || {};

  // Lens uses lens_id; jurisdiction + kind_code help reconstruct patent number.
  // Without explicit patent_number field, we derive a best-effort id.
  const jurisdiction = biblio.jurisdiction || "";
  let patentNumber = "";
  // Some Lens responses include jurisdictions array with filing_pub_number
  const jurisdictions = biblio.jurisdictions || [];
  for (const j of jurisdictions) {
    if (j.filing_pub_number) {
      patentNumber = normalizePatentNumber(j.filing_pub_number);
      if (patentNumber) break;
    }
  }
  // Fallback: lens_id (not a real patent number but stable for dedup within Lens)
  if (!patentNumber && p.lens_id) {
    patentNumber = `lens-${String(p.lens_id).replace(/-/g, "")}`;
  }
  if (!patentNumber) return null;

  const title = biblio.title || "";
  const abstract =
    biblio.abstract?.[0]?.text || (p.abstract && p.abstract.text) || "";

  const inventors = (biblio.parties?.inventors || [])
    .map((i: any) => i.name)
    .filter(Boolean);
  const owners = (biblio.parties?.owners || [])
    .map((o: any) => o.name)
    .filter(Boolean);

  const ipcClass = (biblio.classifications?.ipc || [])
    .map((c: any) => c.class)
    .filter(Boolean);
  const cpcClass = (biblio.classifications?.cpc || [])
    .map((c: any) => c.class)
    .filter(Boolean);

  const pubDate = biblio.publication_date || "";

  return {
    title,
    authors: inventors.join(", "),
    year: pubDate ? pubDate.substring(0, 4) : "",
    abstract,
    url: `https://www.lens.org/lens/patent/${p.lens_id}`,
    source: "lens",
    patentNumber,
    patentNumberRaw: jurisdictions[0]?.filing_pub_number || "",
    applicant: owners[0] || "",
    inventors,
    ipcClass: ipcClass.length ? ipcClass : undefined,
    cpcClass: cpcClass.length ? cpcClass : undefined,
    country: jurisdiction,
    authority: "Lens.org",
    publicationDate: pubDate,
    legalStatus: "unknown",
  };
}

// === PQAI (Phase 1.5) ============================================
//
// PQAI semantic prior-art search. Endpoint verified live 2026-06:
// GET https://api.projectpq.ai/search/102/?q=...&n=...&type=patent&token=...
// Token required (free for academic/non-commercial — email sam@projectpq.ai).
// Per the 35 USC §102 prior-art search route. Returns JSON {results:[...]}.
// Patent detail: GET /patents/{pn}?token=...

// ─── Helpers ─────────────────────────────────────────────────────────────
