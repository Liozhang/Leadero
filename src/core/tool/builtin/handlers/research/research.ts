/** research tool handlers. */

import EmbeddingsManager from "../../../../ai/EmbeddingsManager";
import EmbeddingStore from "../../../../search/EmbeddingStore";
import academicSearchHandlers from "../academic-search";
import itemsHandlers from "../items";
import { cosineSimilarity } from "../../../../../utils/cosineSimilarity";
import { LEADERO_HTTP_HEADERS } from "../../../../../utils/httpHeaders";
import { showProgressNotification } from "../../../../tracking/NotificationHelper";
import { SQLITE_MAX_VARIABLES, DEFAULT_AI_WEIGHT } from "../../../../../utils/constants";

const handlers = {
  async searchAcademicLiterature(args: {
    query: string;
    year?: string;
    maxResults?: number;
    sources?: string[];
    author?: string;
    journal?: string;
    sort?: string;
  }): Promise<any> {
    const maxResults = Math.min(args.maxResults ?? 20, 50);
    const perApi = Math.min(Math.ceil(maxResults / 3), 10);

    const allSources = ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions", "pubmed", "github"];
    const sources = args.sources?.length
      ? args.sources.filter((s) => allSources.includes(s))
      : allSources;

    const filters = { author: args.author, journal: args.journal, sort: args.sort };

    const promises = sources.map((source) =>
      academicSearchHandlers.callSearchAPI(source, args.query, args.year, perApi, filters).catch(() => ({ articles: [] as unknown[] }))
    );
    const results = await Promise.allSettled(promises);

    const allArticles: any[] = [];
    const failedSources: string[] = [];
    for (let i = 0; i < results.length; i++) {
      const result = results[i];
      if (result.status === "fulfilled" && result.value?.articles) {
        allArticles.push(...result.value.articles);
      } else if (result.status === "rejected") {
        failedSources.push(sources[i]);
      }
    }

    const deduped = academicSearchHandlers.deduplicateArticles(allArticles);
    const articles = deduped.slice(0, maxResults);

    return {
      total: deduped.length,
      returned: articles.length,
      sourcesSearched: sources.length,
      articles,
      failedSources: failedSources.length > 0 ? failedSources : undefined,
      note: `Searched ${sources.length} databases, ${allArticles.length} total results, ${deduped.length} after deduplication`,
    };
  },

  // === Research & Discovery ===

  async getCitationChain(args: {
    doi?: string;
    paperTitle?: string;
    direction?: "references" | "citations" | "both";
    maxResults?: number;
  }): Promise<any> {
    const direction = args.direction || "both";
    const maxResults = Math.min(args.maxResults ?? 20, 50);

    let paperId: string;
    if (args.doi) {
      paperId = `DOI:${args.doi.trim().replace(/^https?:\/\/doi\.org\//, "")}`;
    } else if (args.paperTitle) {
      // Search for paper first to get its ID
      try {
        const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(args.paperTitle)}&limit=1&fields=paperId,externalIds`;
      // request() rejects on non-2xx — read status from the exception
      let resp: any;
      try {
        resp = await Zotero.HTTP.request("GET", searchUrl, {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          // Fail fast on Semantic Scholar 429/5xx (default backoff is up to 1h)
          errorDelayMax: 0,
        } as any);
      } catch (e: any) {
        const status = (e as any)?.status ?? 0;
        return { error: `Search failed: ${status || e.message}` };
      }
      if (resp.status >= 400) {
        return { error: `Search failed: ${resp.status}` };
      }
        const data = JSON.parse(resp.responseText ?? "");
        if (!data.data || data.data.length === 0) {
          return { error: "Paper not found on Semantic Scholar" };
        }
        paperId = data.data[0].paperId;
       
      } catch (e: any) {
        return { error: `Paper lookup failed: ${e.message}` };
      }
    } else {
      return { error: "Provide either 'doi' or 'paperTitle'" };
    }

    const result: any = { paperId, direction };

    try {
      if (direction === "references" || direction === "both") {
        const refUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references?limit=${maxResults}&fields=paperId,title,authors,year,externalIds,citationCount`;
        const refResp = await Zotero.HTTP.request("GET", refUrl, {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          // Fail fast on Semantic Scholar 429/5xx (default backoff is up to 1h)
          errorDelayMax: 0,
        } as any);
        if (refResp.status < 400) {
          const refData = JSON.parse(refResp.responseText ?? "");
          result.references = (refData.data || []).map((r: any) => ({
            title: r.citedPaper?.title || "",
            authors: (r.citedPaper?.authors || []).map((a: any) => a.name).join(", "),
            year: r.citedPaper?.year,
            doi: r.citedPaper?.externalIds?.DOI || "",
            citationCount: r.citedPaper?.citationCount ?? 0,
          }));
          result.referenceCount = refData.data?.length ?? 0;
        }
      }

      if (direction === "citations" || direction === "both") {
        const citeUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/citations?limit=${maxResults}&fields=paperId,title,authors,year,externalIds,citationCount`;
        const citeResp = await Zotero.HTTP.request("GET", citeUrl, {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
          // Fail fast on Semantic Scholar 429/5xx (default backoff is up to 1h)
          errorDelayMax: 0,
        } as any);
        if (citeResp.status < 400) {
          const citeData = JSON.parse(citeResp.responseText ?? "");
          result.citations = (citeData.data || []).map((r: any) => ({
            title: r.citingPaper?.title || "",
            authors: (r.citingPaper?.authors || []).map((a: any) => a.name).join(", "),
            year: r.citingPaper?.year,
            doi: r.citingPaper?.externalIds?.DOI || "",
            citationCount: r.citingPaper?.citationCount ?? 0,
          }));
          result.citationCount = citeData.data?.length ?? 0;
        }
      }

      // Check which papers already exist in the Zotero library
      const allDois = [
        ...(result.references || []).map((r: any) => r.doi),
        ...(result.citations || []).map((r: any) => r.doi),
      ].filter(Boolean);

      if (allDois.length > 0) {
        const inLibrary: string[] = [];
        const uniqueDois = [...new Set(allDois)];
        const BATCH_SIZE = SQLITE_MAX_VARIABLES;
        for (let i = 0; i < uniqueDois.length; i += BATCH_SIZE) {
          const batch = uniqueDois.slice(i, i + BATCH_SIZE);
          const placeholders = batch.map(() => "?").join(",");
          const rows: Array<{ DOI: string }> = await Zotero.DB.queryAsync(
            `SELECT DISTINCT DOI FROM items I JOIN itemData ID ON I.itemID = ID.itemID JOIN itemDataValues IDV ON ID.valueID = IDV.valueID WHERE ID.fieldID = (SELECT fieldID FROM fields WHERE fieldName = 'DOI') AND IDV.value IN (${placeholders})`,
            batch
          ) as Array<{ DOI: string }>;
          for (const row of rows) {
            if (row.DOI) inLibrary.push(row.DOI);
          }
        }
        result.alreadyInLibrary = inLibrary;
      }

      return result;
     
    } catch (e: any) {
      return { error: `Citation chain failed: ${e.message}` };
    }
  },

  /**
   * Get citation network from OpenCitations COCI (open directional data).
   *
   * Unlike getCitationChain (Semantic Scholar, returns counts + limited
   * context), this returns the actual citing/referenced DOI list with
   * years — the directional graph needed for "who引用了我" and upstream/
   * downstream chain tracing (E3-a/c).
   */
  async getCitationNetwork(args: {
    doi: string;
    direction?: "citing" | "referenced";
    maxResults?: number;
  }): Promise<any> {
    const doi = args.doi?.trim().replace(/^https?:\/\/doi\.org\//, "");
    if (!doi) {
      return { error: "A DOI is required" };
    }
    const direction = args.direction || "citing";
    const maxResults = Math.min(args.maxResults ?? 30, 100);

    try {
      const { fetchCiting, fetchReferenced } = await import(
        "../../../../citation/OpenCitationsClient"
      );
      const result =
        direction === "citing"
          ? await fetchCiting(doi)
          : await fetchReferenced(doi);

      if (!result) {
        return {
          success: true,
          doi,
          direction,
          edges: [],
          total: 0,
          note: "OpenCitations returned no data (DOI may be unindexed, or service unavailable).",
        };
      }

      const edges = result.edges.slice(0, maxResults).map((e: any) => ({
        doi: direction === "citing" ? e.citing : e.cited,
        year: e.creation,
      }));

      return {
        success: true,
        doi,
        direction,
        edges,
        total: result.edges.length,
        returned: edges.length,
        source: "opencitations",
      };
    } catch (e: any) {
      return { error: `OpenCitations lookup failed: ${e.message}` };
    }
  },

  async sortItemsByRelevance(args: { question: string; collectionId?: number; itemIds?: number[]; topK?: number }): Promise<any> {
    const topK = args.topK ?? 20;
    let itemIds = args.itemIds || [];

    // If collection specified, get items from it
    if (args.collectionId && itemIds.length === 0) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = collection.getChildItems()
        .map((item: any) => item.id || item)
        .filter((id: any) => {
          const item = Zotero.Items.get(id);
          return item && !item.isNote() && !item.isAttachment();
        });
    }

    if (itemIds.length === 0) {
      return { error: "No items to sort" };
    }

    let queryEmbedding: number[];
    let useEmbedding = true;
    try {
      queryEmbedding = await EmbeddingsManager.embedQuery(args.question);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);
      try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);  /* ignore */ }
      useEmbedding = false;
    }

    if (useEmbedding) {
      const model = EmbeddingsManager.getModelInfo().name;
      let stored: Awaited<ReturnType<typeof EmbeddingStore.getEmbeddingsForItems>> = [];
      try {
        stored = await EmbeddingStore.getEmbeddingsForItems(itemIds, model);
       
      } catch (e: any) {
        Zotero.debug(`[Leadero] research getEmbeddingsForItems failed, falling back to keyword: ${e}`);
        try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {           Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);  /* ignore */ }
      }

      if (stored.length > 0) {
        const scored = stored.map((entry) => ({
          itemId: entry.itemId,
          similarity: cosineSimilarity(queryEmbedding!, entry.embedding),
        }));
        scored.sort((a, b) => b.similarity - a.similarity);

        const ranked = scored.slice(0, topK).map((s, i) => {
          const item = Zotero.Items.get(s.itemId);
          return {
            rank: i + 1,
            itemId: s.itemId,
            title: item?.getField("title") || "",
            firstCreator: item?.getField("firstCreator") || "",
            date: item?.getField("date") || "",
            relevance: Math.round(s.similarity * 100),
          };
        });

        return { total: itemIds.length, ranked, method: "embedding" };
      }
    }

    // Fallback: use title+abstract for keyword matching
    const items = itemIds.map((id: number) => Zotero.Items.get(id)).filter(Boolean);
    const keywords = args.question.toLowerCase().split(/\s+/).filter((w: string) => w.length > 2);

    const scored = items.map((item: any) => {
      const text = `${item.getField("title") || ""} ${item.getField("abstractNote") || ""}`.toLowerCase();
      const score = keywords.reduce((acc: number, kw: string) => acc + (text.includes(kw) ? 1 : 0), 0);
      return { item, score };
    });

    scored.sort((a, b) => b.score - a.score);

    const ranked = scored.slice(0, topK).filter((s) => s.score > 0).map((s, i) => ({
      rank: i + 1,
      itemId: s.item.id,
      title: s.item.getField("title") || "",
      firstCreator: s.item.getField("firstCreator") || "",
      date: s.item.getField("date") || "",
      relevance: Math.round((s.score / keywords.length) * 100),
    }));

    return { total: itemIds.length, ranked, method: "keyword" };
  },

  async searchAnnotations(args: { query: string; collectionId?: number; itemIds?: number[]; topK?: number }): Promise<any> {
    const topK = args.topK || 15;
    let itemIds = args.itemIds || [];

    if (args.collectionId && itemIds.length === 0) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = collection.getChildItems().map((item: any) => item.id || item);
    }

    if (itemIds.length === 0) {
      // Search all library items with PDFs
      const s = new Zotero.Search();
      // User library only — unscoped searches span all group libraries
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
      s.addCondition("itemType", "is", "journalArticle");
      const ids = await s.search();
      itemIds = ids.slice(0, 100);
    }

    const allAnnotations: Array<{ id: number; text: string; itemId: number; pageLabel?: string; comment?: string }> = [];
    for (const itemId of itemIds) {
      try {
        const annResult = await itemsHandlers.getAnnotations({ itemId });
        for (const ann of annResult.annotations) {
          if (ann.text && ann.text.trim()) {
            allAnnotations.push({
              id: ann.id, text: ann.text, itemId,
              pageLabel: ann.pageLabel, comment: ann.comment,
            });
          }
        }
      } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);  /* skip */ }
    }

    if (allAnnotations.length === 0) {
      return { total: 0, annotations: [], note: "No annotations found" };
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await EmbeddingsManager.embedQuery(args.query);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);  /* ignore */ }
      const keywords = args.query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const matched = allAnnotations
        .map((ann) => {
          const text = `${ann.text} ${ann.comment || ""}`.toLowerCase();
          const score = keywords.reduce((acc, kw) => acc + (text.includes(kw) ? 1 : 0), 0);
          return { ...ann, score };
        })
        .filter((a) => a.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      return { total: allAnnotations.length, method: "keyword", annotations: matched };
    }

    // Semantic search with embeddings (batch, capped and chunked)
    const EMBED_BATCH_SIZE = 50;
    const MAX_ANNOTATIONS_TO_EMBED = 500;
    const annotationsToEmbed = allAnnotations.slice(0, MAX_ANNOTATIONS_TO_EMBED);
    const annTexts = annotationsToEmbed.map((ann) => ann.text.slice(0, 500));

    let annEmbeddings: number[][];
    try {
      const batched: number[][] = [];
      for (let i = 0; i < annTexts.length; i += EMBED_BATCH_SIZE) {
        const chunk = annTexts.slice(i, i + EMBED_BATCH_SIZE);
        const chunkEmbeddings = await EmbeddingsManager.embedBatch(chunk);
        batched.push(...chunkEmbeddings);
      }
      annEmbeddings = batched;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);
      // Batch embedding failed entirely — fall back to keyword search
      try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\research\research: " + e);  /* ignore */ }
      const keywords = args.query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const matched = allAnnotations
        .map((ann) => {
          const text = `${ann.text} ${ann.comment || ""}`.toLowerCase();
          const score = keywords.reduce((acc, kw) => acc + (text.includes(kw) ? 1 : 0), 0);
          return { ...ann, score };
        })
        .filter((a) => a.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      return { total: allAnnotations.length, method: "keyword (embedding batch failed)", annotations: matched };
    }

    const results: Array<{ ann: typeof allAnnotations[0]; similarity: number }> = [];
    for (let i = 0; i < annotationsToEmbed.length; i++) {
      const emb = annEmbeddings[i];
      if (emb && emb.length > 0) {
        const similarity = cosineSimilarity(emb, queryEmbedding);
        results.push({ ann: annotationsToEmbed[i], similarity });
      }
    }

    results.sort((a, b) => b.similarity - a.similarity);
    const topResults = results.slice(0, topK).filter((r) => r.similarity >= 0.4);

    const annotations = topResults.map((r) => {
      const item = Zotero.Items.get(r.ann.itemId);
      return {
        text: r.ann.text,
        comment: r.ann.comment || "",
        pageLabel: r.ann.pageLabel || "",
        similarity: Math.round(r.similarity * 100),
        paperTitle: item?.getField("title") || "",
        paperAuthor: item?.getField("firstCreator") || "",
        itemId: r.ann.itemId,
      };
    });

    return { total: allAnnotations.length, method: "semantic", annotations };
  },

  async draftReview(args: { collectionId?: number; topic?: string; structure?: string; maxPapers?: number }): Promise<any> {
    if (!args.collectionId) {
      return { error: "collectionId is required. Use manage-collections (action=list) first to obtain the collection ID." };
    }

    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length === 0) {
      return { error: "Collection is empty" };
    }

    const maxPapers = args.maxPapers || 50;
    const papers = childIds.slice(0, maxPapers).map((id: number) => {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) return null;
      return {
        id: item.id,
        title: item.getField("title") || "",
        authors: item.getField("firstCreator") || "",
        year: item.getField("date") || "",
        abstract: item.getField("abstractNote") || "",
        publicationTitle: item.getField("publicationTitle") || "",
        doi: item.getField("DOI") || "",
        tags: item.getTags().map((t: any) => t.tag),
      };
    }).filter((p): p is NonNullable<typeof p> => p !== null);

    // Extract common themes from tags
    const tagCounts: Record<string, number> = {};
    for (const paper of papers) {
      for (const tag of paper.tags) {
        tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
      }
    }
    const commonTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([tag, count]) => ({ tag, count }));

    const yearCounts: Record<string, number> = {};
    for (const paper of papers) {
      const year = (paper.year || "").slice(0, 4);
      if (year && /^\d{4}$/.test(year)) {
        yearCounts[year] = (yearCounts[year] ?? 0) + 1;
      }
    }
    const timeline = Object.entries(yearCounts)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([year, count]) => ({ year, count }));

    return {
      collectionName: collection.name,
      topic: args.topic || collection.name,
      totalPapers: papers.length,
      papers,
      commonTags,
      timeline,
      structure: args.structure || "chronological",
      instruction: "Based on the provided papers, draft a literature review. Organize by theme or chronology. Include proper citations (Author, Year). Cover: introduction, methodology trends, key findings, gaps, and conclusion.",
    };
  },


  async findResearchGaps(args: { collectionId?: number; researchArea?: string; maxPapers?: number }): Promise<any> {
    if (!args.collectionId) {
      return { error: "collectionId is required. Use manage-collections (action=list) first to obtain the collection ID." };
    }

    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length < 3) {
      return { error: "Need at least 3 papers to analyze gaps" };
    }

    const maxPapers = args.maxPapers || 50;
    const papers = childIds.slice(0, maxPapers).map((id: number) => {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) return null;
      return {
        id: item.id,
        title: item.getField("title") || "",
        abstract: item.getField("abstractNote") || "",
        tags: item.getTags().map((t: any) => t.tag),
        year: (item.getField("date") || "").slice(0, 4),
      };
    }).filter((p): p is NonNullable<typeof p> => p !== null);

    // Analyze tag/method coverage
    const tagCounts: Record<string, number> = {};
    const tagPapers: Record<string, string[]> = {};
    for (const paper of papers) {
      for (const tag of paper.tags) {
        tagCounts[tag] = (tagCounts[tag] ?? 0) + 1;
        if (!tagPapers[tag]) tagPapers[tag] = [];
        tagPapers[tag].push(paper.title);
      }
    }

    // Find rare tags (potential gaps) vs dominant tags (well-covered areas)
    const wellCovered = Object.entries(tagCounts)
      .filter(([, count]) => count >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count, papers: tagPapers[tag] }));

    const underExplored = Object.entries(tagCounts)
      .filter(([, count]) => count === 1)
      .slice(0, 10)
      .map(([tag]) => ({ tag, paper: tagPapers[tag][0] }));

    const years = papers.map((p) => p.year).filter((y) => /^\d{4}$/.test(y)).sort();
    const yearRange = years.length >= 2 ? `${years[0]}-${years[years.length - 1]}` : "N/A";

    return {
      collectionName: collection.name,
      researchArea: args.researchArea || collection.name,
      totalPapers: papers.length,
      yearRange,
      wellCoveredAreas: wellCovered,
      underExploredTags: underExplored,
      papers: papers.map((p) => ({ title: p.title, year: p.year, tags: p.tags })),
      instruction: "Analyze the provided papers to identify research gaps. Consider: (1) What topics are well-studied vs barely touched? (2) What methods dominate and what alternatives are missing? (3) What contradictions exist between findings? (4) What populations, contexts, or variables are overlooked? Provide specific, actionable research gap suggestions with evidence.",
    };
  },

  // ==================== Discovery Engine ====================

  async discoverRelatedPapers(args: {
    itemId: number;
    maxResults?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId };
    }

    // Collect existing dc:relation items from local library (no API call needed)
    const existingRelations: any[] = [];
    const relatedKeys = item.relatedItems || [];
    for (const key of relatedKeys.slice(0, 20)) {
      const relItem = Zotero.Items.getByLibraryAndKey(item.libraryID, key);
      if (relItem && !relItem.isNote() && !relItem.isAttachment()) {
        existingRelations.push({
          id: relItem.id,
          title: relItem.getField("title") || "",
          firstCreator: relItem.getField("firstCreator") || "",
          date: relItem.getField("date") || "",
          source: "local-relation",
        });
      }
    }

    const { DiscoveryEngine } = await import("../../../../search/DiscoveryEngine");
    const engine = new DiscoveryEngine();

    if (!engine.isAvailable()) {
      // Return local relations even without AI provider
      return {
        success: true,
        itemId: args.itemId,
        sourceItem: item.getField("title"),
        existingRelations,
        papers: [],
        totalFound: 0,
        note: existingRelations.length > 0
          ? `Found ${existingRelations.length} locally related items (no AI provider available for discovery)`
          : "No AI provider configured. Set up a chat model in Preferences → AI.",
      };
    }

    const result = await engine.discoverRelated(item, args.maxResults || 15);

    // Store concepts to memory asynchronously (non-blocking)
    engine.storeDiscovery(args.itemId, result.concepts, result.queries).catch(() => {});

    // Tag discovered papers that are already in the library
    const discoveredPapers = result.papers.map((p: any) => {
      const alreadyRelated = existingRelations.some(r => r.title === p.title);
      return { ...p, alreadyInLibrary: alreadyRelated };
    });

    return {
      success: true,
      itemId: args.itemId,
      sourceItem: item.getField("title"),
      existingRelations,
      concepts: result.concepts,
      queriesUsed: result.queries,
      papers: discoveredPapers,
      totalFound: discoveredPapers.length,
      note: `Found ${existingRelations.length} local relations + AI discovered ${result.concepts.length} concepts, ${discoveredPapers.length} papers`,
    };
  },

  async generateResearchSuggestions(args: {
    maxSuggestions?: number;
  }): Promise<any> {
    const { DiscoveryEngine } = await import("../../../../search/DiscoveryEngine");
    const engine = new DiscoveryEngine();

    if (!engine.isAvailable()) {
      return { error: "No AI provider configured." };
    }

    const suggestions = await engine.generateLibrarySuggestions();

    return {
      success: true,
      suggestions: suggestions.slice(0, args.maxSuggestions || 5),
      note: `AI analyzed your library's research directions and identified ${suggestions.length} knowledge gaps`,
    };
  },

  async deepSearch(args: {
    query: string;
    maxRounds?: number;
    maxResults?: number;
    sources?: string[];
    scoreThreshold?: number;
    /** Engine abort signal forwarded from toolExecutor. When present,
     *  SearchPipeline.checkAbort() can short-circuit on user cancel. */
    signal?: AbortSignal;
  }): Promise<any> {
    const { runSearchPipeline } = await import("../../../../search/SearchPipeline");

    const result = await runSearchPipeline({
      query: args.query,
      maxRounds: args.maxRounds ?? 3,
      maxResultsPerRound: 20,
      maxTotalResults: args.maxResults ?? 30,
      sources: args.sources,
      scoreThreshold: args.scoreThreshold ?? 50,
      aiWeight: DEFAULT_AI_WEIGHT,
      abortSignal: args.signal,
    });

    // Return compact summaries to avoid context bloat
    const compactPapers = result.papers.map((p: any) => ({
      title: p.title,
      authors: (p.authors || "").slice(0, 100),
      year: p.year,
      doi: p.doi,
      fusedScore: p.fusedScore,
      primaryDomain: p.primaryDomain,
      tags: p.tags,
      relevanceReason: p.relevanceReason,
      keyContribution: p.keyContribution,
      url: p.url,
      isRoundup: p.isRoundup,
      isBreakthrough: p.isBreakthrough,
    }));

    return {
      success: true,
      totalPapers: result.papers.length,
      rounds: result.metadata.rounds,
      totalSearched: result.metadata.totalSearched,
      totalEvaluated: result.metadata.totalEvaluated,
      fullTextFetched: result.metadata.totalFullTextFetched,
      scoreDistribution: result.metadata.scoreDistribution,
      discoveredQueries: result.metadata.discoveredQueries,
      decomposedEvents: result.metadata.decomposedEvents,
      papers: compactPapers,
      note: `Deep search completed in ${result.metadata.rounds} rounds: ${result.metadata.totalSearched} found → ${result.metadata.totalEvaluated} evaluated → ${result.papers.length} passed threshold (${result.metadata.scoreDistribution.high} high / ${result.metadata.scoreDistribution.medium} medium / ${result.metadata.scoreDistribution.low} low quality)`
        + (result.metadata.aiFallbackCount > 0 ? `. Note: ${result.metadata.aiFallbackCount} papers used heuristic-only scoring (AI evaluation failed), capped at 50.` : ''),
    };
  },
};

export default handlers;
