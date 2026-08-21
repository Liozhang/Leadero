/** Patent citation chain + patent↔scholarly linkage handlers.
 *
 * Phase 2: tracePatentCitations — forward/backward citation graph.
 *   Lens.org preferred (richer citation data); EPO biblio fallback
 *   (backward only).
 *
 * Phase 3: linkPatentsToPapers — Lens-exclusive patent↔scholarly bridge
 *   (no other free API provides this mapping). Marks which cited
 *   scholarly works are already in the Zotero library.
 */

import { LEADERO_HTTP_HEADERS } from "../../../../../utils/httpHeaders";
import { getPrefDynamic } from "../../../../../utils/prefs";
import { parsePatentNumber } from "../../../../patent/PatentNumberNormalizer";
import { normalizePatentNumber } from "../../../../patent/PatentNumberNormalizer";
import { httpJsonGet } from "../_shared/http";
import {
  isEpoConfigured,
  getEpoAccessToken,
  clearEpoTokenCache,
} from "../../../../patent/EpoOAuthClient";
import type { PatentArticle } from "../../../../patent/PatentArticle";

import { epoDocId, firstText } from "./utils";
import { mapLensToPatentArticle } from "./sources";

// === Phase 2: Citation Chain =====================================
// Forward: who cites this patent. Backward: what this patent cites.
// Lens.org preferred (richer citation data); EPO bibliography fallback (backward only).

export async function tracePatentCitations(args: {
  patentNumber: string;
  direction?: "forward" | "backward" | "both";
  maxResults?: number;
}): Promise<any> {
  const parsed = parsePatentNumber(args.patentNumber);
  if (!parsed) {
    return { error: `Could not parse patent number: "${args.patentNumber}".` };
  }
  const direction = args.direction || "both";
  const max = Math.min(args.maxResults ?? 20, 50);

  const lensToken = getPrefDynamic("apis.lens.token") as string;
  if (lensToken) {
    return await tracePatentCitationsLens(parsed, direction, max, lensToken);
  }
  if (isEpoConfigured()) {
    return await tracePatentCitationsEpo(parsed, direction, max);
  }
  return {
    error:
      "Patent citation tracing requires Lens.org token (preferred) or EPO OPS credentials.",
  };
}

export async function tracePatentCitationsLens(
  parsed: { countryCode: string; number: string; kindCode?: string },
  direction: string,
  max: number,
  token: string,
): Promise<any> {
  try {
    const pubNum = `${parsed.countryCode.toUpperCase()}${parsed.number}`;

    let forward: PatentArticle[] = [];
    let backward: PatentArticle[] = [];
    let backwardError: string | undefined;

    if (direction === "forward" || direction === "both") {
      forward = await fetchLensForwardCitations(pubNum, max, token);
    }

    if (direction === "backward" || direction === "both") {
      try {
        backward = await fetchLensBackwardCitations(pubNum, max, token);
      } catch (e: any) {
        // Best-effort: keep forward results even if backward fails.
        backwardError = e.message;
      }
    }

    const noteParts: string[] = [];
    if (direction === "forward" || direction === "both") {
      noteParts.push("Forward citations via Lens.org.");
    }
    if (direction === "backward" || direction === "both") {
      noteParts.push(
        backwardError
          ? `Backward citations failed: ${backwardError}.`
          : "Backward citations via Lens.org (patent's own cited_patent list).",
      );
    }

    return {
      success: true,
      queryPatent: `${parsed.countryCode}${parsed.number}${parsed.kindCode || ""}`,
      direction,
      forwardCount: forward.length,
      backwardCount: backward.length,
      forward,
      backward,
      note: noteParts.join(" "),
    };
  } catch (e: any) {
    return { error: `Lens citation trace failed: ${e.message}` };
  }
}

/** Forward: patents that cite the queried patent. */
async function fetchLensForwardCitations(
  pubNum: string,
  max: number,
  token: string,
): Promise<PatentArticle[]> {
  const body = JSON.stringify({
    query: {
      bool: {
        must: [
          { term: { "citation.cited_patent.publication_number": pubNum } },
        ],
      },
    },
    size: max,
    include: [
      "lens_id",
      "biblio.title",
      "biblio.publication_date",
      "biblio.parties.owners.name",
      "biblio.jurisdiction",
      "biblio.kind_code",
    ],
  });

  let resp: any;
  try {
    resp = await Zotero.HTTP.request(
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
    throw new Error(`Lens forward query HTTP ${status || e.message}`);
  }

  const data = JSON.parse(resp.responseText ?? "");
  return (data.data || [])
    .map((p: any) => mapLensToPatentArticle(p))
    .filter((p: any): p is PatentArticle => p !== null);
}

/** Backward: patents that this patent cites (its own cited_patent list). */
async function fetchLensBackwardCitations(
  pubNum: string,
  max: number,
  token: string,
): Promise<PatentArticle[]> {
  // Query the patent record itself and include its cited_patent array.
  const body = JSON.stringify({
    query: { term: { "biblio.publication_number": pubNum } },
    size: 1,
    include: ["lens_id", "biblio.title", "citation.cited_patent"],
  });

  let resp: any;
  try {
    resp = await Zotero.HTTP.request(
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
    throw new Error(`Lens backward query HTTP ${status || e.message}`);
  }

  const data = JSON.parse(resp.responseText ?? "");
  const patent = (data.data || [])[0];
  if (!patent) return [];

  const cited: any[] = patent.citation?.cited_patent || [];
  const results: PatentArticle[] = [];
  for (const c of cited) {
    if (results.length >= max) break;
    const num = normalizePatentNumber(
      `${c.jurisdiction || ""}${c.publication_number || ""}`.trim(),
    );
    if (!num) continue;
    results.push({
      title: c.title || "",
      authors: "",
      year: c.publication_date ? String(c.publication_date).slice(0, 4) : "",
      abstract: "",
      url: "",
      source: "lens",
      patentNumber: num,
      country: c.jurisdiction || undefined,
    });
  }
  return results;
}

export async function tracePatentCitationsEpo(
  parsed: { countryCode: string; number: string; kindCode?: string },
  direction: string,
  _max: number,
): Promise<any> {
  try {
    const token = await getEpoAccessToken();
    const docId = epoDocId(parsed);
    const url = `https://ops.epo.org/3.2/rest-services/published-data/publication/docdb/${docId}/biblio`;

    const result = await httpJsonGet(url, {
      Accept: "application/xml",
      Authorization: `Bearer ${token}`,
    });

    if (!result.ok && result.status === 401) {
      clearEpoTokenCache();
      return { error: "EPO token rejected (401)." };
    }
    if (!result.ok) {
      return { error: `EPO biblio API error: ${result.status}` };
    }

    const refs = extractEpoReferences(result.body);
    return {
      success: true,
      queryPatent: `${parsed.countryCode}${parsed.number}${parsed.kindCode || ""}`,
      direction,
      backwardCount: refs.length,
      forwardCount: 0,
      backward: refs,
      forward: [],
      note: "Backward citations via EPO bibliography references. Forward citations (who cites this) not available via EPO biblio — use Lens.org.",
    };
  } catch (e: any) {
    return { error: `EPO citation trace failed: ${e.message}` };
  }
}

export function extractEpoReferences(
  xml: string,
): Array<{ patentNumber: string; title?: string }> {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");
    const refs: Array<{ patentNumber: string; title?: string }> = [];
    // EPO references typically in <references-cited>/<reference> or inline <reference>
    const refEls = doc.getElementsByTagName("reference");
    for (let i = 0; i < refEls.length; i++) {
      const el = refEls[i];
      const country =
        el.getAttribute("country") || firstText(el, "country") || "";
      const docNum = firstText(el, "doc-number") || "";
      const kind = firstText(el, "kind") || "";
      if (country && docNum) {
        const num = normalizePatentNumber(`${country}${docNum}${kind}`);
        if (num) refs.push({ patentNumber: num });
      }
    }
    return refs;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\citations: " + e);
    return [];
  }
}

// === Phase 3: Patent ↔ Scholarly Linkage (Lens.org exclusive) ====
// Lens.org uniquely maps patents ↔ scholarly works (cited papers, citing patents).
// No other free API provides this bridge — this is leadero's differentiation.

export async function linkPatentsToPapers(args: {
  patentNumber?: string;
  doi?: string;
  maxResults?: number;
}): Promise<any> {
  const token = getPrefDynamic("apis.lens.token") as string;
  if (!token) {
    return {
      error:
        "link-patents-to-papers requires Lens.org token. Patent↔scholarly linkage is Lens-exclusive (no other free API provides this mapping).",
    };
  }
  if (!args.patentNumber && !args.doi) {
    return { error: "Provide either patentNumber or doi." };
  }
  const max = Math.min(args.maxResults ?? 20, 50);

  try {
    if (args.patentNumber) {
      return await patentToScholarly(args.patentNumber, max, token);
    }
    return await paperToPatents(args.doi!, max, token);
  } catch (e: any) {
    return { error: `Link lookup failed: ${e.message}` };
  }
}

/** Patent → scholarly works it cites. Marks which are in Zotero library. */
export async function patentToScholarly(
  patentNumber: string,
  max: number,
  token: string,
): Promise<any> {
  const parsed = parsePatentNumber(patentNumber);
  if (!parsed) return { error: `Could not parse: ${patentNumber}` };

  // Find patents citing the given publication number, then pivot to their scholarly refs.
  // NOTE: Lens patent record contains `citation.scholarly` array when present.
  // Exact field path needs runtime verification against live Lens response.
  const pubNum = `${parsed.countryCode.toUpperCase()}${parsed.number}`;
  const body = JSON.stringify({
    query: { term: { "biblio.publication_number": pubNum } },
    size: 1,
    include: ["lens_id", "biblio.title", "citation.scholarly"],
  });

  // request() rejects on non-2xx — read status from the exception
  let resp: any;
  try {
    resp = await Zotero.HTTP.request(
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
    return { error: `Lens patent query failed: ${status || e.message}` };
  }

  const data = JSON.parse(resp.responseText ?? "");
  const patent = (data.data || [])[0];
  if (!patent) {
    return {
      error: `Patent not found in Lens: ${patentNumber}. Verify the number is correct.`,
    };
  }

  const scholarlyCitations: any[] =
    patent.citation?.scholarly || patent.scholarly_citations || [];
  const sliced = scholarlyCitations.slice(0, max);
  const inLibrary = await checkScholarlyInLibrary(sliced);

  return {
    success: true,
    patent: patentNumber,
    patentTitle: patent.biblio?.title || "",
    totalScholarlyCitations: scholarlyCitations.length,
    returned: sliced.length,
    citations: sliced.map((c: any) => ({
      doi: c.doi || c.lens_id,
      title: c.title || (c.titles && c.titles[0] && c.titles[0].text),
      authors:
        c.authors || (c.author_names && c.author_names.map((a: any) => a.name)),
      year: c.year,
      inZoteroLibrary: inLibrary.has(c.doi || c.lens_id),
    })),
    inLibraryCount: [...inLibrary.values()].filter(Boolean).length,
  };
}

/** Paper (DOI) → patents that cite it. */
export async function paperToPatents(
  doi: string,
  max: number,
  token: string,
): Promise<any> {
  const cleanDoi = doi.toLowerCase().replace(/^https?:\/\/doi\.org\//, "");
  const body = JSON.stringify({
    query: {
      bool: {
        must: [{ term: { "citation.scholarly.doi": cleanDoi } }],
      },
    },
    size: max,
    include: [
      "lens_id",
      "biblio.title",
      "biblio.publication_date",
      "biblio.parties.owners.name",
      "biblio.jurisdiction",
      "biblio.kind_code",
    ],
  });

  // request() rejects on non-2xx — read status from the exception
  let resp: any;
  try {
    resp = await Zotero.HTTP.request(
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
    return { error: `Lens patent query failed: ${status || e.message}` };
  }

  const data = JSON.parse(resp.responseText ?? "");
  const patents = (data.data || [])
    .map((p: any) => mapLensToPatentArticle(p))
    .filter((p: any): p is PatentArticle => p !== null);

  return {
    success: true,
    paper: doi,
    totalCitingPatents: data.total || patents.length,
    returned: patents.length,
    patents,
  };
}

/** Check which DOIs/lens_ids are already in the Zotero library. */
export async function checkScholarlyInLibrary(
  citations: any[],
): Promise<Map<string, boolean>> {
  const result = new Map<string, boolean>();
  try {
    for (const c of citations) {
      const doi = c.doi || c.lens_id;
      if (!doi) continue;
      const s = new Zotero.Search();
      // Deliberately NOT scoped to the user library — dedup should also
      // flag papers already saved in group libraries.
      s.addCondition("DOI", "is", doi);
      s.addCondition("itemType", "isNot", "attachment");
      const ids = await s.search();
      result.set(doi, ids.length > 0);
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\citations: " + e);
    // best-effort: empty on failure
  }
  return result;
}
