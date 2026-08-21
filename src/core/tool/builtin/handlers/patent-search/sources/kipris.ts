/** Per-provider patent search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import { normalizePatentNumber } from "../../../../../patent/PatentNumberNormalizer";
import type { PatentArticle, PatentLegalStatus } from "../../../../../patent/PatentArticle";
import type { PatentSearchParams, SourceResult } from "../utils";
import { firstText, parseDateRange } from "../utils";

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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\sources\kipris: " + e);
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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\sources\kipris: " + e);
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

