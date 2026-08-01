/** Per-source academic search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import { stripJatsXml, type SearchFilters } from "../utils";

export async function searchBiorxiv(args: { query: string; maxResults?: number }): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 25);
  try {
    // bioRxiv has no public search API. Use OpenAlex filtered by bioRxiv source (S4306402567).
    let url = `https://api.openalex.org/works?search=${encodeURIComponent(args.query)}&filter=primary_location.source.id:https://openalex.org/S4306402567&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type&sort=relevance_score:desc`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) {
      url += `&mailto=${encodeURIComponent(openalexKey)}`;
    }

    const result = await httpJsonGet(url);

    if (!result.ok) {
      return { error: `bioRxiv search error: ${result.status}`, total: 0, articles: [], source: "biorxiv" };
    }

    const data = JSON.parse(result.body);
    const results = data.results || [];

    const articles = results.map((work: any) => {
      const authors = (work.authorships || [])
        .map((a: any) => a.author?.display_name || "")
        .filter(Boolean)
        .join(", ");

      let abstract = "";
      if (work.abstract_inverted_index) {
        const words: { word: string; pos: number }[] = [];
        for (const [word, positions] of Object.entries(work.abstract_inverted_index) as [string, number[]][]) {
          for (const pos of positions) words.push({ word, pos });
        }
        words.sort((a, b) => a.pos - b.pos);
        abstract = words.map(w => w.word).join(" ");
      }

      const doi = work.doi ? work.doi.replace("https://doi.org/", "") : "";
      return {
        title: work.title || "",
        authors,
        year: work.publication_year || "",
        abstract,
        doi,
        url: doi ? `https://doi.org/${doi}` : "",
        pdfUrl: work.open_access?.oa_url || (doi ? `https://www.biorxiv.org/content/${doi}full.pdf` : ""),
        citationCount: work.cited_by_count ?? 0,
        source: "biorxiv" as const,
        containerTitle: work.primary_location?.source?.display_name || undefined,
        journalName: work.primary_location?.source?.display_name || undefined,
        issn: (work.primary_location?.source?.issn || [])[0] || undefined,
        volume: work.biblio?.volume || undefined,
        issue: work.biblio?.issue || undefined,
        pages: work.biblio?.first_page
          ? (work.biblio?.last_page
              ? `${work.biblio.first_page}-${work.biblio.last_page}`
              : work.biblio.first_page)
          : undefined,
        publicationType: work.type || undefined,
      };
    });

    return {
      total: data.meta?.count || articles.length,
      returned: articles.length,
      source: "biorxiv",
      articles,
    };
   
  } catch (e: any) {
    return { error: `bioRxiv search failed: ${e.message}`, total: 0, articles: [], source: "biorxiv" };
  }
}

// ─── CORE ───────────────────────────────────────────────────────────

