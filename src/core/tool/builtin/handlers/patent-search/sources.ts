/** Per-source patent search handlers and response mappers.
 *
 * USPTO ODP / EPO OPS / Lens.org / PQAI / JPO / KIPRIS.
 * Each source has: searchXxx(args) -> SourceResult and mapXxxToPatentArticle.
 * EPO additionally exposes parseEpoXmlResponse + element helpers for reuse
 * by details.ts (family/legal-status responses share the XML shape).
 */

import { LEADERO_HTTP_HEADERS } from "../../../../../utils/httpHeaders";
import { getPrefDynamic } from "../../../../../utils/prefs";
import { normalizePatentNumber } from "../../../../patent/PatentNumberNormalizer";
import { httpJsonGet } from "../_shared/http";
import {
  isEpoConfigured,
  getEpoAccessToken,
  clearEpoTokenCache,
} from "../../../../patent/EpoOAuthClient";
import type {
  PatentArticle,
  PatentLegalStatus,
} from "../../../../patent/PatentArticle";

import type { PatentSearchParams, SourceResult } from "./utils";
import { firstText, parseDateRange } from "./utils";

// === USPTO ODP (Patent File Wrapper Search) ======================
//
// Endpoint verified live 2026-06: GET https://api.uspto.gov/api/v1/patent/applications/search
// Auth: X-Api-Key header (register at https://data.uspto.gov/apis/getting-started).
// From 2026-06-18 ODP requires USPTO.gov account sign-in.
//
// IMPORTANT SCOPE: this endpoint covers pending US patent APPLICATIONS
// (file-wrapper / bibliographic data) filed on or after 2001-01-01.
// Granted US patents are not available via ODP API as of 2026-06
// (the legacy PatentsView endpoints 301-redirect to the ODP transition guide).
// For granted patents, configure EPO OPS or Lens.org.
//
// Response shape: the ODP API is in flux — extract fields defensively.

export async function searchUspto(
  args: PatentSearchParams,
): Promise<SourceResult> {
  const apiKey = getPrefDynamic("apis.uspto.apiKey") as string;
  if (!apiKey) {
    return {
      patents: [],
      error:
        "USPTO ODP requires an API key (apis.uspto.apiKey). Register at https://data.uspto.gov/apis/getting-started. Note: ODP covers pending US applications (post-2001); for granted patents use EPO/Lens.",
    };
  }
  try {
    const max = Math.min(args.maxResults || 25, 50);

    // ODP application search uses simple query params.
    // Build a combined text query for keyword + assignee + inventor.
    const queryParts: string[] = [];
    if (args.query) queryParts.push(args.query);
    if (args.assignee) queryParts.push(`assignee:${args.assignee}`);
    if (args.inventor) queryParts.push(`inventor:${args.inventor}`);
    const q = queryParts.join(" ");

    const url =
      `https://api.uspto.gov/api/v1/patent/applications/search` +
      `?query=${encodeURIComponent(q)}` +
      `&start=0&rows=${max}`;

    const result = await httpJsonGet(url, { "X-Api-Key": apiKey });

    if (!result.ok && (result.status === 401 || result.status === 403)) {
      return {
        patents: [],
        error: `USPTO auth failed (${result.status}). Check apis.uspto.apiKey.`,
      };
    }
    if (!result.ok && result.status === 429) {
      return {
        patents: [],
        error:
          "USPTO rate limit reached. See https://data.uspto.gov/apis/getting-started for current quota.",
      };
    }
    if (!result.ok) {
      return { patents: [], error: `USPTO API error: ${result.status}` };
    }

    const data = JSON.parse(result.body);
    // ODP response shape variations: patents / results / applications / items
    const rawPatents: any[] =
      data.patents || data.results || data.applications || data.items || [];

    const patents = rawPatents
      .map((p) => mapUsptoToPatentArticle(p))
      .filter((p: any): p is PatentArticle => p !== null);

    return { patents };
  } catch (e: any) {
    return { patents: [], error: `USPTO search failed: ${e.message}` };
  }
}

export function mapUsptoToPatentArticle(p: any): PatentArticle | null {
  // ODP application field names use snake_case with app_ prefix in some responses;
  // legacy PatentsView field names (patent_*) appear in others. Support both.
  const appNum =
    p.patent_number ||
    p.app_number ||
    p.applicationNumber ||
    p.appApplicationNumber ||
    "";
  // If the value already includes a country prefix (e.g. "US-9999999-B2"), don't re-prepend.
  const hasPrefix = /^[A-Za-z]{2}[-\s]?\d/.test(String(appNum));
  const rawNumber = appNum
    ? hasPrefix
      ? String(appNum)
      : `US${String(appNum)}`
    : "";
  const patentNumber = normalizePatentNumber(rawNumber);
  if (!patentNumber) return null;

  const title =
    p.patent_title ||
    p.app_title ||
    p.inventionTitle ||
    p.appInventionTitle ||
    "";
  const abstract =
    p.patent_abstract || p.app_abstract || p.briefSummaryText || "";

  const inventorsRaw: any[] =
    p.inventors || p.app_inventors || p.inventorsList || [];
  const inventors = inventorsRaw
    .map((inv: any) => {
      if (typeof inv === "string") return inv;
      return `${inv.inventor_first_name || inv.firstName || ""} ${inv.inventor_last_name || inv.lastName || ""}`.trim();
    })
    .filter(Boolean);

  const assigneesRaw: any[] =
    p.assignees || p.app_assignees || p.assigneesList || [];
  const assignees = assigneesRaw
    .map((a: any) => {
      if (typeof a === "string") return a;
      return (
        a.assignee_organization ||
        a.name ||
        `${a.assignee_individual_first_name || ""} ${a.assignee_individual_last_name || ""}`.trim()
      );
    })
    .filter(Boolean);

  const cpcsRaw: any[] = p.cpcs || p.cpcSubclasses || [];
  const cpcClass = cpcsRaw
    .map((c: any) =>
      typeof c === "string"
        ? c
        : c.cpc_group_id || c.cpcSubclassId || c.classification || "",
    )
    .filter(Boolean);

  const date =
    p.patent_date || p.app_filing_date || p.filingDate || p.appFilingDate || "";
  const year = date ? new Date(date).getFullYear() : "";

  // Application stage → rough legal status. Granted status not reliable here.
  let legalStatus: PatentLegalStatus = "pending";
  if (p.app_status || p.applicationStatus) {
    const status = String(p.app_status || p.applicationStatus).toLowerCase();
    if (status.includes("grant") || status.includes("issue"))
      legalStatus = "active";
    else if (status.includes("abandon") || status.includes("withdraw"))
      legalStatus = "withdrawn";
  }

  return {
    title,
    authors: inventors.join(", "),
    year: year || "",
    abstract,
    url: `https://patents.google.com/patent/US${String(appNum)}`,
    source: "uspto-odp",
    patentNumber,
    patentNumberRaw: rawNumber,
    applicant: assignees[0] || "",
    inventors,
    cpcClass,
    country: "US",
    authority: "USPTO",
    publicationDate: date,
    legalStatus,
    // ODP covers pending applications; granted-patent PDF URL is not derivable from app number.
    // Use Google Patents page as a stable viewer link (no direct PDF for pending apps).
  };
}

// === EPO OPS (OAuth2 + XML) ======================================
//
// Global coverage (1.5B+ patents). Requires free OAuth2 credentials
// (https://developers.epo.org). Returns XML exchange documents parsed
// via native DOMParser (no third-party XML lib — avoids Gecko closure
    // document trap, see PubMed handler in handlers/academic-search/sources.ts:733).

export async function searchEpo(
  args: PatentSearchParams,
): Promise<SourceResult> {
  if (!isEpoConfigured()) {
    return {
      patents: [],
      error:
        "EPO OPS requires OAuth credentials. Set apis.epo.consumerKey and apis.epo.consumerSecret in preferences.",
    };
  }
  try {
    const token = await getEpoAccessToken();
    const max = Math.min(args.maxResults || 25, 50);

    // Build CQL query
    const cqlParts: string[] = [];
    if (args.query) {
      cqlParts.push(`(ti="${args.query}" or ab="${args.query}")`);
    }
    if (args.assignee) cqlParts.push(`pa="${args.assignee}"`);
    if (args.inventor) cqlParts.push(`in="${args.inventor}"`);
    if (args.cpcClass) cqlParts.push(`cpc="${args.cpcClass}"`);
    const cql = cqlParts.join(" and ") || 'ti=""';

    // range=1-N for pagination (EPO uses 1-based inclusive ranges)
    const url =
      `https://ops.epo.org/3.2/rest-services/published-data/search` +
      `?q=${encodeURIComponent(cql)}&range=1-${max}`;

    const result = await httpJsonGet(url, {
      Accept: "application/xml",
      Authorization: `Bearer ${token}`,
    });

    if (!result.ok && result.status === 401) {
      // Token invalid/expired — clear cache so next call refreshes
      clearEpoTokenCache();
      return {
        patents: [],
        error: "EPO token rejected (401). Credentials may be invalid.",
      };
    }
    if (!result.ok && result.status === 403) {
      return {
        patents: [],
        error:
          "EPO quota exceeded (weekly 4GB limit) or insufficient permissions.",
      };
    }
    if (!result.ok) {
      return { patents: [], error: `EPO API error: ${result.status}` };
    }

    const patents = parseEpoXmlResponse(result.body);
    return { patents };
  } catch (e: any) {
    return { patents: [], error: `EPO search failed: ${e.message}` };
  }
}

export function parseEpoXmlResponse(xml: string): PatentArticle[] {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");
    // EPO uses <exchange-document> elements; some responses use <document>
    let docEls = doc.getElementsByTagName("exchange-document");
    if (docEls.length === 0) {
      docEls = doc.getElementsByTagName("document");
    }

    const patents: PatentArticle[] = [];
    for (let i = 0; i < docEls.length; i++) {
      const p = mapEpoDocToPatentArticle(docEls[i]);
      if (p) patents.push(p);
    }
    return patents;
  } catch {
    return [];
  }
}

export function mapEpoDocToPatentArticle(el: Element): PatentArticle | null {
  try {
    // Country / doc-number / kind as attributes OR child elements
    const country =
      el.getAttribute("country") || firstText(el, "country") || "";
    const docNumber = firstText(el, "doc-number") || "";
    const kind = firstText(el, "kind") || "";
    const rawNumber = `${country}${docNumber}${kind}`;
    const patentNumber = normalizePatentNumber(rawNumber);
    if (!patentNumber) return null;

    const title = firstText(el, "invention-title") || "";
    const abstract = firstText(el, "abstract") || "";

    const applicants = collectEpoNames(el, "applicant");
    const inventors = collectEpoNames(el, "inventor");
    const ipcClass = collectEpoClass(el, "classification-ipcr");
    const cpcClass = collectEpoClass(el, "classification-cpc");

    // publication date: EPO stores as YYYYMMDD in <date> under publication-reference
    const rawDate = firstText(el, "date") || "";
    let publicationDate = "";
    if (rawDate.length === 8 && /^\d{8}$/.test(rawDate)) {
      publicationDate = `${rawDate.substring(0, 4)}-${rawDate.substring(4, 6)}-${rawDate.substring(6, 8)}`;
    }

    return {
      title,
      authors: inventors.join(", "),
      year: publicationDate ? publicationDate.substring(0, 4) : "",
      abstract,
      url: `https://register.epo.org/application?number=${country}${docNumber}`,
      source: "epo-ops",
      patentNumber,
      patentNumberRaw: rawNumber,
      applicant: applicants[0] || "",
      inventors,
      ipcClass: ipcClass.length ? ipcClass : undefined,
      cpcClass: cpcClass.length ? cpcClass : undefined,
      country: country || "EP",
      authority: "EPO",
      publicationDate,
      // Accurate legal status needs separate EPO legal-status endpoint (Phase 2)
      legalStatus: "unknown",
    };
  } catch {
    return null;
  }
}

/** Collect applicant/inventor names from EPO parties structure. */
export function collectEpoNames(parent: Element, tag: string): string[] {
  const els = parent.getElementsByTagName(tag);
  const names: string[] = [];
  for (let i = 0; i < els.length; i++) {
    // Name may be in <name>, <applicant-name>, or <inventor-name>
    const nameEl =
      els[i].getElementsByTagName("name")[0] ||
      els[i].getElementsByTagName(`${tag}-name`)[0];
    const name = nameEl?.textContent?.trim();
    if (name) names.push(name);
  }
  return names;
}

/** Collect classification codes (IPC/CPC) as text. */
export function collectEpoClass(parent: Element, tag: string): string[] {
  const els = parent.getElementsByTagName(tag);
  const classes: string[] = [];
  for (let i = 0; i < els.length; i++) {
    const text = els[i].textContent?.trim();
    if (text) classes.push(text);
  }
  return classes;
}

// === Lens.org (Phase 1.5) ========================================
//
// Unique value: patent↔scholarly citation linkage (Phase 3 foundation).
// REST + Bearer token. POST https://api.lens.org/patent/search with
// Elasticsearch-style bool query body.
// NOTE: Field paths based on Lens.org Patent API docs; verify in Zotero runtime.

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

    const response = await Zotero.HTTP.request(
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

    if (response.status === 401 || response.status === 403) {
      return {
        patents: [],
        error: `Lens.org auth failed: ${response.status}. Check token.`,
      };
    }
    if (response.status === 429) {
      return {
        patents: [],
        error: "Lens.org rate limit reached (free tier: 10/min).",
      };
    }
    if (response.status >= 400) {
      return { patents: [], error: `Lens.org API error: ${response.status}` };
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

export async function searchJpo(
  _args: PatentSearchParams,
): Promise<SourceResult> {
  const key = getPrefDynamic("apis.jpo.apiKey") as string;
  if (!key) {
    return {
      patents: [],
      error:
        "JPO has no public search API. For JP patents use EPO OPS or Lens.org (both cover JP). The apis.jpo.apiKey field is reserved pending any future JPO public API.",
    };
  }
  return {
    patents: [],
    error:
      "JPO search not implemented — no public REST search endpoint exists as of 2026-06. Use EPO OPS or Lens.org for JP patent coverage.",
  };
}

// === KIPRIS (Korea Intellectual Property Rights Information Service) =
//
// KIPRIS Plus Open API (http://plus.kipris.or.kr/openapi/rest/).
// Free registration; key passed as `accesskey` query param.
//
// Endpoint used: patentBiblioSummaryInfoSearchQuery
//   GET http://plus.kipris.or.kr/openapi/rest/patentntcl/patentBiblioSummaryInfoSearchQuery
//     ?accesskey=KEY&query=Q&docsStart=1&docsCount=N&sortSpec=AD (filing date desc)
//
// Response: XML. Root <PatentBiblioSummaryInfo> wraps repeated
//   <PatentBiblioSummaryInfo item="..."> records, each containing:
//     <ApplicantNumber> <ApplicantName> <ApplicationNumber> <ApplicationDate>
//     <BigDrawing> <ClaimNum> <DocName> <Inventor> <OpenDate> <OpenNumber>
//     <PatentDocNumber> <PublicationDate> <PublicationNumber> <RegisterDate>
//     <RegisterNumber> <RegisterStatus> <Summary> <Title>
//   Field availability varies per record (some only have Open/Publication,
//   some only Register). We pick whichever exists.
//
// Scope: KR patents + utility models + some foreign via KIPRIS portal DB.

export async function searchKipris(
  args: PatentSearchParams,
): Promise<SourceResult> {
  const key = getPrefDynamic("apis.kipris.apiKey") as string;
  if (!key) {
    return {
      patents: [],
      error:
        "KIPRIS API requires a key (apis.kipris.apiKey). Register free at http://plus.kipris.or.kr/openapi/",
    };
  }
  try {
    const max = Math.min(args.maxResults || 25, 50);
    const params = new URLSearchParams();
    params.set("accesskey", key);
    params.set("query", args.query || "");
    params.set("docsStart", "1");
    params.set("docsCount", String(max));
    params.set("sortSpec", "AD"); // Application Date desc

    const url = `http://plus.kipris.or.kr/openapi/rest/patentntcl/patentBiblioSummaryInfoSearchQuery?${params.toString()}`;

    const result = await httpJsonGet(url);

    if (!result.ok && (result.status === 401 || result.status === 403)) {
      return {
        patents: [],
        error: `KIPRIS auth failed (${result.status}). Check apis.kipris.apiKey.`,
      };
    }
    if (!result.ok && result.status === 429) {
      return {
        patents: [],
        error:
          "KIPRIS rate limit reached (free tier: 1000 req/day). See http://plus.kipris.or.kr/openapi/",
      };
    }
    if (!result.ok) {
      return { patents: [], error: `KIPRIS API error: ${result.status}` };
    }

    const patents = parseKiprisXmlResponse(result.body);
    return { patents };
  } catch (e: any) {
    return { patents: [], error: `KIPRIS search failed: ${e.message}` };
  }
}

/** Parse KIPRIS XML response into PatentArticle[]. */
export function parseKiprisXmlResponse(xml: string): PatentArticle[] {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");
    const records = doc.getElementsByTagName(
      "PatentBiblioSummaryInfo",
    ) as HTMLCollectionOf<Element>;
    const patents: PatentArticle[] = [];
    for (let i = 0; i < records.length; i++) {
      const el = records[i];
      // Skip the root wrapper element (no `item` attribute, no children of interest)
      if (!el.getAttribute("item") && el.getElementsByTagName("Title").length === 0) {
        continue;
      }
      const p = mapKiprisToPatentArticle(el);
      if (p) patents.push(p);
    }
    return patents;
  } catch {
    return [];
  }
}

/** Map a single KIPRIS <PatentBiblioSummaryInfo item=""> element. */
export function mapKiprisToPatentArticle(el: Element): PatentArticle | null {
  try {
    // Prefer registration number → publication number → application number.
    // KIPRIS Korean numbers: 10-YYYY-NNNNNN (patent), 20-YYYY-NNNNNN (utility).
    const regNum = firstText(el, "RegisterNumber");
    const pubNum = firstText(el, "PublicationNumber") || firstText(el, "OpenNumber");
    const appNum = firstText(el, "ApplicationNumber");
    const rawNumber = regNum || pubNum || appNum || "";
    if (!rawNumber) return null;

    // Country: KR for KIPRIS by default. Numbers may or may not carry prefix.
    const patentNumber = normalizePatentNumber(`KR${String(rawNumber).replace(/^KR/i, "")}`);

    const title = firstText(el, "Title");
    const abstract = firstText(el, "Summary");
    const applicantName = firstText(el, "ApplicantName");
    const inventorRaw = firstText(el, "Inventor");
    // KIPRIS packs inventors as a single text string separated by `|` or `;`.
    const inventors = inventorRaw
      ? inventorRaw
          .split(/[|;]\s*|\^\s*/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    // Dates: YYYYMMDD format in KIPRIS (e.g. 20200101).
    const filingDate = normalizeKiprisDate(firstText(el, "ApplicationDate"));
    const publicationDate =
      normalizeKiprisDate(firstText(el, "PublicationDate")) ||
      normalizeKiprisDate(firstText(el, "OpenDate"));
    const grantDate = normalizeKiprisDate(firstText(el, "RegisterDate"));

    const regStatus = firstText(el, "RegisterStatus");
    let legalStatus: PatentLegalStatus = "unknown";
    if (regStatus) {
      const s = regStatus.toLowerCase();
      if (s.includes("등록") || s.includes("register") || s.includes("granted")) {
        legalStatus = "active";
      } else if (
        s.includes("거절") ||
        s.includes("취하") ||
        s.includes("포기") ||
        s.includes("reject") ||
        s.includes("withdraw") ||
        s.includes("abandon")
      ) {
        legalStatus = "withdrawn";
      } else if (s.includes("소멸") || s.includes("lapse") || s.includes("expired")) {
        legalStatus = "expired";
      } else if (s.includes("공개") || s.includes("public") || s.includes("pending")) {
        legalStatus = "pending";
      }
    }

    const year = (filingDate || publicationDate || "").substring(0, 4);

    return {
      title,
      authors: inventors.join(", "),
      year: year || "",
      abstract,
      url: patentNumber
        ? `https://patents.google.com/patent/${patentNumber}`
        : "http://plus.kipris.or.kr/portal/search/kipaResult.do",
      source: "kipris",
      patentNumber: patentNumber || rawNumber,
      patentNumberRaw: rawNumber,
      applicationNumber: appNum,
      applicant: applicantName,
      inventors,
      country: "KR",
      authority: "KIPRIS",
      filingDate,
      publicationDate,
      grantDate,
      legalStatus,
    };
  } catch {
    return null;
  }
}

/** Normalize KIPRIS date YYYYMMDD → YYYY-MM-DD. Empty/invalid → "". */
function normalizeKiprisDate(raw: string): string {
  if (!raw) return "";
  const digits = raw.replace(/\D/g, "");
  if (digits.length === 8) {
    return `${digits.substring(0, 4)}-${digits.substring(4, 6)}-${digits.substring(6, 8)}`;
  }
  if (digits.length === 4) return digits; // year only
  return raw;
}
