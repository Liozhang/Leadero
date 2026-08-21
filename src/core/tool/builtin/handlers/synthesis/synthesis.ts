/** synthesis tool handlers. */

import EmbeddingsManager from "../../../../ai/EmbeddingsManager";
import EmbeddingStore from "../../../../search/EmbeddingStore";
import itemsHandlers from "../items";
import { truncate } from "../../../../../utils/truncate";
import { showProgressNotification } from "../../../../tracking/NotificationHelper";

const handlers = {
  async crossPaperQA(args: { question: string; collectionId?: number; topK?: number }): Promise<any> {
    if (!args.collectionId) {
      return { error: "collectionId is required. Use manage-collections (action=list) first to obtain the collection ID." };
    }

    const topK = args.topK ?? 10;

    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length === 0) {
      return { error: "Collection is empty", passages: [] };
    }

    let queryEmbedding: number[];
    let embeddingAvailable = true;
    try {
      queryEmbedding = await EmbeddingsManager.embedQuery(args.question);
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      embeddingAvailable = false;
    }

    // Fallback to keyword search when embedding is unavailable
    if (!embeddingAvailable) {
      try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\synthesis\synthesis: " + e);  /* ignore */ }
      return await crossPaperQAKeywordFallback(args.question, childIds, topK);
    }

    // Get embeddings for collection items
    const model = EmbeddingsManager.getModelInfo().name;
    let stored: Awaited<ReturnType<typeof EmbeddingStore.getEmbeddingsForItems>> = [];
    try {
      stored = await EmbeddingStore.getEmbeddingsForItems(childIds, model);
     
    } catch (e: any) {
      Zotero.debug(`[Leadero] synthesis getEmbeddingsForItems failed, falling back to keyword: ${e}`);
    }

    if (stored.length === 0) {
      // No embeddings stored, fallback to keyword search
      return await crossPaperQAKeywordFallback(args.question, childIds, topK);
    }

    const cosineSim = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
    };

    const scored = stored.map((entry) => ({
      itemId: entry.itemId,
      searchText: entry.searchText || "",
      similarity: cosineSim(queryEmbedding!, entry.embedding),
    }));

    scored.sort((a, b) => b.similarity - a.similarity);
    const topPassages = scored.slice(0, topK).filter((p) => p.similarity >= 0.5);

    const passages = topPassages.map((p) => {
      try {
        const item = Zotero.Items.get(p.itemId);
        return {
          itemId: p.itemId,
          title: item?.getField("title") || "Unknown",
          firstCreator: item?.getField("firstCreator") || "",
          date: item?.getField("date") || "",
          searchText: p.searchText,
          similarity: Math.round(p.similarity * 100) / 100,
        };
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\synthesis\synthesis: " + e);
        return { itemId: p.itemId, searchText: p.searchText, similarity: p.similarity };
      }
    });

    return { totalItems: childIds.length, retrievedPassages: passages.length, passages };
  },

  async clusterAnnotations(args: { itemIds: number[]; similarityThreshold?: number; maxClusters?: number }): Promise<any> {
    const threshold = args.similarityThreshold ?? 0.7;
    const maxClusters = args.maxClusters ?? 8;

    const allAnnotations: Array<{ id: number; text: string; itemId: number; pageLabel?: string }> = [];
    for (const itemId of args.itemIds) {
      try {
        const result = await itemsHandlers.getAnnotations({ itemId });
        for (const ann of result.annotations) {
          if (ann.text && ann.text.trim()) {
            allAnnotations.push({
              id: ann.id,
              text: ann.text,
              itemId,
              pageLabel: ann.pageLabel,
            });
          }
        }
      } catch (e) {
       
        Zotero.debug('[Leadero] synthesis: getAnnotations for item ' + itemId + ' failed: ' + e);
      }
    }

    if (allAnnotations.length === 0) {
      return { totalAnnotations: 0, clusters: [] };
    }

    // Generate embeddings in batch
    const texts = allAnnotations.map((ann) => ann.text.slice(0, 500));
    let embeddings: number[][];
    let embeddingAvailable = true;
    try {
      embeddings = await EmbeddingsManager.embedBatch(texts);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\synthesis\synthesis: " + e);
      embeddingAvailable = false;
    }

    if (!embeddingAvailable) {
      try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\handlers\synthesis\synthesis: " + e);  /* ignore */ }
      return clusterAnnotationsKeywordFallback(allAnnotations, maxClusters);
    }

    const valid = allAnnotations
      .map((ann, i) => ({ ann, emb: embeddings[i] }))
      .filter((x) => x.emb.length > 0);

    if (valid.length === 0) {
      return clusterAnnotationsKeywordFallback(allAnnotations, maxClusters);
    }

    const cosineSim = (a: ArrayLike<number>, b: ArrayLike<number>): number => {
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
    };

    const clusters: Array<{ indices: number[] }> = valid.map((_, i) => ({ indices: [i] }));

    while (clusters.length > maxClusters) {
      let bestSim = -1, bestI = 0, bestJ = 1;
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          let totalSim = 0, count = 0;
          for (const ci of clusters[i].indices) {
            for (const cj of clusters[j].indices) {
              totalSim += cosineSim(valid[ci].emb, valid[cj].emb);
              count++;
            }
          }
          const avgSim = totalSim / count;
          if (avgSim > bestSim) {
            bestSim = avgSim;
            bestI = i;
            bestJ = j;
          }
        }
      }

      if (bestSim < threshold) break;

      clusters[bestI].indices.push(...clusters[bestJ].indices);
      clusters.splice(bestJ, 1);
    }

    // Build result with enriched annotations
    const result = clusters.map((cluster, idx) => {
      const clusterAnns = cluster.indices.map((i) => {
        const v = valid[i];
        const item = Zotero.Items.get(v.ann.itemId);
        return {
          id: v.ann.id,
          text: v.ann.text,
          itemId: v.ann.itemId,
          pageLabel: v.ann.pageLabel,
          paperTitle: item?.getField("title") || "",
        };
      });

      // Simple label: first 50 chars of most central annotation
      const label = clusterAnns.length > 0
        ? truncate(clusterAnns[0].text, 80)
        : `Cluster ${idx + 1}`;

      return {
        id: idx + 1,
        label,
        size: clusterAnns.length,
        annotations: clusterAnns,
      };
    });

    return { totalAnnotations: allAnnotations.length, clusterCount: result.length, clusters: result };
  },

  /**
   * Synthesize annotations from a collection into a structured note.
   */
  async synthesizeNotes(args: { collectionId?: number; noteTitle?: string; includeComparison?: boolean }): Promise<any> {
    if (!args.collectionId) {
      return { error: "collectionId is required. Use manage-collections (action=list) first to obtain the collection ID." };
    }

    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length === 0) {
      return { error: "Collection is empty" };
    }

    const clusterResult = await this.clusterAnnotations({
      itemIds: childIds,
      similarityThreshold: 0.65,
      maxClusters: 10,
    });

    if (clusterResult.error) {
      return { error: `Could not cluster annotations: ${clusterResult.error}` };
    }

    if (clusterResult.clusters.length === 0) {
      if (clusterResult.totalAnnotations === 0) {
        return { error: "No annotations found in this collection. Add annotations to papers before synthesizing notes." };
      }
      return { error: "Annotations found but could not be grouped into clusters. Try with more papers or a lower similarity threshold." };
    }

    // Build structured context for the LLM to generate a note
    const collectionName = collection.name;
    const noteTitle = args.noteTitle || `${collectionName} - Annotation Synthesis`;

    const sectionContexts = clusterResult.clusters.map((cluster: any) => {
      const grouped: Record<number, any[]> = {};
      for (const ann of cluster.annotations) {
        if (!grouped[ann.itemId]) grouped[ann.itemId] = [];
        grouped[ann.itemId].push(ann);
      }

      const byPaper = Object.entries(grouped).map(([itemId, anns]) => {
        const item = Zotero.Items.get(Number(itemId));
        return {
          itemId: Number(itemId),
          paper: item ? `${item.getField("firstCreator")} (${item.getField("date")})` : "Unknown",
          annotations: anns.map((a: any) => a.text),
        };
      });

      return {
        topic: cluster.label,
        annotationCount: cluster.size,
        byPaper,
      };
    });

    return {
      collectionName,
      noteTitle,
      totalAnnotations: clusterResult.totalAnnotations,
      clusterCount: clusterResult.clusterCount,
      sections: sectionContexts,
      instruction: "Use this data to generate a structured HTML note. Create sections for each topic cluster. Under each section, list key findings from each paper with proper attribution. When citing a paper in the note content, use [[itemId:N]] markers where N is the itemId from the byPaper data. These markers will be automatically converted to Zotero citations.",
    };
  },

  /**
   * Cross-analyze multiple papers (3-10) on specific dimensions.
   * Supports abstracts-only, section-level, and full-text modes.
   */
  async crossAnalyzePapers(args: {
    itemIds?: number[];
    collectionId?: number;
    dimensions?: string[];
    aspect?: string;
    mode?: "abstracts-only" | "section-level" | "full-text";
    sections?: string[];
  }): Promise<any> {
    // Resolve item IDs from collection if needed
    let itemIds = args.itemIds || [];
    if (args.collectionId) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      const childItems = collection.getChildItems();
      itemIds = childItems.map((item: any) => item.id || item);
    }

    if (itemIds.length < 2) {
      return { error: "Need at least 2 papers for cross-analysis", itemCount: itemIds.length };
    }

    // Cap at 10 papers
    const ids = itemIds.slice(0, 10);
    const mode = args.mode || "abstracts-only";
    const dimensions = args.dimensions || ["methodology", "findings", "conclusions"];

    // Collect metadata for all papers
    const papers: Array<{
      itemId: number;
      title: string;
      authors: string;
      year: string;
      abstract: string;
      sections?: Array<{ id: string; text: string; wordCount: number }>;
    }> = [];

    for (const id of ids) {
      const item = await Zotero.Items.getAsync(id);
      if (!item) continue;
      const creators = (item.getCreators() || [])
        .slice(0, 3)
        .map((c: any) => c.lastName || c.name || "")
        .filter(Boolean)
        .join(", ");
      papers.push({
        itemId: id,
        title: item.getField("title") || "Untitled",
        authors: creators,
        year: (item.getField("date") || "").substring(0, 4),
        abstract: item.getField("abstractNote") || "",
      });
    }

    const result: any = {
      mode,
      dimensions,
      aspect: args.aspect,
      paperCount: papers.length,
      papers,
    };

    if (mode === "abstracts-only") {
      // Abstracts-only: return metadata + abstract (already in papers array)
      return result;
    }

    if (mode === "section-level") {
      const sections = args.sections || ["abstract", "introduction", "methods", "results", "conclusion"];
      const contextBudgetManager = (await import("../../../../agent/ContextBudgetManager")).default;
      const sectionData = await contextBudgetManager.buildSectionLevelContext(
        ids,
        sections,
        128000, // approximate context window
        2000,   // history estimate
      );

      // Merge section data into papers
      for (const paper of papers) {
        const sectionResult = sectionData.find(s => s.itemId === paper.itemId);
        paper.sections = sectionResult?.sections || [];
      }

      return result;
    }

    // Full-text mode: use budgeted context
    const contextBudgetManager = (await import("../../../../agent/ContextBudgetManager")).default;
    const contextBlock = await contextBudgetManager.buildBudgetedContext(
      ids,
      128000,
      2000,
    );

    result.contextBlock = contextBlock;
    return result;
  },

  // ========================================================================
  // ========================================================================


};

/**
 * Keyword-based fallback for crossPaperQA when embeddings are unavailable.
 * Uses Zotero full-text search to find relevant passages.
 */
async function crossPaperQAKeywordFallback(
  question: string,
  childIds: number[],
  topK: number,
): Promise<any> {
  const keywords = question
    .toLowerCase()
    .split(/[^a-z0-9\u4e00-\u9fff]+/)
    .filter((w) => w.length > 2)
    .slice(0, 5);

  if (keywords.length === 0) {
    return {
      totalItems: childIds.length,
      retrievedPassages: 0,
      passages: [],
      fallback: "keyword",
      warning: "No meaningful keywords extracted from question. Embedding-based search is unavailable.",
    };
  }

  // Score items by keyword overlap in title + abstract
  const scored: Array<{
    itemId: number;
    score: number;
    matchedKeywords: string[];
  }> = [];

  for (const id of childIds) {
    const item = Zotero.Items.get(id);
    if (!item) continue;
    const text = ((item.getField("title") || "") + " " + (item.getField("abstractNote") || "")).toLowerCase();
    let score = 0;
    const matched: string[] = [];
    for (const kw of keywords) {
      if (text.includes(kw)) {
        score++;
        matched.push(kw);
      }
    }
    if (score > 0) {
      scored.push({ itemId: id, score, matchedKeywords: matched });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  const topItems = scored.slice(0, topK);

  const passages = topItems.map((p) => {
    const item = Zotero.Items.get(p.itemId);
    return {
      itemId: p.itemId,
      title: item?.getField("title") || "Unknown",
      firstCreator: item?.getField("firstCreator") || "",
      date: item?.getField("date") || "",
      searchText: item?.getField("abstractNote")?.slice(0, 300) || "",
      similarity: Math.round((p.score / keywords.length) * 100) / 100,
      matchedKeywords: p.matchedKeywords,
    };
  });

  return {
    totalItems: childIds.length,
    retrievedPassages: passages.length,
    passages,
    fallback: "keyword",
    warning: "Embedding-based search unavailable. Results are based on keyword matching in titles and abstracts. Configure an embedding model for better semantic search.",
  };
}

/**
 * Keyword-based fallback for clusterAnnotations when embeddings are unavailable.
 * Groups annotations by shared significant words (Jaccard similarity).
 */
function clusterAnnotationsKeywordFallback(
  allAnnotations: Array<{ id: number; text: string; itemId: number; pageLabel?: string }>,
  maxClusters: number,
): any {
  // Tokenize annotations into word sets
  const tokenSets = allAnnotations.map((ann) => {
    const words = new Set(
      ann.text
        .toLowerCase()
        .split(/[^a-z0-9\u4e00-\u9fff]+/)
        .filter((w) => w.length > 3),
    );
    return words;
  });

  const jaccard = (a: Set<string>, b: Set<string>): number => {
    if (a.size === 0 && b.size === 0) return 0;
    let intersection = 0;
    for (const w of a) {
      if (b.has(w)) intersection++;
    }
    const union = a.size + b.size - intersection;
    return union > 0 ? intersection / union : 0;
  };

  // Agglomerative clustering using Jaccard similarity
  const threshold = 0.25; // lower threshold for keyword-based
  const clusters: Array<{ indices: number[] }> = allAnnotations.map((_, i) => ({ indices: [i] }));

  while (clusters.length > maxClusters) {
    let bestSim = -1, bestI = 0, bestJ = 1;
    for (let i = 0; i < clusters.length; i++) {
      for (let j = i + 1; j < clusters.length; j++) {
        let totalSim = 0, count = 0;
        for (const ci of clusters[i].indices) {
          for (const cj of clusters[j].indices) {
            totalSim += jaccard(tokenSets[ci], tokenSets[cj]);
            count++;
          }
        }
        const avgSim = totalSim / count;
        if (avgSim > bestSim) {
          bestSim = avgSim;
          bestI = i;
          bestJ = j;
        }
      }
    }

    if (bestSim < threshold) break;

    clusters[bestI].indices.push(...clusters[bestJ].indices);
    clusters.splice(bestJ, 1);
  }

  const result = clusters.map((cluster, idx) => {
    const clusterAnns = cluster.indices.map((i) => {
      const ann = allAnnotations[i];
      const item = Zotero.Items.get(ann.itemId);
      return {
        id: ann.id,
        text: ann.text,
        itemId: ann.itemId,
        pageLabel: ann.pageLabel,
        paperTitle: item?.getField("title") || "",
      };
    });

    const label = clusterAnns.length > 0
      ? truncate(clusterAnns[0].text, 80)
      : `Cluster ${idx + 1}`;

    return {
      id: idx + 1,
      label,
      size: clusterAnns.length,
      annotations: clusterAnns,
    };
  });

  return {
    totalAnnotations: allAnnotations.length,
    clusterCount: result.length,
    clusters: result,
    fallback: "keyword",
    warning: "Embedding-based clustering unavailable. Results are based on keyword overlap (Jaccard similarity). Configure an embedding model for better semantic clustering.",
  };
}

export default handlers;
