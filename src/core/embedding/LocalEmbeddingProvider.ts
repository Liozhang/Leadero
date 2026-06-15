/**
 * LocalEmbeddingProvider - on-device embedding via transformers.js.
 *
 * Loads MiniLM (or other configured model) from the local directory managed
 * by ModelDownloadManager and runs feature-extraction via transformers.js
 * + ONNX Runtime Web. Output is mean-pooled and L2-normalized to match
 * standard sentence-embedding conventions.
 *
 * Optional peer dependency: @xenova/transformers. Not installed by default;
 * users opt-in via `npm install @xenova/transformers`. embed() surfaces a
 * clear error message if the module is missing.
 *
 * Zotero/XUL compatibility:
 * - Loaded via dynamic import (lazy, only when local mode is active)
 * - env.cacheDir points to {DataDir}/leadero/models so transformers.js
 *   finds the pre-downloaded files
 * - env.allowRemoteModels = false (we already downloaded locally)
 *
 * @module core/embedding/LocalEmbeddingProvider
 */

import type { EmbeddingProvider } from "./EmbeddingProvider";
import type { Pipeline } from "@xenova/transformers";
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
   * Cached pipeline instance. Reused across embed() calls until either:
   * - The configured model name changes (forces reload)
   * - dispose() is called
   */
  private cachedPipeline: Pipeline | null = null;
  private currentModelName = "";

  /**
   * Quick readiness check. Actual download status is checked async by
   * ModelDownloadManager.isModelDownloaded (used by prefEvents UI).
   */
  isReady(): boolean {
    return true;
  }

  async embed(text: string): Promise<number[]> {
    // Step 1: lazy-load transformers.js (optional peer dep)
    let pipelineFn: typeof import("@xenova/transformers").pipeline;
    let env: typeof import("@xenova/transformers").env;
    try {
      const transformers = await import("@xenova/transformers");
      pipelineFn = transformers.pipeline;
      env = transformers.env;
    } catch (e: any) {
      throw new Error(
        "LocalEmbeddingProvider requires @xenova/transformers. " +
          "Run `npm install @xenova/transformers` in the plugin source, rebuild, " +
          "then restart Zotero. Original error: " + (e?.message || String(e)),
      );
    }

    // Step 2: load (or reload) pipeline if model changed
    const modelName = this.name;
    if (!this.cachedPipeline || this.currentModelName !== modelName) {
      const ModelDownloadManager = (await import("./ModelDownloadManager")).default;
      const modelDir = ModelDownloadManager.getModelDir(modelName);
      // transformers.js expects cacheDir to be the PARENT of the model dir
      // (it appends modelName itself). Our layout:
      //   {DataDir}/leadero/models/{modelName}/...
      // so cacheDir = {DataDir}/leadero/models
      const cacheDir = PathUtils.parent(modelDir);

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (env as any).cacheDir = cacheDir;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (env as any).allowRemoteModels = false;
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      (env as any).allowLocalModels = true;

      try {
        this.cachedPipeline = await pipelineFn("feature-extraction", modelName, {
          device: "cpu",
        });
        this.currentModelName = modelName;
      } catch (e: any) {
        this.cachedPipeline = null;
        throw new Error(
          "Failed to load local embedding model '" + modelName + "'. " +
            "Ensure the model is downloaded (Settings -> Semantic & Vision -> Download Model). " +
            "Original error: " + (e?.message || String(e)),
        );
      }
    }

    // Step 3: run inference (mean pool + L2 normalize)
    try {
      const output = await this.cachedPipeline(text, {
        pooling: "mean",
        normalize: true,
      });
      // output.data may be Float32Array or number[] depending on transformers.js version
      return Array.from(output.data as Float32Array);
    } catch (e: any) {
      throw new Error(
        "Local embedding inference failed for model '" + modelName + "': " +
          (e?.message || String(e)),
      );
    }
  }

  dispose(): void {
    this.cachedPipeline = null;
    this.currentModelName = "";
  }
}

export default new LocalEmbeddingProvider();
