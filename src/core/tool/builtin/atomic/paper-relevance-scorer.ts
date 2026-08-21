/**
 * Paper Relevance Scorer — keyword + embedding similarity
 *
 * Extracted from paper-scorer.ts for SRP.
 */

import { showProgressNotification } from "../../../tracking/NotificationHelper";

/**
 * Calculate relevance score between a paper and a query/topic.
 *
 * Uses keyword matching + embedding similarity if available.
 *
 * @param itemId - Paper to score
 * @param query - Topic/question to score against
 * @param useEmbeddings - Whether to use semantic similarity (default: true if available)
 * @returns Relevance score 0-100
 */
export async function scoreRelevance(
  itemId: number,
  query: string,
  useEmbeddings: boolean = true
): Promise<{ score: number; method: "keyword" | "embedding" }> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    return { score: 0, method: "keyword" };
  }

  const title = item.getField("title") || "";
  const abstract = item.getField("abstractNote") || "";

  if (useEmbeddings) {
    try {
      const { default: EmbeddingsManager } = await import("../../../ai/EmbeddingsManager");
      const queryEmb = await EmbeddingsManager.embedQuery(query);
      const paperText = `${title} ${abstract}`;
      const paperEmb = await EmbeddingsManager.embedText(paperText.slice(0, 2000));

      // Cosine similarity
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < queryEmb.length; i++) {
        dot += queryEmb[i] * paperEmb[i];
        normA += queryEmb[i] * queryEmb[i];
        normB += paperEmb[i] * paperEmb[i];
      }
      const similarity = dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);

      return { score: Math.round(similarity * 100), method: "embedding" };
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\atomic\paper-relevance-scorer: " + e);
      // Fall through to keyword
      try { showProgressNotification("Leadero", "嵌入模型不可用，已降级为关键词搜索"); } catch (e) {         Zotero.debug("[Leadero] src\core\tool\builtin\atomic\paper-relevance-scorer: " + e);  /* ignore */ }
    }
  }

  // Keyword-based fallback
  const queryWords = query.toLowerCase().split(/\s+/).filter(w => w.length > 2);
  const paperText = `${title} ${abstract}`.toLowerCase();

  const matches = queryWords.filter(w => paperText.includes(w)).length;
  const score = queryWords.length > 0 ? (matches / queryWords.length) * 100 : 0;

  return { score: Math.round(score), method: "keyword" };
}
