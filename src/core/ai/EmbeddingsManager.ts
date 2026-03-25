/**
 * EmbeddingsManager - Vector embeddings for semantic search
 *
 * Manages text embeddings using Vercel AI SDK's embed function.
 * Provides similarity calculations and semantic search capabilities.
 *
 * @module core/ai/EmbeddingsManager
 */

import { embed } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import AICache from '../cache/AICache';
import { log, logError } from '../../utils/logger';
import { getPref } from '../../utils/prefs';

/**
 * Embedding result with metadata
 */
export interface EmbeddingResult {
  embedding: number[];
  model: string;
  dimension: number;
}

/**
 * Similar search result
 */
export interface SimilarItem {
  itemID: number;
  similarity: number;
}

/**
 * Embeddings Manager
 * Handles text vectorization and similarity-based search
 */
export class EmbeddingsManager {
  private embeddingModel: any;
  private modelName = 'text-embedding-3-small';
  private cache = AICache;

  constructor() {
    this.initializeModel();
  }

  /**
   * Initialize the embedding model
   */
  private initializeModel(): void {
    const apiKey = getPref('ai.openai.apiKey') as string;
    const baseUrl = getPref('ai.openai.baseUrl') as string;

    if (!apiKey) {
      logError('[EmbeddingsManager] OpenAI API key not configured');
      return;
    }

    // Create fetch-compatible implementation
    const fetchFn = async (url: string, options: RequestInit = {}): Promise<Response> => {
      const method = options.method || 'GET';
      const headers = (options.headers as Record<string, string>) || {};
      const body = options.body as string | undefined;

      const response = await Zotero.HTTP.request(
        method as any,
        url,
        {
          headers,
          body,
          responseType: 'text',
          timeout: 60000,
        }
      );

      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status || 200,
        statusText: response.statusText || 'OK',
        headers: {
          get: (name: string) => headers[name.toLowerCase()],
          has: (name: string) => name.toLowerCase() in headers,
          forEach: (callback: (value: string, name: string) => void) => {
            for (const [key, value] of Object.entries(headers)) {
              callback(value, key);
            }
          },
        } as Headers,
        async text() {
          return response.response as string || '';
        },
        async json() {
          return JSON.parse(response.response as string || '{}');
        },
      } as Response;
    };

    const provider = createOpenAI({
      apiKey,
      baseURL: baseUrl || undefined,
      fetch: fetchFn as any,
    });

    this.embeddingModel = provider(this.modelName);
  }

  /**
   * Generate embedding for text
   * Checks cache first before calling API
   *
   * @param text - The text to embed
   * @returns The embedding vector
   */
  async embedText(text: string): Promise<number[]> {
    if (!this.embeddingModel) {
      throw new Error('Embedding model not initialized. Check OpenAI API key.');
    }

    // Generate cache key from text hash
    const cacheKey = this.getCacheKey(text);

    // Check cache first
    const cached = await this.cache.get(cacheKey) as { data?: { embedding?: number[] } } | null;
    if (cached && cached.data?.embedding) {
      log('[EmbeddingsManager] Cache hit for embedding');
      return cached.data.embedding;
    }

    // Generate new embedding
    try {
      const { embedding } = await embed({
        model: this.embeddingModel,
        value: text,
      });

      // Cache for future use
      await this.cache.set(cacheKey, {
        embedding,
        model: this.modelName,
        dimension: embedding.length,
        timestamp: Date.now(),
      });

      return embedding;
    } catch (error: any) {
      logError('[EmbeddingsManager] Failed to generate embedding:', error);
      throw error;
    }
  }

  /**
   * Generate embeddings for multiple texts in batch
   *
   * @param texts - Array of texts to embed
   * @returns Array of embedding vectors
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    const embeddings: number[][] = [];

    for (const text of texts) {
      const embedding = await this.embedText(text);
      embeddings.push(embedding);
    }

    return embeddings;
  }

  /**
   * Calculate cosine similarity between two embeddings
   *
   * @param a - First embedding vector
   * @param b - Second embedding vector
   * @returns Similarity score between 0 and 1
   */
  cosineSimilarity(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Embedding dimensions must match');
    }

    let dotProduct = 0;
    let magnitudeA = 0;
    let magnitudeB = 0;

    for (let i = 0; i < a.length; i++) {
      dotProduct += a[i] * b[i];
      magnitudeA += a[i] * a[i];
      magnitudeB += b[i] * b[i];
    }

    magnitudeA = Math.sqrt(magnitudeA);
    magnitudeB = Math.sqrt(magnitudeB);

    if (magnitudeA === 0 || magnitudeB === 0) {
      return 0;
    }

    return dotProduct / (magnitudeA * magnitudeB);
  }

  /**
   * Calculate Euclidean distance between two embeddings
   *
   * @param a - First embedding vector
   * @param b - Second embedding vector
   * @returns Distance score (lower = more similar)
   */
  euclideanDistance(a: number[], b: number[]): number {
    if (a.length !== b.length) {
      throw new Error('Embedding dimensions must match');
    }

    let sum = 0;
    for (let i = 0; i < a.length; i++) {
      const diff = a[i] - b[i];
      sum += diff * diff;
    }

    return Math.sqrt(sum);
  }

  /**
   * Find similar items by embedding similarity
   * Searches through cached embeddings for items
   *
   * @param query - Query text to find similar items for
   * @param itemIDs - Item IDs to search through
   * @param threshold - Minimum similarity threshold (0-1)
   * @param topK - Maximum number of results to return
   * @returns Array of similar items with similarity scores
   */
  async findSimilarItems(
    query: string,
    itemIDs: number[],
    threshold = 0.75,
    topK = 5
  ): Promise<SimilarItem[]> {
    const queryEmbedding = await this.embedText(query);
    const results: SimilarItem[] = [];

    for (const itemID of itemIDs) {
      // Get item embedding from cache
      const cacheKey = `ai:embedding:${itemID}:${this.modelName}`;
      const cached = await this.cache.get(cacheKey) as { data?: { embedding?: number[] } } | null;

      if (cached?.data?.embedding) {
        const similarity = this.cosineSimilarity(queryEmbedding, cached.data.embedding);

        if (similarity >= threshold) {
          results.push({ itemID, similarity });
        }
      }
    }

    // Sort by similarity (descending) and limit results
    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }

  /**
   * Store embedding for an item in cache
   *
   * @param itemID - Zotero item ID
   * @param embedding - Embedding vector to store
   */
  async storeItemEmbedding(itemID: number, embedding: number[]): Promise<void> {
    const cacheKey = `ai:embedding:${itemID}:${this.modelName}`;

    await this.cache.set(cacheKey, {
      embedding,
      model: this.modelName,
      dimension: embedding.length,
      timestamp: Date.now(),
    });
  }

  /**
   * Get embedding for an item from cache
   *
   * @param itemID - Zotero item ID
   * @returns Embedding vector or null if not cached
   */
  async getItemEmbedding(itemID: number): Promise<number[] | null> {
    const cacheKey = `ai:embedding:${itemID}:${this.modelName}`;
    const cached = await this.cache.get(cacheKey) as { data?: { embedding?: number[] } } | null;

    return cached?.data?.embedding || null;
  }

  /**
   * Generate cache key from text
   * Uses simple hash for text
   */
  private getCacheKey(text: string): string {
    // Simple hash function for cache key
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return `ai:embedding:text:${Math.abs(hash)}:${this.modelName}`;
  }

  /**
   * Clear all embedding cache entries
   */
  async clearCache(): Promise<void> {
    // This would require cache to support key-based deletion
    // For now, just log
    log('[EmbeddingsManager] Cache clear requested (not implemented)');
  }

  /**
   * Get embedding model info
   */
  getModelInfo(): { name: string; dimension: number } {
    return {
      name: this.modelName,
      dimension: 1536, // text-embedding-3-small dimension
    };
  }
}

// Export singleton instance
export default new EmbeddingsManager();
