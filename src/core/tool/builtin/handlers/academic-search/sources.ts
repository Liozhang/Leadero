/** Per-source academic search handlers. */

import { getPrefDynamic } from "../../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../../utils/httpHeaders";
import { toErrorMessage } from "../../../../../utils/error";
import { httpJsonGet } from "../_shared/http";
import { stripJatsXml, type SearchFilters } from "./utils";

// ─── Semantic Scholar ───────────────────────────────────────────────

export async function searchSemanticScholar(
  query: string,
  year?: string,
  limit?: number,
  filters?: SearchFilters,
): Promise<any> {
  const maxResults = limit ?? 10;
  let searchQuery = query;
  if (filters?.author) {
    searchQuery = `author:${filters.author} ${query}`;
  }
  let url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(searchQuery)}&limit=${maxResults}&fields=paperId,title,authors,year,abstract,externalIds,citationCount,url,venue,journal,publicationTypes`;

  if (year) {
    url += `&year=${encodeURIComponent(year)}`;
  }

  const headers: Record<string, string> = {};
  const ssKey = getPrefDynamic("apis.semanticScholar.apiKey") as string;
  if (ssKey) headers["x-api-key"] = ssKey;

  const result = await httpJsonGet(url, headers);

  if (!result.ok && result.status === 429) {
    return { error: "Semantic Scholar rate limit reached. Add an API key in preferences for higher limits.", total: 0, articles: [] };
  }

  if (!result.ok) {
    return { error: `Semantic Scholar API error: ${result.status}`, total: 0, articles: [] };
  }

  const data = JSON.parse(result.body);
  const papers = data.data || [];

  const articles = papers.map((paper: any) => ({
    title: paper.title || "",
    authors: (paper.authors || []).map((a: any) => a.name).join(", "),
    year: paper.year,
    abstract: paper.abstract || "",
    doi: paper.externalIds?.DOI || "",
    citationCount: paper.citationCount ?? 0,
    url: paper.url || "",
    source: "semantic-scholar" as const,
    containerTitle: paper.venue || "",
    journalName: paper.journal?.name || paper.venue || undefined,
    issn: paper.journal?.issn || undefined,
    volume: paper.journal?.volume || undefined,
    pages: paper.journal?.pages || undefined,
    publicationType: paper.publicationTypes?.[0] || undefined,
  }));

  return {
    total: data.total || articles.length,
    returned: articles.length,
    source: "semantic-scholar",
    articles,
  };
}

// ─── CrossRef ───────────────────────────────────────────────────────

export async function searchCrossRef(
  query: string,
  year?: string,
  limit?: number,
  filters?: SearchFilters,
): Promise<any> {
  const maxResults = limit ?? 10;

  // Build filter parts
  const filterParts: string[] = [];
  if (year) {
    const yearNum = parseInt(year, 10);
    if (!isNaN(yearNum)) {
      filterParts.push(`from-pub-date:${yearNum}`, `until-pub-date:${yearNum}`);
    } else if (year.includes("-")) {
      const [from, to] = year.split("-");
      filterParts.push(`from-pub-date:${from.trim()}`, `until-pub-date:${to.trim()}`);
    }
  }
  if (filters?.journal) {
    filterParts.push(`container-title:${filters.journal}`);
  }
  // Crossref supports filtering by work type; review-article covers
  // literature reviews and systematic reviews.
  if (filters?.reviewOnly) {
    filterParts.push(`type:review-article`);
  }

  let url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${maxResults}&sort=${filters?.sort || "relevance"}`;

  if (filterParts.length > 0) {
    url += `&filter=${filterParts.join(",")}`;
  }
  if (filters?.author) {
    url += `&query.author=${encodeURIComponent(filters.author)}`;
  }

  const result = await httpJsonGet(url);

  if (!result.ok) {
    return { error: `CrossRef API error: ${result.status}`, total: 0, articles: [] };
  }

  const data = JSON.parse(result.body);
  const items = data.message?.items || [];

  const articles = items.map((item: any) => ({
    title: (item.title || [""])[0] || "",
    authors: (item.author || []).map((a: any) =>
      `${a.given || ""} ${a.family || ""}`.trim()
    ).join(", "),
    year: item.published?.["date-parts"]?.[0]?.[0] || "",
    abstract: stripJatsXml(item.abstract || ""),
    doi: item.DOI || "",
    containerTitle: (item["container-title"] || [""])[0] || "",
    journalName: (item["container-title"] || [""])[0] || undefined,
    issn: (item.ISSN || [])[0] || undefined,
    volume: item.volume || undefined,
    issue: item.issue || undefined,
    pages: item.page || undefined,
    publicationType: item.type || undefined,
    publisher: item.publisher || undefined,
    citationCount: item["is-referenced-by-count"] ?? 0,
    url: item.URL || "",
    source: "crossref" as const,
  }));

  return {
    total: data.message?.["total-results"] || articles.length,
    returned: articles.length,
    source: "crossref",
    articles,
  };
}

// ─── OpenAlex ───────────────────────────────────────────────────────

function mapOpenAlexWork(work: any): any {
  const authors = (work.authorships || [])
    .map((a: any) => a.author?.display_name || a.author?.name || "")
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

  return {
    title: work.title || "",
    authors,
    year: work.publication_year || "",
    abstract,
    doi: work.doi || "",
    url: work.id ? `https://openalex.org/works/${work.id.replace("https://openalex.org/", "")}` : "",
    oaUrl: work.open_access?.oa_url || "",
    pdfUrl: work.open_access?.oa_url || "",
    citationCount: work.cited_by_count ?? 0,
    source: "openalex" as const,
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
}

export async function searchOpenAlex(args: {
  query: string;
  year?: string;
  maxResults?: number;
  author?: string;
  journal?: string;
  sort?: string;
  reviewOnly?: boolean;
}): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 25);
  try {
    // Build filter parts
    const filterParts: string[] = [];
    if (args.year) {
      const yearNum = parseInt(args.year, 10);
      if (!isNaN(yearNum)) {
        filterParts.push(`publication_year:${yearNum}`);
      } else if (args.year.includes("-")) {
        filterParts.push(`publication_year:${args.year}`);
      }
    }
    if (args.journal) {
      filterParts.push(`primary_location.source.display_name:${args.journal}`);
    }
    if (args.author) {
      filterParts.push(`authorships.author.display_name:${args.author}`);
    }
    // OpenAlex work type "review" covers review articles.
    if (args.reviewOnly) {
      filterParts.push(`type:review`);
    }

    const sortMap: Record<string, string> = {
      relevance: "relevance_score:desc",
      cited: "cited_by_count:desc",
      published: "publication_date:desc",
    };

    let url = `https://api.openalex.org/works?search=${encodeURIComponent(args.query)}&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    if (filterParts.length > 0) {
      url += `&filter=${filterParts.join(",")}`;
    }
    if (args.sort && sortMap[args.sort]) {
      url += `&sort=${sortMap[args.sort]}`;
    }

    // Polite pool access via email
    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) {
      url += `&mailto=${encodeURIComponent(openalexKey)}`;
    }

    const result = await httpJsonGet(url);

    if (!result.ok) {
      return { error: `OpenAlex API error: ${result.status}`, total: 0, articles: [], source: "openalex" };
    }

    const data = JSON.parse(result.body);
    const results = data.results || [];

    const articles = results.map((work: any) => mapOpenAlexWork(work));

    return {
      total: data.meta?.count || results.length,
      returned: articles.length,
      source: "openalex",
      articles,
    };
   
  } catch (e: any) {
    return { error: `OpenAlex search failed: ${e.message}`, total: 0, articles: [], source: "openalex" };
  }
}

// ─── OpenAlex: Author Works (by ID) ─────────────────────────────────

export async function searchOpenAlexByAuthor(args: {
  authorId: string;
  since?: Date;
  maxResults?: number;
}): Promise<{ articles: any[]; total: number; source: string }> {
  const maxResults = Math.min(args.maxResults ?? 25, 25);
  try {
    const filterParts: string[] = [`author.id:${args.authorId}`];
    if (args.since) {
      filterParts.push(`from_publication_date:${args.since.toISOString().slice(0, 10)}`);
    }

    let url = `https://api.openalex.org/works?filter=${filterParts.join(',')}&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) url += `&mailto=${encodeURIComponent(openalexKey)}`;

    const result = await httpJsonGet(url);
    if (!result.ok) {
      return { articles: [], total: 0, source: "openalex" };
    }

    const data = JSON.parse(result.body);
    const results = data.results || [];

    const articles = results.map((work: any) => mapOpenAlexWork(work));
    return { articles, total: data.meta?.count || results.length, source: "openalex" };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  } catch (e: any) {
    return { articles: [], total: 0, source: "openalex" };
  }
}

// ─── OpenAlex: Institution Works (by ID) ─────────────────────────────

export async function searchOpenAlexWorksByInstitution(args: {
  institutionId: string;
  since?: Date;
  maxResults?: number;
}): Promise<{ articles: any[]; total: number; source: string }> {
  const maxResults = Math.min(args.maxResults ?? 25, 25);
  try {
    const filterParts: string[] = [`author_institutions.id:${args.institutionId}`];
    if (args.since) {
      filterParts.push(`from_publication_date:${args.since.toISOString().slice(0, 10)}`);
    }

    let url = `https://api.openalex.org/works?filter=${filterParts.join(',')}&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) url += `&mailto=${encodeURIComponent(openalexKey)}`;

    const result = await httpJsonGet(url);
    if (!result.ok) {
      return { articles: [], total: 0, source: "openalex" };
    }

    const data = JSON.parse(result.body);
    const results = data.results || [];

    const articles = results.map((work: any) => mapOpenAlexWork(work));
    return { articles, total: data.meta?.count || results.length, source: "openalex" };
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  } catch (e: any) {
    return { articles: [], total: 0, source: "openalex" };
  }
}

// ─── OpenAlex: Single Work by DOI ─────────────────────────────────────

export async function searchOpenAlexByDoi(args: {
  doi: string;
}): Promise<any | null> {
  try {
    let url = `https://api.openalex.org/works/doi:${encodeURIComponent(args.doi)}?select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type`;

    const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
    if (openalexKey) url += `&mailto=${encodeURIComponent(openalexKey)}`;

    const result = await httpJsonGet(url);
    if (!result.ok) return null;

    const data = JSON.parse(result.body);
    return mapOpenAlexWork(data);
  } catch {
    return null;
  }
}

// ─── arXiv ──────────────────────────────────────────────────────────

export async function searchArxiv(args: { query: string; maxResults?: number; author?: string; sort?: string }): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 25);
  try {
    let searchQuery = args.query;
    if (args.author) {
      searchQuery += ` au:${args.author}`;
    }
    const sortParam = args.sort === "submittedDate" ? "&sortBy=submittedDate&sortOrder=descending" : "&sortBy=relevance";
    const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(searchQuery)}&start=0&max_results=${maxResults}${sortParam}`;

    const response = await Zotero.HTTP.request("GET", url, {
      headers: {
        Accept: "application/atom+xml",
        ...LEADERO_HTTP_HEADERS,
      },
      responseType: "text",
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (response.status >= 400) {
      return { error: `arXiv API error: ${response.status}`, total: 0, articles: [], source: "arxiv" };
    }

    const parser = new DOMParser();
    const doc = parser.parseFromString(response.responseText, "text/xml");
    const entries = doc.querySelectorAll("entry");

    const articles = Array.from<Element>(entries).map((entry) => {
      const title = (entry.querySelector("title")?.textContent || "").replace(/\s+/g, " ").trim();
      const authors = Array.from<Element>(entry.querySelectorAll("author > name"))
        .map(el => el.textContent?.trim() || "")
        .filter(Boolean)
        .join(", ");
      const abstract = (entry.querySelector("summary")?.textContent || "").replace(/\s+/g, " ").trim();
      const published = entry.querySelector("published")?.textContent || "";
      const year = published ? new Date(published).getFullYear() : "";
      const id = entry.querySelector("id")?.textContent || "";

      const pdfLink = entry.querySelector('link[title="pdf"]');
      const pdfUrl = pdfLink?.getAttribute("href") || "";

      const doiEl = entry.querySelector("doi");
      const doi = doiEl?.textContent || "";

      return {
        title,
        authors,
        year,
        abstract,
        doi,
        url: id || "",
        pdfUrl,
        citationCount: 0,
        source: "arxiv" as const,
        publicationType: "preprint",
      };
    });

    return {
      total: parseInt(doc.querySelector("opensearch:totalResults")?.textContent || "0", 10),
      returned: articles.length,
      source: "arxiv",
      articles,
    };
   
  } catch (e: any) {
    return { error: `arXiv search failed: ${e.message}`, total: 0, articles: [], source: "arxiv" };
  }
}

// ─── bioRxiv (via OpenAlex source filter) ───────────────────────────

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

export async function searchCORE(args: { query: string; maxResults?: number }): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 20);
  const headers: Record<string, string> = {
    Accept: "application/json",
    ...LEADERO_HTTP_HEADERS,
  };
  const coreApiKey = getPrefDynamic("apis.core.apiKey") as string;
  if (coreApiKey) {
    headers["Authorization"] = `Bearer ${coreApiKey}`;
  }

  const url = `https://api.core.ac.uk/v3/search/works?q=${encodeURIComponent(args.query)}&limit=${maxResults}`;

  // Retry with exponential backoff for 5xx (CORE Elasticsearch is intermittently overloaded)
  const MAX_RETRIES = 2;
  const BASE_DELAY = 2000;
  let lastError = '';

  for (let attempt = 0; attempt <= MAX_RETRIES; attempt++) {
    try {
      if (attempt > 0) {
        await new Promise(r => setTimeout(r, BASE_DELAY * attempt));
      }

      const response = await Zotero.HTTP.request("GET", url, {
        headers,
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status === 401 || response.status === 403) {
        return {
          error: "CORE API requires a free API key. Register at https://core.ac.uk/services/api to get one. Set it in preferences.",
          total: 0,
          articles: [],
          source: "core",
        };
      }

      // Retry on 5xx server errors (Elasticsearch overload)
      if (response.status >= 500 && attempt < MAX_RETRIES) {
        lastError = `HTTP ${response.status}`;
        continue;
      }

      if (response.status >= 400) {
        return { error: `CORE API error: ${response.status}`, total: 0, articles: [], source: "core" };
      }

      const data = JSON.parse(response.responseText ?? "");
      const results = data.results || [];

      const articles = results.map((item: any) => {
        const authors = (item.authors || [])
          .map((a: any) => a.name || `${a.given || ""} ${a.family || ""}`.trim())
          .filter(Boolean)
          .join(", ");

        const journalName = item.journals?.[0]?.title || undefined;
        return {
          title: item.title || "",
          authors,
          year: item.yearPublished || item.publishedDate?.substring(0, 4) || "",
          abstract: item.description || item.abstract || "",
          doi: item.doi || "",
          url: item.sourceFulltextUrls?.[0] || item.downloadUrl || item.url || "",
          pdfUrl: item.downloadUrl || "",
          oaUrl: item.downloadUrl || item.sourceFulltextUrls?.[0] || "",
          citationCount: 0,
          source: "core" as const,
          containerTitle: journalName || undefined,
          journalName,
          publisher: item.publisher || undefined,
        };
      });

      return {
        total: data.totalCount || data.totalHits || results.length,
        returned: articles.length,
        source: "core",
        articles,
      };
     
    } catch (e: any) {
      lastError = e.message;
    }
  }

  // All retries exhausted
  return { error: `CORE search failed after retries: ${lastError}`, total: 0, articles: [], source: "core" };
}

// ─── Europe PMC ─────────────────────────────────────────────────────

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

export async function searchDimensions(args: { query: string; maxResults?: number }): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 25);
  try {
    const apiKey = getPrefDynamic("apis.dimensions.apiKey") as string;
    if (!apiKey) {
      return { error: "Dimensions API requires an API key. Set it in preferences.", total: 0, articles: [], source: "dimensions" };
    }

    const dsl = JSON.stringify({
      type: "documents",
      include_fields: ["title", "authors", "year", "abstract", "doi", "link", "times_cited", "journal", "type"],
      limit: maxResults,
      search_documents: args.query,
    });

    const resp = await Zotero.HTTP.request("POST", "https://api.dimensions.ai/dsl/v2", {
      headers: {
        "Content-Type": "application/json",
        "Authorization": `Bearer ${apiKey}`,
        ...LEADERO_HTTP_HEADERS,
      },
      body: dsl,
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (resp.status >= 400) {
      return { error: `Dimensions API error: ${resp.status}`, total: 0, articles: [], source: "dimensions" };
    }

    const data = JSON.parse(resp.responseText ?? "");
    const docs = data.documents || [];

    const articles = docs.map((doc: any) => ({
      title: doc.title || "",
      authors: (doc.authors || [])
        .map((a: any) => a.first_name ? `${a.first_name} ${a.last_name}` : a.full_name)
        .filter(Boolean)
        .join(", "),
      year: doc.year || "",
      abstract: doc.abstract || "",
      doi: doc.doi || "",
      url: doc.link || "",
      citationCount: doc.times_cited ?? 0,
      source: "dimensions" as const,
      containerTitle: doc.journal?.title || undefined,
      journalName: doc.journal?.title || undefined,
      issn: doc.journal?.issn || undefined,
      volume: doc.journal?.volume || undefined,
      pages: doc.journal?.pages || undefined,
      publicationType: doc.type || undefined,
      publisher: doc.publisher || undefined,
    }));

    return { total: docs.length, returned: articles.length, source: "dimensions", articles };
   
  } catch (e: any) {
    return { error: `Dimensions search failed: ${e.message}`, total: 0, articles: [], source: "dimensions" };
  }
}

// ─── PubMed ─────────────────────────────────────────────────────────

export async function searchPubMed(args: { query: string; maxResults?: number; year?: string; reviewOnly?: boolean }): Promise<any> {
  const maxResults = Math.min(args.maxResults ?? 10, 25);
  const apiKey = getPrefDynamic("apis.pubmed.apiKey") as string;

  try {
    // PubMed publication-type filter is appended to the search term.
    const term = args.reviewOnly ? `(${args.query}) AND Review[ptyp]` : args.query;
    // Step 1: ESearch - get PMIDs
    let searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(term)}&retmode=json&retmax=${maxResults}&tool=leadero`;
    if (apiKey) searchUrl += `&api_key=${encodeURIComponent(apiKey)}`;
    if (args.year) searchUrl += `&mindate=${args.year}&maxdate=${args.year}&datetype=pdat`;

    const searchResult = await httpJsonGet(searchUrl, undefined, 15000);

    if (!searchResult.ok) {
      return { error: `PubMed ESearch error: ${searchResult.status}`, total: 0, articles: [], source: "pubmed" };
    }

    const searchData = JSON.parse(searchResult.body);
    const idList: string[] = searchData.esearchresult?.idlist || [];
    if (idList.length === 0) {
      return { total: 0, returned: 0, source: "pubmed", articles: [] };
    }

    // Step 2: ESummary - get metadata (JSON)
    const pmids = idList.join(",");
    let summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmids}&retmode=json&tool=leadero`;
    if (apiKey) summaryUrl += `&api_key=${encodeURIComponent(apiKey)}`;

    const summaryResult = await httpJsonGet(summaryUrl, undefined, 15000);

    if (!summaryResult.ok) {
      return { error: `PubMed ESummary error: ${summaryResult.status}`, total: 0, articles: [], source: "pubmed" };
    }

    const summaryData = JSON.parse(summaryResult.body);
    const result = summaryData.result || {};

    // Step 3: EFetch - get abstracts and journal info (ESummary doesn't include them)
    const abstractMap = new Map<string, string>();
    const journalInfoMap = new Map<string, { containerTitle?: string; journalName?: string; issn?: string; volume?: string; issue?: string; pages?: string }>();
    try {
      let fetchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmids}&retmode=xml&tool=leadero`;
      if (apiKey) fetchUrl += `&api_key=${encodeURIComponent(apiKey)}`;

      const fetchResult = await httpJsonGet(fetchUrl, { Accept: "application/xml" }, 15000);

      if (fetchResult.ok) {
        const parser = new DOMParser();
        const doc = parser.parseFromString(fetchResult.body, "text/xml") as XMLDocument;
        const articleEls = doc.getElementsByTagName("PubmedArticle");
        for (let i = 0; i < articleEls.length; i++) {
          const articleEl = articleEls[i];
          const pmidEls = articleEl.getElementsByTagName("PMID");
          const pmid = pmidEls[0]?.textContent || "";
          const abstractEls = articleEl.getElementsByTagName("AbstractText");
          if (abstractEls.length > 0) {
            const parts: string[] = [];
            for (let j = 0; j < abstractEls.length; j++) {
              const label = abstractEls[j].getAttribute("Label");
              const text = abstractEls[j].textContent?.trim() || "";
              parts.push(label ? `${label}: ${text}` : text);
            }
            abstractMap.set(pmid, parts.join(" "));
          }
          // Extract journal info from XML
          const journalEl = articleEl.getElementsByTagName("Journal")[0];
          if (journalEl) {
            const jTitle = journalEl.getElementsByTagName("Title")[0]?.textContent || "";
            const jIssn = journalEl.getElementsByTagName("ISSN")[0]?.textContent || "";
            const jVolume = journalEl.getElementsByTagName("Volume")[0]?.textContent || "";
            const jIssue = journalEl.getElementsByTagName("Issue")[0]?.textContent || "";
            const medlinePgn = articleEl.getElementsByTagName("MedlinePgn")[0]?.textContent || "";
            if (jTitle || jIssn || jVolume || jIssue || medlinePgn) {
              journalInfoMap.set(pmid, {
                containerTitle: jTitle || undefined,
                journalName: jTitle || undefined,
                issn: jIssn || undefined,
                volume: jVolume || undefined,
                issue: jIssue || undefined,
                pages: medlinePgn || undefined,
              });
            }
          }
        }
      }
    } catch {
      // Non-critical: abstracts and journal info are supplementary
    }

    const articles = idList.map((pmid) => {
      const item = result[pmid];
      if (!item) return null;

      // Extract DOI from articleids array
      const doiEntry = (item.articleids || []).find((a: any) => a.idtype === "doi");
      const pmcEntry = (item.articleids || []).find((a: any) => a.idtype === "pmc");

      return {
        title: item.title || "",
        authors: (item.authors || []).map((a: any) => a.name).join(", "),
        year: (item.pubdate || "").split(" ")[0] || "",
        abstract: abstractMap.get(pmid) || "",
        doi: doiEntry?.value || "",
        url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
        pdfUrl: pmcEntry ? `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcEntry.value}/pdf/` : "",
        oaUrl: pmcEntry ? `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcEntry.value}/` : "",
        citationCount: 0,
        source: "pubmed" as const,
        ...(journalInfoMap.get(pmid) || {}),
      };
    }).filter(Boolean);

    return {
      total: parseInt(searchData.esearchresult?.count || "0", 10),
      returned: articles.length,
      source: "pubmed",
      articles,
    };
   
  } catch (e: any) {
    return { error: `PubMed search failed: ${e.message}`, total: 0, articles: [], source: "pubmed" };
  }
}

// ─── GitHub ─────────────────────────────────────────────────────────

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
    const response = await Zotero.HTTP.request("GET", url, {
      headers,
      timeout: 15000,
    } as any);

    if (response.status === 429 || response.status === 403) {
      return { error: "GitHub rate limit reached", total: 0, source: "github", articles: [] };
    }
    if (response.status >= 400) {
      return { error: `GitHub API error: ${response.status}`, total: 0, source: "github", articles: [] };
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
export async function searchOpenAlexSources(args: {
  search?: string;
  issn?: string;
  limit?: number;
  sortBy?: 'relevance' | 'works' | 'cited' | 'h5';
}): Promise<{ total: number; returned: number; source: 'openalex'; journals: OpenAlexJournal[]; error?: string }> {
  const perPage = Math.min(args.limit ?? 10, 25);
  try {
    const sortMap: Record<string, string> = {
      relevance: 'relevance_score:desc',
      works: 'works_count:desc',
      cited: 'cited_by_count:desc',
      h5: 'summary_stats.h5_index:desc',
    };
    const sortBy = args.sortBy ?? (args.search ? 'relevance' : 'works');

    let url = 'https://api.openalex.org/sources?';
    const params: string[] = [`per_page=${perPage}`, `select=id,display_name,issn,issn_l,type,works_count,cited_by_count,homepage_url,summary_stats,country_code,apc_usd,is_oa,is_in_doaj,first_publication_year,topics`];

    if (args.issn) {
      params.push(`filter=issn:${encodeURIComponent(args.issn)}`);
    } else if (args.search) {
      params.push(`search=${encodeURIComponent(args.search)}`);
    } else {
      return { total: 0, returned: 0, source: 'openalex', journals: [], error: 'search or issn required' };
    }

    // sort=relevance_score is only valid with `search`; for issn filter use works_count.
    const effectiveSort = args.issn && sortBy === 'relevance' ? 'works' : sortBy;
    if (sortMap[effectiveSort]) {
      params.push(`sort=${sortMap[effectiveSort]}`);
    }

    url += params.join('&');

    // Polite pool via email (the "apiKey" pref is actually a mailto address).
    const openalexKey = getPrefDynamic('apis.openalex.apiKey') as string;
    if (openalexKey) {
      url += `&mailto=${encodeURIComponent(openalexKey)}`;
    }

    const result = await httpJsonGet(url);
    if (!result.ok) {
      return { total: 0, returned: 0, source: 'openalex', journals: [], error: `OpenAlex /sources error: ${result.status}` };
    }

    const data = JSON.parse(result.body);
    const results: any[] = data.results || [];

    const journals: OpenAlexJournal[] = results.map((s: any) => {
      const issns: string[] = Array.isArray(s.issn) ? s.issn : [];
      const summaryStats = s.summary_stats || {};
      const rawTopics: any[] = Array.isArray(s.topics) ? s.topics : [];
      return {
        id: s.id || '',
        displayName: s.display_name || '',
        issn: issns[0],
        issnL: s.issn_l,
        type: s.type,
        worksCount: typeof s.works_count === 'number' ? s.works_count : undefined,
        citedByCount: typeof s.cited_by_count === 'number' ? s.cited_by_count : undefined,
        // h5_index lives under summary_stats in current OpenAlex responses.
        h5Index: typeof summaryStats.h5_index === 'number' ? summaryStats.h5_index : undefined,
        homepageUrl: s.homepage_url || undefined,
        // Academic indices from summary_stats.
        hIndex: typeof summaryStats.h_index === 'number' ? summaryStats.h_index : undefined,
        i10Index: typeof summaryStats.i10_index === 'number' ? summaryStats.i10_index : undefined,
        twoYearMeanCitedness: typeof summaryStats['2yr_mean_citedness'] === 'number'
          ? summaryStats['2yr_mean_citedness'] : undefined,
        // Publishing metadata.
        countryCode: s.country_code || undefined,
        apcUsd: typeof s.apc_usd === 'number' ? s.apc_usd : undefined,
        isOpenAccess: typeof s.is_oa === 'boolean' ? s.is_oa : undefined,
        isInDoaj: typeof s.is_in_doaj === 'boolean' ? s.is_in_doaj : undefined,
        firstPublicationYear: typeof s.first_publication_year === 'number' ? s.first_publication_year : undefined,
        // Top topics (journal scope). Keep top 5 by count.
        topics: rawTopics
          .sort((a, b) => (b.count ?? 0) - (a.count ?? 0))
          .slice(0, 5)
          .map((t: any) => ({
            displayName: t.display_name || '',
            field: t.field?.display_name || t.subfield?.display_name || undefined,
            count: typeof t.count === 'number' ? t.count : undefined,
          })),
      };
    });

    return {
      total: data.meta?.count || journals.length,
      returned: journals.length,
      source: 'openalex',
      journals,
    };
   
  } catch (e: any) {
    return { total: 0, returned: 0, source: 'openalex', journals: [], error: `OpenAlex /sources failed: ${e.message}` };
  }
}
