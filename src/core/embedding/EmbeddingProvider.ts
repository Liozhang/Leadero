/**
 * EmbeddingProvider - common interface for API-based and local embeddings.
 *
 * Implementations:
 * - ApiEmbeddingProvider (existing, via Vercel AI SDK + OpenAI-compatible APIs)
 * - LocalEmbeddingProvider (transformers.js + ONNX, optional - downloaded on demand)
 *
 * Used by EmbeddingsManager which dynamically resolves provider per-call
 * based on the `embedding.mode` preference (CLAUDE.md: no provider ref caching).
 */

export interface EmbeddingProvider {
  /** Provider identifier (e.g., "text-embedding-3-small", "Xenova/all-MiniLM-L6-v2") */
  readonly name: string;

  /** Output vector dimension */
  readonly dimension: number;

  /** True for local providers (no API key, runs on device) */
  readonly isLocal: boolean;

  /**
   * Returns true if the provider can embed right now
   * (API key configured / model file loaded).
   */
  isReady(): boolean;

  /** Generate embedding for a single text */
  embed(text: string): Promise<number[]>;

  /** Optional: release resources (e.g., unload ONNX session) */
  dispose?(): void | Promise<void>;
}

/**
 * Known local model metadata. Single source of truth used by both
 * LocalEmbeddingProvider (runtime) and EmbeddingsManager.getModelInfo
 * (sync dimension lookup without loading the model).
 *
 * Add new local models here when adding them to ModelDownloadManager.AVAILABLE_MODELS.
 */
export const LOCAL_MODEL_DIMENSIONS: Record<string, number> = {
  "Xenova/all-MiniLM-L6-v2": 384,
  "Xenova/paraphrase-multilingual-mpnet-base-v2": 768,
  "Xenova/multilingual-e5-large": 1024,
};

/** Default local model id when embedding.local.model pref is unset. */
export const DEFAULT_LOCAL_MODEL = "Xenova/all-MiniLM-L6-v2";
