/**
 * DiscoveryEngine — AI-driven paper discovery with concept extraction,
 * multi-query search, relevance evaluation, and blacklist filtering.
 *
 * Three-layer AI architecture inspired by spider_article:
 *   Layer 1: AI Concept Extractor (per-paper, passive)
 *   Layer 2: AI Discovery Search (on-demand)
 *   Layer 3: AI Research Advisor (library-level)
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import type { IAIProvider } from "../../types/ai";
import { getPref, setPref } from "../../utils/prefs";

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
  relevanceScore: number;   // 0-100
  paperType: string;
  relevanceReason: string;
  keyContribution: string;
  queryOrigin: string;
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

const BLACKLIST_PREF = "discovery.blacklist";
const CONCEPT_MEMORY_PREFIX = "discovery:concept:";

// ==================== Engine ====================

class DiscoveryEngine {
  private provider: IAIProvider | null = null;

  constructor(provider?: IAIProvider) {
    this.provider = provider ?? null;
  }

  private getProvider(): IAIProvider | null {
    if (this.provider) return this.provider;
    this.provider =
      AIProviderRegistry.getProviderForFeature("chat") ||
      AIProviderRegistry.getActive() ||
      null;
    return this.provider;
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

    // Step 3: Deduplicate + filter blacklist + filter already-in-library
    const deduped = this.deduplicate(allPapers);
    const filtered = this.filterBlacklisted(deduped);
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
   * Inspired by spider_article's ArticleEvaluator: base score + additions - deductions.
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

      return evaluations
        .filter((e: any) => e.s >= 40 && typeof e.i === "number")
        .map((e: any) => {
          const original = papers[e.i] || {};
          return {
            title: original.title || "",
            authors: original.authors || "",
            year: original.year || "",
            doi: original.doi || "",
            abstract: original.abstract || "",
            citationCount: original.citationCount || 0,
            source: original.source || "openalex",
            containerTitle: original.containerTitle || "",
            relevanceScore: e.s,
            paperType: e.t || "research",
            relevanceReason: e.r || "",
            keyContribution: e.k || "",
            queryOrigin: original._queryOrigin || "",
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

const discoveryEngine = new DiscoveryEngine();
export default discoveryEngine;
export { DiscoveryEngine };
