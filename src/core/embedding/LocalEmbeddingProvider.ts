/**
 * LocalEmbeddingProvider - on-device embedding via transformers.js (Phase B-4).
 *
 * Stub implementation: embed() throws NotImplemented until transformers.js is
 * wired up. EmbeddingsManager routes here when embedding.mode === "local" so
 * the entire UI + preference flow is testable end-to-end before the actual
 * ONNX runtime integration lands.
 *
 * Phase B-4 will:
 * - dynamic import('@xenova/transformers') pipeline('feature-extraction', name)
 * - run mean pooling + L2 normalize
 * - cache embeddings in a process-local LRU (separate from AICache which is
 *   keyed by API model name)
 *
 * @module core/embedding/LocalEmbeddingProvider
 */

import type { EmbeddingProvider } from "./EmbeddingProvider";
import { getPrefDynamic } from "../../utils/prefs";

/**
 * Hard-coded dimensions for known local models.
 * Avoids needing to load the model just to report dimension (which
 * EmbeddingsManager.getModelInfo exposes synchronously).
 */
const LOCAL_MODEL_DIMENSIONS: Record<string, number> = {
  "Xenova/all-MiniLM-L6-v2": 384,
};

const DEFAULT_LOCAL_MODEL = "Xenova/all-MiniLM-L6-v2";

class LocalEmbeddingProvider implements EmbeddingProvider {
  readonly isLocal = true;

  get name(): string {
    return (getPrefDynamic("embedding.local.model") as string) || DEFAULT_LOCAL_MODEL;
  }

  get dimension(): number {
    return LOCAL_MODEL_DIMENSIONS[this.name] ?? 384;
  }

  /**
   * Quick readiness check. Actual download status is checked async by
   * ModelDownloadManager.isModelDownloaded (used by prefEvents UI).
   * Returns true so the routing path is exercised; embed() itself
   * will throw if the model isn't actually wired up yet.
   */
  isReady(): boolean {
    return true;
  }

  async embed(_text: string): Promise<number[]> {
    // Phase B-4 will replace this with transformers.js pipeline call.
    throw new Error(
      "LocalEmbeddingProvider.embed() not implemented yet (Phase B-4 pending). " +
      "Set embedding.mode to 'api' in preferences to use the cloud API.",
    );
  }
}

export default new LocalEmbeddingProvider();
