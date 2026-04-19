import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "search-library",
        name: "Search Library",
        description:
          "Search the LOCAL Zotero library for items matching a query. Returns item titles, authors, and IDs. Use this for library-internal search — for web search, use search-web instead.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search query string",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum number of results to return",
            required: false,
            default: 10,
          },
        ],
        handler: "searchLibrary",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "list-missing-pdfs",
        name: "List Missing PDFs",
        description:
          "List library items that do not have a PDF attachment. Supports filtering by collection, year range, and item type. Use before find-and-attach-pdf to identify papers needing PDF downloads.",
        category: "search",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to scope the search (omit for entire library)",
            required: false,
          },
          {
            name: "fromYear",
            type: "number",
            description: "Only include items from this year or later (e.g., 2020)",
            required: false,
          },
          {
            name: "toYear",
            type: "number",
            description: "Only include items from this year or earlier (e.g., 2024)",
            required: false,
          },
          {
            name: "itemType",
            type: "string",
            description: "Filter by Zotero item type (e.g., journalArticle, bookChapter)",
            required: false,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum items to return (default: 50)",
            required: false,
          },
        ],
        handler: "listMissingPdfs",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-academic-literature",
        name: "Search Academic Literature",
        description:
          "Search across ALL academic databases (OpenAlex, Semantic Scholar, CrossRef, arXiv, bioRxiv, CORE, Europe PMC, Dimensions, PubMed) simultaneously. Results are deduplicated by DOI. Returns the most comprehensive set of papers with PDF/OA links when available. Use this for broad literature discovery.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search keywords",
            required: true,
          },
          {
            name: "year",
            type: "string",
            description: "Year filter, e.g. '2023' or '2022-2024'",
            required: false,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results after deduplication (1-50)",
            required: false,
            default: 20,
          },
          {
            name: "sources",
            type: "array",
            description: "Which APIs to include. Omit for all.",
            required: false,
            enum: ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions", "pubmed"],
          },
          {
            name: "author",
            type: "string",
            description: "Filter by author name (CrossRef, OpenAlex, Semantic Scholar)",
            required: false,
          },
          {
            name: "journal",
            type: "string",
            description: "Filter by journal name (CrossRef, OpenAlex)",
            required: false,
          },
          {
            name: "sort",
            type: "string",
            description: "Sort order (OpenAlex, CrossRef)",
            required: false,
            enum: ["relevance", "published", "cited"],
            default: "relevance",
          },
        ],
        handler: "searchAcademicLiterature",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-web",
        name: "Search Web",
        description:
          "Search the web using a search engine. Providers: DuckDuckGo (free, no key), Serper.dev (Google results), SerpAPI (Google), Brave, Tavily, Google CSE, Perplexity (AI-powered search with synthesized answer), Exa.ai (semantic search), Bing, SearXNG (self-hosted), Wikipedia (encyclopedia, free), archive.org (web archive, free). Returns titles, URLs, and snippets.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search query",
            required: true,
          },
          {
            name: "provider",
            type: "string",
            description: "Search engine to use (default: configured in preferences)",
            required: false,
            enum: ["duckduckgo", "serper", "serpapi", "brave", "tavily", "google", "perplexity", "exa", "bing", "searxng", "wikipedia", "archive"],
          },
          {
            name: "maxResults",
            type: "number",
            description: "Max results (1-20)",
            required: false,
          },
        ],
        handler: "searchWeb",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "visit-webpage",
        name: "Visit Webpage",
        description:
          "Visit a webpage URL and extract its main text content. Returns the page title, extracted body text (boilerplate removed), word count, and section headings. Use this to read full articles found via search-web, rather than relying on snippets alone. Only static HTML is available — JavaScript-rendered content cannot be extracted.",
        category: "search",
        parameters: [
          {
            name: "url",
            type: "string",
            description: "The URL to visit",
            required: true,
          },
          {
            name: "goal",
            type: "string",
            description: "Research goal to guide content extraction (optional)",
            required: false,
          },
          {
            name: "maxLength",
            type: "number",
            description: "Maximum characters of text to return (default: 8000)",
            required: false,
          },
        ],
        handler: "visitWebpage",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-citation-chain",
        name: "Get Citation Chain",
        description:
          "Trace the citation chain of a paper (both forward and backward): find which papers it references and which papers cite it. Uses Semantic Scholar API. Also checks which cited/related papers already exist in the Zotero library. Provide either 'doi' or 'paperTitle' to identify the paper.",
        category: "search",
        parameters: [
          {
            name: "doi",
            type: "string",
            description: "DOI of the paper to trace citations for",
            required: false,
          },
          {
            name: "paperTitle",
            type: "string",
            description: "Title of the paper (used if DOI not provided)",
            required: false,
          },
          {
            name: "direction",
            type: "string",
            description: "Which direction to trace citations",
            required: false,
            enum: ["references", "citations", "both"],
            default: "both",
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum results per direction (1-50)",
            required: false,
            default: 20,
          },
        ],
        handler: "getCitationChain",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "sort-items-by-relevance",
        name: "Sort Items by Relevance",
        description:
          "Sort LOCAL library items in a collection (or given list) by relevance to a research question using embedding similarity. Returns ranked list with relevance scores.",
        category: "search",
        parameters: [
          {
            name: "question",
            type: "string",
            description: "The research question to rank items against",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to sort items from",
            required: false,
          },
          {
            name: "itemIds",
            type: "array",
            description: "Specific item IDs to sort (alternative to collectionId)",
            required: false,
          },
          {
            name: "topK",
            type: "number",
            description: "Max items to return",
            required: false,
            default: 20,
          },
        ],
        handler: "sortItemsByRelevance",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "search-annotations",
        name: "Search Annotations Across Papers",
        description:
          "Search through annotations/highlights ACROSS papers using semantic similarity. Find relevant passages even across different papers. For single-item annotations, use get-annotations.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "What to search for in annotations",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Limit search to a specific collection",
            required: false,
          },
          {
            name: "itemIds",
            type: "array",
            description: "Specific item IDs to search within",
            required: false,
          },
          {
            name: "topK",
            type: "number",
            description: "Max results to return",
            required: false,
            default: 15,
          },
        ],
        handler: "searchAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
