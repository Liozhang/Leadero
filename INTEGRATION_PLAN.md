# Leadero 两阶段搜索优化集成方案

> **目标**：将 spider_article 的两阶段搜索策略（Web 发现 → 学术精确）集成到 Leadero 的 SearchPipeline 中，同时移植多项质量增强功能。
>
> **原则**：
> - 所有变更为纯增量（additive），不修改任何现有函数签名
> - 当 `includeWebSearch = false` 时，行为与当前完全一致
> - 所有关键新代码标记 `// spider_article integration` 注释

---

## 数据流架构

### 整体数据流图

```
用户输入 query
    │
    ▼
DiscoveryEngine.expandQueryWithAI()  ──── 1 query → 5~8 展开词
    │
    ├──────────────────────────────────────────────────────┐
    ▼                                                      ▼
┌────────── Phase A: Web 搜索 (无速率限制) ──────────┐  ┌── 跳过 (includeWebSearch=false)
│                                                      │  │
│  输入: [原始query] + 展开词                          │  │
│    │                                                 │  │
│    ▼                                                 │  │
│  webSearchRound()                                    │  │
│    │                                                 │  │
│    ├→ WebSearchProvider.search()                     │  │
│    │   (Serper/Tavily/DDG → WebSearchResult[])       │  │
│    │   数据: {title, url, snippet, source}            │  │
│    │   存储: 内存，不持久化                           │  │
│    │                                                 │  │
│    ▼                                                 │  │
│  每个 WebSearchResult 走:                            │  │
│    │                                                 │  │
│    ├→ fetchFullText(url)                             │  │
│    │   HTTP GET → DOMParser → textContent            │  │
│    │   → postCleanContent() [新增，去CSS/模板残留]    │  │
│    │   → isGarbageContent() [新增，丢弃垃圾页]        │  │
│    │   有效全文: 完整文本（上限50000字符）            │  │
│    │   存储: 内存 string                             │  │
│    │                                                 │  │
│    ├→ heuristicScoreSearchResult()                   │  │
│    │   启发式评分: 0~100（内部只看前3000字符）       │  │
│    │                                                 │  │
│    ├→ 轻量级 FusionPaper（不做 AI 评估）             │  │
│    │   fusedScore = heuristicScore × 0.6 (上限50)    │  │
│    │   tags/isBreakthrough = 空/false                │  │
│    │   Web 的价值是"发现方向"，不是"竞争排序"        │  │
│    │                                                 │  │
│    └→ webPapers: FusionPaper[] (source = "web")      │  │
│        │                                             │  │
│        ▼                                             │  │
│  webPapers: FusionPaper[]  ──── 内存数组             │  │
│                                                      │  │
│  enrichedQueriesFromWeb(webPapers)                   │  │
│    │                                                 │  │
│    ├→ 从 tags/keyContribution 提取新关键词           │  │
│    ├→ 从 isBreakthrough 的论文生成追踪查询           │  │
│    └→ 返回: enrichedQueries: string[]                │  │
│                                                      │  │
└──────────────────────────────────────────────────────┘  │
    │                                                      │
    ▼                                                      │
┌────────── Phase B: 学术搜索 (有速率限制) ──────────┐◀─┘
│                                                      │
│  输入: enrichedQueries (来自Phase A) 或 原始展开词   │
│    │                                                 │
│    ▼                                                 │
│  searchRound(enrichedQueries)                        │
│    │                                                 │
│    ├→ 6个学术API并行搜索                             │
│    │   (OpenAlex, SemanticScholar, CrossRef,          │
│    │    arXiv, PubMed, EuropePMC)                     │
│    │   数据: {title, authors, doi, abstract,          │
│    │          url, citationCount, source, ...}        │
│    │   存储: 内存 Article[]                           │
│    │                                                 │
│    ▼                                                 │
│  deduplicateArticles() → filterLibraryDuplicates()   │
│    │ (DOI 去重, Zotero DB 批量 SQL 查询)             │
│    │                                                 │
│    ▼                                                 │
│  fetchFullTexts() → postCleanContent() [新增]        │
│    │                                                 │
│    ▼                                                 │
│  heuristicScore + aiScore → fusedScore               │
│    │                                                 │
│    ▼                                                 │
│  构建 FusionPaper (source = 学术引擎名)              │
│    │                                                 │
│    ▼                                                 │
│  academicPapers: FusionPaper[]  ──── 内存数组        │
│                                                      │
│  后续轮次:                                           │
│    ├→ decomposeRoundup() → 子事件查询                │
│    ├→ discoverNewQueries() → 新方向查询              │
│    └→ 重复搜索轮次 (maxRounds 次)                    │
│                                                      │
└──────────────────────────────────────────────────────┘
    │
    ▼
mergeAndDeduplicate(webPapers, academicPapers)
    │
    │  去重规则:
    │  1. DOI 相同 → 保留学术来源（元数据更完整）
    │  2. URL 相同 → 保留评分更高的
    │  3. 标题高度相似 (Jaccard > 0.8) → 保留学术来源
    │
    ▼
finalPapers: FusionPaper[]  ──── 按 fusedScore 降序
    │
    ├→ EvidenceStore.archiveBatchFromPipeline()
    │   按 primaryDomain 分组 → Zotero Notes (持久化)
    │
    ├→ researchGraphTracker.feedFromPipeline()
    │   queriesByRound + discoveredQueries → 研究图谱 (持久化)
    │
    ├→ recordHighQuality() [新增]
    │   高分论文的域名 → QualityMemory (Zotero.Prefs 持久化)
    │
    └→ buildLandscapeSummary() [增强]
        │
        ├→ discoveredQueries (新搜索方向)
        ├→ decomposedEvents (综述分解的子事件)
        ├→ domain coverage (研究领域分布)
        ├→ score distribution (质量分布)
        ├→ tag frequency (热门技术标签) [新增]
        ├→ keyContribution (核心贡献提取) [新增]
        ├→ isBreakthrough 检测 (突破性成果标记) [新增]
        └→ Web vs Academic 来源比例 [新增]
        │
        ▼
    3000字符字符串 → AI Prompt "Pre-Search Landscape"
        │
        ▼
    ResearchOrchestrator Phase 1 (Exploration) 使用
```

### 数据格式对比

| 中间数据 | 格式 | 存储位置 | 生命周期 |
|---------|------|---------|---------|
| 展开的查询词 | `string[]` | 内存 `usedQueries` Set | pipeline 运行期间 |
| Web 搜索原始结果 | `WebSearchResult[]` | 内存 | webSearchRound() 内部 |
| 学术搜索原始结果 | `Article[]` | 内存 | searchRound() 内部 |
| 全文文本 | `string \| null` | 内存 (fetchFullTexts 返回) | pipeline 运行期间 |
| 清洗后全文 | `string \| null` | 内存 (postCleanContent 输出) | pipeline 运行期间 |
| 启发式分数 | `number` | 内嵌在中间对象中 | pipeline 运行期间 |
| AI 评分+标签 | `AiEvalResult` | 内嵌在中间对象中 | pipeline 运行期间 |
| 最终论文 | `FusionPaper[]` | PipelineResult.papers | 传给 ResearchOrchestrator |
| 景观摘要 | `string` (≤3000字符) | 返回值 | 注入 Phase 1 AI Prompt |
| 研究图谱数据 | `{queriesByRound, discoveredQueries}` | Zotero DB (via tracker) | 持久化 |
| 证据存档 | Zotero Notes (按 domain 分组) | Zotero Library | 持久化 |
| 低质量域名 | `QualityMemory` | Zotero.Prefs `search.qualityMemory` | 持久化 (90天TTL) |
| 高质量域名 | `QualityMemory` | Zotero.Prefs `search.qualityMemory.high` | 持久化 (新增) |

### 关键设计决策

1. **Web 搜索结果走轻量级评估**：Web 搜索结果不做 AI 评估（节省 API 调用），只做启发式评分（fusedScore = heuristicScore × 0.6，上限 50）。Web 的核心价值是**发现新方向**（为 Phase B 生成 enriched queries），不是与学术论文竞争排序。`enrichedQueriesFromWeb` 通过正则从标题/snippet 中提取关键词，不依赖 AI 生成的 tags。

2. **全文持久化到 Zotero 集合**：高分论文（fusedScore >= 60）的全文保存为 Zotero Note，供后续研究阶段引用。`fetchFullText` 返回完整清洗后文本（上限 50000 字符），消费方自行截断。

3. **查询词不持久化**：spider_article 用 `auto_append_to_config()` 把新词写回 config.yaml（因为是多轮爬虫任务）。leadero 是单次研究任务，查询词通过 `PipelineResult.metadata` 传递给 ResearchOrchestrator，通过 `researchGraphTracker` 持久化到研究图谱。

4. **Phase A → Phase B 的桥接**：`enrichedQueriesFromWeb()` 通过正则从 Web 搜索结果的标题和 snippet 中提取工具名、方法名、团队名等，组合成新的学术搜索查询词。例如标题中出现 `"AlphaFold 3"` → 生成学术查询 `"AlphaFold 3 protein structure prediction"`。

5. **去重优先级**：当 Web 和学术搜索命中同一篇论文时（通过 DOI 或 URL 匹配），保留学术版本（元数据更完整：authors, citationCount, journal 等）。

---

## 变更 1：SearchPipeline.ts — 新增 webSearchRound() 方法

### 文件：`D:/github_code/leadero/src/core/search/SearchPipeline.ts`

**变更类型**：MODIFY
**影响行**：在文件顶部 import 区（第 16 行之后）添加 import；在 `searchRound()` 方法之后（第 342 行之后）插入新方法。

#### 1a. 添加 WebSearchProvider import

**位置**：第 16 行 `import { deduplicateQueriesJaccard, filterByTitleKeywords } from "./DiscoveryEngine";` 之后

```typescript
import webSearchProvider from "./WebSearchProvider"; // spider_article integration
```

#### 1b. 添加 WebPaper 接口

**位置**：第 79 行（`PipelineResult` 接口的右花括号 `}` 之后）之后，第 81 行 `// ==================== Constants ====================` 之前

```typescript
// spider_article integration: Web search result wrapper
export interface WebPaper {
  title: string;
  url: string;
  snippet: string;
  source: string;       // web search provider name (e.g. "brave", "serpapi")
  queryOrigin: string;  // which query produced this result
}
```

#### 1c. 添加 webSearchRound() 私有方法

**位置**：第 342 行（`searchRound()` 方法的右花括号 `}` 之后）之后，`filterLibraryDuplicates()` 方法之前

```typescript
  // spider_article integration: Web search round for Phase A
  /**
   * Execute web search for the given queries via WebSearchProvider.
   * Returns WebPaper[] — lightweight results (no DOI, no citationCount).
   * Rate: unlimited (no academic API rate limits).
   */
  private async webSearchRound(queries: string[]): Promise<WebPaper[]> {
    if (!this.config.includeWebSearch) return [];
    if (queries.length === 0) return [];

    const exclusionOps = qualityMemory.buildWebExclusionOperators();
    const allResults: WebPaper[] = [];

    // Run queries in parallel (web search has no strict rate limits)
    const promises = queries.map(async (q) => {
      const augmentedQuery = exclusionOps ? `${q} ${exclusionOps}` : q;
      try {
        const result = await webSearchProvider.search({
          query: augmentedQuery,
          maxResults: 10,
        });
        if (result.error || !result.results) return [];
        return result.results.map((r) => ({
          title: r.title,
          url: r.url,
          snippet: r.snippet,
          source: r.source,
          queryOrigin: q,
        }));
      } catch {
        return [];
      }
    });

    const settled = await Promise.allSettled(promises);
    for (const r of settled) {
      if (r.status === "fulfilled") {
        allResults.push(...r.value);
      }
    }

    return allResults;
  }
```

**影响**：此方法仅供新的两阶段 `run()` 使用，不影响任何现有代码。
**风险**：低。WebSearchProvider 已有完整的错误处理和超时机制。

---

## 变更 2：SearchPipeline.ts — 将 run() 重构为 Phase A (Web) + Phase B (Academic)

### 文件：`D:/github_code/leadero/src/core/search/SearchPipeline.ts`

**变更类型**：MODIFY（重构现有方法）
**影响行**：第 112–307 行（整个 `run()` 方法）

#### 替换整个 run() 方法

**位置**：替换第 112–307 行（从 `async run()` 到其结束花括号）

```typescript
  async run(): Promise<PipelineResult> {
    const { query, maxRounds } = this.config;

    // 1. Query expansion
    const { expandedQueries } = await discoveryEngine.expandQueryWithAI(query);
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

    // spider_article integration: Phase tracking
    let webPapers: WebPaper[] = []; // Phase A results

    // ═══════════════════════════════════════════════════════════
    // Phase A: Web Search (fast, unlimited rate) — spider_article integration
    // Discover landscape, extract keywords/tools/teams
    // ═══════════════════════════════════════════════════════════
    if (this.config.includeWebSearch) {
      const webRoundQueries = initialQueries.slice(0, 3); // Use top 3 expanded queries
      for (const q of webRoundQueries) usedQueries.add(q.toLowerCase().trim());
      queriesByRound.push([...webRoundQueries]);
      actualRounds = 1;

      webPapers = await this.webSearchRound(webRoundQueries);
      this.checkAbort();
      totalSearched += webPapers.length;

      // Extract enriched queries from web results for Phase B
      const enrichedQueries = this.enrichedQueriesFromWeb(webPapers, query);
      if (enrichedQueries.length > 0) {
        allDiscoveredQueries.push(...enrichedQueries);
      }
    }

    // ═══════════════════════════════════════════════════════════
    // Phase B: Academic Search (rate-limited, targeted)
    // Uses Phase A discoveries for precise queries
    // ═══════════════════════════════════════════════════════════
    let currentQueries = this.config.includeWebSearch && allDiscoveredQueries.length > 0
      ? [...initialQueries, ...allDiscoveredQueries.slice(0, 3)]
      : initialQueries;

    const academicRounds = this.config.includeWebSearch
      ? Math.max(1, maxRounds - 1)  // Reserve 1 round for web phase
      : maxRounds;

    const startRound = this.config.includeWebSearch ? 2 : 1;

    for (let round = startRound; round < startRound + academicRounds; round++) {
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
      const isLastRound = round >= startRound + academicRounds - 1;
      if (!isLastRound) {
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
      if (currentQueries.length === 0 && !isLastRound) break;
    }

    // ═══════════════════════════════════════════════════════════
    // Merge Phase A (web) results into final output — spider_article integration
    // ═══════════════════════════════════════════════════════════
    if (webPapers.length > 0) {
      const mergedPapers = this.mergeAndDeduplicate(allPapers, webPapers);
      allPapers.length = 0;
      allPapers.push(...mergedPapers);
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
```

**影响**：整个搜索流程被重构。当 `includeWebSearch = false` 时，`webPapers` 为空数组，Phase A 跳过，Phase B 直接从 round 1 开始运行，逻辑与原始代码完全等价。
**风险**：高（核心方法重构）。**缓解措施**：
- Phase B 的内部循环逻辑完全保留，仅改变了起始 round 编号和 query 来源
- 在 Phase B 循环中增加了一个边界 bug 修复：原代码第 281 行条件 `round < maxRounds` 改为 `!isLastRound`，语义更清晰
- 需在集成后运行完整的搜索回归测试

> **R6 修复**：在上述 score fusion 循环中，当 `fused >= 70` 时，添加高质量域名记录：
> ```typescript
>         if (fused >= 70) {
>           const domain = new URL(article.url || article.oaUrl || "").hostname.replace(/^www\./, "");
>           qualityMemory.recordHighQuality(domain, "high_fused_score", fused);
>         }
> ```
> 位置：在 `roundPapers.push({...})` 之前。

---

## 变更 3：SearchPipeline.ts — 添加 enrichedQueriesFromWeb() 方法（Phase A → Phase B 查询增强）

### 文件：`D:/github_code/leadero/src/core/search/SearchPipeline.ts`

**变更类型**：MODIFY（新增私有方法）
**影响行**：在 `webSearchRound()` 方法之后插入

#### 新增 enrichedQueriesFromWeb() 方法

**位置**：变更 1 中新增的 `webSearchRound()` 方法结束花括号之后

```typescript
  // spider_article integration: Extract enriched queries from web results
  /**
   * Analyze web search results to generate precise academic queries.
   * Extracts: tool names, method names, team/institution names, specific techniques.
   * These enriched queries feed into Phase B academic search.
   */
  private enrichedQueriesFromWeb(webPapers: WebPaper[], originalQuery: string): string[] {
    if (webPapers.length === 0) return [];

    const queries: string[] = [];
    const seenTerms = new Set<string>();

    // Extract high-signal terms from titles and snippets
    for (const wp of webPapers) {
      const text = `${wp.title} ${wp.snippet}`;

      // Pattern 1: Quoted tool/method names (e.g., "AlphaFold 3", "scGPT")
      const quotedMatches = text.match(/[""]([A-Z][A-Za-z0-9_\-]+(?:\s+\d+)?)["""]/g);
      if (quotedMatches) {
        for (const m of quotedMatches) {
          const term = m.replace(/["""]/g, "").trim();
          if (term.length >= 3 && !seenTerms.has(term.toLowerCase())) {
            seenTerms.add(term.toLowerCase());
            queries.push(`${originalQuery} ${term}`);
          }
        }
      }

      // Pattern 2: CamelCase names (e.g., GPT-4, ESM-2, HyenaDNA)
      const camelMatches = text.match(/\b([A-Z]{2,}[A-Za-z0-9\-]+(?:\s*v?\d+)?)\b/g);
      if (camelMatches) {
        for (const term of camelMatches) {
          if (term.length >= 3 && term.length <= 30 && !seenTerms.has(term.toLowerCase())) {
            seenTerms.add(term.toLowerCase());
            queries.push(`${originalQuery} ${term}`);
          }
        }
      }

      // Pattern 3: Team/institution signals (e.g., "DeepMind team", "Stanford researchers")
      const teamMatches = text.match(
        /(?:team|group|lab|researchers?\s+(?:at|from))\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+)*)/g
      );
      if (teamMatches) {
        for (const m of teamMatches) {
          const org = m.replace(/^(?:team|group|lab|researchers?\s+(?:at|from))\s+/i, "").trim();
          if (org.length >= 4 && !seenTerms.has(org.toLowerCase())) {
            seenTerms.add(org.toLowerCase());
            queries.push(`${originalQuery} ${org}`);
          }
        }
      }
    }

    // Deduplicate with Jaccard similarity
    return deduplicateQueriesJaccard(queries).slice(0, 5);
  }
```

**影响**：仅供 `run()` 中 Phase A 使用。不改变任何现有接口。
**风险**：低。纯正则提取，无外部 API 调用。Jaccard 去重使用已有的 `deduplicateQueriesJaccard`。

---

## 变更 4：SearchPipeline.ts — 添加 mergeAndDeduplicate() 方法（Web + Academic 结果合并去重）

### 文件：`D:/github_code/leadero/src/core/search/SearchPipeline.ts`

**变更类型**：MODIFY（新增私有方法）
**影响行**：在 `enrichedQueriesFromWeb()` 方法之后插入

#### 新增 mergeAndDeduplicate() 方法

**位置**：变更 3 中新增的 `enrichedQueriesFromWeb()` 方法结束花括号之后

```typescript
  // spider_article integration: Merge web + academic results with deduplication
  /**
   * Merge Phase B academic papers with Phase A web papers.
   * Deduplication: DOI → URL → Jaccard title similarity (> 0.8) → keep academic.
   * Web papers get lightweight heuristic score only (no AI eval).
   * Requires: import { DOMAIN_AUTHORITY } from "../skill/builtin/atomic/paper-scorer";
   */
  private mergeAndDeduplicate(academicPapers: FusionPaper[], webPapers: WebPaper[]): FusionPaper[] {
    const result: FusionPaper[] = [...academicPapers];
    if (webPapers.length === 0) return result;

    // Build existing DOI and URL sets for dedup
    const existingDois = new Set<string>();
    const existingUrls = new Set<string>();
    // Build title token sets for Jaccard dedup
    const academicTitleTokens: Set<string>[] = [];
    for (const p of academicPapers) {
      if (p.doi) existingDois.add(p.doi.toLowerCase());
      if (p.url) existingUrls.add(this.normalizeUrl(p.url));
      academicTitleTokens.add(new Set(p.title.toLowerCase().split(/\s+/)));
    }

    for (const wp of webPapers) {
      // URL dedup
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

      // Score web paper using lightweight heuristic
      const snippetLen = (wp.snippet || "").length;
      const titleLen = (wp.title || "").length;
      let heuristicScore = 20; // base score for web results
      if (snippetLen > 200) heuristicScore += 10;
      else if (snippetLen > 100) heuristicScore += 5;
      if (titleLen >= 10 && titleLen <= 200) heuristicScore += 10;

      // Check domain authority (static import, see import section)
      let authorityBonus = 0;
      for (const [site, score] of Object.entries(DOMAIN_AUTHORITY)) {
        if (wp.url.includes(site)) { authorityBonus = score; break; }
      }
      heuristicScore = Math.min(heuristicScore + authorityBonus, 60);

      // Web results: fusedScore = heuristicScore * 0.6 (no AI eval), capped at 50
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
        round: 1, // Phase A round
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
        queryOrigin: wp.queryOrigin,
      });

      existingUrls.add(normalizedUrl);
    }

    return result;
  }

  // spider_article integration: URL normalization for dedup
  private normalizeUrl(url: string): string {
    try {
      const u = new URL(url);
      return `${u.protocol}//${u.hostname.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}`.toLowerCase();
    } catch {
      return url.toLowerCase().replace(/\/+$/, "");
    }
  }
```

**前置条件**：`DOMAIN_AUTHORITY` 需从 `paper-scorer.ts` 导出（见变更 8c），并在 `SearchPipeline.ts` 顶部静态导入：
```typescript
import { DOMAIN_AUTHORITY } from "../skill/builtin/atomic/paper-scorer"; // spider_article integration
```
**循环依赖验证**：`paper-scorer.ts` 不 import 任何 `search/` 目录的文件，因此无循环风险。

**影响**：仅新增私有方法和 import。`normalizeUrl()` 是纯工具函数。
**风险**：低。Jaccard 去重对前 30-50 篇论文的 O(n*m) 复杂度可忽略。

---

## 变更 5：paper-scorer.ts — 添加 postCleanContent() 和 isGarbageContent()

### 文件：`D:/github_code/leadero/src/core/skill/builtin/atomic/paper-scorer.ts`

**变更类型**：MODIFY
**影响行**：在 `fetchFullText()` 函数内部（第 527–530 行）插入清理调用；在 `fetchFullText()` 之后（第 534 行之后）添加新函数。

#### 5a. 修改 fetchFullText() — 在返回前添加内容清理

**位置**：替换第 527–530 行

原代码（第 527–530 行）：
```typescript
    let text = (contentEl.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length < 100) return null;

    return text.slice(0, 8000);
```

替换为：
```typescript
    let text = (contentEl.textContent || "").replace(/\s+/g, " ").trim();
    if (text.length < 100) return null;

    // spider_article integration: Post-clean content and check for garbage
    text = postCleanContent(text);
    if (isGarbageContent(text)) return null;

    // Cap at 50000 chars to prevent memory bloat from huge pages
    // (spider_article uses same limit via config max_content_length)
    // Consumers (scoring, AI eval) further truncate internally
    return text.length > 50_000 ? text.slice(0, 50_000) : text;
```

> **设计变更说明**：原版 `text.slice(0, 8000)` 硬截断改为 50000 字符安全上限。
> - `heuristicScoreSearchResult()` 第 599 行已有 `content.slice(0, 3000)` 自行截断，不受影响
> - `aiBatchEvaluate()` 第 445-452 行只用 title(200) + abstract(300)，不用 fullText，不受影响
> - `archiveFullTexts()` 使用完整文本（上限 50000），用于 Zotero 集合持久化
>
> 这与 spider_article 一致：下载器返回完整内容（配置上限 50000），存储层保存完整内容，评分层自行决定用多少。

#### 5b. 添加 postCleanContent() 和 isGarbageContent() 函数

**位置**：第 534 行（`fetchFullText()` 函数的结束花括号 `}` 之后）之后，`heuristicScoreSearchResult()` 的 JSDoc 注释之前

```typescript
// spider_article integration: Ported from spider_article extractor.py
/**
 * Post-clean extracted text to remove residual noise.
 * Ported from spider_article's _post_clean_content.
 */
function postCleanContent(text: string): string {
  // Remove CSS rule leakage (.cls-*, {fill:xxx}, @media, etc.)
  text = text.replace(/\.\w+-\d+\{[^}]*\}/g, "");
  text = text.replace(/\{[a-z-]+:[^}]*\}/g, "");
  text = text.replace(/@media[^{]*\{[^}]*\}/g, "");
  text = text.replace(/\.cls-\d+\{[^}]*\}/g, "");

  // Remove template variable residue
  text = text.replace(/\{\{[^}]*\}\}/g, "");
  text = text.replace(/\{\{[^}]*$/gm, "");

  // Remove lines that are pure CSS/JS (only special characters)
  const lines = text.split(/\n/);
  const cleanedLines: string[] = [];
  for (const line of lines) {
    const stripped = line.trim();
    if (!stripped) {
      cleanedLines.push("");
      continue;
    }
    // Filter pure CSS/JS lines
    if (/^[\.\#\@\{\}\;\:\-\s\(\)\dpxem%]+$/.test(stripped)) {
      continue;
    }
    cleanedLines.push(line);
  }

  return cleanedLines.join("\n").replace(/\n{4,}/g, "\n\n\n").trim();
}

// spider_article integration: Ported from spider_article extractor.py
/**
 * Detect whether content is garbage (CSS/JS-heavy, template variables).
 * Ported from spider_article's _is_garbage_content.
 */
function isGarbageContent(text: string): boolean {
  if (text.length < 100) return true;

  // CSS/JS code ratio too high (>30% non-natural-language characters)
  const codeChars = (text.match(/[{}();:@#.%<>\[\]]/g) || []).length;
  const totalChars = text.length;
  if (totalChars > 0 && codeChars / totalChars > 0.3) return true;

  // Pure template variable content
  const templateCount = (text.match(/\{\{/g) || []).length;
  const wordCount = text.split(/\s+/).length;
  if (templateCount > 5 && templateCount > wordCount / 10) return true;

  return false;
}
```

**影响**：`fetchFullText()` 的返回值更干净，垃圾内容被过滤。所有调用 `fetchFullText` 的地方自动受益。
**风险**：低。清理逻辑是纯文本处理，不影响上游逻辑。如果误判，最坏情况是返回 `null`（与当前某些页面已返回 `null` 一致）。

---

## 变更 6：QualityMemory.ts — 添加 recordHighQuality() 和 getHighQualityDomains()

### 文件：`D:/github_code/leadero/src/core/search/QualityMemory.ts`

**变更类型**：MODIFY
**影响行**：修改 `QualityRecord` 接口（第 13–18 行），在 `recordLowQuality()` 之后（第 68 行之后）添加新方法，修改 `load()` 的类型（需区分高/低质量记录），修改 PREF_KEY 常量处理。

#### 实施方案

**设计决策**：为保持向后兼容，高质量记录使用独立的 PREF_KEY 存储，不修改现有 `load()` 和 `save()` 方法的签名和逻辑。

**位置**：第 20 行 `const PREF_KEY = "search.qualityMemory";` 之后

```typescript
// spider_article integration: Positive feedback storage (separate key)
const PREF_KEY_HIGH = "search.qualityMemory.high";
const MAX_RECORDS_HIGH = 100;
```

**位置**：第 68 行（`recordLowQuality()` 方法结束花括号之后）之后

```typescript

  // spider_article integration: Record a high-quality domain
  /**
   * Record a high-quality domain for future search boosting.
   * Complements recordLowQuality — positive feedback to complement negative feedback.
   */
  private highQualityCache: QualityRecord[] | null = null;

  private loadHigh(): QualityRecord[] {
    if (this.highQualityCache) return this.highQualityCache;
    try {
      const raw = getPrefDynamic(PREF_KEY_HIGH) as string;
      this.highQualityCache = raw ? JSON.parse(raw) : [];
    } catch {
      this.highQualityCache = [];
    }
    return this.highQualityCache!;
  }

  private saveHigh(records: QualityRecord[]): void {
    this.highQualityCache = records;
    setPrefDynamic(PREF_KEY_HIGH, JSON.stringify(records));
  }

  recordHighQuality(domain: string, reason: string, score: number): void {
    if (!domain) return;
    const normalized = domain.toLowerCase().trim();
    const records = this.loadHigh();

    // Remove existing entry for same domain
    const filtered = records.filter((r) => r.domain !== normalized);
    filtered.push({
      domain: normalized,
      reason,
      score,
      timestamp: Date.now(),
    });

    // LRU eviction
    if (filtered.length > MAX_RECORDS_HIGH) {
      filtered.sort((a, b) => b.timestamp - a.timestamp);
      filtered.length = MAX_RECORDS_HIGH;
    }

    this.saveHigh(filtered);
  }

  // spider_article integration: Get high-quality domain list
  getHighQualityDomains(): string[] {
    const records = this.loadHigh();
    const cutoff = Date.now() - PRUNE_AGE_MS;
    return records
      .filter((r) => r.timestamp > cutoff)
      .map((r) => r.domain);
  }

  // spider_article integration: Prune high-quality records too
  pruneHigh(): void {
    const records = this.loadHigh();
    const cutoff = Date.now() - PRUNE_AGE_MS;
    const pruned = records.filter((r) => r.timestamp > cutoff);
    if (pruned.length < records.length) {
      this.saveHigh(pruned);
    }
  }
```

同时修改现有的 `prune()` 方法（第 106–113 行），在其末尾添加对高质量记录的清理：

**位置**：第 113 行（`prune()` 方法的结束花括号之前）之前

```typescript
    this.pruneHigh(); // spider_article integration
```

**影响**：新增公共方法 `recordHighQuality()`、`getHighQualityDomains()`、`pruneHigh()`。现有 `recordLowQuality()`、`getLowQualityDomains()` 不受影响。
**风险**：低。使用独立存储键，与低质量记忆完全隔离。

---

## 变更 7：ResearchOrchestrator.ts — 增强 buildLandscapeSummary 添加趋势统计

### 文件：`D:/github_code/leadero/src/core/research/ResearchOrchestrator.ts`

**变更类型**：MODIFY
**影响行**：第 773–817 行（`buildLandscapeSummary()` 方法）

#### 修改 buildLandscapeSummary() — 在 domain coverage 之前添加趋势分析

**位置**：替换第 773–817 行（整个 `buildLandscapeSummary` 方法）

```typescript
  /**
   * Build a concise "research landscape" summary from pipeline results.
   * High-value info (discovered queries, events) first to survive truncation.
   * spider_article integration: Added trend statistics (hot directions, emerging tools, breakthroughs).
   */
  private buildLandscapeSummary(
    papers: any[],
    metadata: any,
  ): string {
    const sections: string[] = [];

    // 1. Discovered queries (highest value, compact)
    if (metadata.discoveredQueries?.length > 0) {
      sections.push(`**Discovered search directions:** ${metadata.discoveredQueries.slice(0, 8).join("; ")}`);
    }

    // 2. Decomposed events from roundup articles
    if (metadata.decomposedEvents?.length > 0) {
      sections.push(`**Sub-events from review articles:**`);
      for (const event of metadata.decomposedEvents.slice(0, 5)) {
        sections.push(`- ${event.title}${event.queries?.length ? ` → ${event.queries.slice(0, 2).join(", ")}` : ""}`);
      }
    }

    // ═══════════════════════════════════════════════════════════
    // spider_article integration: Trend statistics (rule-based, no LLM call)
    // ═══════════════════════════════════════════════════════════
    if (papers.length > 0) {
      // 2a. Hot directions: tag frequency analysis
      const tagFreq = new Map<string, number>();
      for (const p of papers) {
        for (const tag of (p.tags || [])) {
          const t = String(tag).toLowerCase().trim();
          if (t.length >= 3) {
            tagFreq.set(t, (tagFreq.get(t) || 0) + 1);
          }
        }
      }
      const hotTags = [...tagFreq.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .filter(([, count]) => count >= 2);
      if (hotTags.length > 0) {
        sections.push(
          `**Hot directions:** ${hotTags.map(([tag, count]) => `${tag}(${count})`).join(", ")}`,
        );
      }

      // 2b. Emerging tools: extract from keyContribution field
      const toolIndicators = ["tool", "framework", "library", "platform", "benchmark", "dataset", "model"];
      const tools: string[] = [];
      for (const p of papers) {
        const contribution = String(p.keyContribution || "").toLowerCase();
        if (toolIndicators.some((ind) => contribution.includes(ind))) {
          // Extract the tool name (first capitalized word or quoted term)
          const titleMatch = (p.title || "").match(/["""]([A-Z][A-Za-z0-9_\-]+)["""]|([A-Z][A-Z]{2,}[A-Za-z0-9\-]*)/);
          if (titleMatch) {
            const toolName = titleMatch[1] || titleMatch[2];
            if (toolName && !tools.includes(toolName)) {
              tools.push(toolName);
            }
          }
        }
      }
      if (tools.length > 0) {
        sections.push(`**Emerging tools:** ${tools.slice(0, 5).join(", ")}`);
      }

      // 2c. Breakthroughs
      const breakthroughs = papers
        .filter((p: any) => p.isBreakthrough && p.fusedScore >= 70)
        .map((p: any) => `${p.title} (${p.fusedScore})`);
      if (breakthroughs.length > 0) {
        sections.push(`**Breakthrough results:**`);
        for (const bt of breakthroughs.slice(0, 3)) {
          sections.push(`- ${bt}`);
        }
      }
    }

    // 3. Domain coverage (can be long — put last so truncation affects this first)
    const domainMap = new Map<string, any[]>();
    for (const p of papers) {
      const domain = p.primaryDomain || "Other";
      if (!domainMap.has(domain)) domainMap.set(domain, []);
      domainMap.get(domain)!.push(p);
    }

    sections.push(`\n**Covered ${domainMap.size} research directions:**`);
    for (const [domain, group] of [...domainMap.entries()].sort((a, b) => b[1].length - a[1].length)) {
      const keywords = [...new Set(group.flatMap((p: any) => p.tags || []))].slice(0, 5);
      sections.push(
        `- **${domain}** (${group.length} papers): ${keywords.join(", ") || ""}`,
      );
    }

    // 4. Score distribution
    const dist = metadata.scoreDistribution;
    if (dist) {
      sections.push(`\n**Quality distribution:** high(${dist.high}) / medium(${dist.medium}) / low(${dist.low})`);
    }

    const result = sections.join("\n");
    // Cap at ~3000 chars to stay within ~2.5K token budget
    return result.length > 3000 ? result.slice(0, 2997) + "..." : result;
  }
```

**影响**：`buildLandscapeSummary` 的输出更丰富，但字符上限仍为 3000。纯规则提取，不增加 LLM 调用。
**风险**：低。方法签名的输入/输出不变。趋势统计是附加信息，不影响调用方。

---

## 变更 8：paper-scorer.ts — 扩展 DOMAIN_KEYWORDS 和 DOMAIN_AUTHORITY

### 文件：`D:/github_code/leadero/src/core/skill/builtin/atomic/paper-scorer.ts`

**变更类型**：MODIFY
**影响行**：第 412–450 行

#### 8a. 扩展 DOMAIN_AUTHORITY（第 412–423 行）

**位置**：替换第 413–423 行

原代码：
```typescript
const DOMAIN_AUTHORITY: Record<string, number> = {
  "nature.com": 10, "science.org": 10, "cell.com": 10,
  "nejm.org": 10, "lancet.com": 10, "pnas.org": 8,
  "pubmed.ncbi.nlm.nih.gov": 8, "biorxiv.org": 6,
  "arxiv.org": 5, "distill.pub": 9,
  "deepmind.google": 9, "deepmind.com": 9,
  "openai.com": 8, "anthropic.com": 8,
  "evolutionaryscale.ai": 9, "isomorphiclabs.com": 8,
  "lilianweng.github.io": 8, "github.com": 4,
  "medium.com": 3,
};
```

替换为（添加 spider_article 中缺失的站点）：
```typescript
// spider_article integration: Expanded from spider_article AUTHORITY_SITES
const DOMAIN_AUTHORITY: Record<string, number> = {
  // Top academic journals
  "nature.com": 10, "science.org": 10, "cell.com": 10,
  "nejm.org": 10, "lancet.com": 10, "pnas.org": 8,
  "pubmed.ncbi.nlm.nih.gov": 8,
  "pmc.ncbi.nlm.nih.gov": 8,           // spider_article integration
  // Preprints
  "biorxiv.org": 6,
  "medrxiv.org": 6,                     // spider_article integration
  "arxiv.org": 5,
  // AI/ML deep content
  "distill.pub": 9,
  "lilianweng.github.io": 8,
  "jalammar.github.io": 8,             // spider_article integration
  "thegradient.pub": 8,                // spider_article integration
  "paperswithcode.com": 7,             // spider_article integration
  // Major AI labs
  "deepmind.google": 9, "deepmind.com": 9,
  "openai.com": 8,
  "research.google": 8,                // spider_article integration
  "ai.meta.com": 7,                    // spider_article integration
  "blog.google": 7,                    // spider_article integration
  "anthropic.com": 8,
  // Biology foundation models
  "evolutionaryscale.ai": 9,
  "profluent.ai": 7,                   // spider_article integration
  "isomorphiclabs.com": 8,
  // AI medical
  "thelancet.com/digital-health": 10,  // spider_article integration
  "npjdigitalmed.org": 9,             // spider_article integration
  "jamanetwork.com": 8,               // spider_article integration
  // Agent/tools
  "langchain.com": 7,                  // spider_article integration
  "llamaindex.ai": 7,                  // spider_article integration
  "simonwillison.net": 7,              // spider_article integration
  // Community/bioinformatics
  "biostars.org": 7,                   // spider_article integration
  "bioconductor.org": 8,               // spider_article integration
  // General
  "github.com": 4,
  "medium.com": 3,
};
```

#### 8b. 扩展 DOMAIN_KEYWORDS（第 425–450 行）

**位置**：替换第 426–450 行

原代码：
```typescript
const DOMAIN_KEYWORDS: string[] = [
  // Bioinformatics
  "bioinformatics", "genomics", "RNA-seq", "spatial transcriptomics", "single-cell",
  "single cell", "scRNA-seq", "ATAC-seq", "ChIP-seq", "proteomics",
  "metabolomics", "microbiome", "genome assembly", "variant calling",
  "phylogenetics", "gene expression", "differential expression",
  // Biology foundation model
  "foundation model", "protein structure", "AlphaFold", "ESM",
  "scGPT", "DNABERT", "geneformer", "protein language model",
  "molecule generation", "drug target", "binding affinity",
  // AI medical
  "medical imaging", "drug discovery", "precision medicine",
  "clinical trial", "diagnosis", "electronic health record",
  "radiology", "pathology", "medical AI", "healthcare AI",
  "pharmacogenomics", "biomarker",
  // Agent system
  "AI agent", "LLM agent", "multi-agent", "autonomous agent",
  "tool use", "RAG", "retrieval augmented", "chain of thought",
  "function calling", "agentic", "tool-augmented",
  // AI/ML general
  "machine learning", "deep learning", "transformer", "neural network",
  "large language model", "generative AI", "diffusion model",
  "contrastive learning", "self-supervised", "representation learning",
  "fine-tuning", "pre-training", "prompt engineering",
];
```

替换为（添加 spider_article 中缺失的关键词，包括中文关键词）：
```typescript
// spider_article integration: Expanded from spider_article DOMAIN_KEYWORDS
const DOMAIN_KEYWORDS: string[] = [
  // Bioinformatics
  "bioinformatics", "genomics", "transcriptomics", "single cell",
  "rna-seq", "chip-seq", "sequence alignment", "variant calling",
  "spatial transcriptomics", "multi-omics", "metagenomics",
  "proteomics", "metabolomics", "microbiome", "genome assembly",
  "phylogenetics", "gene expression", "differential expression",
  "scRNA-seq", "ATAC-seq", "ChIP-seq",
  // Bioinformatics (Chinese) — spider_article integration
  "生物信息", "基因组", "转录组", "单细胞", "测序", "多组学",
  // Biology foundation model
  "foundation model", "protein structure", "AlphaFold", "ESM",
  "RoseTTAFold", "scGPT", "scFoundation",              // spider_article integration
  "GeneCompass", "DNABERT", "HyenaDNA", "Evo",         // spider_article integration
  "Enformer", "geneformer", "protein language model",
  "genomic model",                                     // spider_article integration
  "protein design", "protein generation",              // spider_article integration
  "molecule generation", "drug target", "binding affinity",
  "biological sequence", "single cell foundation",     // spider_article integration
  // Biology foundation model (Chinese) — spider_article integration
  "基础模型", "蛋白质语言模型", "基因组大模型", "蛋白设计",
  "生物序列", "单细胞基础模型",
  // AI medical
  "medical imaging", "drug discovery", "precision medicine",
  "clinical trial", "diagnosis", "electronic health record",
  "radiology", "pathology", "medical AI", "healthcare AI",
  "pharmacogenomics", "biomarker",
  "computational pathology", "whole slide image",      // spider_article integration
  "clinical NLP", "virtual screening",                 // spider_article integration
  "molecular generation", "digital health",            // spider_article integration
  // AI medical (Chinese) — spider_article integration
  "AI医疗", "医学影像", "病理AI", "药物发现", "分子生成",
  "精准医疗", "辅助诊断", "数字健康", "临床试验",
  // Agent system
  "AI agent", "LLM agent", "multi-agent", "autonomous agent",
  "tool use", "RAG", "retrieval augmented", "chain of thought",
  "function calling", "agentic", "tool-augmented",
  "tool calling",                                     // spider_article integration
  "scientific discovery", "lab automation",            // spider_article integration
  "self-driving lab", "reasoning",                     // spider_article integration
  // Agent system (Chinese) — spider_article integration
  "智能体", "多智能体", "自主Agent", "工具调用",
  "科学发现", "自动化实验室", "推理",
  // AI/ML general
  "machine learning", "deep learning", "transformer", "neural network",
  "large language model", "generative AI", "diffusion model",
  "contrastive learning", "self-supervised", "representation learning",
  "fine-tuning", "pre-training", "prompt engineering",
  "graph neural network",                              // spider_article integration
  // AI/ML general (Chinese) — spider_article integration
  "机器学习", "深度学习", "人工智能", "大模型", "图神经网络",
];
```

#### 8c. 导出 DOMAIN_AUTHORITY 供其他模块使用

**位置**：第 413 行，将 `const DOMAIN_AUTHORITY` 改为 `export const DOMAIN_AUTHORITY`

```typescript
export const DOMAIN_AUTHORITY: Record<string, number> = {
```

**影响**：
- 所有使用 `heuristicScoreSearchResult()` 的地方自动获得更丰富的关键词匹配和权威性评分
- 导出 `DOMAIN_AUTHORITY` 供 `SearchPipeline.ts` 的 `mergeAndDeduplicate()` 使用
- 不会改变任何现有函数的签名或返回值类型

**风险**：低。关键词和权威站点的扩展只会增加匹配度，不会降低现有评分。中文关键词的加入对中文查询有额外帮助。

---

## 实施顺序

建议按以下顺序实施，每步完成后进行编译验证：

| 步骤 | 变更 | 文件 | 依赖 |
|------|------|------|------|
| 1 | 变更 8c | paper-scorer.ts — 导出 DOMAIN_AUTHORITY | 无 |
| 2 | 变更 8a, 8b | paper-scorer.ts — 扩展关键词和权威站点 | 无 |
| 3 | 变更 5 | paper-scorer.ts — 添加内容清理 | 无 |
| 4 | 变更 6 | QualityMemory.ts — 添加高质量记录 | 无 |
| 5 | 变更 1 | SearchPipeline.ts — 添加 import、接口、webSearchRound() | 步骤 1 |
| 6 | 变更 3 | SearchPipeline.ts — 添加 enrichedQueriesFromWeb() | 步骤 5 |
| 7 | 变更 4 | SearchPipeline.ts — 添加 mergeAndDeduplicate() | 步骤 5 |
| 8 | 变更 2 | SearchPipeline.ts — 重构 run() | 步骤 5, 6, 7 |
| 9 | 变更 7 | ResearchOrchestrator.ts — 增强 buildLandscapeSummary | 无 |

步骤 1–4 和步骤 9 相互独立，可以并行开发。步骤 5–8 必须按顺序执行。

---

## Opus 审核结果（2026-05-28）

### 严重问题（必须修复）

| # | 问题 | 严重度 | 位置 | 修复方案 |
|---|------|--------|------|---------|
| R1 | `allDiscomposedQueries` 笔误 | **阻断** | 变更 2, run() | 修正为 `allDiscoveredQueries` |
| R2 | `DOMAIN_AUTHORITY_MAP` 不存在 | **高** | 变更 4, mergeAndDeduplicate | 使用静态 import `DOMAIN_AUTHORITY`（见变更 4 修正方案） |
| R3 | 同步方法中用 `await import()` | **高** | 变更 4 | 改为静态 import |
| R4 | Web 结果未走 AI 评估，fusedScore 上限硬编码 50 | **高** | 变更 4 | **决策点**：见下方 |
| R5 | Jaccard 标题去重未实现 | **中** | 变更 4 | 补充实现（复用 DiscoveryEngine 的 tokenize） |
| R6 | `recordHighQuality` 定义了但从未调用 | **中** | 变更 2 | 在 fusedScore >= 70 处添加调用 |

### R4 决策：Web 结果是否走完整 AI 评估

**方案 A（完整评估）**：Web 结果也调用 `fetchFullText` + `aiBatchEvaluate`，获得完整 tags/isBreakthrough/keyContribution。
- 优点：架构图一致，Web 结果的 tags 可被 enrichedQueriesFromWeb 使用
- 缺点：增加 API 调用成本（每个 Web 结果一次 AI 评估），fetchFullText 对非学术 URL 质量不稳定

**方案 B（轻量评估，推荐）**：保持当前设计（heuristicScore × 0.6），但修正架构图和设计决策文档。
- 理由：Web 搜索的目的不是产出"高质量论文"，而是**发现新方向**（为 Phase B 生成 enriched queries）
- enrichedQueriesFromWeb 实际依赖的是标题/snippet 的正则匹配，不依赖 tags
- Web 结果不需要和学术论文竞争排序，它们的价值在于"发现"

**选定方案 B**。修正架构图第 49-51 行和设计决策第 1 条。

### 确认正确的部分（Opus 审核通过）

1. `includeWebSearch=false` 时行为完全不变
2. `postCleanContent` / `isGarbageContent` 忠实移植 spider_article 原版
3. QualityMemory 高质量记录使用独立存储键 `search.qualityMemory.high`
4. URL 规范化、错误处理、字符截断设计合理
5. `enrichedQueriesFromWeb` 复用 `deduplicateQueriesJaccard`
6. Phase B 内部循环逻辑完全保留

---

## 变更 9：SearchPipeline.ts — FusionPaper 携带 fullText

### 文件：`D:/github_code/leadero/src/core/search/SearchPipeline.ts`

**变更类型**：MODIFY
**目的**：让全文数据能传递到 EvidenceStore 进行持久化

### 9a. FusionPaper 接口添加 fullText 字段

**位置**：第 62 行（`queryOrigin: string;` 之后）

```typescript
  queryOrigin: string;
  /** Full text content (post-cleaned), available when fetchFullText succeeded */  // spider_article integration
  fullText?: string;                                                                   // spider_article integration
}
```

### 9b. 构建 FusionPaper 时填充 fullText

**位置**：第 229 行（`fullTextAvailable: s.fullText !== null,` 之后）

```typescript
          fullTextAvailable: s.fullText !== null,
          fullText: s.fullText ?? undefined,   // spider_article integration: persist full text for EvidenceStore
```

### 影响分析

- FusionPaper 对象内存增加：每篇论文额外 ~2-8KB（postCleanContent 后的文本），30 篇论文约 60-240KB
- EvidenceStore 的 `archiveBatchFromPipeline` 参数类型中已有 `abstract?: string`，无需修改签名
- 其他消费 FusionPaper 的代码不受影响（fullText 是可选字段）

---

## 变更 10：EvidenceStore.ts — 新增全文归档和关键词索引

### 文件：`D:/github_code/leadero/src/core/research/EvidenceStore.ts`

**变更类型**：MODIFY
**目的**：
1. 高分论文的全文保存到 Zotero 集合（每篇一个 Note）
2. 所有关键词合并为一条集合条目

### 10a. archiveFullTexts() — 全文归档

**位置**：在 `archiveBatchFromPipeline()` 方法之后（第 277 行之后）插入

```typescript
  /**
   * Archive full text content for high-quality papers as individual Zotero notes.
   * Only papers with fusedScore >= threshold get archived.
   * Called from ResearchOrchestrator after pipeline completes.
   * spider_article integration
   */
  archiveFullTexts(
    papers: Array<{
      title: string;
      url?: string;
      doi?: string;
      fusedScore: number;
      fullText?: string;
      primaryDomain?: string;
    }>,
    scoreThreshold: number = 60,  // Lower than pipeline threshold to include more
  ): void {
    if (papers.length === 0) return;

    for (const p of papers) {
      if (!p.fullText || p.fusedScore < scoreThreshold) continue;

      // Use both doi and url for dedup to avoid duplicate notes for same paper
      const dedupKey = `fulltext:${p.doi || p.url}`;
      if (this.archived.has(dedupKey)) continue;

      try {  // spider_article integration: isolate each paper to prevent single failure from blocking others
        const text = p.fullText;  // fetchFullText caps at 50000, no further truncation needed

        const title = escapeHtml(p.title || "Untitled");
        const domain = escapeHtml(p.primaryDomain || "Unknown");
        const score = Math.round(p.fusedScore);
        const doiLink = p.doi ? `<a href="https://doi.org/${escapeHtml(p.doi)}">DOI</a>` : "";
        // URL protocol whitelist — only allow http/https links
        const safeUrl = (p.url && /^https?:\/\//i.test(p.url)) ? p.url : "";
        const urlLink = safeUrl ? `<a href="${escapeHtml(safeUrl)}">URL</a>` : "";

        const content = `<p><b>Domain:</b> ${domain} | <b>Score:</b> ${score} ${doiLink} ${urlLink}</p><hr/>`
          + `<div>${escapeHtml(text).replace(/\n/g, "<br/>")}</div>`;

        const html = this.buildNoteHtml(
          `[全文] ${p.title}`,
          p.doi || p.url || "unknown",
          "full-text",  // spider_article integration
          content,
          true,  // isHtmlFragment
        );

        const entry: EvidenceEntry = {
          noteId: 0,
          type: "deep-search",  // Reuse existing type for compatibility
          source: `fulltext:${p.doi || p.url}`,
          title: `[全文] ${(p.title || "").slice(0, 80)}`,
          excerpt: text.slice(0, 200).replace(/\n/g, " ").trim(),
          confidence: p.fusedScore >= 70 ? "high" : "medium",
        };

        this.trackSave(entry, this.saveNote(html));
        this.archived.add(dedupKey);
      } catch (e) {
        // Best-effort: log and continue with next paper
        console.warn(`[EvidenceStore] Failed to archive full text for: ${p.title}`, e);
      }
    }
  }
```

### 10b. archiveKeywordsIndex() — 关键词索引

**位置**：紧接 10a 之后插入

```typescript
  /**
   * Archive a consolidated keywords index note to the collection.
   * Merges all query sources into a single deduplicated entry.
   * spider_article integration
   */
  archiveKeywordsIndex(data: {
    originalQuery: string;
    expandedQueries?: string[];
    enrichedQueriesFromWeb?: string[];
    discoveredQueries?: string[];
    decomposedEventQueries?: string[];
    queriesByRound?: string[][];
  }): void {
    const dedupKey = `keywords-index:${data.originalQuery.slice(0, 60)}`;  // Include query to avoid cross-research conflicts
    if (this.archived.has(dedupKey)) return;

    const sections: string[] = [];
    sections.push(`<h2>原始查询</h2><p>${escapeHtml(data.originalQuery)}</p>`);

    if (data.expandedQueries?.length) {
      sections.push(`<h2>AI 展开词 (${data.expandedQueries.length})</h2><ul>`);
      for (const q of data.expandedQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    if (data.queriesByRound?.length) {
      sections.push(`<h2>各轮搜索词</h2>`);
      for (let i = 0; i < data.queriesByRound.length; i++) {
        sections.push(`<p><b>Round ${i + 1}:</b> ${data.queriesByRound[i].map(q => escapeHtml(q)).join(", ")}</p>`);
      }
    }

    if (data.enrichedQueriesFromWeb?.length) {
      sections.push(`<h2>Web 搜索发现的新方向 (${data.enrichedQueriesFromWeb.length})</h2><ul>`);
      for (const q of data.enrichedQueriesFromWeb) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    if (data.discoveredQueries?.length) {
      sections.push(`<h2>AI 发现的新搜索方向 (${data.discoveredQueries.length})</h2><ul>`);
      for (const q of data.discoveredQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    if (data.decomposedEventQueries?.length) {
      sections.push(`<h2>综述分解的子事件查询 (${data.decomposedEventQueries.length})</h2><ul>`);
      for (const q of data.decomposedEventQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ul>");
    }

    // Deduplicated merged list
    const allQueries = [
      ...(data.expandedQueries || []),
      ...(data.enrichedQueriesFromWeb || []),
      ...(data.discoveredQueries || []),
      ...(data.decomposedEventQueries || []),
      ...(data.queriesByRound?.flat() || []),
    ].filter(Boolean);

    const uniqueQueries = [...new Set(allQueries.map(q => q.toLowerCase().trim()))];
    if (uniqueQueries.length > 0) {
      sections.push(`<h2>去重合并列表 (${uniqueQueries.length} 条)</h2><ol>`);
      for (const q of uniqueQueries) sections.push(`<li>${escapeHtml(q)}</li>`);
      sections.push("</ol>");
    }

    const html = this.buildNoteHtml(
      `[关键词索引] ${data.originalQuery.slice(0, 60)}`,
      "keywords-index",
      "deep-search",
      sections.join("\n"),
      true,
    );

    const entry: EvidenceEntry = {
      noteId: 0,
      type: "deep-search",
      source: "keywords-index",
      title: `[关键词索引] ${data.originalQuery.slice(0, 60)}`,
      excerpt: uniqueQueries.slice(0, 10).join("; ").slice(0, 200),
      confidence: "medium",
    };

    this.trackSave(entry, this.saveNote(html));
    this.archived.add(dedupKey);
  }
```

---

## 变更 11：ResearchOrchestrator.ts — 调用全文归档和关键词索引

### 文件：`D:/github_code/leadero/src/core/research/ResearchOrchestrator.ts`

**变更类型**：MODIFY
**位置**：第 737 行（`evidenceStore.archiveBatchFromPipeline(papers, config.question);` 之后）

```typescript
      // Archive to EvidenceStore (domain-grouped notes)
      evidenceStore.archiveBatchFromPipeline(papers, config.question);

      // Archive full text for high-quality papers  // spider_article integration
      evidenceStore.archiveFullTexts(papers);         // spider_article integration

      // Archive consolidated keywords index         // spider_article integration
      evidenceStore.archiveKeywordsIndex({             // spider_article integration
        originalQuery: config.question,
        expandedQueries: metadata.queriesByRound?.[0],
        enrichedQueriesFromWeb: metadata.enrichedQueriesFromWeb,  // Need to add to PipelineResult
        discoveredQueries: metadata.discoveredQueries,
        decomposedEventQueries: metadata.decomposedEvents?.flatMap(e => e.queries || []),
        queriesByRound: metadata.queriesByRound,
      });                                              // spider_article integration
```

### 11b. PipelineResult.metadata 添加 enrichedQueriesFromWeb

**文件**：`D:/github_code/leadero/src/core/search/SearchPipeline.ts`

**步骤 1**：在 `run()` 方法开头（第 131 行 `let totalSearched = 0;` 附近）添加变量声明：
```typescript
    let enrichedQueriesFromWeb: string[] = [];  // spider_article integration: track for metadata
```

**步骤 2**：Phase A→B 桥接处（已有 `const enrichedQueries = this.enrichedQueriesFromWeb(webPapers, query);`），改为赋值到方法级变量：
```typescript
      // Phase A → B bridge
      enrichedQueriesFromWeb = this.enrichedQueriesFromWeb(webPapers, query);
```

**步骤 3**：PipelineResult 的 metadata 返回值中添加字段：
```typescript
        enrichedQueriesFromWeb,  // spider_article integration
```

---

## 更新后的实施顺序

| 步骤 | 变更 | 文件 | 依赖 |
|------|------|------|------|
| 1 | 变更 8c | paper-scorer.ts — 导出 DOMAIN_AUTHORITY | 无 |
| 2 | 变更 8a, 8b | paper-scorer.ts — 扩展关键词和权威站点 | 无 |
| 3 | 变更 5 | paper-scorer.ts — 添加内容清理 | 无 |
| 4 | 变更 6 | QualityMemory.ts — 添加高质量记录 | 无 |
| 5 | 变更 1 + 9a | SearchPipeline.ts — import、接口（含 fullText）、webSearchRound() | 步骤 1 |
| 6 | 变更 3 + 11b | SearchPipeline.ts — enrichedQueriesFromWeb + metadata enriched | 步骤 5 |
| 7 | 变更 4 + R5 修复 | SearchPipeline.ts — mergeAndDeduplicate + Jaccard 去重 | 步骤 5 |
| 8 | 变更 2 + R1/R6 修复 | SearchPipeline.ts — 重构 run()（含 recordHighQuality 调用） | 步骤 5, 6, 7 |
| 9 | 变更 9b + 10a/10b | EvidenceStore.ts — 全文归档 + 关键词索引 | 无 |
| 10 | 变更 11 | ResearchOrchestrator.ts — 调用全文归档和关键词索引 | 步骤 8, 9 |
| 11 | 变更 7 | ResearchOrchestrator.ts — 增强 buildLandscapeSummary | 无 |

步骤 1–4、9、11 相互独立，可以并行。步骤 5–8 顺序执行。步骤 10 依赖 8 和 9。

---

## 更新后的向后兼容性验证清单

- [ ] `includeWebSearch = false` 时，`run()` 行为与原始代码一致（Phase A 跳过，Phase B 从 round 1 开始）
- [ ] `webSearchRound()` 在 provider 不可用时返回空数组（不抛异常）
- [ ] `fetchFullText()` 中 `postCleanContent` 对正常学术内容无影响（仅清理 CSS/JS 噪声）
- [ ] `DOMAIN_AUTHORITY` 和 `DOMAIN_KEYWORDS` 的扩展不降低现有论文的评分
- [ ] `buildLandscapeSummary` 的字符上限仍为 3000，不增加 token 开销
- [ ] `QualityMemory.recordHighQuality()` 使用独立存储键，不影响现有 `recordLowQuality()` 数据
- [ ] `archiveFullTexts()` 仅对 fusedScore >= 60 的论文生成笔记，不产生过多 Zotero 笔记
- [ ] `archiveKeywordsIndex()` 使用 `keywords-index` 去重键，多次调用不会产生重复笔记
- [ ] FusionPaper.fullText 是可选字段，其他消费 FusionPaper 的代码不受影响
- [ ] 全文笔记不二次截断（fetchFullText 上限 50000 字符），Zotero 笔记大小可控

---

## 测试建议

1. **单元测试**：`postCleanContent()` 和 `isGarbageContent()` 使用 spider_article 中的测试用例（CSS 泄漏、模板变量等）
2. **集成测试**：使用 `includeWebSearch = true` 运行完整 pipeline，验证 Phase A 和 Phase B 的衔接
3. **回归测试**：使用 `includeWebSearch = false` 运行完整 pipeline，验证输出与修改前一致
4. **边界测试**：Web search provider 不可用、网络超时、空结果等场景
