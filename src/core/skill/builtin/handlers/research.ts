/** research skill handlers. */

import EmbeddingsManager from "../../../ai/EmbeddingsManager";
import EmbeddingStore from "../../../search/EmbeddingStore";
import academicSearchHandlers from "./academic-search";
import itemsHandlers from "./items";
import { cosineSimilarity } from "../../../../utils/cosineSimilarity";
import { LEADERO_HTTP_HEADERS } from "../../../../utils/httpHeaders";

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
    const maxResults = Math.min(args.maxResults || 20, 50);
    const perApi = Math.min(Math.ceil(maxResults / 3), 10);

    const allSources = ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions", "pubmed"];
    const sources = args.sources?.length
      ? args.sources.filter((s) => allSources.includes(s))
      : allSources;

    const filters = { author: args.author, journal: args.journal, sort: args.sort };

    const promises = sources.map((source) =>
      academicSearchHandlers.callSearchAPI(source, args.query, args.year, perApi, filters).catch(() => ({ articles: [] as any[] }))
    );
    const results = await Promise.allSettled(promises);

    const allArticles: any[] = [];
    for (const result of results) {
      if (result.status === "fulfilled" && result.value?.articles) {
        allArticles.push(...result.value.articles);
      }
    }

    const deduped = academicSearchHandlers.deduplicateArticles(allArticles);
    const articles = deduped.slice(0, maxResults);

    return {
      total: deduped.length,
      returned: articles.length,
      sourcesSearched: sources.length,
      articles,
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
    const maxResults = Math.min(args.maxResults || 20, 50);

    let paperId = "";
    if (args.doi) {
      paperId = `DOI:${args.doi.trim().replace(/^https?:\/\/doi\.org\//, "")}`;
    } else if (args.paperTitle) {
      // Search for paper first to get its ID
      try {
        const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(args.paperTitle)}&limit=1&fields=paperId,externalIds`;
        const resp = await Zotero.HTTP.request("GET", searchUrl, {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
        } as any);
        if (resp.status >= 400) {
          return { error: `Search failed: ${resp.status}` };
        }
        const data = JSON.parse(resp.responseText);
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
        } as any);
        if (refResp.status < 400) {
          const refData = JSON.parse(refResp.responseText);
          result.references = (refData.data || []).map((r: any) => ({
            title: r.citedPaper?.title || "",
            authors: (r.citedPaper?.authors || []).map((a: any) => a.name).join(", "),
            year: r.citedPaper?.year,
            doi: r.citedPaper?.externalIds?.DOI || "",
            citationCount: r.citedPaper?.citationCount || 0,
          }));
          result.referenceCount = refData.data?.length || 0;
        }
      }

      if (direction === "citations" || direction === "both") {
        const citeUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/citations?limit=${maxResults}&fields=paperId,title,authors,year,externalIds,citationCount`;
        const citeResp = await Zotero.HTTP.request("GET", citeUrl, {
          headers: {
            Accept: "application/json",
            ...LEADERO_HTTP_HEADERS,
          },
        } as any);
        if (citeResp.status < 400) {
          const citeData = JSON.parse(citeResp.responseText);
          result.citations = (citeData.data || []).map((r: any) => ({
            title: r.citingPaper?.title || "",
            authors: (r.citingPaper?.authors || []).map((a: any) => a.name).join(", "),
            year: r.citingPaper?.year,
            doi: r.citingPaper?.externalIds?.DOI || "",
            citationCount: r.citingPaper?.citationCount || 0,
          }));
          result.citationCount = citeData.data?.length || 0;
        }
      }

      // Check which papers already exist in the Zotero library
      const allDois = [
        ...(result.references || []).map((r: any) => r.doi),
        ...(result.citations || []).map((r: any) => r.doi),
      ].filter(Boolean);

      if (allDois.length > 0) {
        const inLibrary: string[] = [];
        for (const doi of allDois) {
          const s = new Zotero.Search();
          s.addCondition("DOI", "is", doi);
          const ids = await s.search();
          if (ids.length > 0) inLibrary.push(doi);
        }
        result.alreadyInLibrary = inLibrary;
      }

      return result;
    } catch (e: any) {
      return { error: `Citation chain failed: ${e.message}` };
    }
  },

  async sortItemsByRelevance(args: { question: string; collectionId?: number; itemIds?: number[]; topK?: number }): Promise<any> {
    const topK = args.topK || 20;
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
      queryEmbedding = await EmbeddingsManager.embedText(args.question);
    } catch {
      useEmbedding = false;
    }

    if (useEmbedding) {
      const model = "text-embedding-3-small";
      const stored = await EmbeddingStore.getEmbeddingsForItems(itemIds, model);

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
      } catch { /* skip */ }
    }

    if (allAnnotations.length === 0) {
      return { total: 0, annotations: [], note: "No annotations found" };
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await EmbeddingsManager.embedText(args.query);
    } catch (e: any) {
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

    // Semantic search with embeddings (batch)
    const annTexts = allAnnotations.map((ann) => ann.text.slice(0, 500));
    let annEmbeddings: number[][];
    try {
      annEmbeddings = await EmbeddingsManager.embedBatch(annTexts);
    } catch {
      // Batch embedding failed entirely — fall back to keyword search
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
    for (let i = 0; i < allAnnotations.length; i++) {
      const emb = annEmbeddings[i];
      if (emb && emb.length > 0) {
        const similarity = cosineSimilarity(emb, queryEmbedding);
        results.push({ ann: allAnnotations[i], similarity });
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

  async draftReview(args: { collectionId: number; topic?: string; structure?: string; maxPapers?: number }): Promise<any> {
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
    }).filter(Boolean);

    // Extract common themes from tags
    const tagCounts: Record<string, number> = {};
    for (const paper of papers) {
      for (const tag of paper.tags) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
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
        yearCounts[year] = (yearCounts[year] || 0) + 1;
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


  async findResearchGaps(args: { collectionId: number; researchArea?: string; maxPapers?: number }): Promise<any> {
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
    }).filter(Boolean);

    // Analyze tag/method coverage
    const tagCounts: Record<string, number> = {};
    const tagPapers: Record<string, string[]> = {};
    for (const paper of papers) {
      for (const tag of paper.tags) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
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

  async generateHypotheses(args: { collectionId: number; researchArea?: string; maxPapers?: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length < 2) {
      return { error: "Need at least 2 papers to generate hypotheses" };
    }

    const maxPapers = args.maxPapers || 30;
    const papers = childIds.slice(0, maxPapers).map((id: number) => {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) return null;
      return {
        id: item.id,
        title: item.getField("title") || "",
        authors: item.getField("firstCreator") || "",
        year: (item.getField("date") || "").slice(0, 4),
        abstract: item.getField("abstractNote") || "",
        tags: item.getTags().map((t: any) => t.tag),
      };
    }).filter(Boolean);

    // Find conflicting findings — papers with overlapping tags but different years
    const tagPairs: Array<{ tag1: string; tag2: string; count: number }> = [];
    const tagSet = new Set<string>();
    for (const paper of papers) {
      for (const tag of paper.tags) tagSet.add(tag);
    }
    const tagsList = Array.from(tagSet);
    for (let i = 0; i < tagsList.length; i++) {
      for (let j = i + 1; j < Math.min(tagsList.length, i + 20); j++) {
        const count = papers.filter(
          (p) => p.tags.includes(tagsList[i]) && p.tags.includes(tagsList[j])
        ).length;
        if (count >= 2) {
          tagPairs.push({ tag1: tagsList[i], tag2: tagsList[j], count });
        }
      }
    }
    tagPairs.sort((a, b) => b.count - a.count);

    return {
      collectionName: collection.name,
      researchArea: args.researchArea || collection.name,
      totalPapers: papers.length,
      papers: papers.map((p) => ({
        title: p.title, authors: p.authors, year: p.year,
        abstract: p.abstract.slice(0, 300), tags: p.tags.slice(0, 5),
      })),
      relatedTopics: tagPairs.slice(0, 10),
      instruction: "Based on the provided literature, generate 3-5 testable research hypotheses. For each hypothesis: (1) State it clearly, (2) Explain the theoretical basis from existing literature, (3) Identify the research gap it addresses, (4) Suggest a feasible experimental design. Use proper citations (Author, Year).",
    };
  },
};

export default handlers;
