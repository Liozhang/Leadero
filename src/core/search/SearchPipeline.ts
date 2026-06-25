/**
 * SearchPipeline — Multi-round iterative deep search engine.
 *
 * Ported from CrawlerScheduler (src/scheduler.py),
 * adapted to Leadero's TypeScript / Zotero plugin environment.
 *
 * Architecture: Agent calls `deep-search` once → Pipeline runs N rounds internally.
 * Each round: search → filter → full-text fetch → heuristic scoring → AI evaluation
 *             → score fusion → event decomposition → query discovery → next round.
 */

import discoveryEngine from "./DiscoveryEngine";
import qualityMemory from "./SearchQualityFilter";
import academicSearchHandlers from "../tool/builtin/handlers/academic-search";
import { fetchFullText } from "./scoring/web-content-fetcher";
import { heuristicScoreSearchResult, DOMAIN_AUTHORITY } from "./scoring/search-result-scorer";
import { fuseScores } from "./scoring/score-fusion";
import { DEFAULT_AI_WEIGHT } from "../../utils/constants";
import { deduplicateQueriesJaccard, filterByTitleKeywords } from "./DiscoveryEngine";
import webSearchProvider from "./WebSearchProvider"; import AIProviderRegistry from "../ai/AIProviderRegistry";
import { AcademicQueryAdapter, type AdaptedQueries } from "./AcademicQueryAdapter";
import { scoreAcademicArticle, prefetchMetrics } from "./scoring/academic-scorer";
import { SearchLearning } from "./SearchLearning";
import { SAFE_BATCH_SIZE } from "../../utils/constants";

// ==================== Types ====================

export interface SearchPipelineConfig {
  query: string;
  maxRounds: number;           // default: 3, max: 5
  maxResultsPerRound: number;  // default: 20
  maxTotalResults: number;     // default: 50
  sources?: string[];          // academic API list
  includeWebSearch?: boolean;
  scoreThreshold: number;      // default: 50
  aiWeight: number;            // default: DEFAULT_AI_WEIGHT
  abortSignal?: AbortSignal;   // for cancellation support
}

export interface FusionPaper {
  title: string;
  authors: string;
  year: number | string;
  doi: string;
  abstract: string;
  citationCount: number;
  source: string;
  containerTitle?: string;
  journalName?: string;
  issn?: string;
  volume?: string;
  issue?: string;
  pages?: string;
  publicationType?: string;
  publisher?: string;
  url: string;
  pdfUrl?: string;
  oaUrl?: string;
  // Scoring fields
  heuristicScore: number;
  aiScore: number;
  fusedScore: number;
  // Pipeline metadata
  round: number;
  searchSources: string[];
  fullTextAvailable: boolean;
  // AI evaluation fields
  paperType: string;
  isRoundup: boolean;
  isBreakthrough: boolean;
  frontierScore: number;
  primaryDomain: string;
  tags: string[];
  relevanceReason: string;
  keyContribution: string;
  additions: string[];
  deductions: string[];
  queryOrigin: string;
  /** Full text content (post-cleaned), available when fetchFullText succeeded */
  fullText?: string;
}

/** Lightweight representation of a web search result before fusion. */
interface WebPaper {
  title: string;
  url: string;
  snippet: string;
  source: string;
  queryOrigin: string;
}                                                                        
export interface PipelineResult {
  papers: FusionPaper[];
  metadata: {
    rounds: number;
    totalSearched: number;
    totalEvaluated: number;
    totalFullTextFetched: number;
    queriesByRound: string[][];
    discoveredQueries: string[];
    decomposedEvents: Array<{ title: string; queries: string[] }>;
    scoreDistribution: { high: number; medium: number; low: number };
    /** Number of papers where AI evaluation failed (fusedScore capped at heuristicScore*0.6, max 50) */
    aiFallbackCount: number;
    /** Queries enriched from web search results (Phase A → Phase B bridge) */
    enrichedQueriesFromWeb?: string[];
  };
}

// ==================== Constants ====================

const DEFAULT_SOURCES = ["openalex", "semantic-scholar", "crossref", "arxiv", "europe-pmc", "pubmed"];
const QUERIES_PER_ROUND = 5;

// ==================== Pipeline ====================

class SearchPipeline {
  private config: SearchPipelineConfig;

  constructor(config: SearchPipelineConfig) {
    this.config = {
      maxRounds: Math.min(config.maxRounds || 3, 5),
      maxResultsPerRound: config.maxResultsPerRound ?? 20,
      maxTotalResults: config.maxTotalResults ?? 50,
      sources: config.sources?.length ? config.sources : DEFAULT_SOURCES,
      includeWebSearch: config.includeWebSearch ?? false,
      scoreThreshold: config.scoreThreshold ?? 50,
      aiWeight: config.aiWeight ?? DEFAULT_AI_WEIGHT,
      query: config.query,
      abortSignal: config.abortSignal,
    };
  }

  /** Throw if pipeline has been cancelled. */
  private checkAbort(): void {
    if (this.config.abortSignal?.aborted) {
      throw new Error('cancelled');
    }
  }

  async run(): Promise<PipelineResult> {
    const { query, maxRounds } = this.config;

    // 0. Hydrate search learning from previous sessions
    await this.searchLearning.hydrate();

    // 1. Query expansion
    const { expandedQueries, concepts } = await discoveryEngine.expandQueryWithAI(query);
    this.checkAbort();
    const initialQueries = [query, ...expandedQueries].slice(0, QUERIES_PER_ROUND + 1);

    // 2. Build exclusion operators from quality memory
    const excludedDomains = qualityMemory.getExcludedDomains();
    qualityMemory.prune();

    // Tracking state
    const usedQueries = new Set<string>();
    const allPapers: FusionPaper[] = [];
    const queriesByRound: string[][] = [];
    const allDiscoveredQueries: string[] = [];
    const allDecomposedEvents: Array<{ title: string; queries: string[] }> = [];
    let totalSearched = 0;
    let totalEvaluated = 0;
    let totalFullTextFetched = 0;
    let totalAiFallback = 0;
    let actualRounds = 0;
    let enrichedQueriesFromWeb: string[] = [];  
    // ==================== Phase A: Web Search ====================
    let webPapers: WebPaper[] = [];
    if (this.config.includeWebSearch) {
      webPapers = await this.webSearchRound(initialQueries.slice(0, 3));
      this.checkAbort();

      // Extract enriched queries from web results for Phase B
      enrichedQueriesFromWeb = this.enrichedQueriesFromWeb(webPapers, query);
    }

    // ==================== Phase B: Academic Search ====================
    // Start from round 1 (or skip if Phase A consumed it)
    const startRound = webPapers.length > 0 ? 1 : 1;
    const academicRounds = maxRounds;
    let currentQueries = enrichedQueriesFromWeb.length > 0
      ? [...initialQueries, ...enrichedQueriesFromWeb].slice(0, QUERIES_PER_ROUND + 1)
      : initialQueries;

    for (let round = startRound; round <= academicRounds; round++) {
      // Filter out already-used queries
      const freshQueries = currentQueries.filter((q) => !usedQueries.has(q.toLowerCase().trim()));
      if (freshQueries.length === 0) break;

      for (const q of freshQueries) usedQueries.add(q.toLowerCase().trim());
      queriesByRound.push([...freshQueries]);
      actualRounds = round;

      // Check total cap
      if (allPapers.length >= this.config.maxTotalResults) break;

      // --- Search phase ---
      const rawArticles = await this.searchRound(freshQueries);
      this.checkAbort();
      totalSearched += rawArticles.length;

      // --- Deduplicate ---
      const deduped = academicSearchHandlers.deduplicateArticles(rawArticles);

      // --- Filter: domain whitelist/blacklist ---
      const domainFiltered = discoveryEngine.filterByDomain(deduped);

      // --- Filter: quality memory post-filter ---
      const qualityFiltered = excludedDomains.length > 0
        ? domainFiltered.filter((a: any) => {
            const url = a.url || a.oaUrl || "";
            if (!url) return true;
            try {
              const host = new URL(String(url)).hostname.replace(/^www\./, "").toLowerCase();
              return !excludedDomains.some((d) => host === d || host.endsWith(`.${d}`));
            } catch { return true; }
          })
        : domainFiltered;

      // --- Filter: title keyword soft sort (matched first) ---
      const titleSorted = filterByTitleKeywords(qualityFiltered, query);

      // --- Filter: library dedup ---
      const newToLibrary = await this.filterLibraryDuplicates(titleSorted);

      // --- Adaptive full-text fetch ---
      const fetchResults = await this.fetchFullTexts(newToLibrary);
      this.checkAbort();
      totalFullTextFetched += fetchResults.filter((r) => r.fullText !== null).length;

      // --- Heuristic scoring (use AI-generated concepts as dynamic keywords) ---
      const pipelineKeywords = concepts.length > 0 ? concepts : undefined;
      // Prefetch JCR+CASS+Warning metrics in one DB query (avoids per-paper async lookup)
      const { jcrQuartileMap, cassQuartileMap, warningSet } = await prefetchMetrics(fetchResults.map(r => r.article));
      const scored = fetchResults.map((r) => {
        const { score: heuristic } = heuristicScoreSearchResult(r.article, r.fullText ?? undefined, pipelineKeywords);
        const { score: academic } = scoreAcademicArticle({
          title: r.article.title || "",
          abstract: r.article.abstract || "",
          citationCount: r.article.citationCount ?? 0,
          year: r.article.year || "",
          source: r.article.source || "",
          containerTitle: r.article.containerTitle || r.article.journalName || "",
          publicationType: r.article.publicationType,
          doi: r.article.doi,
        }, jcrQuartileMap, cassQuartileMap, warningSet);
        // Academic scorer complements heuristic: take the higher of the two
        return { ...r, heuristicScore: Math.max(heuristic, academic) };
      });

      // --- AI batch evaluation ---
      const aiResults = await this.aiBatchEvaluate(scored, query);
      this.checkAbort();
      totalEvaluated += scored.length;

      // --- Score fusion + build results ---
      const roundPapers: FusionPaper[] = [];
      let roundAiFallback = 0;
      for (let i = 0; i < scored.length; i++) {
        const s = scored[i];
        const ai = aiResults[i];
        const fused = fuseScores(ai.score, s.heuristicScore, this.config.aiWeight);
        if (ai.aiFailed) roundAiFallback++;

        if (fused < this.config.scoreThreshold) {
          this.recordLowQuality(s.article, fused);
          continue;
        }

        const article = s.article;
                if (fused >= 70) {
          try {
            const hqDomain = new URL(article.url || article.oaUrl || "").hostname.replace(/^www\./, "");
            qualityMemory.recordHighQuality(hqDomain, "high_fused_score", fused);
          } catch { /* skip invalid URLs */ }
        }

        roundPapers.push({
          title: article.title || "",
          authors: article.authors || "",
          year: article.year ?? 0,
          doi: article.doi || "",
          abstract: article.abstract || "",
          citationCount: article.citationCount ?? 0,
          source: article.source || "",
          containerTitle: article.containerTitle || "",
          journalName: article.journalName || article.containerTitle || undefined,
          issn: article.issn || undefined,
          volume: article.volume || undefined,
          issue: article.issue || undefined,
          pages: article.pages || undefined,
          publicationType: article.publicationType || undefined,
          publisher: article.publisher || undefined,
          url: article.url || (article.doi ? `https://doi.org/${article.doi}` : ""),
          pdfUrl: article.pdfUrl,
          oaUrl: article.oaUrl,
          heuristicScore: s.heuristicScore,
          aiScore: ai.score,
          fusedScore: fused,
          round,
          searchSources: article.sources || (article.source ? [article.source] : []),
          fullTextAvailable: s.fullText !== null,
          fullText: s.fullText ?? undefined,            paperType: ai.paperType,
          isRoundup: ai.isRoundup,
          isBreakthrough: ai.isBreakthrough,
          frontierScore: ai.frontierScore,
          primaryDomain: ai.primaryDomain,
          tags: ai.tags,
          relevanceReason: ai.relevanceReason,
          keyContribution: ai.keyContribution,
          additions: ai.additions,
          deductions: ai.deductions,
          queryOrigin: article._queryOrigin || freshQueries[0],
        });
      }

      allPapers.push(...roundPapers);
      totalAiFallback += roundAiFallback;

      // --- Record search results for cross-session learning ---
      for (const q of freshQueries) {
        this.searchLearning.recordSearchResult(q, roundPapers);
      }

      // --- Event decomposition (roundup articles) ---
      const roundups = roundPapers.filter((p) => p.isRoundup);
      if (roundups.length > 0) {
        const { subQueries, events } = await discoveryEngine.decomposeRoundup(
          roundups.map((p) => ({ title: p.title, abstract: p.abstract })),
        );
        allDecomposedEvents.push(...events);
        if (subQueries.length > 0) {
          allDiscoveredQueries.push(...subQueries);
        }
      }

      // --- Query discovery (not on last round) ---
      if (round < academicRounds) {
        const highQuality = roundPapers.filter((p) => p.fusedScore >= 70);
        if (highQuality.length > 0) {
          const discovered = await discoveryEngine.discoverNewQueries(highQuality);
          const newQueries = discovered.newSearchQueries || [];
          if (newQueries.length > 0) {
            allDiscoveredQueries.push(...newQueries);
          }

          const candidates = deduplicateQueriesJaccard([...newQueries, ...allDiscoveredQueries]);
          currentQueries = candidates.slice(0, QUERIES_PER_ROUND);
        } else {
          currentQueries = allDiscoveredQueries.length > 0
            ? allDiscoveredQueries.slice(0, QUERIES_PER_ROUND)
            : [];
        }
      } else {
        currentQueries = [];
      }

      if (currentQueries.length === 0 && round < academicRounds) break;
    }

    // --- Merge web papers into final results ---
    const mergedPapers = this.mergeAndDeduplicate(allPapers, webPapers);  
    // --- Sort by fused score ---
    mergedPapers.sort((a, b) => b.fusedScore - a.fusedScore);
    const finalPapers = mergedPapers.slice(0, this.config.maxTotalResults);

    // --- Score distribution ---
    const high = finalPapers.filter((p) => p.fusedScore >= 70).length;
    const medium = finalPapers.filter((p) => p.fusedScore >= 50 && p.fusedScore < 70).length;
    const low = finalPapers.filter((p) => p.fusedScore < 50).length;

    // Persist search learning data before returning
    await this.searchLearning.persist();

    return {
      papers: finalPapers,
      metadata: {
        rounds: actualRounds,
        totalSearched,
        totalEvaluated,
        totalFullTextFetched,
        queriesByRound,
        discoveredQueries: allDiscoveredQueries,
        decomposedEvents: allDecomposedEvents,
        scoreDistribution: { high, medium, low },
        aiFallbackCount: totalAiFallback,
        enrichedQueriesFromWeb,        },
    };
  }

  // ==================== Internal Methods ====================

    /**
   * Execute web search for the initial queries using WebSearchProvider.
   * Returns lightweight WebPaper results for query enrichment.
   */
  private async webSearchRound(queries: string[]): Promise<WebPaper[]> {
    const results: WebPaper[] = [];
    const webQueries = queries.slice(0, 3); // Limit to 3 queries for web search

    const searchPromises = webQueries.map((q) =>
      webSearchProvider.search({ query: q, maxResults: 10 })
        .then((res) => ({ query: q, results: res.results }))
        .catch(() => ({ query: q, results: [] as import("./WebSearchProvider").WebSearchResult[] }))
    );

    const settled = await Promise.allSettled(searchPromises);
    for (const r of settled) {
      if (r.status !== "fulfilled") continue;
      for (const item of r.value.results.slice(0, 10)) {
        results.push({
          title: item.title || "",
          url: item.url,
          snippet: item.snippet || "",
          source: item.source || "web",
          queryOrigin: r.value.query,
        });
      }
    }
    return results;
  }

    /**
   * Extract enriched queries from web search results.
   * Uses regex to extract tool names, method names, and institution names from titles/snippets.
   */
  private enrichedQueriesFromWeb(webPapers: WebPaper[], originalQuery: string): string[] {
    if (webPapers.length === 0) return [];

    const signals: string[] = [];

    for (const wp of webPapers) {
      const text = `${wp.title} ${wp.snippet}`;

      // Extract quoted names: "AlphaFold 3", "GPT-4"
      const quotedMatches = text.match(/"([^"]{2,50})"/g);
      if (quotedMatches) {
        for (const m of quotedMatches) {
          signals.push(m.replace(/"/g, ""));
        }
      }

      // Extract CamelCase technical terms
      const camelMatches = text.match(/\b([A-Z][a-z]+(?:[A-Z][a-z]+)+)\b/g);
      if (camelMatches) signals.push(...camelMatches);

      // Extract hyphenated technical terms
      const hyphenMatches = text.match(/\b([A-Z][A-Za-z]*-[A-Za-z0-9]+(?:-[A-Za-z0-9]+)*)\b/g);
      if (hyphenMatches) signals.push(...hyphenMatches);
    }

    // Combine signals with original query and deduplicate
    const candidates = signals
      .filter((s) => s.length >= 2 && s.length <= 60)
      .map((s) => `${s} ${originalQuery}`);

    return deduplicateQueriesJaccard(candidates).slice(0, 5);
  }

    /**
   * Merge Phase B academic papers with Phase A web papers.
   * Deduplication: DOI → URL → Jaccard title similarity (> 0.8) → keep academic.
   * Web papers get lightweight heuristic score only (no AI eval).
   */
  private mergeAndDeduplicate(academicPapers: FusionPaper[], webPapers: WebPaper[]): FusionPaper[] {
    const result: FusionPaper[] = [...academicPapers];
    if (webPapers.length === 0) return result;

    const existingDois = new Set<string>();
    const existingUrls = new Set<string>();
    const academicTitleTokens: Set<string>[] = [];
    for (const p of academicPapers) {
      if (p.doi) existingDois.add(p.doi.toLowerCase());
      if (p.url) existingUrls.add(this.normalizeUrl(p.url));
      academicTitleTokens.push(new Set(p.title.toLowerCase().split(/\s+/)));
    }

    for (const wp of webPapers) {
      const normalizedUrl = this.normalizeUrl(wp.url);
      if (existingUrls.has(normalizedUrl)) continue;

      // Jaccard title dedup: skip if too similar to any academic paper
      const wpTokens = new Set(wp.title.toLowerCase().split(/\s+/));
      let isDuplicateTitle = false;
      for (const academicTokens of academicTitleTokens) {
        if (academicTokens.size === 0 || wpTokens.size === 0) continue;
        let intersection = 0;
        for (const t of wpTokens) { if (academicTokens.has(t)) intersection++; }
        const union = new Set([...wpTokens, ...academicTokens]).size;
        if (union > 0 && intersection / union > 0.8) { isDuplicateTitle = true; break; }
      }
      if (isDuplicateTitle) continue;

      // Lightweight heuristic scoring
      const snippetLen = (wp.snippet || "").length;
      const titleLen = (wp.title || "").length;
      let heuristicScore = 20;
      if (snippetLen > 200) heuristicScore += 10;
      else if (snippetLen > 100) heuristicScore += 5;
      if (titleLen >= 10 && titleLen <= 200) heuristicScore += 10;

      let authorityBonus = 0;
      for (const [site, score] of Object.entries(DOMAIN_AUTHORITY)) {
        if (wp.url.includes(site)) { authorityBonus = score; break; }
      }
      heuristicScore = Math.min(heuristicScore + authorityBonus, 60);

      const fusedScore = Math.round(Math.min(heuristicScore * 0.6, 50));

      result.push({
        title: wp.title,
        authors: "",
        year: 0,
        doi: "",
        abstract: wp.snippet || "",
        citationCount: 0,
        source: wp.source,
        containerTitle: "",
        url: wp.url,
        pdfUrl: undefined,
        oaUrl: undefined,
        heuristicScore,
        aiScore: 0,
        fusedScore,
        round: 1,
        searchSources: [wp.source],
        fullTextAvailable: false,
        paperType: "web",
        isRoundup: false,
        isBreakthrough: false,
        frontierScore: 0,
        primaryDomain: "",
        tags: [],
        relevanceReason: "Discovered via web search (Phase A)",
        keyContribution: "",
        additions: [],
        deductions: [],
        queryOrigin: wp.queryOrigin,
      });

      existingUrls.add(normalizedUrl);
    }

    return result;
  }

    private normalizeUrl(url: string): string {
    try {
      const u = new URL(url);
      return `${u.protocol}//${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
    } catch {
      return url.toLowerCase().replace(/\/+$/, "");
    }
  }

  /**
   * Execute parallel search across all configured sources for given queries.
   * Exclusion operators are NOT appended to academic API queries
   * (they only work with web search engines).
   */
  private queryAdapter = new AcademicQueryAdapter();
  private adaptedQueryCache = new Map<string, AdaptedQueries>();
  private searchLearning = new SearchLearning();

  private async getAdaptedQuery(rawQuery: string, source: string): Promise<string> {
    const cacheKey = rawQuery.toLowerCase().trim();
    let adapted = this.adaptedQueryCache.get(cacheKey);
    if (!adapted) {
      adapted = await this.queryAdapter.adapt(rawQuery);
      this.adaptedQueryCache.set(cacheKey, adapted);
    }
    return adapted[source as keyof typeof adapted] || rawQuery;
  }

  private async searchRound(queries: string[]): Promise<any[]> {
    const { sources } = this.config;
    const perApiLimit = Math.ceil(this.config.maxResultsPerRound / (sources!.length || 1));

    const searchPromises = queries.flatMap((q, qi) => {
      return sources!.map(async (source) => {
        const adaptedQuery = await this.getAdaptedQuery(q, source);
        return academicSearchHandlers.callSearchAPI(source, adaptedQuery, undefined, perApiLimit)
          .then((res) => {
            if (res?.articles) {
              for (const a of res.articles) a._queryOrigin = queries[qi];
            }
            return res;
          })
          .catch(() => ({ articles: [] as any[] }));
      });
    });

    const results = await Promise.allSettled(searchPromises);
    const articles: any[] = [];
    for (const result of results) {
      if (result.status === "fulfilled" && result.value?.articles) {
        articles.push(...result.value.articles);
      }
    }
    return articles;
  }

  /**
   * Filter out papers already in the Zotero library (by DOI).
   * Batches DOI lookups into SQL queries (max 999 per batch for SQLite limits).
   */
  private async filterLibraryDuplicates(articles: any[]): Promise<any[]> {
    const withDoi = articles.filter((a) => a.doi);
    const withoutDoi = articles.filter((a) => !a.doi);

    if (withDoi.length === 0) return articles;

    // Batch SQL lookup: collect all existing DOIs in library
    const existingDois = new Set<string>();
    const dois = withDoi.map((a) => String(a.doi).toLowerCase().trim());
    const BATCH_SIZE = SAFE_BATCH_SIZE;

    for (let i = 0; i < dois.length; i += BATCH_SIZE) {
      const batch = dois.slice(i, i + BATCH_SIZE);
      try {
        const placeholders = batch.map(() => "?").join(",");
        const rows = await Zotero.DB.queryAsync(
          `SELECT DISTINCT lower(DOI) as doi FROM items WHERE DOI != '' AND lower(DOI) IN (${placeholders})`,
          batch,
        );
        for (const row of rows) {
          if (row.doi) existingDois.add(row.doi);
        }
      } catch { /* best-effort: proceed without filtering */ }
    }

    // Filter: keep articles whose DOI is NOT in library
    const filtered = withDoi.filter(
      (a) => !existingDois.has(String(a.doi).toLowerCase().trim()),
    );

    return [...filtered, ...withoutDoi];
  }

  /**
   * Adaptive full-text fetch: URL results → fetch; OA → try fetch; abstract-only → skip.
   */
  private async fetchFullTexts(articles: any[]): Promise<Array<{ article: any; fullText: string | null }>> {
    const results: Array<{ article: any; fullText: string | null }> = [];

    // Process in parallel batches of 3 to avoid overwhelming
    const batchSize = 3;
    for (let i = 0; i < articles.length; i += batchSize) {
      const batch = articles.slice(i, i + batchSize);
      const batchResults = await Promise.all(
        batch.map(async (article) => {
          // Priority: url > oaUrl > skip
          const fetchUrl = article.url || article.oaUrl;
          if (!fetchUrl || !String(fetchUrl).startsWith("http")) {
            return { article, fullText: null };
          }
          const text = await fetchFullText(String(fetchUrl));
          return { article, fullText: text };
        }),
      );
      results.push(...batchResults);
    }

    return results;
  }

  /**
   * AI batch evaluation for search results.
   * Separate from DiscoveryEngine.aiEvaluatePapers (which ties to a source paper's concepts).
   * Pipeline evaluates results against the original user query directly.
   */
  private async aiBatchEvaluate(
    scored: Array<{ article: any; heuristicScore: number }>,
    query: string,
  ): Promise<Array<{
    score: number;
    paperType: string;
    isRoundup: boolean;
    isBreakthrough: boolean;
    frontierScore: number;
    primaryDomain: string;
    tags: string[];
    relevanceReason: string;
    keyContribution: string;
    additions: string[];
    deductions: string[];
    aiFailed: boolean;
  }>> {
    const defaultResult = () => ({
      score: 0, paperType: "", isRoundup: false, isBreakthrough: false,
      frontierScore: 0, primaryDomain: "", tags: [] as string[],
      relevanceReason: "", keyContribution: "",
      additions: [] as string[], deductions: [] as string[],
      aiFailed: true,
    });

    if (scored.length === 0) return [];

    const provider = AIProviderRegistry.getProviderForFeature("chat");
    if (!provider) return scored.map(defaultResult);

    // Detect query language for prompt matching
    const isChineseQuery = /[\u4e00-\u9fff]/.test(query);
    const langInstruction = isChineseQuery
      ? "Output relevance_reason, key_contribution, tags, and primary_domain in Chinese."
      : "Output relevance_reason, key_contribution, tags, and primary_domain in English.";

    const paperSummaries = scored.map((s, i) => ({
      i,
      t: (s.article.title || "").slice(0, 200),
      a: (s.article.abstract || "").slice(0, 300),
      y: s.article.year || "",
      c: s.article.citationCount ?? 0,
      j: s.article.containerTitle || "",
    }));

    const prompt = `You are an academic paper evaluation expert. Evaluate these papers for relevance to the user's query.

## User Query
${query}

## Candidate Papers
${JSON.stringify(paperSummaries)}

## Scoring Rules (multi-dimensional add/subtract system)

### Step 1: Determine content type base score
- Original research / new method / new tool (paper/preprint/tech report): base 65
- Technical tutorial / deep analysis (with steps or theory): base 50
- Industry survey / tech review (with analysis and opinions): base 40
- News / conference report (relaying others' findings): base 25
- Reprint / press release / commercial promotion: base 15
- Unrelated: base 5

### Step 2: Additions (independent judgment per item)
+ Has runnable code / complete CLI examples: +12
+ Has experimental data / benchmark results: +12
+ Technical depth reaches advanced/expert: +8
+ From authoritative source (Nature/Science/arXiv/top conference/official tech blog): +5
+ Cites traceable references / original papers: +3

### Step 3: Deductions (independent judgment per item)
- Pure press release / reprint with no original analysis: -25
- Only lists links / tool names without explanation: -15
- Commercial promotion / advertorial: -20
- Clickbait title (exaggerated but empty content): -10
- Body too short (<300 words of substantive content): -15

### Step 4: Calculate final score
score = base + additions - deductions, clamped to 0-100.

### Step 5: Frontier score breakdown
New method +30, top journal +20, published this year +15, pioneering +15, has code +10, first tool report +10

## Output Fields
For each paper, provide:
1. i: paper index
2. score (0-100): final computed score
3. paper_type: "original" | "review" | "roundup" | "preprint" | "tool" | "dataset"
4. is_roundup: whether it covers multiple independent studies
5. is_breakthrough: breakthrough result
6. frontier_score (0-100): innovation/novelty
7. primary_domain: main subject area
8. tags: 3-5 keyword tags
9. relevance_reason: one-sentence relevance explanation
10. key_contribution: core contribution
11. additions: list of applied additions, e.g. ["code examples +12", "authority source +5"]
12. deductions: list of applied deductions, e.g. ["commercial promotion -20"]

## Language
${langInstruction}

## Output Format (pure JSON, no markdown)
{"evaluations":[{"i":0,"score":85,"paper_type":"original","is_roundup":false,"is_breakthrough":false,"frontier_score":70,"primary_domain":"AI/ML","tags":["LLM","agent"],"relevance_reason":"explanation","key_contribution":"contribution","additions":["experimental data +12","authority source +5"],"deductions":[]}]}`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        maxTokens: Math.min(4000, scored.length * 200 + 500),
      });

      const json = this.parseJSON(response.content);
      if (!json?.evaluations || !Array.isArray(json.evaluations)) {
        return scored.map(defaultResult);
      }

      const evalMap = new Map<number, any>();
      for (const e of json.evaluations) {
        if (typeof e.i === "number") evalMap.set(e.i, e);
      }

      return scored.map((_, i) => {
        const e = evalMap.get(i);
        if (!e) return defaultResult();
        return {
          score: typeof e.score === "number" ? Math.min(100, Math.max(0, e.score)) : 0,
          paperType: e.paper_type || "",
          isRoundup: !!e.is_roundup,
          isBreakthrough: !!e.is_breakthrough,
          frontierScore: typeof e.frontier_score === "number" ? e.frontier_score : 0,
          primaryDomain: e.primary_domain || "",
          tags: Array.isArray(e.tags) ? e.tags : [],
          relevanceReason: e.relevance_reason || "",
          keyContribution: e.key_contribution || "",
          additions: Array.isArray(e.additions) ? e.additions : [],
          deductions: Array.isArray(e.deductions) ? e.deductions : [],
          aiFailed: false,
        };
      });
    } catch {
      return scored.map(defaultResult);
    }
  }

  private recordLowQuality(article: any, fusedScore: number): void {
    if (fusedScore >= 30) return;
    const url = article.url || article.oaUrl;
    if (!url) return;
    try {
      const domain = new URL(String(url)).hostname.replace(/^www\./, "");
      qualityMemory.recordLowQuality(domain, "low_fused_score", fusedScore);
    } catch { /* skip invalid URLs */ }
  }

  private parseJSON(content: string): any {
    if (!content) return null;
    const codeBlockMatch = content.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (codeBlockMatch) {
      try { return JSON.parse(codeBlockMatch[1].trim()); } catch { /* fall through */ }
    }
    try { return JSON.parse(content.trim()); } catch { /* fall through */ }
    const jsonMatch = content.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
    if (jsonMatch) {
      try { return JSON.parse(jsonMatch[1]); } catch { return null; }
    }
    return null;
  }
}

// ==================== Export ====================

/**
 * Run the deep search pipeline.
 * This is the main entry point called by the `deep-search` skill handler.
 */
export async function runSearchPipeline(config: SearchPipelineConfig): Promise<PipelineResult> {
  const pipeline = new SearchPipeline(config);
  return pipeline.run();
}

export default SearchPipeline;
