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
import EmbeddingStore from '../search/EmbeddingStore';

import { cosineSimilarity } from '../../utils/cosineSimilarity';
import { isRecoverableError, getRetryDelay } from '../agent/agentErrors';
import { LEADERO_HTTP_HEADERS } from '../../utils/httpHeaders';
import AIProviderRegistry from './AIProviderRegistry';
import ConfigManager from '../../utils/config/ConfigManager';
import { getPrefDynamic } from '../../utils/prefs';
import { LOCAL_MODEL_DIMENSIONS, DEFAULT_LOCAL_MODEL } from '../embedding/EmbeddingProvider';

export interface EmbeddingResult {
  embedding: number[];
  model: string;
  dimension: number;
}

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

  private initializeModel(): void {
    // Resolve through unified provider routing first
    let apiKey = '';
    let baseUrl = '';

    try {
      const embeddingModelId = ConfigManager.getModelForFeature('embedding');
      if (embeddingModelId) {
        this.modelName = embeddingModelId;
        const config = ConfigManager.getModelFullConfig(embeddingModelId);
        if (config) {
          apiKey = config.provider.apiKey || '';
          baseUrl = config.provider.baseUrl || '';
        }
      }
    } catch { /* ConfigManager may not be ready yet */ }

    if (!apiKey) {
      return;
    }

    // Create fetch-compatible implementation
    const fetchFn = async (url: string, options: RequestInit = {}): Promise<Response> => {
      const method = options.method || 'GET';
      const headers = (options.headers as Record<string, string>) || {};
      const body = options.body as string | undefined;

      // Inject Leadero plugin identity headers for tracking
      const enhancedHeaders = {
        ...headers,
        ...LEADERO_HTTP_HEADERS,
      };

      const response = await Zotero.HTTP.request(
        method as any,
        url,
        {
          headers: enhancedHeaders,
          body,
          responseType: 'text',
          timeout: 60000,
        }
      );

      // Parse response headers (not request headers) from Zotero.HTTP.request
      const responseHeaders: Record<string, string> = {};
      if ((response as any).responseHeaders) {
        const headerStr = (response as any).responseHeaders as string;
        for (const line of headerStr.split('\n')) {
          const idx = line.indexOf(':');
          if (idx > 0) {
            responseHeaders[line.slice(0, idx).trim().toLowerCase()] = line.slice(idx + 1).trim();
          }
        }
      }

      return {
        ok: response.status >= 200 && response.status < 300,
        status: response.status || 200,
        statusText: response.statusText || 'OK',
        headers: {
          get: (name: string) => responseHeaders[name.toLowerCase()],
          has: (name: string) => name.toLowerCase() in responseHeaders,
          forEach: (callback: (value: string, name: string) => void) => {
            for (const [key, value] of Object.entries(responseHeaders)) {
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
    // Phase B: route to local provider when embedding.mode === 'local'.
    // Per CLAUDE.md (no provider ref caching in singletons), this is read
    // fresh on every call - the user can flip the mode mid-session.
    const mode = (getPrefDynamic('embedding.mode') as string) || 'api';
    if (mode === 'local') {
      const localProvider = (await import('../embedding/LocalEmbeddingProvider')).default;
      // Cache local embeddings with a model-scoped key so API and local
      // caches don't collide, and identical texts aren't re-inferred (ONNX
      // inference is ~50-200ms/call - skipping cached hits matters at scale).
      const localKey = this.getCacheKey(text, 'local:' + localProvider.name);
      const localCached = await this.cache.get(localKey) as { data?: { embedding?: number[] } } | null;
      if (localCached?.data?.embedding) {
        return localCached.data.embedding;
      }
      const embedding = await localProvider.embed(text);
      await this.cache.set(localKey, {
        embedding,
        model: localProvider.name,
        dimension: embedding.length,
        timestamp: Date.now(),
      });
      return embedding;
    }

    if (!this.embeddingModel) {
      throw new Error('Embedding model not initialized. Check OpenAI API key.');
    }

    // Generate cache key from text hash
    const cacheKey = this.getCacheKey(text);

    const cached = await this.cache.get(cacheKey) as { data?: { embedding?: number[] } } | null;
    if (cached && cached.data?.embedding) {
      return cached.data.embedding;
    }

    const MAX_EMBED_RETRIES = 2;
    for (let attempt = 0; attempt <= MAX_EMBED_RETRIES; attempt++) {
      try {
        const { embedding } = await embed({
          model: this.embeddingModel,
          value: text,
        });

        // Record estimated token usage (embed API does not return usage)
        try {
          const TokenUsageStore = require('./TokenUsageStore').default;
          const estimatedTokens = Math.ceil(text.length / 4);
          TokenUsageStore.record({
            feature: 'embedding',
            modelId: this.modelName,
            promptTokens: estimatedTokens,
            completionTokens: 0,
            totalTokens: estimatedTokens,
            isEstimated: true,
          });
        } catch { /* non-critical */ }

        await this.cache.set(cacheKey, {
          embedding,
          model: this.modelName,
          dimension: embedding.length,
          timestamp: Date.now(),
        });

        return embedding;
      } catch (error: any) {
        if (attempt < MAX_EMBED_RETRIES && isRecoverableError(error)) {
          const delay = getRetryDelay(error, attempt + 1);
          await Zotero.Promise.delay(delay);
          continue;
        }
        throw error instanceof Error ? error : new Error(String(error ?? 'Unknown error'));
      }
    }
    throw new Error('Unreachable');
  }

  /**
   * Generate embeddings for multiple texts concurrently.
   *
   * Uses a worker pool so cached/quick texts release their slot fast and
   * API-bound texts share concurrency. Each worker reuses embedText's
   * AICache lookup + retry logic — no behavior change per-text, only the
   * scheduling is parallel.
   *
   * @param texts - Array of texts to embed
   * @param concurrency - Max parallel embedText calls (default 5, safe for
   *                      OpenAI embedding RPM limits)
   * @returns Array of embedding vectors, same order as input
   */
  async embedBatch(texts: string[], concurrency = 5): Promise<number[][]> {
    if (texts.length === 0) return [];

    // Local model path is CPU-bound (ONNX inference) and LocalEmbeddingProvider's
    // first call lazily loads the pipeline — that load is NOT concurrency-safe
    // (multiple workers would each trigger pipelineFn). Serialize in local mode;
    // parallelism only helps the API path where requests are I/O-bound.
    const mode = (getPrefDynamic('embedding.mode') as string) || 'api';
    const effectiveConcurrency = mode === 'local' ? 1 : concurrency;

    const results: number[][] = new Array(texts.length);
    let cursor = 0;

    const worker = async () => {
      while (cursor < texts.length) {
        const i = cursor++;
        results[i] = await this.embedText(texts[i]);
      }
    };

    const workerCount = Math.min(effectiveConcurrency, texts.length);
    await Promise.all(
      Array.from({ length: workerCount }, () => worker()),
    );

    return results;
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

    // Batch fetch all embeddings in a single SQL query
    const allEmbeddings = await EmbeddingStore.getEmbeddingsForItems(itemIDs, this.modelName);

    const results: SimilarItem[] = [];
    for (const entry of allEmbeddings) {
      const similarity = cosineSimilarity(queryEmbedding, entry.embedding);
      if (similarity >= threshold) {
        results.push({ itemID: entry.itemId, similarity });
      }
    }

    // Sort by similarity (descending) and limit results
    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }

  /**
   * Store embedding for an item in EmbeddingStore
   *
   * @param itemID - Zotero item ID
   * @param embedding - Embedding vector to store
   * @param searchText - Optional search text for reference
   */
  async storeItemEmbedding(itemID: number, embedding: number[], searchText?: string): Promise<void> {
    await EmbeddingStore.storeEmbedding(itemID, embedding, this.modelName, searchText);
  }

  /**
   * Get embedding for an item from EmbeddingStore
   *
   * @param itemID - Zotero item ID
   * @returns Embedding vector or null if not cached
   */
  async getItemEmbedding(itemID: number): Promise<Float32Array | null> {
    return EmbeddingStore.getEmbedding(itemID, this.modelName);
  }

  private getCacheKey(text: string, modelName?: string): string {
    // Simple hash function for cache key
    let hash = 0;
    for (let i = 0; i < text.length; i++) {
      const char = text.charCodeAt(i);
      hash = ((hash << 5) - hash) + char;
      hash = hash & hash; // Convert to 32bit integer
    }
    return `ai:embedding:text:${Math.abs(hash)}:${modelName ?? this.modelName}`;
  }

  async clearCache(): Promise<void> {
    await EmbeddingStore.clearAll(this.modelName);
  }

  getModelInfo(): { name: string; dimension: number } {
    const mode = (getPrefDynamic('embedding.mode') as string) || 'api';
    if (mode === 'local') {
      // Sync lookup via shared LOCAL_MODEL_DIMENSIONS table (avoids loading
      // the model just to report dimension).
      const localName = (getPrefDynamic('embedding.local.model') as string)
        || DEFAULT_LOCAL_MODEL;
      return { name: localName, dimension: LOCAL_MODEL_DIMENSIONS[localName] ?? 384 };
    }
    return {
      name: this.modelName,
      dimension: 1536, // text-embedding-3-small dimension
    };
  }
}

export default new EmbeddingsManager();
