/**
 * EmbeddingsManager - Vector embeddings for semantic search
 *
 * Manages text embeddings using local ONNX models via transformers.js.
 * All embedding computation runs on-device; no external API calls.
 *
 * @module core/ai/EmbeddingsManager
 */

import AICache from '../cache/AICache';
import EmbeddingStore from '../search/EmbeddingStore';

import { cosineSimilarity } from '../../utils/cosineSimilarity';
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
 * Handles text vectorization and similarity-based search using local ONNX models.
 */
export class EmbeddingsManager {
  private cache = AICache;

  /**
   * Generate embedding for text
   * Checks cache first before calling ONNX inference
   *
   * @param text - The text to embed
   * @returns The embedding vector
   */
  async embedText(text: string): Promise<number[]> {
    const localProvider = (await import('../embedding/LocalEmbeddingProvider')).default;
    // Cache local embeddings with a model-scoped key so different
    // models don't collide, and identical texts aren't re-inferred
    // (ONNX inference is ~50-200ms/call — skipping cached hits matters at scale).
    const localKey = this.getCacheKey(text, localProvider.name);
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

  /**
   * Generate embeddings for multiple texts sequentially.
   *
   * Local ONNX inference is CPU-bound and LocalEmbeddingProvider's
   * first call lazily loads the pipeline — that load is NOT concurrency-safe
   * (multiple workers would each trigger pipelineFn). Always serialize.
   *
   * @param texts - Array of texts to embed
   * @returns Array of embedding vectors, same order as input
   */
  async embedBatch(texts: string[]): Promise<number[][]> {
    if (texts.length === 0) return [];

    const results: number[][] = new Array(texts.length);
    for (let i = 0; i < texts.length; i++) {
      results[i] = await this.embedText(texts[i]);
    }

    return results;
  }

  /**
   * Calculate Euclidean distance between two embeddings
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
   */
  async findSimilarItems(
    query: string,
    itemIDs: number[],
    threshold = 0.75,
    topK = 5
  ): Promise<SimilarItem[]> {
    const queryEmbedding = await this.embedText(query);
    const modelInfo = this.getModelInfo();

    const allEmbeddings = await EmbeddingStore.getEmbeddingsForItems(itemIDs, modelInfo.name);

    const results: SimilarItem[] = [];
    for (const entry of allEmbeddings) {
      const similarity = cosineSimilarity(queryEmbedding, entry.embedding);
      if (similarity >= threshold) {
        results.push({ itemID: entry.itemId, similarity });
      }
    }

    return results
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, topK);
  }

  /**
   * Store embedding for an item in EmbeddingStore
   */
  async storeItemEmbedding(itemID: number, embedding: number[], searchText?: string): Promise<void> {
    const modelInfo = this.getModelInfo();
    await EmbeddingStore.storeEmbedding(itemID, embedding, modelInfo.name, searchText);
  }

  /**
   * Get embedding for an item from EmbeddingStore
   */
  async getItemEmbedding(itemID: number): Promise<Float32Array | null> {
    const modelInfo = this.getModelInfo();
    return EmbeddingStore.getEmbedding(itemID, modelInfo.name);
  }

  private getCacheKey(text: string, modelName: string): string {
    const utils = Zotero.Utilities as any;
    const hash = utils?.Internal?.md5
      ? utils.Internal.md5(text)
      : utils?.sha1?.(text) ?? String(text.length);
    return `ai:embedding:text:${hash}:${modelName}`;
  }

  async clearCache(): Promise<void> {
    const modelInfo = this.getModelInfo();
    await EmbeddingStore.clearAll(modelInfo.name);
  }

  getModelInfo(): { name: string; dimension: number } {
    const localName = (getPrefDynamic('embedding.local.model') as string)
      || DEFAULT_LOCAL_MODEL;
    return { name: localName, dimension: LOCAL_MODEL_DIMENSIONS[localName] ?? 384 };
  }
}

export default new EmbeddingsManager();
