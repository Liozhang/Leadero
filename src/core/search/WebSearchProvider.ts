/**
 * Web Search Provider - Unified web search across multiple engines
 *
 * Supports: SerpAPI, Brave Search, Tavily, DuckDuckGo, Google Custom Search
 * All providers return a normalized WebSearchResult shape.
 */

import { getPrefDynamic } from "../../utils/prefs";

export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface WebSearchOptions {
  query: string;
  provider?: string;
  maxResults?: number;
}

class WebSearchProvider {
  private getDefaultProvider(): string {
    return (getPrefDynamic("search.web.defaultProvider") as string) || "duckduckgo";
  }

  async search(options: WebSearchOptions): Promise<{
    total?: number;
    returned: number;
    source: string;
    results: WebSearchResult[];
    error?: string;
  }> {
    const provider = options.provider || this.getDefaultProvider();
    const maxResults = Math.min(options.maxResults || 10, 20);

    try {
      switch (provider) {
        case "serpapi": return this.searchSerpAPI(options.query, maxResults);
        case "brave": return this.searchBrave(options.query, maxResults);
        case "tavily": return this.searchTavily(options.query, maxResults);
        case "google": return this.searchGoogleCustom(options.query, maxResults);
        case "duckduckgo":
        default: return this.searchDuckDuckGo(options.query, maxResults);
      }
    } catch (e: any) {
      return { error: `Web search failed (${provider}): ${e.message}`, returned: 0, source: provider, results: [] as WebSearchResult[] };
    }
  }

  // --- SerpAPI (Google results) ---
  private async searchSerpAPI(query: string, maxResults: number) {
    const apiKey = getPrefDynamic("search.web.serpapi.apiKey") as string;
    if (!apiKey) {
      return { error: "SerpAPI requires an API key. Set it in preferences.", returned: 0, source: "serpapi", results: [] as WebSearchResult[] };
    }

    const url = `https://serpapi.com/search.json?engine=google&q=${encodeURIComponent(query)}&api_key=${encodeURIComponent(apiKey)}&num=${maxResults}`;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json" },
      timeout: 15000,
    } as any);

    if (resp.status >= 400) {
      return { error: `SerpAPI error: ${resp.status}`, returned: 0, source: "serpapi", results: [] as WebSearchResult[] };
    }

    const data = JSON.parse(resp.responseText);
    const organic = data.organic_results || [];

    return {
      total: data.search_information?.total_results || organic.length,
      returned: organic.length,
      source: "serpapi",
      results: organic.slice(0, maxResults).map((item: any) => ({
        title: item.title || "",
        url: item.link || "",
        snippet: item.snippet || "",
        source: "serpapi",
      })),
    };
  }

  // --- Brave Search ---
  private async searchBrave(query: string, maxResults: number) {
    const apiKey = getPrefDynamic("search.web.brave.apiKey") as string;
    if (!apiKey) {
      return { error: "Brave Search requires an API key.", returned: 0, source: "brave", results: [] as WebSearchResult[] };
    }

    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${maxResults}`;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers: {
        Accept: "application/json",
        "X-Subscription-Token": apiKey,
      },
      timeout: 15000,
    } as any);

    if (resp.status >= 400) {
      return { error: `Brave Search error: ${resp.status}`, returned: 0, source: "brave", results: [] as WebSearchResult[] };
    }

    const data = JSON.parse(resp.responseText);
    const web = data.web?.results || [];

    return {
      total: data.web?.total_results || web.length,
      returned: web.length,
      source: "brave",
      results: web.slice(0, maxResults).map((item: any) => ({
        title: item.title || "",
        url: item.url || "",
        snippet: item.description || item.extra_snippets?.[0] || "",
        source: "brave",
      })),
    };
  }

  // --- Tavily ---
  private async searchTavily(query: string, maxResults: number) {
    const apiKey = getPrefDynamic("search.web.tavily.apiKey") as string;
    if (!apiKey) {
      return { error: "Tavily requires an API key.", returned: 0, source: "tavily", results: [] as WebSearchResult[] };
    }

    const url = "https://api.tavily.com/search";
    const body = JSON.stringify({ api_key: apiKey, query, max_results: maxResults });

    const resp = await Zotero.HTTP.request("POST", url, {
      headers: { "Content-Type": "application/json" },
      body,
      timeout: 15000,
    } as any);

    if (resp.status >= 400) {
      return { error: `Tavily error: ${resp.status}`, returned: 0, source: "tavily", results: [] as WebSearchResult[] };
    }

    const data = JSON.parse(resp.responseText);
    const tavilyResults = data.results || [];

    return {
      total: tavilyResults.length,
      returned: tavilyResults.length,
      source: "tavily",
      results: tavilyResults.slice(0, maxResults).map((item: any) => ({
        title: item.title || "",
        url: item.url || "",
        snippet: item.content || "",
        source: "tavily",
      })),
    };
  }

  // --- Google Custom Search ---
  private async searchGoogleCustom(query: string, maxResults: number) {
    const apiKey = getPrefDynamic("search.web.google.apiKey") as string;
    const cx = getPrefDynamic("search.web.google.cx") as string;
    if (!apiKey || !cx) {
      return { error: "Google Custom Search requires both API Key and Search Engine ID (cx).", returned: 0, source: "google", results: [] as WebSearchResult[] };
    }

    const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(apiKey)}&cx=${encodeURIComponent(cx)}&q=${encodeURIComponent(query)}&num=${maxResults}`;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers: { Accept: "application/json" },
      timeout: 15000,
    } as any);

    if (resp.status >= 400) {
      return { error: `Google Custom Search error: ${resp.status}`, returned: 0, source: "google", results: [] as WebSearchResult[] };
    }

    const data = JSON.parse(resp.responseText);
    const items = data.items || [];

    return {
      total: data.searchInformation?.totalResults || items.length,
      returned: items.length,
      source: "google",
      results: items.slice(0, maxResults).map((item: any) => ({
        title: item.title || "",
        url: item.link || "",
        snippet: item.snippet || "",
        source: "google",
      })),
    };
  }

  // --- DuckDuckGo (no API key, HTML parsing) ---
  private async searchDuckDuckGo(query: string, maxResults: number) {
    const url = `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent(query)}`;

    const resp = await Zotero.HTTP.request("GET", url, {
      timeout: 15000,
    } as any);

    if (resp.status >= 400 || !resp.responseText) {
      return { error: `DuckDuckGo error: ${resp.status}`, returned: 0, source: "duckduckgo", results: [] as WebSearchResult[] };
    }

    const results: WebSearchResult[] = [];

    try {
      const parser = new DOMParser();
      const doc = parser.parseFromString(resp.responseText, "text/html");

      // Strategy 1: Parse table rows with result links
      const rows = doc.querySelectorAll("tr");
      for (const row of rows) {
        if (results.length >= maxResults) break;

        const linkEl = row.querySelector("a.result-link, td.result-link a, a[class*='result']");
        if (linkEl) {
          const href = linkEl.getAttribute("href") || "";
          const title = linkEl.textContent?.trim() || "";
          if (href.startsWith("http") && title.length > 5) {
            // Get snippet from adjacent cell
            const cells = row.querySelectorAll("td");
            let snippet = "";
            for (const cell of cells) {
              const text = cell.textContent?.trim() || "";
              if (text.length > 20 && !text.startsWith("http")) {
                snippet = text;
                break;
              }
            }
            results.push({ title, url: href, snippet, source: "duckduckgo" });
          }
        }
      }

      // Strategy 2: Fallback - find all external links
      if (results.length === 0) {
        const allLinks = doc.querySelectorAll("a[href]");
        for (const link of allLinks) {
          if (results.length >= maxResults) break;
          const href = link.getAttribute("href") || "";
          if (href.startsWith("/") || href.includes("duckduckgo.com")) continue;
          const title = link.textContent?.trim() || "";
          if (href.startsWith("http") && title.length > 10) {
            results.push({ title, url: href, snippet: "", source: "duckduckgo" });
          }
        }
      }
    } catch {
      // HTML parsing failed, return empty
    }

    return { total: results.length, returned: results.length, source: "duckduckgo", results };
  }
}

const webSearchProvider = new WebSearchProvider();

export default webSearchProvider;
export { WebSearchProvider };
