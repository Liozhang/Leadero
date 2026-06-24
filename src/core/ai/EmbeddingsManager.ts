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
 * Build a fetch-compatible function that routes through Zotero.HTTP.request.
 *
 * The OpenAI SDK expects a Node/browser-style fetch; Zotero's Gecko environment
 * may not have a global fetch that behaves correctly (headers parsing, binary
 * bodies, etc). This adapter wraps Zotero.HTTP.request into a Response object.
 *
 * Shared between the cloud-API path (initializeModel) and the local-server
 * path (embedViaLocalServer) so both produce identical request semantics.
 */
export function createZoteroFetch(): (url: string, options?: RequestInit) => Promise<Response> {
  return async (url: string, options: RequestInit = {}): Promise<Response> => {
    const method = options.method || 'GET';
    const headers = (options.headers as Record<string, string>) || {};
    const body = options.body as string | undefined;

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
}

/**
 * Default configurations for OpenAI-compatible local embedding servers.
 *
 * All three expose /v1/embeddings and accept the standard OpenAI request
 * shape, so the only differences are baseURL and the model id they expose.
 * Users can override baseUrl/model via embedding.server.* prefs.
 */
const LOCAL_SERVER_DEFAULTS: Record<string, {
  baseUrl: string;
  model: string;
  label: string;
  /** Output dimension of the default model. Used by getModelInfo() so
   *  callers that need the dimension before the first embed() call (e.g.
   *  PdfChunkStore.ensureIndex pre-allocation) get a sensible value.
   *  0 means "unknown" (user must override the model pref to something
   *  with a known dimension). */
  defaultDimension: number;
}> = {
  ollama: {
    baseUrl: 'http://localhost:11434/v1',
    model: 'nomic-embed-text',
    label: 'Ollama',
    defaultDimension: 768, // nomic-embed-text
  },
  vllm: {
    baseUrl: 'http://localhost:8000/v1',
    model: 'BAAI/bge-large-en-v1.5',
    label: 'vLLM',
    defaultDimension: 1024, // bge-large-en-v1.5
  },
  llamacpp: {
    baseUrl: 'http://localhost:8080/v1',
    model: 'default',
    label: 'llama.cpp',
    defaultDimension: 0, // unknown — user must override model pref
  },
};

/**
 * Embeddings Manager
 * Handles text vectorization and similarity-based search
 */
export class EmbeddingsManager {
  private modelName = 'text-embedding-3-small';
  private cache = AICache;

  constructor() {
    this.resolveModelName();
  }

  /** Refresh modelName from ConfigManager (no provider ref cached). */
  private resolveModelName(): void {
    try {
      const embeddingModelId = ConfigManager.getModelForFeature('embedding');
      if (embeddingModelId) {
        this.modelName = embeddingModelId;
      }
    } catch { /* ConfigManager may not be ready yet */ }
  }

  /** Build a fresh provider+model instance for the cloud API path.
   *  Called on every embedText invocation — never cached, per CLAUDE.md
   *  "singletons must not cache provider references". */
  private createCloudModel(): { model: any; apiKey: string; baseUrl: string } | null {
    let apiKey = '';
    let baseUrl = '';

    try {
      this.resolveModelName();
      const config = ConfigManager.getModelFullConfig(this.modelName);
      if (config) {
        apiKey = config.provider.apiKey || '';
        baseUrl = config.provider.baseUrl || '';
      }
    } catch { /* ConfigManager may not be ready yet */ }

    if (!apiKey) {
      return null;
    }

    const provider = createOpenAI({
      apiKey,
      baseURL: baseUrl || undefined,
      fetch: createZoteroFetch() as any,
    });

    return { model: provider(this.modelName), apiKey, baseUrl };
  }

  /**
   * Generate embedding for text
   * Checks cache first before calling API
   *
   * @param text - The text to embed
   * @returns The embedding vector
   */
  async embedText(text: string): Promise<number[]> {
    // Phase B/C: route based on embedding.mode.
    // Per CLAUDE.md (no provider ref caching in singletons), this is read
    // fresh on every call - the user can flip the mode mid-session.
    const mode = (getPrefDynamic('embedding.mode') as string) || 'api';
    if (mode === 'local') {
      const localProvider = (await import('../embedding/LocalEmbeddingProvider')).default;
      // Cache local embeddings with a model-scoped key so API and local
      // caches don't collide, and identical texts aren't re-inferred (ONNX
      // inference is ~50-200ms/call - skipping cached hits matters at scale).
      const localKey = this.getCacheKey(text, 'local:' + localProvider.name);
      // AICache.get<T>() returns entry.value as T directly (no .data wrapper);
      // cache.set stores the object as-is, so read .embedding off the result.
      const localCached = await this.cache.get<{ embedding?: number[] }>(localKey);
      if (localCached?.embedding) {
        return localCached.embedding;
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

    // Phase C: OpenAI-compatible local servers (Ollama, vLLM, llama.cpp)
    if (LOCAL_SERVER_DEFAULTS[mode]) {
      return this.embedViaLocalServer(text, mode);
    }

    // Cloud API path: build a fresh model instance every call
    const cloudModel = this.createCloudModel();
    if (!cloudModel) {
      throw new Error('Embedding model not initialized. Check AI model settings for embedding.');
    }

    // Generate cache key from text hash
    const cacheKey = this.getCacheKey(text);

    const cached = await this.cache.get<{ embedding?: number[] }>(cacheKey);
    if (cached?.embedding) {
      return cached.embedding;
    }

    const MAX_EMBED_RETRIES = 2;
    for (let attempt = 0; attempt <= MAX_EMBED_RETRIES; attempt++) {
      try {
        const { embedding } = await embed({
          model: cloudModel.model,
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
    // Use Zotero's built-in hash to avoid 32-bit hash collisions
    const utils = Zotero.Utilities as any;
    const hash = utils?.Internal?.md5
      ? utils.Internal.md5(text)
      : utils?.sha1?.(text) ?? String(text.length);
    return `ai:embedding:text:${hash}:${modelName ?? this.modelName}`;
  }

  async clearCache(): Promise<void> {
    await EmbeddingStore.clearAll(this.modelName);
  }

  /**
   * Resolve config for an OpenAI-compatible local embedding server.
   *
   * Reads embedding.server.baseUrl / .model prefs (user overrides) with
   * sensible per-backend defaults (Ollama 11434, vLLM 8000, llama.cpp 8080).
   * API key is "not-required" by default — most local servers don't check,
   * but the field exists in case someone runs vLLM behind an auth proxy.
   */
  private getLocalServerConfig(mode: string): { baseUrl: string; model: string; apiKey: string } {
    const def = LOCAL_SERVER_DEFAULTS[mode] || LOCAL_SERVER_DEFAULTS.ollama;
    return {
      baseUrl: (getPrefDynamic('embedding.server.baseUrl') as string) || def.baseUrl,
      model: (getPrefDynamic('embedding.server.model') as string) || def.model,
      apiKey: (getPrefDynamic('embedding.server.apiKey') as string) || 'not-required',
    };
  }

  /**
   * Embed text via an OpenAI-compatible local server (Ollama/vLLM/llama.cpp).
   *
   * All three expose POST /v1/embeddings with the standard OpenAI request
   * shape, so we reuse the Vercel AI SDK's embed() + createOpenAI() — just
   * with a different baseURL and a placeholder API key.
   *
   * Cache key is scoped by mode + baseUrl + model to prevent collisions
   * across server types or model swaps.
   */
  private async embedViaLocalServer(text: string, mode: string): Promise<number[]> {
    const { baseUrl, model, apiKey } = this.getLocalServerConfig(mode);

    // Cache check first (local inference still costs ~50ms network RTT)
    const cacheKey = this.getCacheKey(text, `server:${mode}:${baseUrl}:${model}`);
    const cached = await this.cache.get<{ embedding?: number[] }>(cacheKey);
    if (cached?.embedding) {
      return cached.embedding;
    }

    try {
      const provider = createOpenAI({
        apiKey,
        baseURL: baseUrl,
        fetch: createZoteroFetch() as any,
      });
      const embeddingModel = provider.embedding(model);
      const { embedding } = await embed({
        model: embeddingModel,
        value: text,
      });

      await this.cache.set(cacheKey, {
        embedding,
        model: `${mode}:${model}`,
        dimension: embedding.length,
        timestamp: Date.now(),
      });
      return embedding;
    } catch (e: any) {
      const label = LOCAL_SERVER_DEFAULTS[mode]?.label ?? mode;
      throw new Error(
        `${label} embedding failed at ${baseUrl}. ` +
          `Ensure the server is running and exposes model "${model}" on /v1/embeddings. ` +
          `Original error: ${e?.message || String(e)}`,
      );
    }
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
    if (LOCAL_SERVER_DEFAULTS[mode]) {
      // Local server: dimension is the configured model's known output dim.
      // 0 means "unknown" (e.g. llama.cpp with placeholder model); callers
      // that need a real dimension must wait for the first embed() return.
      const cfg = this.getLocalServerConfig(mode);
      const def = LOCAL_SERVER_DEFAULTS[mode];
      // User may have overridden the model pref — in that case the
      // defaultDimension no longer applies and we fall back to 0.
      const dimension = cfg.model === def.model ? def.defaultDimension : 0;
      return { name: `${mode}:${cfg.model}`, dimension };
    }
    return {
      name: this.modelName,
      dimension: 1536, // text-embedding-3-small dimension
    };
  }
}

export default new EmbeddingsManager();
