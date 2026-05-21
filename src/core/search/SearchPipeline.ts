/**
 * SearchPipeline — Multi-round iterative deep search engine.
 *
 * Ported from spider_article's CrawlerScheduler (src/scheduler.py),
 * adapted to Leadero's TypeScript / Zotero plugin environment.
 *
 * Architecture: Agent calls `deep-search` once → Pipeline runs N rounds internally.
 * Each round: search → filter → full-text fetch → heuristic scoring → AI evaluation
 *             → score fusion → event decomposition → query discovery → next round.
 */

import discoveryEngine from "./DiscoveryEngine";
import qualityMemory from "./QualityMemory";
import academicSearchHandlers from "../skill/builtin/handlers/academic-search";
import { fetchFullText, heuristicScoreSearchResult, fuseScores } from "../skill/builtin/atomic/paper-scorer";
import { deduplicateQueriesJaccard, filterByTitleKeywords } from "./DiscoveryEngine";
import AIProviderRegistry from "../ai/AIProviderRegistry";

// ==================== Types ====================

export interface SearchPipelineConfig {
  query: string;
  maxRounds: number;           // default: 3, max: 5
  maxResultsPerRound: number;  // default: 20
  maxTotalResults: number;     // default: 50
  sources?: string[];          // academic API list
  includeWebSearch?: boolean;
  scoreThreshold: number;      // default: 50
  aiWeight: number;            // default: 0.7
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
      maxResultsPerRound: config.maxResultsPerRound || 20,
      maxTotalResults: config.maxTotalResults || 50,
      sources: config.sources?.length ? config.sources : DEFAULT_SOURCES,
      includeWebSearch: config.includeWebSearch ?? false,
      scoreThreshold: config.scoreThreshold ?? 50,
      aiWeight: config.aiWeight ?? 0.7,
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

    // 1. Query expansion
    const { expandedQueries } = await discoveryEngine.expandQueryWithAI(query);
    this.checkAbort();
    const initialQueries = [query, ...expandedQueries].slice(0, QUERIES_PER_ROUND + 1);

    // 2. Build exclusion operators from quality memory
    // -site: only valid for web search; academic APIs use post-filter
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

    let currentQueries = initialQueries;

    for (let round = 1; round <= maxRounds; round++) {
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

      // --- Heuristic scoring ---
      const scored = fetchResults.map((r) => {
        const { score } = heuristicScoreSearchResult(r.article, r.fullText ?? undefined);
        return { ...r, heuristicScore: score };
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
          // Record low-quality domain
          this.recordLowQuality(s.article, fused);
          continue;
        }

        const article = s.article;
        roundPapers.push({
          title: article.title || "",
          authors: article.authors || "",
          year: article.year || 0,
          doi: article.doi || "",
          abstract: article.abstract || "",
          citationCount: article.citationCount || 0,
          source: article.source || "",
          containerTitle: article.containerTitle || "",
          url: article.url || (article.doi ? `https://doi.org/${article.doi}` : ""),
          pdfUrl: article.pdfUrl,
          oaUrl: article.oaUrl,
          heuristicScore: s.heuristicScore,
          aiScore: ai.score,
          fusedScore: fused,
          round,
          searchSources: article.sources || (article.source ? [article.source] : []),
          fullTextAvailable: s.fullText !== null,
          paperType: ai.paperType,
          isRoundup: ai.isRoundup,
          isBreakthrough: ai.isBreakthrough,
          frontierScore: ai.frontierScore,
          primaryDomain: ai.primaryDomain,
          tags: ai.tags,
          relevanceReason: ai.relevanceReason,
          keyContribution: ai.keyContribution,
          queryOrigin: article._queryOrigin || freshQueries[0],
        });
      }

      allPapers.push(...roundPapers);
      totalAiFallback += roundAiFallback;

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
      if (round < maxRounds) {
        const highQuality = roundPapers.filter((p) => p.fusedScore >= 70);
        if (highQuality.length > 0) {
          const discovered = await discoveryEngine.discoverNewQueries(highQuality);
          const newQueries = discovered.newSearchQueries || [];
          if (newQueries.length > 0) {
            allDiscoveredQueries.push(...newQueries);
          }

          // Next round queries: discovered + decomposed sub-queries, deduplicated
          const candidates = deduplicateQueriesJaccard([...newQueries, ...allDiscoveredQueries]);
          currentQueries = candidates.slice(0, QUERIES_PER_ROUND);
        } else {
          // No high-quality results → use decomposed sub-queries if any
          currentQueries = allDiscoveredQueries.length > 0
            ? allDiscoveredQueries.slice(0, QUERIES_PER_ROUND)
            : [];
        }
      } else {
        currentQueries = [];
      }

      // Stop if no new queries for next round
      if (currentQueries.length === 0 && round < maxRounds) break;
    }

    // --- Sort by fused score ---
    allPapers.sort((a, b) => b.fusedScore - a.fusedScore);
    const finalPapers = allPapers.slice(0, this.config.maxTotalResults);

    // --- Score distribution ---
    const high = finalPapers.filter((p) => p.fusedScore >= 70).length;
    const medium = finalPapers.filter((p) => p.fusedScore >= 50 && p.fusedScore < 70).length;
    const low = finalPapers.filter((p) => p.fusedScore < 50).length;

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
      },
    };
  }

  // ==================== Internal Methods ====================

  /**
   * Execute parallel search across all configured sources for given queries.
   * Exclusion operators are NOT appended to academic API queries
   * (they only work with web search engines).
   */
  private async searchRound(queries: string[]): Promise<any[]> {
    const { sources } = this.config;
    const perApiLimit = Math.ceil(this.config.maxResultsPerRound / (sources!.length || 1));

    const searchPromises = queries.flatMap((q, qi) => {
      return sources!.map((source) =>
        academicSearchHandlers.callSearchAPI(source, q, undefined, perApiLimit)
          .then((res) => {
            // Tag each article with its query origin
            if (res?.articles) {
              for (const a of res.articles) a._queryOrigin = queries[qi];
            }
            return res;
          })
          .catch(() => ({ articles: [] as any[] })),
      );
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
    const BATCH_SIZE = 900; // SQLite SQLITE_MAX_VARIABLE_NUMBER = 999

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
    aiFailed: boolean;
  }>> {
    const defaultResult = () => ({
      score: 0, paperType: "", isRoundup: false, isBreakthrough: false,
      frontierScore: 0, primaryDomain: "", tags: [] as string[],
      relevanceReason: "", keyContribution: "", aiFailed: true,
    });

    if (scored.length === 0) return [];

    const provider = AIProviderRegistry.getProviderForFeature("chat");
    if (!provider) return scored.map(defaultResult);

    // Detect query language for prompt matching
    const isChineseQuery = /[\u4e00-\u9fff]/.test(query);
    const langInstruction = isChineseQuery
      ? "用中文输出 relevance_reason、key_contribution、tags 和 primary_domain。"
      : "Output relevance_reason, key_contribution, tags, and primary_domain in English.";

    const paperSummaries = scored.map((s, i) => ({
      i,
      t: (s.article.title || "").slice(0, 200),
      a: (s.article.abstract || "").slice(0, 300),
      y: s.article.year || "",
      c: s.article.citationCount || 0,
      j: s.article.containerTitle || "",
    }));

    const prompt = `You are an academic paper evaluation expert. Evaluate these papers for relevance to the user's query.

## User Query
${query}

## Candidate Papers
${JSON.stringify(paperSummaries)}

## Evaluation Dimensions
For each paper, provide:
1. score (0-100): overall relevance to the query
2. paper_type: "original" | "review" | "roundup" | "preprint" | "tool" | "dataset"
3. is_roundup: whether it's a survey/roundup covering multiple independent studies
4. is_breakthrough: whether it's a breakthrough result
5. frontier_score (0-100): innovation/novelty
6. primary_domain: main subject area
7. tags: 3-5 keyword tags
8. relevance_reason: one-sentence relevance explanation
9. key_contribution: core contribution

## Language
${langInstruction}

## Output Format (pure JSON, no markdown)
{"evaluations":[{"i":0,"score":85,"paper_type":"original","is_roundup":false,"is_breakthrough":false,"frontier_score":70,"primary_domain":"AI/ML","tags":["LLM","agent"],"relevance_reason":"explanation","key_contribution":"contribution"}]}`;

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
