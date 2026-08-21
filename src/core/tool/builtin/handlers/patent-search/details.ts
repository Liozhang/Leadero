/** Patent detail / family / legal-status handlers.
 *
 * getPatentDetails dispatches by country: US → USPTO ODP (with EPO fallback
 * for non-US / granted); non-US → EPO OPS biblio. Family and legal-status
 * are EPO-exclusive endpoints.
 */

import { getPrefDynamic } from "../../../../../utils/prefs";
import { parsePatentNumber } from "../../../../patent/PatentNumberNormalizer";
import { httpJsonGet } from "../_shared/http";
import {
  isEpoConfigured,
  getEpoAccessToken,
  clearEpoTokenCache,
} from "../../../../patent/EpoOAuthClient";

import { epoDocId, firstText } from "./utils";
import { mapUsptoToPatentArticle, parseEpoXmlResponse } from "./sources";

// === Get Patent Details ==========================================

export async function getPatentDetails(args: {
  patentNumber: string;
}): Promise<any> {
  const parsed = parsePatentNumber(args.patentNumber);
  if (!parsed) {
    return {
      error: `Could not parse patent number: "${args.patentNumber}". Expected format like US9999999B2 or EP1234567A1.`,
    };
  }

  const apiKey = getPrefDynamic("apis.uspto.apiKey") as string;
  if (!apiKey) {
    return {
      error:
        "USPTO details lookup requires apis.uspto.apiKey. Register at https://data.uspto.gov/apis/getting-started. For EP/WO/JP/KR patents, configure EPO OPS instead.",
    };
  }

  // USPTO ODP covers only US pending applications (post-2001). For non-US or granted patents,
  // route to EPO OPS / Lens.org — those handlers are wired below when configured.
  if (parsed.countryCode !== "us") {
    if (isEpoConfigured()) {
      return await getEpoPatentDetails(parsed);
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

    const result = await httpJsonGet(url, { "X-Api-Key": apiKey });

    if (!result.ok && (result.status === 401 || result.status === 403)) {
      return {
        error: `USPTO auth failed (${result.status}). Check apis.uspto.apiKey.`,
      };
    }
    if (!result.ok) {
      return { error: `USPTO API error: ${result.status}` };
    }

    const data = JSON.parse(result.body);
    const rawPatents: any[] =
      data.patents || data.results || data.applications || data.items || [];
    const raw: any = rawPatents[0];
    if (!raw) {
      // ODP covers pending US applications only — for granted US patents, fall back to EPO.
      if (isEpoConfigured()) {
        return await getEpoPatentDetails(parsed);
      }
      return {
        error: `Not found in USPTO ODP: ${args.patentNumber}. ODP covers pending US applications (post-2001-01-01). Granted US patents need EPO OPS — configure apis.epo.consumerKey/Secret.`,
      };
    }

    const article = mapUsptoToPatentArticle(raw);
    if (!article) {
      return {
        error: `Failed to map application data for ${args.patentNumber}`,
      };
    }

    return {
      success: true,
      patent: article,
      note: "Details from USPTO ODP (covers pending US applications). For granted patents or richer metadata (claims text, legal status history, family), use EPO OPS or Lens.org.",
    };
  } catch (e: any) {
    return { error: `getPatentDetails failed: ${e.message}` };
  }
}

/** EPO published-data biblio lookup for non-US patents / granted patents. */
export async function getEpoPatentDetails(parsed: {
  countryCode: string;
  number: string;
  kindCode?: string;
}): Promise<any> {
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

    const patents = parseEpoXmlResponse(result.body);
    if (patents.length === 0) {
      return {
        error: `Patent not found in EPO OPS: ${parsed.countryCode}${parsed.number}${parsed.kindCode || ""}`,
      };
    }
    return {
      success: true,
      patent: patents[0],
      note: "Details from EPO OPS (covers granted + published patents worldwide).",
    };
  } catch (e: any) {
    return { error: `EPO details failed: ${e.message}` };
  }
}

// === Phase 2: Patent Family (EPO OPS) ============================
// EPO family API returns all jurisdiction members of a simple/extended family.

export async function getPatentFamily(args: {
  patentNumber: string;
}): Promise<any> {
  const parsed = parsePatentNumber(args.patentNumber);
  if (!parsed) {
    return { error: `Could not parse patent number: "${args.patentNumber}".` };
  }
  if (!isEpoConfigured()) {
    return {
      error:
        "Patent family lookup requires EPO OPS credentials. Configure apis.epo.consumerKey/Secret.",
    };
  }
  try {
    const token = await getEpoAccessToken();
    const docId = epoDocId(parsed);
    const url = `https://ops.epo.org/3.2/rest-services/family/publication/docdb/${docId}/biblio`;

    const result = await httpJsonGet(url, {
      Accept: "application/xml",
      Authorization: `Bearer ${token}`,
    });

    if (!result.ok && result.status === 401) {
      clearEpoTokenCache();
      return { error: "EPO token rejected (401)." };
    }
    if (!result.ok) {
      return { error: `EPO family API error: ${result.status}` };
    }

    const family = parseEpoXmlResponse(result.body);
    return {
      success: true,
      queryPatent: args.patentNumber,
      familySize: family.length,
      familyMembers: family,
    };
  } catch (e: any) {
    return { error: `Family lookup failed: ${e.message}` };
  }
}

// === Phase 2: Legal Status (EPO OPS) =============================
// EPO legal-status endpoint returns event history (renewal, transfer, lapse...).

export async function getPatentLegalStatus(args: {
  patentNumber: string;
}): Promise<any> {
  const parsed = parsePatentNumber(args.patentNumber);
  if (!parsed) {
    return { error: `Could not parse patent number: "${args.patentNumber}".` };
  }
  if (!isEpoConfigured()) {
    return { error: "Legal status lookup requires EPO OPS credentials." };
  }
  try {
    const token = await getEpoAccessToken();
    const docId = epoDocId(parsed);
    const url = `https://ops.epo.org/3.2/rest-services/legal-status/publication/docdb/${docId}`;

    const result = await httpJsonGet(url, {
      Accept: "application/xml",
      Authorization: `Bearer ${token}`,
    });

    if (!result.ok && result.status === 401) {
      clearEpoTokenCache();
      return { error: "EPO token rejected (401)." };
    }
    if (!result.ok) {
      return { error: `EPO legal-status API error: ${result.status}` };
    }

    const events = parseEpoLegalStatusXml(result.body);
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
}

export function parseEpoLegalStatusXml(
  xml: string,
): Array<{ date: string; status: string; description: string }> {
  try {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xml, "text/xml");
    const events: Array<{ date: string; status: string; description: string }> =
      [];

    // EPO legal-status XML: <legal-status> with child <status-changes>/<status-change>
    // or direct <status-change> elements. Be tolerant of structure variations.
    let changeEls = doc.getElementsByTagName("status-change");
    if (changeEls.length === 0) {
      // Fallback: whole legal-status elements
      changeEls = doc.getElementsByTagName("legal-status");
    }
    for (let i = 0; i < changeEls.length; i++) {
      const el = changeEls[i];
      const date = firstText(el, "date") || "";
      const status = firstText(el, "status") || firstText(el, "code") || "";
      const description =
        firstText(el, "description") ||
        firstText(el, "status-description") ||
        "";
      events.push({ date, status, description });
    }
    return events;
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\details: " + e);
    return [];
  }
}
