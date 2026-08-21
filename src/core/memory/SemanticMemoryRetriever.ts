/**
 * Semantic Memory Retriever — Two-stage memory search with optional embedding re-ranking.
 *
 * Stage 1: Keyword pre-filter using Jaccard bigram similarity (textSimilarity).
 * Stage 2: Embedding-based cosine similarity re-ranking (optional, requires embedding provider).
 *
 * Falls back gracefully to keyword-only results when no embedding provider is available.
 */

import MemoryManager from "./MemoryManager";
import ProfileManager from "./ProfileManager";
import { showProgressNotification } from "../tracking/NotificationHelper";
import { textSimilarity } from "./textSimilarity";
import { cosineSimilarity } from "../../utils/cosineSimilarity";
import { PROFILE_DIMENSIONS } from "../../types/memory";
import type { MemoryCategory } from "../../types/memory";

const MAX_CACHE_SIZE = 100;
const KEYWORD_PRE_FILTER_THRESHOLD = 0.1;
const KEYWORD_RESULT_LIMIT = 30;
const FINAL_RESULT_LIMIT = 10;

interface CachedEmbedding {
  text: string;
  vector: number[];
}

class SemanticMemoryRetriever {
  private embeddingCache: Map<string, CachedEmbedding> = new Map();
  private hasEmbeddingSupport: boolean | null = null;
  private embeddingSupportCheckedAt: number = 0;
  private static readonly EMBEDDING_NEGATIVE_CACHE_TTL = 5 * 60 * 1000; // 5 minutes
  private _embedFallbackNotified = false;

  /**
   * Search user memory with optional semantic re-ranking.
   * Falls back to keyword-only search if embedding is unavailable.
   */
  async search(
    query: string,
    options?: {
      limit?: number;
      category?: MemoryCategory;
      dimension?: string;
      /** Pipeline evidence entries to search alongside memories (P2-#10). */
      evidenceEntries?: Array<{ title?: string; excerpt?: string; source?: string; type?: string }>;
    },
  ): Promise<Array<{
    source: "fact" | "profile" | "summary" | "evidence";
    id?: string;
    key?: string;
    dimension?: string;
    content: string;
    score: number;
    semantic?: boolean;
  }>> {
    const limit = options?.limit ?? FINAL_RESULT_LIMIT;

    // Stage 1: Keyword pre-filter
    const keywordResults = await this.keywordSearch(query, options);

    if (keywordResults.length === 0) return [];

    // Stage 2: Try embedding re-ranking
    const canEmbed = await this.checkEmbeddingSupport();
    if (!canEmbed) return keywordResults.slice(0, limit);

    // Embed the query (query mode for E5 prefix)
    const queryVector = await this.embed(query, 'query');
    if (!queryVector) return keywordResults.slice(0, limit);

    // Embed and re-rank all keyword results
    const ranked = [];
    for (const result of keywordResults.slice(0, KEYWORD_RESULT_LIMIT)) {
      const docVector = await this.embed(result.content);
      if (docVector) {
        const cosineScore = cosineSimilarity(queryVector, docVector);
        // Blend keyword and semantic scores (0.3 keyword + 0.7 semantic)
        const blendedScore = result.score * 0.3 + cosineScore * 0.7;
        ranked.push({ ...result, score: blendedScore, semantic: true });
      } else {
        ranked.push(result);
      }
    }

    ranked.sort((a, b) => b.score - a.score);
    return ranked.slice(0, limit);
  }

  /**
   * Keyword search across facts, profile observations, and session summaries.
   * This is the same logic as memory-observer.searchMemory, extracted for reuse.
   */
  private async keywordSearch(
    query: string,
    options?: {
      category?: MemoryCategory;
      dimension?: string;
      evidenceEntries?: Array<{ title?: string; excerpt?: string; source?: string; type?: string }>;
    },
  ): Promise<Array<{
    source: "fact" | "profile" | "summary" | "evidence";
    id?: string;
    key?: string;
    dimension?: string;
    content: string;
    score: number;
  }>> {
    const keywords = query.toLowerCase().split(/[\s,;]+/).filter(k => k.length > 1);
    if (keywords.length === 0) return [];

    const results: Array<{
      source: "fact" | "profile" | "summary" | "evidence";
      id?: string;
      key?: string;
      dimension?: string;
      content: string;
      score: number;
    }> = [];

    // Search facts
    const facts = options?.category
      ? await MemoryManager.getFactsByCategory(options.category)
      : await MemoryManager.getFacts();

    for (const fact of facts) {
      const text = `${fact.key} ${fact.content}`;
      const score = this.maxSimilarity(keywords, text);
      if (score > KEYWORD_PRE_FILTER_THRESHOLD) {
        results.push({
          source: "fact",
          id: fact.id,
          key: fact.key,
          content: fact.content,
          score,
        });
      }
    }

    // Search profile observations
    {
      const model = await ProfileManager.getModel();
      if (model) {
        for (const dim of PROFILE_DIMENSIONS) {
          if (options?.dimension && dim !== options.dimension) continue;
          const obs = model.dimensions[dim]?.observations || [];
          for (const o of obs) {
            const score = this.maxSimilarity(keywords, o);
            if (score > KEYWORD_PRE_FILTER_THRESHOLD) {
              results.push({
                source: "profile",
                dimension: dim,
                content: o,
                score,
              });
            }
          }
        }
      }
    }

    // Search session summaries
    const summaries = await MemoryManager.getRecentSummaries(20);
    for (const entry of summaries) {
      try {
        const parsed = JSON.parse(entry.content);
        const text = `${parsed.summary || ""} ${(parsed.topics || []).join(" ")}`;
        const score = this.maxSimilarity(keywords, text);
        if (score > KEYWORD_PRE_FILTER_THRESHOLD) {
          results.push({
            source: "summary",
            id: entry.id,
            key: entry.key,
            content: parsed.summary || text,
            score,
          });
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\core\memory\SemanticMemoryRetriever: " + e);
        // Skip malformed entries
      }
    }

    // Search evidence entries (from current pipeline session) — P2-#10
    const evidence = options?.evidenceEntries;
    if (evidence && evidence.length > 0) {
      for (const entry of evidence) {
        const text = `${entry.title || ""} ${entry.excerpt || ""} ${entry.source || ""}`;
        const score = this.maxSimilarity(keywords, text);
        if (score > KEYWORD_PRE_FILTER_THRESHOLD) {
          results.push({
            source: "evidence" as const,
            content: text.slice(0, 500), // truncate long excerpts
            score,
          });
        }
      }
    }

    results.sort((a, b) => b.score - a.score);
    return results;
  }

  private maxSimilarity(keywords: string[], text: string): number {
    let maxScore = 0;
    for (const kw of keywords) {
      const score = textSimilarity(kw, text);
      if (score > maxScore) maxScore = score;
    }
    return maxScore;
  }

  /**
   * Check if embedding provider is available. True is cached permanently;
   * false expires after EMBEDDING_NEGATIVE_CACHE_TTL to allow recovery from
   * transient failures (network errors, temporary API key issues).
   */
  private async checkEmbeddingSupport(): Promise<boolean> {
    if (this.hasEmbeddingSupport === true) return true;
    if (this.hasEmbeddingSupport === false) {
      // Retry if negative cache has expired
      if (Date.now() - this.embeddingSupportCheckedAt < SemanticMemoryRetriever.EMBEDDING_NEGATIVE_CACHE_TTL) {
        return false;
      }
    }

    try {
      // Route through EmbeddingsManager (handles both API and local modes).
      // Previously used getProviderForFeature("chat") which bypassed embedding
      // routing entirely — local-mode users got no semantic memory, and API
      // mode required the chat feature to be configured.
      const { default: EmbeddingsManager } = await import("../ai/EmbeddingsManager");
      await EmbeddingsManager.embedQuery("test");
      this.hasEmbeddingSupport = true;
      this.embeddingSupportCheckedAt = Date.now();
    } catch (e) {
      Zotero.debug("[Leadero] src\core\memory\SemanticMemoryRetriever: " + e);
      this.hasEmbeddingSupport = false;
      this.embeddingSupportCheckedAt = Date.now();
      if (!this._embedFallbackNotified) {
        this._embedFallbackNotified = true;
        try { showProgressNotification("Leadero", "语义记忆检索不可用，已降级为关键词匹配"); } catch (e) {           Zotero.debug("[Leadero] src\core\memory\SemanticMemoryRetriever: " + e);  /* ignore */ }
      }
    }
    return this.hasEmbeddingSupport;
  }

  /**
   * Embed text with LRU cache. Returns null on failure.
   * mode: 'query' for search queries, 'passage' for documents (E5 prefix).
   */
  private async embed(text: string, mode: 'query' | 'passage' = 'passage'): Promise<number[] | null> {
    // Check cache (Map preserves insertion order; delete + set moves to end = LRU)
    const cacheKey = `${mode}:${text}`;
    const cached = this.embeddingCache.get(cacheKey);
    if (cached) {
      // Promote to most-recently-used
      this.embeddingCache.delete(cacheKey);
      this.embeddingCache.set(cacheKey, cached);
      return cached.vector;
    }

    try {
      const { default: EmbeddingsManager } = await import("../ai/EmbeddingsManager");
      const vector = await EmbeddingsManager.embedText(text, mode);

      // Add to cache, evict least-recently-used if over limit
      this.embeddingCache.set(cacheKey, { text: cacheKey, vector });
      if (this.embeddingCache.size > MAX_CACHE_SIZE) {
        const oldest = this.embeddingCache.keys().next().value;
        if (oldest !== undefined) this.embeddingCache.delete(oldest);
      }

      // Add to cache, evict least-recently-used if over limit
      this.embeddingCache.set(text, { text, vector });
      if (this.embeddingCache.size > MAX_CACHE_SIZE) {
        const oldest = this.embeddingCache.keys().next().value;
        if (oldest !== undefined) this.embeddingCache.delete(oldest);
      }

      return vector;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\memory\SemanticMemoryRetriever: " + e);
      if (!this._embedFallbackNotified) {
        this._embedFallbackNotified = true;
        try { showProgressNotification("Leadero", "语义记忆检索不可用，已降级为关键词匹配"); } catch (e) {           Zotero.debug("[Leadero] src\core\memory\SemanticMemoryRetriever: " + e);  /* ignore */ }
      }
      return null;
    }
  }

}

export default new SemanticMemoryRetriever();
