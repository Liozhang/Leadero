/** Per-source academic search handlers. */

import { getPrefDynamic } from "../../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../../utils/error";
import { httpJsonGet } from "../../_shared/http";
import { stripJatsXml, type SearchFilters } from "../utils";

export async function searchGithub(query: string, year?: string, limit?: number): Promise<any> {
  const maxResults = limit ?? 10;
  let q = query;
  if (year) q += ` created:${year}-01-01..${year}-12-31`;

  const url = `https://api.github.com/search/repositories`
    + `?q=${encodeURIComponent(q)}`
    + `&sort=stars&order=desc`
    + `&per_page=${maxResults}`;

  const headers: Record<string, string> = {
    Accept: "application/vnd.github.v3+json",
    ...LEADERO_HTTP_HEADERS,
  };

  const token = getPrefDynamic("apis.github.token") as string;
  if (token) headers["Authorization"] = `token ${token}`;

  try {
    // request() rejects on non-2xx — read status from the exception
    let response: any;
    try {
      response = await Zotero.HTTP.request("GET", url, {
        headers,
        timeout: 15000,
      } as any);
    } catch (e: any) {
      const status = (e as any)?.status ?? 0;
      if (status === 429 || status === 403) {
        return { error: "GitHub rate limit reached", total: 0, source: "github", articles: [] };
      }
      if (status >= 400) {
        return { error: `GitHub API error: ${status}`, total: 0, source: "github", articles: [] };
      }
      return { error: toErrorMessage(e, "GitHub search failed"), total: 0, source: "github", articles: [] };
    }

    const data = JSON.parse(response.responseText ?? "");
    const items = data.items || [];

    const articles = items.map((repo: any) => ({
      title: repo.full_name || repo.name,
      authors: repo.owner?.login || "",
      year: repo.created_at?.substring(0, 4) || "",
      abstract: repo.description || "",
      doi: "",
      url: repo.html_url,
      pdfUrl: undefined as string | undefined,
      citationCount: repo.stargazers_count ?? 0,
      source: "github" as const,
      containerTitle: repo.language || "",
    }));

    return {
      total: data.total_count || articles.length,
      returned: articles.length,
      source: "github",
      articles,
    };
   
  } catch (e: any) {
    return { error: toErrorMessage(e, "GitHub search failed"), total: 0, source: "github", articles: [] };
  }
}

// ─── OpenAlex Sources (journal-level) ───────────────────────────────
// Unlike searchOpenAlex above (which hits /works for articles), this hits the
// /sources endpoint to retrieve journal-level metadata. Used by the Journal
// Search feature (mode 'discover' and the 'metric' fallback).

export interface OpenAlexJournalTopic {
  displayName: string;
  field?: string;
  count?: number;
}

export interface OpenAlexJournal {
  id: string;
  displayName: string;
  issn?: string;
  issnL?: string;
  type?: string;
  worksCount?: number;
  citedByCount?: number;
  h5Index?: number;
  homepageUrl?: string;
  // Summary stats (academic indices).
  hIndex?: number;
  i10Index?: number;
  twoYearMeanCitedness?: number;
  // Publishing metadata.
  countryCode?: string;
  apcUsd?: number;
  isOpenAccess?: boolean;
  isInDoaj?: boolean;
  firstPublicationYear?: number;
  // Top research topics the journal publishes (its "scope").
  topics?: OpenAlexJournalTopic[];
}

/**
 * Search OpenAlex /sources by keyword (mode 'discover') or look up a single
 * source by ISSN (mode 'metric' fallback).
 *
 * @param opts.search   Free-text search over source display names / topics.
 * @param opts.issn     Exact ISSN lookup (takes precedence over search).
 * @param opts.limit    Max results (capped at 25 by OpenAlex per_page).
 * @param opts.sortBy   Sort key; 'relevance' is only valid with `search`.
 */
