/** Per-provider patent search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { normalizePatentNumber } from "../../../../../patent/PatentNumberNormalizer";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import {
  isEpoConfigured,
  getEpoAccessToken,
  clearEpoTokenCache,
} from "../../../../../patent/EpoOAuthClient";
import type {
  PatentArticle,
  PatentLegalStatus,
} from "../../../../../patent/PatentArticle";

import type { PatentSearchParams, SourceResult } from "../utils";
import { firstText, parseDateRange } from "../utils";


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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\sources\epo: " + e);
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
  } catch (e) {
    Zotero.debug("[Leadero] src\core\tool\builtin\handlers\patent-search\sources\epo: " + e);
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
