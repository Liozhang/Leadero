/** academic-search skill handlers. */

import { getPrefDynamic } from "../../../../utils/prefs";
import { LEADERO_HTTP_HEADERS } from "../../../../utils/httpHeaders";
import MetadataExtractor from "../../../metadata/MetadataExtractor";

/** Strip JATS XML tags from CrossRef abstracts */
function stripJatsXml(text: string): string {
  return text.replace(/<jats:[^>]+>/g, "").replace(/<\/jats:[^>]+>/g, "").replace(/<[^>]+>/g, "").trim();
}

/** Auto-detect identifier type from string pattern */
function detectIdentifierType(id: string): "doi" | "arxiv" | "pmid" | "isbn" | "url" | "title" {
  if (/^10\.\d{4,}\/.+/.test(id)) return "doi";
  if (/^https?:\/\/doi\.org\//i.test(id)) return "doi";
  if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(id)) return "arxiv";
  if (/^https?:\/\/arxiv\.org\//i.test(id)) return "arxiv";
  if (/^\d{1,8}$/.test(id) && id.length <= 8) return "pmid";
  if (/^(?:\d{9}[\dXx]|\d{13})$/.test(id.replace(/[-\s]/g, ""))) return "isbn";
  if (/^https?:\/\//i.test(id)) return "url";
  return "title";
}

const handlers = {
  async searchSemanticScholar(query: string, year?: string, limit?: number, filters?: { author?: string; journal?: string; sort?: string }): Promise<any> {
    const maxResults = limit || 10;
    let searchQuery = query;
    if (filters?.author) {
      searchQuery = `author:${filters.author} ${query}`;
    }
    let url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(searchQuery)}&limit=${maxResults}&fields=paperId,title,authors,year,abstract,externalIds,citationCount,url,venue,journal,publicationTypes`;

    if (year) {
      url += `&year=${encodeURIComponent(year)}`;
    }

    const headers: Record<string, string> = {
      Accept: "application/json",
      ...LEADERO_HTTP_HEADERS,
    };
    const ssKey = getPrefDynamic("apis.semanticScholar.apiKey") as string;
    if (ssKey) headers["x-api-key"] = ssKey;

    const response = await Zotero.HTTP.request("GET", url, {
      headers,
      timeout: 30000,
      // Disable Zotero's built-in 5xx retry (up to 1 hour) — agent loop handles retries
      errorDelayMax: 0,
    } as any);

    if (response.status === 429) {
      return { error: "Semantic Scholar rate limit reached. Add an API key in preferences for higher limits.", total: 0, articles: [] };
    }

    if (response.status >= 400) {
      return { error: `Semantic Scholar API error: ${response.status}`, total: 0, articles: [] };
    }

    const data = JSON.parse(response.responseText ?? "");
    const papers = data.data || [];

    const articles = papers.map((paper: any) => ({
      title: paper.title || "",
      authors: (paper.authors || []).map((a: any) => a.name).join(", "),
      year: paper.year,
      abstract: paper.abstract || "",
      doi: paper.externalIds?.DOI || "",
      citationCount: paper.citationCount || 0,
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
  },

  async searchCrossRef(query: string, year?: string, limit?: number, filters?: { author?: string; journal?: string; sort?: string }): Promise<any> {
    const maxResults = limit || 10;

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

    let url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${maxResults}&sort=${filters?.sort || "relevance"}`;

    if (filterParts.length > 0) {
      url += `&filter=${filterParts.join(",")}`;
    }
    if (filters?.author) {
      url += `&query.author=${encodeURIComponent(filters.author)}`;
    }

    const response = await Zotero.HTTP.request("GET", url, {
      headers: {
        Accept: "application/json",
        ...LEADERO_HTTP_HEADERS,
      },
      timeout: 30000,
      errorDelayMax: 0,
    } as any);

    if (response.status >= 400) {
      return { error: `CrossRef API error: ${response.status}`, total: 0, articles: [] };
    }

    const data = JSON.parse(response.responseText ?? "");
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
      citationCount: item["is-referenced-by-count"] || 0,
      url: item.URL || "",
      source: "crossref" as const,
    }));

    return {
      total: data.message?.["total-results"] || articles.length,
      returned: articles.length,
      source: "crossref",
      articles,
    };
  },

  async importArticle(args: {
    identifiers: string[];
    type?: "doi" | "arxiv" | "pmid" | "isbn" | "url" | "title";
    collectionId?: number;
  }): Promise<any> {
    const results: any[] = [];

    for (const rawId of args.identifiers) {
      const id = rawId.trim();
      if (!id) {
        results.push({ identifier: rawId, success: false, error: "Empty identifier" });
        continue;
      }

      try {
        // Determine type: explicit or auto-detect
        let type = args.type;
        if (!type) {
          type = detectIdentifierType(id);
        }

        let extractedId = id;
        // Normalize identifiers
        if (type === "doi") {
          extractedId = id.replace(/^https?:\/\/doi\.org\//, "");
        } else if (type === "arxiv") {
          extractedId = id
            .replace(/^https?:\/\/arxiv\.org\/abs\//, "")
            .replace(/^https?:\/\/arxiv\.org\//, "");
        } else if (type === "isbn") {
          extractedId = id.replace(/[^0-9X]/gi, "");
        }

        // Title: search CrossRef first to find DOI
        if (type === "title") {
          const cxUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(id)}&rows=1&sort=relevance`;
          const cxResp = await Zotero.HTTP.request("GET", cxUrl, {
            headers: {
              Accept: "application/json",
              ...LEADERO_HTTP_HEADERS,
            },
            timeout: 15000,
            errorDelayMax: 0,
          } as any);
          const cxData = JSON.parse(cxResp.responseText ?? "");
          const cxItems = cxData.message?.items || [];
          if (cxItems.length === 0 || !cxItems[0].DOI) {
            results.push({ identifier: id, success: false, error: `No DOI found for title: "${id}"` });
            continue;
          }
          extractedId = cxItems[0].DOI;
          type = "doi";
        }

        const metadata = await MetadataExtractor.extract(type, extractedId);
        if (!metadata.success) {
          results.push({ identifier: id, success: false, error: metadata.error || "Failed to extract metadata" });
          continue;
        }

        const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
        if (!itemId) {
          results.push({ identifier: id, success: false, error: "Failed to create item" });
          continue;
        }

        const item = Zotero.Items.get(itemId);
        results.push({
          success: true,
          itemId,
          title: item?.getField("title") || metadata.title || "",
          identifier: id,
          type,
          imported: true,
        });
      } catch (e: any) {
        results.push({ identifier: id, success: false, error: e.message });
      }
    }

    return {
      total: args.identifiers.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  // === Academic Search API implementations (called by searchAcademicLiterature) ===

  async searchOpenAlex(args: { query: string; year?: string; maxResults?: number; author?: string; journal?: string; sort?: string }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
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

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status >= 400) {
        return { error: `OpenAlex API error: ${response.status}`, total: 0, articles: [], source: "openalex" };
      }

      const data = JSON.parse(response.responseText ?? "");
      const results = data.results || [];

      const articles = results.map((work: any) => {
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
          citationCount: work.cited_by_count || 0,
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
      });

      return {
        total: data.meta?.count || results.length,
        returned: articles.length,
        source: "openalex",
        articles,
      };
    } catch (e: any) {
      return { error: `OpenAlex search failed: ${e.message}`, total: 0, articles: [], source: "openalex" };
    }
  },

  async searchArxiv(args: { query: string; maxResults?: number; author?: string; sort?: string }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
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
  },

  async searchBiorxiv(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      // bioRxiv has no public search API. Use OpenAlex filtered by bioRxiv source (S4306402567).
      let url = `https://api.openalex.org/works?search=${encodeURIComponent(args.query)}&filter=primary_location.source.id:https://openalex.org/S4306402567&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access,biblio,type&sort=relevance_score:desc`;

      const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
      if (openalexKey) {
        url += `&mailto=${encodeURIComponent(openalexKey)}`;
      }

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status >= 400) {
        return { error: `bioRxiv search error: ${response.status}`, total: 0, articles: [], source: "biorxiv" };
      }

      const data = JSON.parse(response.responseText ?? "");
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
          citationCount: work.cited_by_count || 0,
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
  },

  async searchCORE(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 20);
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
  },

  async searchEuropePMC(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(args.query)}&resultType=core&format=json&pageSize=${maxResults}`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 30000,
        errorDelayMax: 0,
      } as any);

      if (response.status >= 400) {
        return { error: `Europe PMC API error: ${response.status}`, total: 0, articles: [], source: "europe-pmc" };
      }

      const data = JSON.parse(response.responseText ?? "");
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
          citationCount: item.citationCount || 0,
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
  },

  async searchDimensions(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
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
        citationCount: doc.times_cited || 0,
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
  },

  async searchPubMed(args: { query: string; maxResults?: number; year?: string }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    const apiKey = getPrefDynamic("apis.pubmed.apiKey") as string;

    try {
      // Step 1: ESearch - get PMIDs
      let searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(args.query)}&retmode=json&retmax=${maxResults}&tool=leadero`;
      if (apiKey) searchUrl += `&api_key=${encodeURIComponent(apiKey)}`;
      if (args.year) searchUrl += `&mindate=${args.year}&maxdate=${args.year}&datetype=pdat`;

      const searchResp = await Zotero.HTTP.request("GET", searchUrl, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 15000,
        errorDelayMax: 0,
      } as any);

      if (searchResp.status >= 400) {
        return { error: `PubMed ESearch error: ${searchResp.status}`, total: 0, articles: [], source: "pubmed" };
      }

      const searchData = JSON.parse(searchResp.responseText ?? "");
      const idList: string[] = searchData.esearchresult?.idlist || [];
      if (idList.length === 0) {
        return { total: 0, returned: 0, source: "pubmed", articles: [] };
      }

      // Step 2: ESummary - get metadata (JSON)
      const pmids = idList.join(",");
      let summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmids}&retmode=json&tool=leadero`;
      if (apiKey) summaryUrl += `&api_key=${encodeURIComponent(apiKey)}`;

      const summaryResp = await Zotero.HTTP.request("GET", summaryUrl, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 15000,
      } as any);

      if (summaryResp.status >= 400) {
        return { error: `PubMed ESummary error: ${summaryResp.status}`, total: 0, articles: [], source: "pubmed" };
      }

      const summaryData = JSON.parse(summaryResp.responseText ?? "");
      const result = summaryData.result || {};

      // Step 3: EFetch - get abstracts and journal info (ESummary doesn't include them)
      const abstractMap = new Map<string, string>();
      const journalInfoMap = new Map<string, { containerTitle?: string; journalName?: string; issn?: string; volume?: string; issue?: string; pages?: string }>();
      try {
        let fetchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/efetch.fcgi?db=pubmed&id=${pmids}&retmode=xml&tool=leadero`;
        if (apiKey) fetchUrl += `&api_key=${encodeURIComponent(apiKey)}`;

        const fetchResp = await Zotero.HTTP.request("GET", fetchUrl, {
          headers: {
            Accept: "application/xml",
            ...LEADERO_HTTP_HEADERS,
          },
          timeout: 15000,
          errorDelayMax: 0,
        } as any);

        if (fetchResp.status < 400) {
          const parser = new DOMParser();
          const doc = parser.parseFromString(fetchResp.responseText, "text/xml") as XMLDocument;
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
  },

  async searchWeb(args: { query: string; provider?: string; maxResults?: number }): Promise<any> {
    try {
      const webSearch = (await import("../../../search/WebSearchProvider")).default;
      return webSearch.search(args);
    } catch (e: any) {
      return { error: e.message || "Web search failed", returned: 0, source: args.provider || "unknown", results: [] };
    }
  },

  async visitWebpage(args: { url: string; goal?: string; maxLength?: number }): Promise<any> {
    // When a research goal is provided, increase effective maxLength by 50% to capture more context
    const baseMaxLength = args.maxLength || 8000;
    const maxLength = args.goal ? Math.round(baseMaxLength * 1.5) : baseMaxLength;

    try {
      const resp = await Zotero.HTTP.request("GET", args.url, {
        headers: {
          ...LEADERO_HTTP_HEADERS,
        },
        responseType: "text",
        timeout: 30000,
        // Disable Zotero's built-in 5xx retry (up to 1 hour) — agent loop handles retries
        errorDelayMax: 0,
      } as any);

      const html = resp.responseText || "";
      if (resp.status >= 400 || !html) {
        return { url: args.url, error: `HTTP ${resp.status}: Failed to fetch page`, title: "", text: "", wordCount: 0, sections: [], pdfLinks: [] };
      }

      // Pre-truncate HTML to avoid DOMParser choke on huge pages (>500KB)
      const maxHtmlLen = 500_000;
      const truncatedHtml = html.length > maxHtmlLen ? html.substring(0, maxHtmlLen) : html;

      const parser = new DOMParser();
      const doc = parser.parseFromString(truncatedHtml, "text/html");
      const title = doc.querySelector("title")?.textContent?.trim() || "";

      // Scan PDF links before removeSelectors cleans up iframe/embed elements
      const pdfUrlSet = new Set<string>();
      const pdfSelectors = [
        { sel: 'a[href*="pdf" i]', attr: "href" },
        { sel: 'embed[src*="pdf" i]', attr: "src" },
        { sel: 'iframe[src*="pdf" i]', attr: "src" },
        { sel: 'source[src*="pdf" i]', attr: "src" },
      ];
      for (const { sel, attr } of pdfSelectors) {
        doc.querySelectorAll(sel).forEach((el: Element) => {
          const raw = el.getAttribute(attr);
          if (!raw) return;
          try {
            const absolute = new URL(raw, args.url).href;
            // Filter out ads / tracking pixels (tiny or irrelevant patterns)
            if (/ad[sx]?[/._-]|tracker|pixel|beacon|analytics/i.test(absolute)) return;
            pdfUrlSet.add(absolute);
          } catch { /* skip invalid URLs */ }
        });
      }
      const pdfLinks = [...pdfUrlSet].slice(0, 10);

      // Extract SPA detection data before removeSelectors cleans up the DOM
      // Don't save doc reference directly (reference alias gets modified by removeSelectors)
      const spaCheckData = {
        scriptCount: doc.querySelectorAll("script").length,
        bodyChildCount: doc.body?.children?.length ?? 0,
        bodyTextLen: (doc.body?.textContent || "").replace(/\s+/g, "").length,
        hasSpaRoot: !!["#__next", "#__nuxt", "#__sapper", "[data-reactroot]", "app-root", "[ng-version]"]
          .some(sel => doc.querySelector(sel)),
        hasNoscript: (Array.from(doc.querySelectorAll("noscript")) as Element[])
          .some((ns: Element) => {
            const c = (ns.textContent || "").toLowerCase();
            return c.includes("javascript") && c.includes("enable");
          }),
        generatorMeta: (doc.querySelector('meta[name="generator"]')?.getAttribute("content") || "").toLowerCase(),
      };

      // Remove boilerplate elements
      const removeSelectors = ["script", "style", "nav", "footer", "header", "aside", "iframe", "noscript", ".ad", ".advertisement", ".sidebar", ".comment", ".comments", "#comments"];
      for (const sel of removeSelectors) {
        doc.querySelectorAll(sel).forEach((el: Element) => el.remove());
      }

      // Extract main content: try semantic elements first, then largest div
      const candidates: Element[] = [];
      const article = doc.querySelector("article");
      const main = doc.querySelector("main");
      if (article) candidates.push(article);
      if (main && main !== article) candidates.push(main);

      if (candidates.length === 0) {
        // Fallback: find the div with most text content (limit scan to first 200)
        let maxLen = 0;
        let bestDiv: Element | null = null;
        const divs = doc.querySelectorAll("div, section");
        const scanLimit = Math.min(divs.length, 200);
        for (let i = 0; i < scanLimit; i++) {
          const len = (divs[i].textContent || "").length;
          if (len > maxLen) { maxLen = len; bestDiv = divs[i]; }
        }
        if (bestDiv) candidates.push(bestDiv);
      }

      // If still nothing, use body
      const source = candidates[0] || doc.body;
      let text = (source.textContent || "").replace(/\s+/g, " ").trim();

      // Extract section headings
      const sections: string[] = [];
      source.querySelectorAll("h1, h2, h3").forEach((h: Element) => {
        const t = (h.textContent || "").trim();
        if (t.length > 0 && t.length < 200) sections.push(t);
      });

      // Truncate
      if (text.length > maxLength) {
        text = text.substring(0, maxLength) + "...";
      }

      // SPA detection: if static extraction is insufficient, try JS rendering
      try {
        const { needsJsRendering, fetchWithBrowser } = await import("../../../search/FetchWithBrowser");
        if (needsJsRendering(truncatedHtml, spaCheckData, text)) {
          const jsResult = await fetchWithBrowser(args.url, maxLength);
          // Only accept JS rendering if text volume is >= 1.5x static result
          if (jsResult && jsResult.text.length > text.length * 1.5) {
            return {
              url: args.url,
              title: jsResult.title || title,
              text: jsResult.text,
              wordCount: jsResult.wordCount,
              sections: jsResult.sections.length > 0 ? jsResult.sections : sections,
              pdfLinks,
              ...(args.goal ? { goal: args.goal } : {}),
            };
          }
        }
      } catch { /* JS rendering failed, fall back to static result */ }

      return {
        url: args.url,
        title,
        text,
        wordCount: text.split(/\s+/).length,
        sections,
        pdfLinks,
        ...(args.goal ? { goal: args.goal } : {}),
      };
    } catch (e: any) {
      return { url: args.url, error: e.message || "Failed to fetch page", title: "", text: "", wordCount: 0, sections: [], pdfLinks: [] };
    }
  },

  // === GitHub Repository Search ===

  async searchGithub(query: string, year?: string, limit?: number): Promise<any> {
    const maxResults = limit || 10;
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
        citationCount: repo.stargazers_count || 0,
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
      return { error: e.message || "GitHub search failed", total: 0, source: "github", articles: [] };
    }
  },

  // === Unified Academic Search ===

  async callSearchAPI(source: string, query: string, year?: string, limit?: number, filters?: { author?: string; journal?: string; sort?: string }): Promise<any> {
    switch (source) {
      case "openalex": return this.searchOpenAlex({ query, year, maxResults: limit, author: filters?.author, journal: filters?.journal, sort: filters?.sort });
      case "semantic-scholar": return this.searchSemanticScholar(query, year, limit, filters);
      case "crossref": return this.searchCrossRef(query, year, limit, filters);
      case "arxiv": return this.searchArxiv({ query, maxResults: limit, author: filters?.author, sort: filters?.sort });
      case "biorxiv": return this.searchBiorxiv({ query, maxResults: limit });
      case "core": return this.searchCORE({ query, maxResults: limit });
      case "europe-pmc": return this.searchEuropePMC({ query, maxResults: limit });
      case "dimensions": return this.searchDimensions({ query, maxResults: limit });
      case "pubmed": return this.searchPubMed({ query, maxResults: limit, year });
      case "github": return this.searchGithub(query, year, limit);
      default: return { articles: [] };
    }
  },

  deduplicateArticles(articles: any[]): any[] {
    const seen = new Map<string, any>();

    for (const article of articles) {
      if (article.doi) {
        const key = article.doi.toLowerCase().trim();
        if (!seen.has(key)) {
          seen.set(key, article);
        } else {
          this.mergeArticleInfo(seen.get(key)!, article);
        }
        continue;
      }

      const titleKey = article.title.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (titleKey.length < 10) continue;
      if (!seen.has(titleKey)) {
        seen.set(titleKey, article);
      } else {
        this.mergeArticleInfo(seen.get(titleKey)!, article);
      }
    }

    return Array.from(seen.values());
  },

  mergeArticleInfo(target: any, source: any): void {
    // Title: keep the longer one
    if (source.title && source.title.length > (target.title || "").length) {
      target.title = source.title;
    }
    // Abstract: keep the longer one
    if (source.abstract && source.abstract.length > (target.abstract || "").length) {
      target.abstract = source.abstract;
    }
    // Authors: union (merge unique authors)
    if (source.authors) {
      if (!target.authors) target.authors = source.authors;
      else {
        const existing = new Set(String(target.authors).split(/[;,]/).map((a: string) => a.trim().toLowerCase()));
        const sourceList = String(source.authors).split(/[;,]/);
        for (const a of sourceList) {
          if (!existing.has(a.trim().toLowerCase())) {
            target.authors += "; " + a.trim();
          }
        }
      }
    }
    // Journal: prefer non-empty
    if (!target.containerTitle && source.containerTitle) target.containerTitle = source.containerTitle;
    // Journal name: prefer non-empty, longer name
    if (!target.journalName && source.journalName) target.journalName = source.journalName;
    else if (source.journalName && source.journalName.length > (target.journalName || "").length) {
      target.journalName = source.journalName;
    }
    // ISSN: prefer non-empty
    if (!target.issn && source.issn) target.issn = source.issn;
    // Volume: prefer non-empty
    if (!target.volume && source.volume) target.volume = source.volume;
    // Issue: prefer non-empty
    if (!target.issue && source.issue) target.issue = source.issue;
    // Pages: prefer non-empty, more detailed
    if (!target.pages && source.pages) target.pages = source.pages;
    else if (source.pages && source.pages.length > (target.pages || "").length) {
      target.pages = source.pages;
    }
    // Publisher: prefer non-empty
    if (!target.publisher && source.publisher) target.publisher = source.publisher;
    // Year: prefer earliest
    if (source.year) {
      const targetYear = typeof target.year === "string" ? parseInt(target.year) || 0 : target.year;
      const sourceYear = typeof source.year === "string" ? parseInt(source.year) || 0 : source.year;
      if (!targetYear || (sourceYear > 0 && sourceYear < targetYear)) target.year = source.year;
    }
    // Citation count: prefer maximum
    const tc = typeof target.citationCount === "number" ? target.citationCount : parseInt(target.citationCount) || 0;
    const sc = typeof source.citationCount === "number" ? source.citationCount : parseInt(source.citationCount) || 0;
    if (sc > tc) target.citationCount = source.citationCount;
    // URL: prefer PubMed URL
    if (source.url && source.url.includes("pubmed.ncbi.nlm.nih.gov")) {
      target.url = source.url;
    }
    // PDF / OA URLs
    if (!target.pdfUrl && source.pdfUrl) target.pdfUrl = source.pdfUrl;
    if (!target.oaUrl && source.oaUrl) target.oaUrl = source.oaUrl;
    // DOI
    if (!target.doi && source.doi) target.doi = source.doi;
    // Publication type: prefer journal_article
    const pt = (target.publicationType || "").toLowerCase().replace(/[-_\s]/g, "");
    const spt = (source.publicationType || "").toLowerCase().replace(/[-_\s]/g, "");
    if (pt !== "journalarticle" && spt === "journalarticle") target.publicationType = source.publicationType;
    // Sources: merge unique
    if (!target.sources) target.sources = [target.source];
    if (!target.sources.includes(source.source)) target.sources.push(source.source);
  },


};

export default handlers;
