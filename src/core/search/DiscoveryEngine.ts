/**
 * DiscoveryEngine — AI-driven paper discovery with concept extraction,
 * multi-query search, relevance evaluation, and blacklist filtering.
 *
 * Three-layer AI architecture inspired by:
 *   Layer 1: AI Concept Extractor (per-paper, passive)
 *   Layer 2: AI Discovery Search (on-demand)
 *   Layer 3: AI Research Advisor (library-level)
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { IAIProvider } from "../../types/ai";
import { getPref, setPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import { SearchLearning } from "./SearchLearning";

/** Stop words for rule-based query expansion fallback */
const QUERY_EXPANSION_STOP_WORDS = new Set([
  "this", "that", "with", "from", "have", "been", "they", "them",
  "their", "your", "about", "which", "what", "when", "where",
  "there", "would", "could", "should", "more", "some", "other",
  "also", "into", "over", "after", "before", "between", "through",
  "than", "then", "very", "just", "only", "such", "each", "every",
  "these", "those", "latest", "best", "most",
  "the", "and", "for", "are", "but", "not", "you", "all",
  "can", "had", "her", "was", "one", "our", "out",
  "how", "new", "old", "see", "way", "who", "did", "get",
  "use", "using", "used", "based", "method", "study", "data",
  "analysis", "approach", "review", "overview", "tutorial",
]);

// ==================== Types ====================

/** AI-extracted related concept from a paper */
export interface RelatedConcept {
  concept: string;
  conceptZh?: string;
  type: "method" | "dataset" | "framework" | "domain" | "technique" | "theory";
  relevance: number;   // 0-1
  context: string;
}

/** AI-evaluated discovered paper */
export interface DiscoveredPaper {
  title: string;
  authors: string;
  year: number | string;
  doi: string;
  abstract: string;
  citationCount: number;
  source: string;
  containerTitle?: string;
  // AI evaluation fields
  relevanceScore: number;   // 0-100 (fused score when available)
  paperType: string;
  relevanceReason: string;
  keyContribution: string;
  queryOrigin: string;
  // Heuristic + fusion fields (populated by aiEvaluatePapers)
  heuristicScore?: number;
  fusedScore?: number;
  fullTextAvailable?: boolean;
}

/** AI-generated research suggestion */
export interface ResearchSuggestion {
  gapDescription: string;
  suggestedQueries: string[];
  relatedConcepts: string[];
  priority: "high" | "medium" | "low";
  reasoning: string;
}

/** Blacklist for filtering low-quality sources */
export interface DiscoveryBlacklist {
  domains: string[];
  journals: string[];
}

/** Extended filter config with whitelist support */
export interface DiscoveryFilterConfig {
  blacklist: DiscoveryBlacklist;
  whitelist: {
    domains: string[];
    journals: string[];
  };
}

// ==================== Defaults ====================

const DEFAULT_BLACKLIST: DiscoveryBlacklist = {
  domains: [
    "academia.edu",
    "researchgate.net",
    "medium.com",
    "csdn.net",
    "zhihu.com",
  ],
  journals: [],
};

const DEFAULT_WHITELIST = {
  domains: [] as string[],
  journals: [] as string[],
};

const BLACKLIST_PREF = "discovery.blacklist";
const WHITELIST_PREF = "discovery.whitelist";
const CONCEPT_MEMORY_PREFIX = "discovery:concept:";

// ==================== Engine ====================

class DiscoveryEngine {
  private constructorProvider?: IAIProvider;

  constructor(provider?: IAIProvider) {
    this.constructorProvider = provider;
  }

  private getProvider(): IAIProvider | null {
    if (this.constructorProvider) return this.constructorProvider;
    return AIProviderRegistry.getProviderForFeature("chat") || null;
  }

  isAvailable(): boolean {
    return this.getProvider() !== null;
  }

  // ==================== Layer 1: AI Concept Extraction ====================

  /**
   * AI extracts related concepts and generates search queries from a paper.
   * Called passively after AutoAnalyzer finishes.
   */
  async extractConceptsWithAI(item: any): Promise<{
    concepts: RelatedConcept[];
    suggestedQueries: string[];
  }> {
    const provider = this.getProvider();
    if (!provider) return { concepts: [], suggestedQueries: [] };

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const tags = (item.getTags?.() || [])
      .map((t: any) => (typeof t === "string" ? t : t.tag || ""))
      .filter((t: string) => !t.startsWith("AI-"))
      .join(", ");

    if (!title && !abstract) return { concepts: [], suggestedQueries: [] };

    const prompt = `你是学术研究分析专家。从以下论文中提取关联概念和潜在搜索方向。

## 论文信息
标题: ${title}
摘要: ${abstract.slice(0, 2000)}
标签: ${tags || "无"}

## 任务
1. 提取 5-8 个核心概念(方法、数据集、框架、理论、技术)
2. 为每个概念判断类型和相关性
3. 基于这些概念, 生成 3-5 个可用于发现关联论文的搜索查询
4. 查询应覆盖: 同方法不同应用、同应用不同方法、扩展/改进方法
5. 同时生成中英文查询

## 输出格式 (纯JSON, 无markdown代码块)
{"concepts":[{"concept":"英文概念名","conceptZh":"中文概念名","type":"method|dataset|framework|domain|technique|theory","relevance":0.9,"context":"该概念在论文中的作用"}],"suggestedQueries":["英文查询","中文查询"]}`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        maxTokens: 800,
      });

      const json = this.parseJSON(response.content);
      return {
        concepts: (json?.concepts || []).filter(
          (c: any) => c.concept && c.relevance >= 0.3,
        ),
        suggestedQueries: json?.suggestedQueries || [],
      };
    } catch {
      return { concepts: [], suggestedQueries: [] };
    }
  }

  // ==================== Layer 2: AI Discovery Search ====================

  /**
   * Discover related papers using AI-generated queries + AI evaluation.
   */
  async discoverRelated(
    item: any,
    maxResults?: number,
  ): Promise<{
    papers: DiscoveredPaper[];
    queries: string[];
    concepts: RelatedConcept[];
  }> {
    const provider = this.getProvider();
    if (!provider) {
      return { papers: [], queries: [], concepts: [] };
    }

    const max = maxResults || 15;

    // Step 1: AI extracts concepts + generates queries
    const { concepts, suggestedQueries } = await this.extractConceptsWithAI(
      item,
    );

    // Step 2: Multi-query parallel search
    const allPapers: any[] = [];
    const academicSearch = (
      await import(
        "../skill/builtin/handlers/academic-search"
      )
    ).default;

    for (const query of suggestedQueries.slice(0, 5)) {
      try {
        const result = await academicSearch.callSearchAPI(
          "openalex",
          query,
          undefined,
          10,
        );
        if (result.articles) {
          for (const a of result.articles) {
            a._queryOrigin = query;
          }
          allPapers.push(...result.articles);
        }
      } catch {
        // individual query failure is non-critical
      }
    }

    // Step 3: Deduplicate + filter domain whitelist/blacklist + filter already-in-library
    const deduped = this.deduplicate(allPapers);
    const filtered = this.filterByDomain(deduped);
    const originalDoi = (item.getField("DOI") || "").trim().toLowerCase();

    const notInLibrary: any[] = [];
    for (const paper of filtered) {
      const doi = (paper.doi || "").trim().toLowerCase();
      if (doi && doi === originalDoi) continue;
      if (doi && (await this.isInLibrary(doi))) continue;
      notInLibrary.push(paper);
    }

    // Step 4: AI batch evaluate relevance
    const papersToEvaluate = notInLibrary.slice(0, 30);
    if (papersToEvaluate.length === 0) {
      return { papers: [], queries: suggestedQueries, concepts };
    }

    const evaluated = await this.aiEvaluatePapers(
      item.getField("title") || "",
      concepts,
      papersToEvaluate,
    );

    return {
      papers: evaluated.slice(0, max),
      queries: suggestedQueries,
      concepts,
    };
  }

  /**
   * AI batch-evaluates papers with multi-dimensional scoring.
   * Inspired by ArticleEvaluator: base score + additions - deductions.
   */
  private async aiEvaluatePapers(
    sourceTitle: string,
    concepts: RelatedConcept[],
    papers: any[],
  ): Promise<DiscoveredPaper[]> {
    const provider = this.getProvider();
    if (!provider || papers.length === 0) return [];

    const paperSummaries = papers.map((p, i) => ({
      i,
      t: (p.title || "").slice(0, 200),
      a: (p.abstract || "").slice(0, 300),
      y: p.year || "",
      c: p.citationCount || 0,
      d: p.doi || "",
      q: p._queryOrigin || "",
      j: p.containerTitle || "",
    }));

    const conceptsStr = concepts
      .map((c) => `${c.concept}(${c.type})`)
      .join(", ");

    const blacklist = this.getBlacklist();
    const blacklistedJournals = blacklist.journals.join(", ");

    const prompt = `你是学术文献评估专家。评估以下论文与用户研究方向的关联度。

## 用户研究方向 (从论文《${sourceTitle}》提取)
核心概念: ${conceptsStr}

## 待评估论文
${JSON.stringify(paperSummaries)}

## 评估规则
### 类型基分
- 原创研究/新方法: 65
- 技术教程/深度解读: 50
- 综述/调研: 40
- 工具/数据集发布: 55
- 预印本: 60

### 加分
+ 直接使用/改进了核心概念中的方法: +15
+ 解决了相关领域的关键问题: +10
+ 有实验验证和基准测试: +8
+ 来自顶刊/顶会: +5
+ 提供代码/数据: +5

### 扣分
- 与核心概念无直接关联: -20
- 仅表面提及相关方法: -10
- 内容过旧(3年前, 非经典): -5
${blacklistedJournals ? `- 期刊在黑名单中(${blacklistedJournals}): -30` : ""}

## 输出格式 (纯JSON数组, 无markdown)
[{"i":0,"s":72,"t":"research","r":"改进了XX方法并应用于YY场景","k":"提出了ZZ算法,在AA数据集上提升了15%"}]

只输出s>=40的论文,按s降序排列。i=原始index,s=评分,t=类型,r=推荐理由,k=核心贡献。`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.2,
        maxTokens: 1500,
      });

      const evaluations = this.parseJSON(response.content);
      if (!Array.isArray(evaluations)) return [];

      // Import scoring functions for fusion
      const { heuristicScoreSearchResult } = await import(
        "./scoring/search-result-scorer"
      );
      const { fuseScores } = await import(
        "./scoring/score-fusion"
      );

      return evaluations
        .filter((e: any) => e.s >= 40 && typeof e.i === "number")
        .map((e: any) => {
          const original = papers[e.i] || {};

          // Heuristic scoring + fusion (use AI-extracted concept names as dynamic keywords)
          const conceptKeywords = concepts.map((c) => c.concept);
          const heuristic = heuristicScoreSearchResult({
            title: original.title || "",
            abstract: original.abstract || "",
            citationCount: original.citationCount || 0,
            year: original.year || "",
            source: original.source || "",
            url: original.url || original.pdfUrl || original.oaUrl || "",
            containerTitle: original.containerTitle || "",
          }, null, conceptKeywords.length > 0 ? conceptKeywords : undefined);
          const fused = fuseScores(e.s, heuristic.score);

          return {
            title: original.title || "",
            authors: original.authors || "",
            year: original.year || "",
            doi: original.doi || "",
            abstract: original.abstract || "",
            citationCount: original.citationCount || 0,
            source: original.source || "openalex",
            containerTitle: original.containerTitle || "",
            relevanceScore: fused,
            paperType: e.t || "research",
            relevanceReason: e.r || "",
            keyContribution: e.k || "",
            queryOrigin: original._queryOrigin || "",
            heuristicScore: heuristic.score,
            fusedScore: fused,
            fullTextAvailable: heuristic.fullTextAvailable,
          } satisfies DiscoveredPaper;
        })
        .sort(
          (a: DiscoveredPaper, b: DiscoveredPaper) =>
            b.relevanceScore - a.relevanceScore,
        );
    } catch {
      return [];
    }
  }

  // ==================== Layer 3: AI Research Advisor ====================

  /**
   * AI analyzes the entire library's concept landscape,
   * identifies knowledge gaps, and suggests new search directions.
   */
  async generateLibrarySuggestions(): Promise<ResearchSuggestion[]> {
    const provider = this.getProvider();
    if (!provider) return [];

    // Collect all discovery concepts from memory
    const { getFacts } = await import(
      "../skill/builtin/atomic/memory-observer"
    );
    const facts = await getFacts();
    const conceptFacts = facts.filter((f) =>
      f.key.startsWith(CONCEPT_MEMORY_PREFIX),
    );

    if (conceptFacts.length < 3) return [];

    // Frequency analysis
    const conceptFreq = new Map<string, number>();
    for (const f of conceptFacts) {
      const name = f.key.replace(CONCEPT_MEMORY_PREFIX, "");
      conceptFreq.set(name, (conceptFreq.get(name) || 0) + 1);
    }
    const topConcepts = [...conceptFreq.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 15)
      .map(([name, freq]) => `${name}(×${freq})`)
      .join(", ");

    const prompt = `你是科研方向顾问。基于用户的文献库研究方向, 识别知识缺口并推荐新的探索方向。

## 用户当前研究方向 (按频率排序)
${topConcepts}

## 任务
1. 识别 3-5 个知识缺口 (有方法缺应用 / 有领域缺方法 / 缺少最新进展)
2. 为每个缺口生成 2-3 个具体的搜索查询 (中英文)
3. 评估优先级

## 输出格式 (纯JSON数组)
[{"gapDescription":"用户在XX方法上有多篇论文但尚未探索YY应用","suggestedQueries":["query1","查询2"],"relatedConcepts":["c1","c2"],"priority":"high","reasoning":"XX是核心方向,YY是自然延伸"}]`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.4,
        maxTokens: 1000,
      });

      return this.parseJSON(response.content) || [];
    } catch {
      return [];
    }
  }

  // ==================== Memory Storage ====================

  /**
   * Store extracted concepts into memory for accumulated learning.
   * Uses memory-observer.rememberFact for dedup + TTL handling.
   */
  async storeDiscovery(
    itemId: number,
    concepts: RelatedConcept[],
    queries: string[],
  ): Promise<void> {
    if (concepts.length === 0 && queries.length === 0) return;

    const { rememberFact } = await import(
      "../skill/builtin/atomic/memory-observer"
    );

    // Store each concept as a separate fact
    for (const concept of concepts.slice(0, 8)) {
      const key = `${CONCEPT_MEMORY_PREFIX}${concept.concept.toLowerCase().replace(/\s+/g, "-")}`;
      const content = `${concept.concept}|${concept.type}|${concept.context}|source:${itemId}`;
      await rememberFact(key, content, "90d", "reference").catch(() => {});
    }

    // Store queries for gap analysis
    for (const query of queries.slice(0, 5)) {
      const hash = query.toLowerCase().replace(/\s+/g, "-").slice(0, 60);
      const key = `discovery:query:${hash}`;
      const content = `${query}|source:${itemId}`;
      await rememberFact(key, content, "30d", "reference").catch(() => {});
    }
  }

  // ==================== Blacklist ====================

  getBlacklist(): DiscoveryBlacklist {
    const raw = getPref(BLACKLIST_PREF) as string;
    if (!raw) {
      // First access: initialize with defaults
      const defaults = { ...DEFAULT_BLACKLIST };
      setPref(BLACKLIST_PREF, JSON.stringify(defaults));
      return defaults;
    }
    try {
      return JSON.parse(raw);
    } catch {
      return { ...DEFAULT_BLACKLIST };
    }
  }

  addToBlacklist(
    type: "domains" | "journals",
    value: string,
  ): void {
    const blacklist = this.getBlacklist();
    const normalized = value.trim().toLowerCase();
    if (!normalized) return;
    if (!blacklist[type].includes(normalized)) {
      blacklist[type].push(normalized);
      setPref(BLACKLIST_PREF, JSON.stringify(blacklist));
    }
  }

  removeFromBlacklist(
    type: "domains" | "journals",
    value: string,
  ): void {
    const blacklist = this.getBlacklist();
    const normalized = value.trim().toLowerCase();
    blacklist[type] = blacklist[type].filter((v) => v !== normalized);
    setPref(BLACKLIST_PREF, JSON.stringify(blacklist));
  }

  private filterBlacklisted(papers: any[]): any[] {
    const blacklist = this.getBlacklist();
    if (
      blacklist.domains.length === 0 &&
      blacklist.journals.length === 0
    ) {
      return papers;
    }

    return papers.filter((p) => {
      // Domain blacklist
      const url = (p.url || p.pdfUrl || p.oaUrl || "").toLowerCase();
      for (const domain of blacklist.domains) {
        if (url.includes(domain)) return false;
      }
      // Journal blacklist
      const journal = (p.containerTitle || "").toLowerCase();
      for (const j of blacklist.journals) {
        if (journal.includes(j)) return false;
      }
      return true;
    });
  }

  // ==================== Whitelist ====================

  getWhitelist(): { domains: string[]; journals: string[] } {
    const raw = getPrefDynamic(WHITELIST_PREF) as string;
    if (!raw) return { ...DEFAULT_WHITELIST };
    try {
      return JSON.parse(raw);
    } catch {
      return { ...DEFAULT_WHITELIST };
    }
  }

  addToWhitelist(type: "domains" | "journals", value: string): void {
    const whitelist = this.getWhitelist();
    const normalized = value.trim().toLowerCase();
    if (!normalized) return;
    if (!whitelist[type].includes(normalized)) {
      whitelist[type].push(normalized);
      setPrefDynamic(WHITELIST_PREF, JSON.stringify(whitelist));
    }
  }

  removeFromWhitelist(type: "domains" | "journals", value: string): void {
    const whitelist = this.getWhitelist();
    const normalized = value.trim().toLowerCase();
    whitelist[type] = whitelist[type].filter((v) => v !== normalized);
    setPrefDynamic(WHITELIST_PREF, JSON.stringify(whitelist));
  }

  /**
   * Get combined filter config (blacklist + whitelist).
   */
  getFilterConfig(): DiscoveryFilterConfig {
    return {
      blacklist: this.getBlacklist(),
      whitelist: this.getWhitelist(),
    };
  }

  /**
   * Domain whitelist + blacklist filter.
   * DomainFilter.should_keep().
   * Blacklist takes priority; whitelist matching grants pass; empty whitelist allows all.
   */
  filterByDomain(papers: any[]): any[] {
    const config = this.getFilterConfig();
    const { blacklist, whitelist } = config;

    return papers.filter((p) => {
      const url = (p.url || p.pdfUrl || p.oaUrl || "").toLowerCase();
      const journal = (p.containerTitle || "").toLowerCase();

      // Blacklist takes priority
      for (const d of blacklist.domains) {
        if (url.includes(d)) return false;
      }
      for (const j of blacklist.journals) {
        if (journal.includes(j)) return false;
      }

      // Whitelist: if configured and matches → pass immediately
      if (whitelist.domains.length > 0) {
        for (const d of whitelist.domains) {
          if (url.includes(d)) return true;
        }
        // Has whitelist but no domain match → check journal
        if (whitelist.journals.length > 0) {
          for (const j of whitelist.journals) {
            if (journal.includes(j)) return true;
          }
        }
        // Whitelist configured but no match → still allow (soft mode)
      }

      return true;
    });
  }

  /**
   * Get full DiscoveryFilterConfig.
   * Static utility for SearchPipeline.
   */
  static getFilterConfig(): DiscoveryFilterConfig {
    return discoveryEngine.getFilterConfig();
  }

  // ==================== Search Pipeline Extensions ====================

  /**
   * Expand a single query into 5-8 specialized subqueries.
   * query_expander.py.
   */
  async expandQueryWithAI(query: string): Promise<{
    expandedQueries: string[];
    concepts: string[];
  }> {
    const provider = this.getProvider();
    if (!provider) return this.ruleBasedExpand(query);

    // Inject historical effective queries as reference
    const searchLearning = new SearchLearning();
    await searchLearning.hydrate();
    const effectiveHistory = searchLearning.getEffectiveQueries(5);
    const historySection = effectiveHistory.length > 0
      ? `\n## 历史高效查询参考（可借鉴但不必须使用）\n${effectiveHistory.map((e) => `- "${e.query}" (avgScore: ${e.avgScore})`).join("\n")}`
      : "";

    const prompt = `你是科学文献搜索专家。将以下研究查询拆分为5-8个专门的子查询,覆盖不同角度。

## 原始查询
${query}
${historySection}
## 拆分规则
- 按子方向拆分: 方法论、工具/数据库、综述/调研、应用场景、最新进展
- 中英文交叉生成
- 每个查询必须具体、可执行
- 不要重复原始查询本身

## 输出格式 (纯JSON, 无markdown)
{"expanded_queries":["EN query about method","中文查询关于应用","EN survey query","中文工具查询"],"concepts":["concept1","concept2"]}`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        maxTokens: 600,
      });

      const result = this.parseJSON(response.content);
      if (!result) return this.ruleBasedExpand(query);

      const queries = (result.expanded_queries || [])
        .filter((q: string) => typeof q === "string" && q.length >= 10);
      // Always include original query
      if (!queries.includes(query)) queries.unshift(query);

      return {
        expandedQueries: queries.slice(0, 8),
        concepts: (result.concepts || []).slice(0, 6),
      };
    } catch {
      return this.ruleBasedExpand(query);
    }
  }

  /**
   * Rule-based fallback for query expansion when LLM fails.
   * Generates variants using keyword extraction and templates.
   */
  private ruleBasedExpand(query: string): { expandedQueries: string[]; concepts: string[] } {
    const expanded: string[] = [query];
    const concepts: string[] = [];

    // Extract English keywords (>=4 chars, exclude stop words)
    const enKeywords = (query.match(/[a-zA-Z][a-zA-Z0-9\-]{3,}/g) || [])
      .filter((w) => !QUERY_EXPANSION_STOP_WORDS.has(w.toLowerCase()));

    // Extract Chinese bigrams
    const zhChars = query.match(/[\u4e00-\u9fff]+/g) || [];
    const zhBigrams: string[] = [];
    for (const segment of zhChars) {
      if (segment.length >= 2) {
        for (let i = 0; i < segment.length - 1; i++) {
          zhBigrams.push(segment.slice(i, i + 2));
        }
      }
    }

    const allTerms = [...enKeywords, ...zhBigrams];
    concepts.push(...allTerms.slice(0, 6));

    // Generate variants from top terms
    const topTerms = allTerms.slice(0, 3);
    const templates = [
      (t: string) => `${t} systematic review`,
      (t: string) => `${t} latest advances`,
      (t: string) => `${t} methodology comparison`,
    ];
    const seen = new Set([query.toLowerCase().trim()]);
    for (const t of topTerms) {
      for (const tmpl of templates) {
        const variant = tmpl(t);
        if (!seen.has(variant.toLowerCase().trim()) && variant.length >= 10) {
          expanded.push(variant);
          seen.add(variant.toLowerCase().trim());
        }
      }
    }

    return {
      expandedQueries: expanded.slice(0, 8),
      concepts: concepts.slice(0, 6),
    };
  }

  /**
   * Decompose roundup (multi-event) articles into sub-events with search queries.
   * decomposer.py.
   */
  async decomposeRoundup(papers: Array<{ title: string; abstract: string; url?: string }>): Promise<{
    subQueries: string[];
    events: Array<{ title: string; queries: string[] }>;
  }> {
    const provider = this.getProvider();
    if (!provider || papers.length === 0) return { subQueries: [], events: [] };

    const summaries = papers.map((p) => ({
      t: (p.title || "").slice(0, 200),
      a: (p.abstract || "").slice(0, 500),
    }));

    const prompt = `你是科技情报分析专家。以下文章包含多个独立子事件/子话题。将每篇拆解为独立子事件。

## 待拆解文章
${JSON.stringify(summaries)}

## 规则
- 每个子事件必须有: 独立标题、一句话摘要
- 每个子事件生成2-3个搜索查询(中英交叉),用于追踪相关论文
- 只拆解确实包含多个独立话题的文章

## 输出格式 (纯JSON, 无markdown)
{"events":[{"title":"子事件标题","queries":["EN search query","中文搜索查询"]}]}`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        maxTokens: 1000,
      });

      const result = this.parseJSON(response.content);
      if (!result?.events || !Array.isArray(result.events)) {
        return { subQueries: [], events: [] };
      }

      const events = result.events
        .filter((e: any) => e.title && e.queries?.length)
        .map((e: any) => ({
          title: e.title as string,
          queries: (e.queries as string[]).filter((q) => q.length >= 5),
        }));

      // Deduplicate queries using Jaccard similarity (ported from decomposer.py)
      const allQueries = events.flatMap((e: { title: string; queries: string[] }) => e.queries);
      const dedupedQueries = deduplicateQueriesJaccard(allQueries);

      return { subQueries: dedupedQueries, events };
    } catch {
      return { subQueries: [], events: [] };
    }
  }

  /**
   * Discover new search queries from high-quality results.
   * discoverer.py.
   */
  async discoverNewQueries(papers: Array<{
    title: string; abstract: string; source?: string;
    citationCount?: number; fusedScore?: number;
  }>): Promise<{
    newSearchQueries: string[];
    newDomains: string[];
    trendingTopics: string[];
    summary: string;
  }> {
    const provider = this.getProvider();
    if (!provider || papers.length === 0) {
      return { newSearchQueries: [], newDomains: [], trendingTopics: [], summary: "" };
    }

    const summaries = papers.slice(0, 15).map((p) => ({
      t: (p.title || "").slice(0, 150),
      a: (p.abstract || "").slice(0, 200),
      s: p.source || "",
      c: p.citationCount || 0,
    }));

    const prompt = `你是技术领域资源搜索专家。从以下高质量搜索结果中发掘新的研究方向和资源。

## 高质量搜索结果
${JSON.stringify(summaries)}

## 任务
1. 生成3-5个新的搜索查询(具体的方法名/工具名,非泛泛的查询)
2. 发现1-3个高质量新域名(文章中引用的来源)
3. 识别2-3个热门话题趋势
4. 一句话总结

## 输出格式 (纯JSON, 无markdown)
{"new_search_queries":["query1","query2"],"new_domains":["domain1.com"],"trending_topics":["topic1"],"summary":"一句话总结"}`;

    try {
      const response = await provider.execute({
        messages: [{ role: "user", content: prompt }],
        temperature: 0.3,
        maxTokens: 600,
      });

      const result = this.parseJSON(response.content);
      return {
        newSearchQueries: (result?.new_search_queries || []).filter((q: any) => typeof q === "string" && q.length >= 5),
        newDomains: (result?.new_domains || []).filter((d: any) => typeof d === "string"),
        trendingTopics: (result?.trending_topics || []),
        summary: result?.summary || "",
      };
    } catch {
      return { newSearchQueries: [], newDomains: [], trendingTopics: [], summary: "" };
    }
  }

  // ==================== Helpers ====================

  private async isInLibrary(doi: string): Promise<boolean> {
    try {
      const s = new Zotero.Search();
      s.addCondition("DOI", "is", doi);
      const ids = await s.search();
      return ids.length > 0;
    } catch {
      return false;
    }
  }

  private deduplicate(articles: any[]): any[] {
    const seen = new Map<string, any>();
    for (const article of articles) {
      if (article.doi) {
        const key = article.doi.toLowerCase().trim();
        if (!seen.has(key)) seen.set(key, article);
        else this.mergeArticleInfo(seen.get(key)!, article);
        continue;
      }
      const titleKey = (article.title || "")
        .toLowerCase()
        .replace(/[^a-z0-9]/g, "");
      if (titleKey.length < 10) continue;
      if (!seen.has(titleKey)) seen.set(titleKey, article);
      else this.mergeArticleInfo(seen.get(titleKey)!, article);
    }
    return Array.from(seen.values());
  }

  private mergeArticleInfo(target: any, source: any): void {
    if (!target.abstract && source.abstract)
      target.abstract = source.abstract;
    if (!target.pdfUrl && source.pdfUrl) target.pdfUrl = source.pdfUrl;
    if (!target.citationCount && source.citationCount)
      target.citationCount = source.citationCount;
    if (!target.containerTitle && source.containerTitle)
      target.containerTitle = source.containerTitle;
    if (!target.doi && source.doi) target.doi = source.doi;
  }

  private parseJSON(content: string): any {
    if (!content) return null;
    // Try to extract JSON from markdown code blocks first
    const codeBlockMatch = content.match(/```(?:json)?\s*\n?([\s\S]*?)\n?```/);
    if (codeBlockMatch) {
      try {
        return JSON.parse(codeBlockMatch[1].trim());
      } catch {
        // fall through
      }
    }
    // Try direct parse
    try {
      return JSON.parse(content.trim());
    } catch {
      // Try to find JSON object/array in content
      const jsonMatch = content.match(/(\{[\s\S]*\}|\[[\s\S]*\])/);
      if (jsonMatch) {
        try {
          return JSON.parse(jsonMatch[1]);
        } catch {
          return null;
        }
      }
    }
    return null;
  }
}

/**
 * Soft title keyword filter — matched papers come first, unmatched after.
 * filters.py `title_keyword_filter`.
 *
 * Extracts keywords from query (English words ≥4 chars + Chinese chunks ≥2 chars),
 * then partitions papers into matched / unmatched groups, concatenated.
 */
function filterByTitleKeywords(papers: any[], query: string): any[] {
  if (!query || papers.length <= 1) return papers;

  // Extract keywords from query
  const keywords: string[] = [];
  const enWords = query.match(/[a-zA-Z]{4,}/g) || [];
  keywords.push(...enWords.map((w) => w.toLowerCase()));
  const zhChunks = query.match(/[\u4e00-\u9fff]{2,}/g) || [];
  keywords.push(...zhChunks);

  if (keywords.length === 0) return papers;

  // Build regex pattern: keyword1|keyword2|...
  const pattern = keywords
    .map((kw) => kw.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"))
    .join("|");
  const regex = new RegExp(pattern, "i");

  const matched: any[] = [];
  const unmatched: any[] = [];
  for (const p of papers) {
    if (regex.test((p.title || ""))) {
      matched.push(p);
    } else {
      unmatched.push(p);
    }
  }

  // Soft sort: matched first, unmatched after (no papers discarded)
  return matched.concat(unmatched);
}

/**
 * Deduplicate queries using Jaccard similarity clustering.
 * decomposer.py `_deduplicate_queries`.
 *
 * 1. Tokenize: English words ≥3 chars, Chinese 2-grams, numbers
 * 2. Exact dedup (case-insensitive)
 * 3. Jaccard similarity > 0.5 clustering via Union-Find
 * 4. Per-cluster: prefer query ≥10 chars with ≥2 words, otherwise shortest
 */
function deduplicateQueriesJaccard(queries: string[]): string[] {
  if (queries.length <= 1) return queries;

  // Tokenize: English words ≥3 chars + Chinese 2-grams + numbers
  function tokenize(text: string): Set<string> {
    const tokens = new Set<string>();
    // Chinese 2-grams
    const chineseChars = text.match(/[\u4e00-\u9fff]/g) || [];
    for (let i = 0; i < chineseChars.length - 1; i++) {
      tokens.add(chineseChars[i] + chineseChars[i + 1]);
    }
    // English words ≥3 chars and numbers
    const words = text.match(/[a-zA-Z]{3,}|\d+/g) || [];
    for (const w of words) tokens.add(w.toLowerCase());
    return tokens;
  }

  // Exact dedup (case-insensitive, trimmed)
  const seen = new Map<string, number>();
  const unique: string[] = [];
  for (const q of queries) {
    const key = q.trim().toLowerCase();
    if (!key) continue;
    if (!seen.has(key)) {
      seen.set(key, unique.length);
      unique.push(q.trim());
    }
  }
  if (unique.length <= 1) return unique;

  const tokenSets = unique.map(tokenize);

  // Union-Find
  const parent = unique.map((_, i) => i);
  function find(x: number): number {
    while (parent[x] !== x) {
      parent[x] = parent[parent[x]];
      x = parent[x];
    }
    return x;
  }
  function union(a: number, b: number): void {
    const ra = find(a), rb = find(b);
    if (ra !== rb) parent[ra] = rb;
  }

  // Cluster by Jaccard > 0.5
  for (let i = 0; i < unique.length; i++) {
    if (tokenSets[i].size === 0) continue;
    for (let j = i + 1; j < unique.length; j++) {
      if (tokenSets[j].size === 0) continue;
      let intersection = 0;
      for (const t of tokenSets[i]) {
        if (tokenSets[j].has(t)) intersection++;
      }
      const unionSize = tokenSets[i].size + tokenSets[j].size - intersection;
      if (unionSize > 0 && intersection / unionSize > 0.5) {
        union(i, j);
      }
    }
  }

  // Group by cluster root
  const clusters = new Map<number, number[]>();
  for (let i = 0; i < unique.length; i++) {
    const root = find(i);
    if (!clusters.has(root)) clusters.set(root, []);
    clusters.get(root)!.push(i);
  }

  // Per-cluster: prefer query ≥10 chars with ≥2 words, else shortest
  const result: string[] = [];
  for (const indices of clusters.values()) {
    const best = indices.reduce((prev, idx) => {
      const q = unique[idx];
      const wordCount = (q.match(/[a-zA-Z]+/g) || []).length + (q.match(/[\u4e00-\u9fff]/g) || []).length;
      const prevQ = unique[prev];
      const prevWordCount = (prevQ.match(/[a-zA-Z]+/g) || []).length + (prevQ.match(/[\u4e00-\u9fff]/g) || []).length;

      // Prefer ≥10 chars with ≥2 words
      const prevGood = prevQ.length >= 10 && prevWordCount >= 2;
      const currGood = q.length >= 10 && wordCount >= 2;
      if (currGood && !prevGood) return idx;
      if (!currGood && prevGood) return prev;
      // Both good or both bad: prefer longer
      return q.length >= prevQ.length ? idx : prev;
    });
    result.push(unique[best]);
  }

  return result;
}

const discoveryEngine = new DiscoveryEngine();
export default discoveryEngine;
export { DiscoveryEngine, deduplicateQueriesJaccard, filterByTitleKeywords };
