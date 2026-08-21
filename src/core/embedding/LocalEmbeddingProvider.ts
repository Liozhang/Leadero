/**
 * LocalEmbeddingProvider - on-device embedding via transformers.js.
 *
 * Loads the configured local model (default: multilingual-e5-small) from the
 * directory managed by ModelDownloadManager and runs feature-extraction via
 * @huggingface/transformers + ONNX Runtime Web. Output is mean-pooled and
 * L2-normalized. Uses WASM multi-threading when available.
 *
 * This is the default embedding path (zero-config local ONNX). ApiEmbeddingProvider is opt-in.
 * E5/BGE models automatically get "query: "/"passage: " prefixes.
 *
 * Zotero/XUL compatibility:
 * - Loaded via dynamic import (lazy, only when local mode is active)
 * - env.cacheDir points to {DataDir}/leadero/models so transformers.js
 *   finds the pre-downloaded files
 * - env.allowRemoteModels = false (we already downloaded locally)
 *
 * @module core/embedding/LocalEmbeddingProvider
 */

import type { EmbeddingProvider, EmbedMode } from "./EmbeddingProvider";
import { LOCAL_MODEL_DIMENSIONS, DEFAULT_LOCAL_MODEL, requiresE5Prefix } from "./EmbeddingProvider";
import { getPrefDynamic } from "../../utils/prefs";
import { toErrorMessage } from "../../utils/error";
import ModelDownloadManager from "./ModelDownloadManager";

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
  private cachedPipeline: any = null;
  private currentModelName = "";

  // M-22: in-flight pipeline load — concurrent embed() calls for the same
  // model previously each ran pipelineFn(); the last assignment overwrote
  // (and leaked) every earlier pipeline's ONNX session.
  private pipelineLoading: Promise<any> | null = null;
  private loadingModelName = "";

  /**
   * True only when the ONNX pipeline is already loaded in memory AND points
   * at the currently-configured model. Model file existence is checked
   * separately by ModelDownloadManager.isModelDownloaded (used by the pref
   * UI); this method only reports the in-memory state.
   */
  isReady(): boolean {
    return this.cachedPipeline !== null && this.currentModelName === this.name;
  }

  async embed(text: string, mode: EmbedMode = 'passage'): Promise<number[]> {
    // E5-family models require "query: " / "passage: " prefixes for asymmetric
    // retrieval quality. Symmetric models (MiniLM, mpnet) ignore the prefix.
    const prefixedText = requiresE5Prefix(this.name)
      ? `${mode === 'query' ? 'query: ' : 'passage: '}${text}`
      : text;

    // Step 1: lazy-load transformers.js (optional peer dep)
    let pipelineFn: typeof import("@huggingface/transformers").pipeline;
    let env: typeof import("@huggingface/transformers").env;
    try {
      const transformers = await import("@huggingface/transformers");
      pipelineFn = transformers.pipeline;
      env = transformers.env;
    } catch (e: any) {
      throw new Error(
        "LocalEmbeddingProvider requires @huggingface/transformers. " +
          "Run `npm install @huggingface/transformers` in the plugin source, rebuild, " +
          "then restart Zotero. Original error: " + (toErrorMessage(e)),
        { cause: e },
      );
    }

    // Step 2: load (or reload) pipeline if model changed
    const modelName = this.name;
    if (!this.cachedPipeline || this.currentModelName !== modelName) {
      // M-22: same-model concurrent loads share one in-flight promise.
      if (this.pipelineLoading && this.loadingModelName === modelName) {
        this.cachedPipeline = await this.pipelineLoading;
        this.currentModelName = modelName;
      } else {
        const modelDir = ModelDownloadManager.getModelDir(modelName);
        // transformers.js expects cacheDir to be the PARENT of the model dir
        // (it appends modelName itself). Our layout:
        //   {DataDir}/leadero/models/{modelName}/...
        // so cacheDir = {DataDir}/leadero/models
        const cacheDir = PathUtils.parent(modelDir);


        (env as any).cacheDir = cacheDir;

        (env as any).allowRemoteModels = false;

        (env as any).allowLocalModels = true;

        // WASM multi-threading: 2-3x speedup for CPU inference. Cap at 4 to
        // avoid starving the main thread on low-core machines.
        const hwThreads = (navigator as any).hardwareConcurrency ?? 4;
        const numThreads = Math.max(1, Math.min(hwThreads, 4));
        (env as any).backends ??= {};
        (env as any).backends.onnx ??= {};
        (env as any).backends.onnx.wasm = { numThreads };

        this.loadingModelName = modelName;
        // M-22: capture the promise locally — a concurrent different-model
        // load could reassign this.pipelineLoading before we await it.
        const loadPromise = pipelineFn("feature-extraction", modelName, {
          device: "cpu",
        });
        this.pipelineLoading = loadPromise;
        try {
          this.cachedPipeline = await loadPromise;
          this.currentModelName = modelName;
        } catch (e: any) {
          this.cachedPipeline = null;
          throw new Error(
            "Failed to load local embedding model '" + modelName + "'. " +
              "Ensure the model is downloaded (Settings -> Semantic & Vision -> Download Model). " +
              "Original error: " + (toErrorMessage(e)),
            { cause: e },
          );
        } finally {
          // M-22: clear the in-flight marker whether the load succeeded or
          // failed (a later embed() must be able to retry the load).
          this.pipelineLoading = null;
        }
      }
    }

    // Step 3: run inference (mean pool + L2 normalize)
    try {
      const output = await this.cachedPipeline(prefixedText, {
        pooling: "mean",
        normalize: true,
      });
      // output.data may be Float32Array or number[] depending on transformers.js version
      return Array.from(output.data as Float32Array);
    } catch (e: any) {
      throw new Error(
        "Local embedding inference failed for model '" + modelName + "': " +
          (toErrorMessage(e)),
        { cause: e },
      );
    }
  }

  dispose(): void {
    // Call pipeline.dispose?.() if available — transformers.js pipelines
    // wrap ONNX Runtime Web InferenceSessions whose WASM memory is only
    // released when session.release() runs (typically via dispose()).
    // Just nulling the JS reference leaves the WASM heap alive until GC
    // eventually collects it, which can be many major cycles — meaning
    // users flipping modes repeatedly see cumulative memory growth.
    const pipe = this.cachedPipeline as any;
    if (pipe && typeof pipe.dispose === "function") {
      try {
        const r = pipe.dispose();
        // dispose may be sync (void) or async (Promise<void>) — accept both
        if (r && typeof (r as Promise<void>).catch === "function") {
          (r as Promise<void>).catch(() => { /* best-effort */ });
        }
      } catch (e) {         Zotero.debug("[Leadero] LocalEmbeddingProvider: " + e);  /* best-effort */ }
    }
    this.cachedPipeline = null;
    this.currentModelName = "";
    // M-22: drop in-flight markers too — a dispose during a pending load must
    // force the next embed() to start a fresh pipelineFn() call.
    this.pipelineLoading = null;
    this.loadingModelName = "";
  }
}

export default new LocalEmbeddingProvider();
