/** Per-provider patent search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { normalizePatentNumber } from "../../../../../patent/PatentNumberNormalizer";
import type {
  PatentArticle,
  PatentLegalStatus,
} from "../../../../../patent/PatentArticle";
import type { PatentSearchParams, SourceResult } from "../utils";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";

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

