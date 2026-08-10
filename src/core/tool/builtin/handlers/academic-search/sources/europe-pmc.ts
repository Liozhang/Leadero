/** Per-source academic search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import { stripJatsXml, type SearchFilters } from "../utils";

export async function searchEuropePMC(args: { query: string; maxResults?: number; reviewOnly?: boolean }): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 25);
  try {
    // Europe PMC filters by publication type within the query syntax.
    // pub_type is a single-token field; "Review" is the reliable value that
    // covers both narrative and systematic reviews (avoids quoted-space ambiguity).
    let searchQuery = args.query;
    if (args.reviewOnly) {
      searchQuery = `(${args.query}) AND pub_type:Review`;
    }
    const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(searchQuery)}&resultType=core&format=json&pageSize=${maxResults}`;

    const result = await httpJsonGet(url);

    if (!result.ok) {
      return { error: `Europe PMC API error: ${result.status}`, total: 0, articles: [], source: "europe-pmc" };
    }

    const data = JSON.parse(result.body);
    const resultList = data.resultList?.result || [];

    const articles = resultList.map((item: any) => {
      let pdfUrl = "";
      const ftUrls = item.fullTextUrlList?.fullTextUrl || [];
      for (const ft of ftUrls) {
        if (ft.documentStyle === "pdf") {
          pdfUrl = ft.url || "";
          break;
        }
      }
      if (!pdfUrl && item.pmcid) {
        pdfUrl = `https://www.ncbi.nlm.nih.gov/pmc/articles/${item.pmcid}/pdf/`;
      }

      return {
        title: item.title || "",
        authors: item.authorString || "",
        year: item.pubYear || "",
        abstract: item.abstractText || "",
        doi: item.doi || "",
        url: item.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/` : (item.doi ? `https://doi.org/${item.doi}` : ""),
        pdfUrl,
        oaUrl: pdfUrl || "",
        citationCount: item.citationCount ?? 0,
        isOpenAccess: item.isOpenAccess === "Y",
        source: "europe-pmc" as const,
        containerTitle: item.journalTitle || undefined,
        journalName: item.journalTitle || undefined,
        volume: item.journalVolume || undefined,
        issue: item.journalIssue || undefined,
        pages: item.pageInfo || undefined,
        publicationType: item.pubTypeList?.pubType?.[0] || undefined,
      };
    });

    return {
      total: parseInt(data.hitCount || "0", 10),
      returned: articles.length,
      source: "europe-pmc",
      articles,
    };
   
  } catch (e: any) {
    return { error: `Europe PMC search failed: ${e.message}`, total: 0, articles: [], source: "europe-pmc" };
  }
}

// ─── Dimensions ─────────────────────────────────────────────────────

