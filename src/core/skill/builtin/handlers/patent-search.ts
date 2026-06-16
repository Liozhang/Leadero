/** Patent search skill handlers.
 *
 * Independent from academic-search.ts because patents differ fundamentally:
 * - No DOI; dedup by normalized patent number (see PatentDeduplicator)
 * - Unique fields: CPC/IPC classification, legal status, assignee, family
 * - EPO requires OAuth2 (see EpoOAuthClient, Step 4)
 *
 * Reuses low-level infrastructure: Zotero.HTTP.request + LEADERO_HTTP_HEADERS
 * + errorDelayMax:0 + timeout 30000 pattern from academic-search.ts.
 */

import { LEADERO_HTTP_HEADERS } from "../../../../utils/httpHeaders";
import { getPrefDynamic } from "../../../../utils/prefs";
import { deduplicatePatents } from "../../../patent/PatentDeduplicator";
import { normalizePatentNumber, parsePatentNumber } from "../../../patent/PatentNumberNormalizer";
import { isEpoConfigured, getEpoAccessToken, clearEpoTokenCache } from "../../../patent/EpoOAuthClient";
import type { PatentArticle, PatentLegalStatus, PatentSource } from "../../../patent/PatentArticle";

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

// ── Handlers ───────────────────────────────────────────────────────

const handlers = {
  /**
   * Multi-source patent search with patentNumber-based deduplication.
   * Dispatches to per-source handlers, merges, deduplicates, slices to max.
   */
  async searchPatents(args: PatentSearchParams): Promise<any> {
    const sources = this.resolveSources(args.sources);
    const max = Math.min(args.maxResults || 20, 50);

    if (sources.length === 0) {
      return {
        total: 0,
        returned: 0,
        sourcesQueried: [],
        patents: [],
        error:
          "No patent sources configured. As of 2026-06, all major patent APIs require credentials. Configure at least one in Preferences → API Keys → Patent Search: USPTO ODP (key from https://data.uspto.gov/apis/getting-started), EPO OPS (https://developers.epo.org), Lens.org (https://www.lens.org), or PQAI (free academic token: sam@projectpq.ai).",
      };
    }

    // Over-fetch per source so dedup can drop duplicates while still filling max.
    const perSource = Math.min(max + 10, 50);

    const tasks = sources.map((src) =>
      this.callPatentAPI(src, { ...args, maxResults: perSource })
    );
    const settled = await Promise.allSettled(tasks);

    const allPatents: PatentArticle[] = [];
    const errors: string[] = [];
    settled.forEach((r, i) => {
      if (r.status === "fulfilled") {
        if (r.value.error) {
          errors.push(`${sources[i]}: ${r.value.error}`);
        } else {
          allPatents.push(...r.value.patents);
        }
      } else {
        errors.push(`${sources[i]}: ${(r.reason as Error)?.message || "rejected"}`);
      }
    });

    const deduped = deduplicatePatents(allPatents).slice(0, max);

    return {
      total: deduped.length,
      returned: deduped.length,
      sourcesQueried: sources,
      ...(errors.length ? { errors } : {}),
      patents: deduped,
    };
  },

  resolveSources(requested?: PatentSource[]): PatentSource[] {
    if (requested && requested.length) return requested;
    // Default: every source that has its credentials configured.
    // As of 2026-06, all major patent APIs require credentials (no anonymous tier).
    // If none configured, returns empty array; caller surfaces a unified hint.
    const sources: PatentSource[] = [];
    if (getPrefDynamic("apis.uspto.apiKey")) sources.push("uspto-odp");
    if (isEpoConfigured()) sources.push("epo-ops");
    if (getPrefDynamic("apis.lens.token")) sources.push("lens");
    if (getPrefDynamic("apis.pqai.token")) sources.push("pqai");
    // JPO/KIPRIS stubs pending endpoint verification.
    return sources;
  },

  async callPatentAPI(source: string, args: PatentSearchParams): Promise<SourceResult> {
    switch (source) {
      case "uspto-odp":
        return this.searchUspto(args);
      case "epo-ops":
        return this.searchEpo(args);
      case "lens":
        return this.searchLens(args);
      case "pqai":
        return this.searchPqai(args);
      case "jpo":
        return this.searchJpo(args);
      case "kipris":
        return this.searchKipris(args);
      default:
        return { patents: [], error: `Unknown source: ${source}` };
    }
  },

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

  async searchUspto(args: PatentSearchParams): Promise<SourceResult> {
    const apiKey = getPrefDynamic("apis.uspto.apiKey") as string;
    if (!apiKey) {
      return {
        patents: [],
        error: "USPTO ODP requires an API key (apis.uspto.apiKey). Register at https://data.uspto.gov/apis/getting-started. Note: ODP covers pending US applications (post-2001); for granted patents use EPO/Lens.",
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

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          "X-Api-Key": apiKey,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401 || response.status === 403) {
        return { patents: [], error: `USPTO auth failed (${response.status}). Check apis.uspto.apiKey.` };
      }
      if (response.status === 429) {
        return { patents: [], error: "USPTO rate limit reached. See https://data.uspto.gov/apis/getting-started for current quota." };
      }
      if (response.status >= 400) {
        return { patents: [], error: `USPTO API error: ${response.status}` };
      }

      const data = JSON.parse(response.responseText ?? "");
      // ODP response shape variations: patents / results / applications / items
      const rawPatents: any[] =
        data.patents || data.results || data.applications || data.items || [];

      const patents = rawPatents
        .map((p) => this.mapUsptoToPatentArticle(p))
        .filter((p: any): p is PatentArticle => p !== null);

      return { patents };
    } catch (e: any) {
      return { patents: [], error: `USPTO search failed: ${e.message}` };
    }
  },

  mapUsptoToPatentArticle(p: any): PatentArticle | null {
    // ODP application field names use snake_case with app_ prefix in some responses;
    // legacy PatentsView field names (patent_*) appear in others. Support both.
    const appNum =
      p.patent_number || p.app_number || p.applicationNumber || p.appApplicationNumber || "";
    // If the value already includes a country prefix (e.g. "US-9999999-B2"), don't re-prepend.
    const hasPrefix = /^[A-Za-z]{2}[-\s]?\d/.test(String(appNum));
    const rawNumber = appNum ? (hasPrefix ? String(appNum) : `US${String(appNum)}`) : "";
    const patentNumber = normalizePatentNumber(rawNumber);
    if (!patentNumber) return null;

    const title = p.patent_title || p.app_title || p.inventionTitle || p.appInventionTitle || "";
    const abstract = p.patent_abstract || p.app_abstract || p.briefSummaryText || "";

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
        return a.assignee_organization || a.name ||
          `${a.assignee_individual_first_name || ""} ${a.assignee_individual_last_name || ""}`.trim();
      })
      .filter(Boolean);

    const cpcsRaw: any[] = p.cpcs || p.cpcSubclasses || [];
    const cpcClass = cpcsRaw
      .map((c: any) =>
        typeof c === "string" ? c : (c.cpc_group_id || c.cpcSubclassId || c.classification || "")
      )
      .filter(Boolean);

    const date = p.patent_date || p.app_filing_date || p.filingDate || p.appFilingDate || "";
    const year = date ? new Date(date).getFullYear() : "";

    // Application stage → rough legal status. Granted status not reliable here.
    let legalStatus: PatentLegalStatus = "pending";
    if (p.app_status || p.applicationStatus) {
      const status = String(p.app_status || p.applicationStatus).toLowerCase();
      if (status.includes("grant") || status.includes("issue")) legalStatus = "active";
      else if (status.includes("abandon") || status.includes("withdraw")) legalStatus = "withdrawn";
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
  },

  // === EPO OPS (OAuth2 + XML) ======================================
  //
  // Global coverage (1.5B+ patents). Requires free OAuth2 credentials
  // (https://developers.epo.org). Returns XML exchange documents parsed
  // via native DOMParser (no third-party XML lib — avoids Gecko closure
  // document trap, see PubMed handler in academic-search.ts:737).

  async searchEpo(args: PatentSearchParams): Promise<SourceResult> {
    if (!isEpoConfigured()) {
      return {
        patents: [],
        error: "EPO OPS requires OAuth credentials. Set apis.epo.consumerKey and apis.epo.consumerSecret in preferences.",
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

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/xml",
          Authorization: `Bearer ${token}`,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401) {
        // Token invalid/expired — clear cache so next call refreshes
        clearEpoTokenCache();
        return { patents: [], error: "EPO token rejected (401). Credentials may be invalid." };
      }
      if (response.status === 403) {
        return { patents: [], error: "EPO quota exceeded (weekly 4GB limit) or insufficient permissions." };
      }
      if (response.status >= 400) {
        return { patents: [], error: `EPO API error: ${response.status}` };
      }

      const patents = this.parseEpoXmlResponse(response.responseText || "");
      return { patents };
    } catch (e: any) {
      return { patents: [], error: `EPO search failed: ${e.message}` };
    }
  },

  parseEpoXmlResponse(xml: string): PatentArticle[] {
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
        const p = this.mapEpoDocToPatentArticle(docEls[i]);
        if (p) patents.push(p);
      }
      return patents;
    } catch {
      return [];
    }
  },

  mapEpoDocToPatentArticle(el: Element): PatentArticle | null {
    try {
      // Country / doc-number / kind as attributes OR child elements
      const country =
        el.getAttribute("country") ||
        this.firstText(el, "country") ||
        "";
      const docNumber = this.firstText(el, "doc-number") || "";
      const kind = this.firstText(el, "kind") || "";
      const rawNumber = `${country}${docNumber}${kind}`;
      const patentNumber = normalizePatentNumber(rawNumber);
      if (!patentNumber) return null;

      const title = this.firstText(el, "invention-title") || "";
      const abstract = this.firstText(el, "abstract") || "";

      const applicants = this.collectEpoNames(el, "applicant");
      const inventors = this.collectEpoNames(el, "inventor");
      const ipcClass = this.collectEpoClass(el, "classification-ipcr");
      const cpcClass = this.collectEpoClass(el, "classification-cpc");

      // publication date: EPO stores as YYYYMMDD in <date> under publication-reference
      const rawDate = this.firstText(el, "date") || "";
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
  },

  /** Get trimmed text content of first descendant tag. */
  firstText(parent: Element, tag: string): string {
    const el = parent.getElementsByTagName(tag)[0];
    return el?.textContent?.trim() || "";
  },

  /** Collect applicant/inventor names from EPO parties structure. */
  collectEpoNames(parent: Element, tag: string): string[] {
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
  },

  /** Collect classification codes (IPC/CPC) as text. */
  collectEpoClass(parent: Element, tag: string): string[] {
    const els = parent.getElementsByTagName(tag);
    const classes: string[] = [];
    for (let i = 0; i < els.length; i++) {
      const text = els[i].textContent?.trim();
      if (text) classes.push(text);
    }
    return classes;
  },

  // === Lens.org (Phase 1.5) ========================================
  //
  // Unique value: patent↔scholarly citation linkage (Phase 3 foundation).
  // REST + Bearer token. POST https://api.lens.org/patent/search with
  // Elasticsearch-style bool query body.
  // NOTE: Field paths based on Lens.org Patent API docs; verify in Zotero runtime.

  async searchLens(args: PatentSearchParams): Promise<SourceResult> {
    const token = getPrefDynamic("apis.lens.token") as string;
    if (!token) {
      return { patents: [], error: "Lens.org requires an API token. Set apis.lens.token in preferences." };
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
          "lens_id", "biblio.publication_date", "biblio.title",
          "abstract.text",
          "biblio.parties.inventors.name", "biblio.parties.owners.name",
          "biblio.classifications.ipc.class", "biblio.classifications.cpc.class",
          "biblio.jurisdiction", "biblio.kind_code",
        ],
      });

      const response = await Zotero.HTTP.request("POST", "https://api.lens.org/patent/search", {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        body,
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401 || response.status === 403) {
        return { patents: [], error: `Lens.org auth failed: ${response.status}. Check token.` };
      }
      if (response.status === 429) {
        return { patents: [], error: "Lens.org rate limit reached (free tier: 10/min)." };
      }
      if (response.status >= 400) {
        return { patents: [], error: `Lens.org API error: ${response.status}` };
      }

      const data = JSON.parse(response.responseText ?? "");
      const rawPatents: any[] = data.data || [];

      const patents = rawPatents
        .map((p) => this.mapLensToPatentArticle(p))
        .filter((p: any): p is PatentArticle => p !== null);
      return { patents };
    } catch (e: any) {
      return { patents: [], error: `Lens search failed: ${e.message}` };
    }
  },

  mapLensToPatentArticle(p: any): PatentArticle | null {
    const biblio = p.biblio || {};

    // Lens uses lens_id; jurisdiction + kind_code help reconstruct patent number.
    // Without explicit patent_number field, we derive a best-effort id.
    const jurisdiction = biblio.jurisdiction || "";
    const kindCode = biblio.kind_code || "";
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
    const abstract = biblio.abstract?.[0]?.text || (p.abstract && p.abstract.text) || "";

    const inventors = (biblio.parties?.inventors || []).map((i: any) => i.name).filter(Boolean);
    const owners = (biblio.parties?.owners || []).map((o: any) => o.name).filter(Boolean);

    const ipcClass = (biblio.classifications?.ipc || []).map((c: any) => c.class).filter(Boolean);
    const cpcClass = (biblio.classifications?.cpc || []).map((c: any) => c.class).filter(Boolean);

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
  },

  // === PQAI (Phase 1.5) ============================================
  //
  // PQAI semantic prior-art search. Endpoint verified live 2026-06:
  // GET https://api.projectpq.ai/search/102/?q=...&n=...&type=patent&token=...
  // Token required (free for academic/non-commercial — email sam@projectpq.ai).
  // Per the 35 USC §102 prior-art search route. Returns JSON {results:[...]}.
  // Patent detail: GET /patents/{pn}?token=...

  async searchPqai(args: PatentSearchParams): Promise<SourceResult> {
    const token = getPrefDynamic("apis.pqai.token") as string;
    if (!token) {
      return {
        patents: [],
        error: "PQAI requires an API token (apis.pqai.token). Request free academic token at sam@projectpq.ai.",
      };
    }
    try {
      const max = Math.min(args.maxResults || 10, 25);
      const params = new URLSearchParams();
      params.set("q", args.query || "");
      params.set("n", String(max));
      params.set("type", "patent");
      params.set("token", token);
      if (args.dateRange) {
        const [from, to] = this.parseDateRange(args.dateRange);
        if (from) params.set("after", from);
        if (to) params.set("before", to);
      }

      const url = `https://api.projectpq.ai/search/102/?${params.toString()}`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: { Accept: "application/json", ...LEADERO_HTTP_HEADERS },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401) {
        return { patents: [], error: "PQAI token rejected. Check apis.pqai.token (free academic token: email sam@projectpq.ai)." };
      }
      if (response.status === 429) {
        return { patents: [], error: "PQAI rate limit reached. Free academic tier is low; see https://projectpq.ai for paid plans." };
      }
      if (response.status >= 400) {
        return { patents: [], error: `PQAI API error: ${response.status}` };
      }

      const data = JSON.parse(response.responseText ?? "");
      const rawPatents: any[] =
        data.results || data.patents || (Array.isArray(data) ? data : []);

      const patents = rawPatents
        .map((p) => this.mapPqaiToPatentArticle(p))
        .filter((p: any): p is PatentArticle => p !== null);
      return { patents };
    } catch (e: any) {
      return { patents: [], error: `PQAI search failed: ${e.message}` };
    }
  },

  mapPqaiToPatentArticle(p: any): PatentArticle | null {
    // PQAI returns `pn` as the canonical publication number; avoid generic `id`
    // (may be internal UUID that fails normalization and gets silently dropped).
    const rawNumber = p.pn || p.publication_number || p.patentNumber || "";
    const patentNumber = normalizePatentNumber(rawNumber);
    if (!patentNumber) return null;

    return {
      title: p.title || "",
      authors: (p.inventors || []).join(", "),
      year: p.year || (p.publicationDate ? String(p.publicationDate).substring(0, 4) : ""),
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
  },

  // === JPO (Phase 1.5 — stub, needs API endpoint verification) =====
  // JPO API (https://www.jpo.go.jp) trial basis since 2022-01.
  // Endpoint details unclear; full implementation requires testing.

  async searchJpo(_args: PatentSearchParams): Promise<SourceResult> {
    const key = getPrefDynamic("apis.jpo.apiKey") as string;
    if (!key) {
      return { patents: [], error: "JPO API requires a key (apis.jpo.apiKey). JPO integration is stub-pending endpoint verification." };
    }
    return {
      patents: [],
      error: "JPO search not yet implemented — endpoint verification needed. See https://www.jpo.go.jp/e/system/laws/koho/internet/api-patent_info.html",
    };
  },

  // === KIPRIS (Phase 1.5 — stub, needs API endpoint verification) ==
  // Korea KIPRIS Plus (http://plus.kipris.or.kr). REST + key.

  async searchKipris(_args: PatentSearchParams): Promise<SourceResult> {
    const key = getPrefDynamic("apis.kipris.apiKey") as string;
    if (!key) {
      return { patents: [], error: "KIPRIS API requires a key (apis.kipris.apiKey). KIPRIS integration is stub-pending endpoint verification." };
    }
    return {
      patents: [],
      error: "KIPRIS search not yet implemented — endpoint verification needed. See http://plus.kipris.or.kr/openapi/rest/",
    };
  },

  // === Get Patent Details ==========================================

  async getPatentDetails(args: { patentNumber: string }): Promise<any> {
    const parsed = parsePatentNumber(args.patentNumber);
    if (!parsed) {
      return {
        error: `Could not parse patent number: "${args.patentNumber}". Expected format like US9999999B2 or EP1234567A1.`,
      };
    }

    const apiKey = getPrefDynamic("apis.uspto.apiKey") as string;
    if (!apiKey) {
      return {
        error: "USPTO details lookup requires apis.uspto.apiKey. Register at https://data.uspto.gov/apis/getting-started. For EP/WO/JP/KR patents, configure EPO OPS instead.",
      };
    }

    // USPTO ODP covers only US pending applications (post-2001). For non-US or granted patents,
    // route to EPO OPS / Lens.org — those handlers are wired below when configured.
    if (parsed.countryCode !== "us") {
      if (isEpoConfigured()) {
        return await this.getEpoPatentDetails(parsed);
      }
      return {
        error: `Non-US patent (${parsed.countryCode.toUpperCase()}) needs EPO OPS for details. Configure apis.epo.consumerKey/Secret. USPTO ODP covers US applications only.`,
      };
    }

    try {
      const url =
        `https://api.uspto.gov/api/v1/patent/applications/search` +
        `?query=${encodeURIComponent(parsed.number)}` +
        `&start=0&rows=1`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          "X-Api-Key": apiKey,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401 || response.status === 403) {
        return { error: `USPTO auth failed (${response.status}). Check apis.uspto.apiKey.` };
      }
      if (response.status >= 400) {
        return { error: `USPTO API error: ${response.status}` };
      }

      const data = JSON.parse(response.responseText ?? "");
      const rawPatents: any[] =
        data.patents || data.results || data.applications || data.items || [];
      const raw: any = rawPatents[0];
      if (!raw) {
        // ODP covers pending US applications only — for granted US patents, fall back to EPO.
        if (isEpoConfigured()) {
          return await this.getEpoPatentDetails(parsed);
        }
        return {
          error: `Not found in USPTO ODP: ${args.patentNumber}. ODP covers pending US applications (post-2001-01-01). Granted US patents need EPO OPS — configure apis.epo.consumerKey/Secret.`,
        };
      }

      const article = this.mapUsptoToPatentArticle(raw);
      if (!article) {
        return { error: `Failed to map application data for ${args.patentNumber}` };
      }

      return {
        success: true,
        patent: article,
        note: "Details from USPTO ODP (covers pending US applications). For granted patents or richer metadata (claims text, legal status history, family), use EPO OPS or Lens.org.",
      };
    } catch (e: any) {
      return { error: `getPatentDetails failed: ${e.message}` };
    }
  },

  /** EPO published-data biblio lookup for non-US patents / granted patents. */
  async getEpoPatentDetails(parsed: { countryCode: string; number: string; kindCode?: string }): Promise<any> {
    try {
      const token = await getEpoAccessToken();
      const docId = this.epoDocId(parsed);
      const url = `https://ops.epo.org/3.2/rest-services/published-data/publication/docdb/${docId}/biblio`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/xml",
          Authorization: `Bearer ${token}`,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401) {
        clearEpoTokenCache();
        return { error: "EPO token rejected (401)." };
      }
      if (response.status >= 400) {
        return { error: `EPO biblio API error: ${response.status}` };
      }

      const patents = this.parseEpoXmlResponse(response.responseText || "");
      if (patents.length === 0) {
        return { error: `Patent not found in EPO OPS: ${parsed.countryCode}${parsed.number}${parsed.kindCode || ""}` };
      }
      return {
        success: true,
        patent: patents[0],
        note: "Details from EPO OPS (covers granted + published patents worldwide).",
      };
    } catch (e: any) {
      return { error: `EPO details failed: ${e.message}` };
    }
  },

  // === Phase 2: Patent Family (EPO OPS) ============================
  // EPO family API returns all jurisdiction members of a simple/extended family.

  async getPatentFamily(args: { patentNumber: string }): Promise<any> {
    const parsed = parsePatentNumber(args.patentNumber);
    if (!parsed) {
      return { error: `Could not parse patent number: "${args.patentNumber}".` };
    }
    if (!isEpoConfigured()) {
      return { error: "Patent family lookup requires EPO OPS credentials. Configure apis.epo.consumerKey/Secret." };
    }
    try {
      const token = await getEpoAccessToken();
      const docId = this.epoDocId(parsed);
      const url = `https://ops.epo.org/3.2/rest-services/family/publication/docdb/${docId}/biblio`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/xml",
          Authorization: `Bearer ${token}`,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401) {
        clearEpoTokenCache();
        return { error: "EPO token rejected (401)." };
      }
      if (response.status >= 400) {
        return { error: `EPO family API error: ${response.status}` };
      }

      const family = this.parseEpoXmlResponse(response.responseText || "");
      return {
        success: true,
        queryPatent: args.patentNumber,
        familySize: family.length,
        familyMembers: family,
      };
    } catch (e: any) {
      return { error: `Family lookup failed: ${e.message}` };
    }
  },

  // === Phase 2: Legal Status (EPO OPS) =============================
  // EPO legal-status endpoint returns event history (renewal, transfer, lapse...).

  async getPatentLegalStatus(args: { patentNumber: string }): Promise<any> {
    const parsed = parsePatentNumber(args.patentNumber);
    if (!parsed) {
      return { error: `Could not parse patent number: "${args.patentNumber}".` };
    }
    if (!isEpoConfigured()) {
      return { error: "Legal status lookup requires EPO OPS credentials." };
    }
    try {
      const token = await getEpoAccessToken();
      const docId = this.epoDocId(parsed);
      const url = `https://ops.epo.org/3.2/rest-services/legal-status/publication/docdb/${docId}`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/xml",
          Authorization: `Bearer ${token}`,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401) {
        clearEpoTokenCache();
        return { error: "EPO token rejected (401)." };
      }
      if (response.status >= 400) {
        return { error: `EPO legal-status API error: ${response.status}` };
      }

      const events = this.parseEpoLegalStatusXml(response.responseText || "");
      return {
        success: true,
        queryPatent: args.patentNumber,
        currentStatus: events[0]?.status || "unknown",
        eventCount: events.length,
        events,
      };
    } catch (e: any) {
      return { error: `Legal status lookup failed: ${e.message}` };
    }
  },

  parseEpoLegalStatusXml(xml: string): Array<{ date: string; status: string; description: string }> {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, "text/xml");
      const events: Array<{ date: string; status: string; description: string }> = [];

      // EPO legal-status XML: <legal-status> with child <status-changes>/<status-change>
      // or direct <status-change> elements. Be tolerant of structure variations.
      let changeEls = doc.getElementsByTagName("status-change");
      if (changeEls.length === 0) {
        // Fallback: whole legal-status elements
        changeEls = doc.getElementsByTagName("legal-status");
      }
      for (let i = 0; i < changeEls.length; i++) {
        const el = changeEls[i];
        const date = this.firstText(el, "date") || "";
        const status = this.firstText(el, "status") || this.firstText(el, "code") || "";
        const description =
          this.firstText(el, "description") ||
          this.firstText(el, "status-description") ||
          "";
        events.push({ date, status, description });
      }
      return events;
    } catch {
      return [];
    }
  },

  // === Phase 2: Citation Chain =====================================
  // Forward: who cites this patent. Backward: what this patent cites.
  // Lens.org preferred (richer citation data); EPO bibliography fallback (backward only).

  async tracePatentCitations(args: {
    patentNumber: string;
    direction?: "forward" | "backward" | "both";
    maxResults?: number;
  }): Promise<any> {
    const parsed = parsePatentNumber(args.patentNumber);
    if (!parsed) {
      return { error: `Could not parse patent number: "${args.patentNumber}".` };
    }
    const direction = args.direction || "both";
    const max = Math.min(args.maxResults || 20, 50);

    const lensToken = getPrefDynamic("apis.lens.token") as string;
    if (lensToken) {
      return await this.tracePatentCitationsLens(parsed, direction, max, lensToken);
    }
    if (isEpoConfigured()) {
      return await this.tracePatentCitationsEpo(parsed, direction, max);
    }
    return {
      error: "Patent citation tracing requires Lens.org token (preferred) or EPO OPS credentials.",
    };
  },

  async tracePatentCitationsLens(
    parsed: { countryCode: string; number: string; kindCode?: string },
    direction: string,
    max: number,
    token: string
  ): Promise<any> {
    try {
      // Forward citations: patents that cite the queried patent number.
      // Lens query: citation.cited_patent.publication_number matches.
      const pubNum = `${parsed.countryCode.toUpperCase()}${parsed.number}`;
      const body = JSON.stringify({
        query: {
          bool: {
            must: [{ term: { "citation.cited_patent.publication_number": pubNum } }],
          },
        },
        size: max,
        include: [
          "lens_id", "biblio.title", "biblio.publication_date",
          "biblio.parties.owners.name", "biblio.jurisdiction", "biblio.kind_code",
        ],
      });

      const resp = await Zotero.HTTP.request("POST", "https://api.lens.org/patent/search", {
        headers: {
          Authorization: `Bearer ${token}`,
          "Content-Type": "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        body,
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      let forward: PatentArticle[] = [];
      if (resp.status < 400) {
        const data = JSON.parse(resp.responseText ?? "");
        forward = (data.data || [])
          .map((p: any) => this.mapLensToPatentArticle(p))
          .filter((p: any): p is PatentArticle => p !== null);
      }

      return {
        success: true,
        queryPatent: `${parsed.countryCode}${parsed.number}${parsed.kindCode || ""}`,
        direction,
        forwardCount: forward.length,
        backwardCount: 0,
        forward,
        backward: [],
        note: "Forward citations via Lens.org. Backward citations (what this patent cites) require fetching the patent's own citation list — not yet wired; use EPO OPS fallback if configured.",
      };
    } catch (e: any) {
      return { error: `Lens citation trace failed: ${e.message}` };
    }
  },

  async tracePatentCitationsEpo(
    parsed: { countryCode: string; number: string; kindCode?: string },
    direction: string,
    _max: number
  ): Promise<any> {
    try {
      const token = await getEpoAccessToken();
      const docId = this.epoDocId(parsed);
      const url = `https://ops.epo.org/3.2/rest-services/published-data/publication/docdb/${docId}/biblio`;

      const resp = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/xml",
          Authorization: `Bearer ${token}`,
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (resp.status === 401) {
        clearEpoTokenCache();
        return { error: "EPO token rejected (401)." };
      }
      if (resp.status >= 400) {
        return { error: `EPO biblio API error: ${resp.status}` };
      }

      const refs = this.extractEpoReferences(resp.responseText || "");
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
  },

  extractEpoReferences(xml: string): Array<{ patentNumber: string; title?: string }> {
    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(xml, "text/xml");
      const refs: Array<{ patentNumber: string; title?: string }> = [];
      // EPO references typically in <references-cited>/<reference> or inline <reference>
      const refEls = doc.getElementsByTagName("reference");
      for (let i = 0; i < refEls.length; i++) {
        const el = refEls[i];
        const country = el.getAttribute("country") || this.firstText(el, "country") || "";
        const docNum = this.firstText(el, "doc-number") || "";
        const kind = this.firstText(el, "kind") || "";
        if (country && docNum) {
          const num = normalizePatentNumber(`${country}${docNum}${kind}`);
          if (num) refs.push({ patentNumber: num });
        }
      }
      return refs;
    } catch {
      return [];
    }
  },

  // === Phase 3: Patent ↔ Scholarly Linkage (Lens.org exclusive) ====
  // Lens.org uniquely maps patents ↔ scholarly works (cited papers, citing patents).
  // No other free API provides this bridge — this is leadero's differentiation.

  async linkPatentsToPapers(args: {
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
    const max = Math.min(args.maxResults || 20, 50);

    try {
      if (args.patentNumber) {
        return await this.patentToScholarly(args.patentNumber, max, token);
      }
      return await this.paperToPatents(args.doi!, max, token);
    } catch (e: any) {
      return { error: `Link lookup failed: ${e.message}` };
    }
  },

  /** Patent → scholarly works it cites. Marks which are in Zotero library. */
  async patentToScholarly(patentNumber: string, max: number, token: string): Promise<any> {
    const parsed = parsePatentNumber(patentNumber);
    if (!parsed) return { error: `Could not parse: ${patentNumber}` };

    // Find patents citing the given publication number, then pivot to their scholarly refs.
    // NOTE: Lens patent record contains `citation.scholarly` array when present.
    // Exact field path needs runtime verification against live Lens response.
    const pubNum = `${parsed.countryCode.toUpperCase()}${parsed.number}`;
    const body = JSON.stringify({
      query: { term: { "biblio.publication_number": pubNum } },
      size: 1,
      include: [
        "lens_id", "biblio.title",
        "citation.scholarly",
      ],
    });

    const resp = await Zotero.HTTP.request("POST", "https://api.lens.org/patent/search", {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...LEADERO_HTTP_HEADERS,
      },
      body,
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (resp.status >= 400) {
      return { error: `Lens patent query failed: ${resp.status}` };
    }
    const data = JSON.parse(resp.responseText ?? "");
    const patent = (data.data || [])[0];
    if (!patent) {
      return { error: `Patent not found in Lens: ${patentNumber}. Verify the number is correct.` };
    }

    const scholarlyCitations: any[] =
      patent.citation?.scholarly || patent.scholarly_citations || [];
    const sliced = scholarlyCitations.slice(0, max);
    const inLibrary = await this.checkScholarlyInLibrary(sliced);

    return {
      success: true,
      patent: patentNumber,
      patentTitle: patent.biblio?.title || "",
      totalScholarlyCitations: scholarlyCitations.length,
      returned: sliced.length,
      citations: sliced.map((c: any) => ({
        doi: c.doi || c.lens_id,
        title: c.title || (c.titles && c.titles[0] && c.titles[0].text),
        authors: c.authors || (c.author_names && c.author_names.map((a: any) => a.name)),
        year: c.year,
        inZoteroLibrary: inLibrary.has(c.doi || c.lens_id),
      })),
      inLibraryCount: [...inLibrary.values()].filter(Boolean).length,
    };
  },

  /** Paper (DOI) → patents that cite it. */
  async paperToPatents(doi: string, max: number, token: string): Promise<any> {
    const cleanDoi = doi.toLowerCase().replace(/^https?:\/\/doi\.org\//, "");
    const body = JSON.stringify({
      query: {
        bool: {
          must: [{ term: { "citation.scholarly.doi": cleanDoi } }],
        },
      },
      size: max,
      include: [
        "lens_id", "biblio.title", "biblio.publication_date",
        "biblio.parties.owners.name", "biblio.jurisdiction", "biblio.kind_code",
      ],
    });

    const resp = await Zotero.HTTP.request("POST", "https://api.lens.org/patent/search", {
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
        ...LEADERO_HTTP_HEADERS,
      },
      body,
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (resp.status >= 400) {
      return { error: `Lens patent query failed: ${resp.status}` };
    }
    const data = JSON.parse(resp.responseText ?? "");
    const patents = (data.data || [])
      .map((p: any) => this.mapLensToPatentArticle(p))
      .filter((p: any): p is PatentArticle => p !== null);

    return {
      success: true,
      paper: doi,
      totalCitingPatents: data.total || patents.length,
      returned: patents.length,
      patents,
    };
  },

  /** Check which DOIs/lens_ids are already in the Zotero library. */
  async checkScholarlyInLibrary(citations: any[]): Promise<Map<string, boolean>> {
    const result = new Map<string, boolean>();
    try {
      for (const c of citations) {
        const doi = c.doi || c.lens_id;
        if (!doi) continue;
        const s = new Zotero.Search();
        s.addCondition("DOI", "is", doi);
        s.addCondition("itemType", "isNot", "attachment");
        const ids = await s.search();
        result.set(doi, ids.length > 0);
      }
    } catch {
      // best-effort: empty on failure
    }
    return result;
  },

  // ── Helpers ──────────────────────────────────────────────────────

  /** Build EPO docdb doc-id: COUNTRY.NUMBER[.KIND] — EPO requires uppercase. */
  epoDocId(parsed: { countryCode: string; number: string; kindCode?: string }): string {
    const cc = parsed.countryCode.toUpperCase();
    const num = parsed.number;
    return parsed.kindCode
      ? `${cc}.${num}.${parsed.kindCode.toUpperCase()}`
      : `${cc}.${num}`;
  },

  parseDateRange(range: string): [string, string] | [null, null] {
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
  },
};

export default handlers;
