/**
 * Semantic Memory Retriever — Two-stage memory search with optional embedding re-ranking.
 *
 * Stage 1: Keyword pre-filter using Jaccard bigram similarity (textSimilarity).
 * Stage 2: Embedding-based cosine similarity re-ranking (optional, requires embedding provider).
 *
 * Falls back gracefully to keyword-only results when no embedding provider is available.
 */

import AIProviderRegistry from "../ai/AIProviderRegistry";
import MemoryManager from "./MemoryManager";
import ProfileManager from "./ProfileManager";
import { textSimilarity } from "./textSimilarity";
import type { ProfileDimension, MemoryCategory } from "../../types/memory";

const MAX_CACHE_SIZE = 100;
const KEYWORD_PRE_FILTER_THRESHOLD = 0.1;
const KEYWORD_RESULT_LIMIT = 30;
const FINAL_RESULT_LIMIT = 10;

interface CachedEmbedding {
  text: string;
  vector: number[];
}

const DIMENSIONS: ProfileDimension[] = [
  "research_context",
  "cognitive_profile",
  "psychological_traits",
  "behavioral_patterns",
  "workflow_preferences",
];

class SemanticMemoryRetriever {
  private embeddingCache: CachedEmbedding[] = [];
  private hasEmbeddingSupport: boolean | null = null;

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
    },
  ): Promise<Array<{
    source: "fact" | "profile" | "summary";
    id?: string;
    key?: string;
    dimension?: string;
    content: string;
    score: number;
    semantic?: boolean;
  }>> {
    const limit = options?.limit || FINAL_RESULT_LIMIT;

    // Stage 1: Keyword pre-filter
    const keywordResults = await this.keywordSearch(query, options);

    if (keywordResults.length === 0) return [];

    // Stage 2: Try embedding re-ranking
    const canEmbed = await this.checkEmbeddingSupport();
    if (!canEmbed) return keywordResults.slice(0, limit);

    // Embed the query
    const queryVector = await this.embed(query);
    if (!queryVector) return keywordResults.slice(0, limit);

    // Embed and re-rank all keyword results
    const ranked = [];
    for (const result of keywordResults.slice(0, KEYWORD_RESULT_LIMIT)) {
      const docVector = await this.embed(result.content);
      if (docVector) {
        const cosineScore = this.cosineSimilarity(queryVector, docVector);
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
    options?: { category?: MemoryCategory; dimension?: string },
  ): Promise<Array<{
    source: "fact" | "profile" | "summary";
    id?: string;
    key?: string;
    dimension?: string;
    content: string;
    score: number;
  }>> {
    const keywords = query.toLowerCase().split(/[\s,;]+/).filter(k => k.length > 1);
    if (keywords.length === 0) return [];

    const results: Array<{
      source: "fact" | "profile" | "summary";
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
    if (!options?.dimension) {
      const profile = await ProfileManager.getProfile();
      if (profile) {
        for (const dim of DIMENSIONS) {
          if (options?.dimension && dim !== options.dimension) continue;
          const obs = (profile as any)[dim]?.observations || [];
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
      } catch {
        // Skip malformed entries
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
   * Check if embedding provider is available. Result is cached for the session.
   */
  private async checkEmbeddingSupport(): Promise<boolean> {
    if (this.hasEmbeddingSupport !== null) return this.hasEmbeddingSupport;

    try {
      const provider = AIProviderRegistry.getProviderForFeature("chat");
      if (!provider || !provider.embedText) {
        this.hasEmbeddingSupport = false;
        return false;
      }
      // Test with a short string to verify the API key works
      await provider.embedText("test");
      this.hasEmbeddingSupport = true;
    } catch {
      this.hasEmbeddingSupport = false;
    }
    return this.hasEmbeddingSupport;
  }

  /**
   * Embed text with LRU cache. Returns null on failure.
   */
  private async embed(text: string): Promise<number[] | null> {
    // Check cache
    const cached = this.embeddingCache.find(e => e.text === text);
    if (cached) return cached.vector;

    try {
      const provider = AIProviderRegistry.getProviderForFeature("chat");
      if (!provider?.embedText) return null;

      const vector = await provider.embedText(text);

      // Add to cache, evict oldest if over limit
      this.embeddingCache.push({ text, vector });
      if (this.embeddingCache.length > MAX_CACHE_SIZE) {
        this.embeddingCache.shift();
      }

      return vector;
    } catch {
      return null;
    }
  }

  /**
   * Compute cosine similarity between two vectors.
   */
  private cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length || a.length === 0) return 0;

    let dot = 0;
    let normA = 0;
    let normB = 0;
    for (let i = 0; i < a.length; i++) {
      dot += a[i] * b[i];
      normA += a[i] * a[i];
      normB += b[i] * b[i];
    }

    const denom = Math.sqrt(normA) * Math.sqrt(normB);
    return denom === 0 ? 0 : dot / denom;
  }
}

export default new SemanticMemoryRetriever();
