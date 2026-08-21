/**
 * ModelDownloadManager - download local embedding models with multi-mirror fallback.
 *
 * Downloads all files required by transformers.js (config.json, tokenizer.json,
 * onnx/model_*.onnx) from HuggingFace with automatic fallback to mirrors
 * (hf-mirror.com for users in regions where HF is slow/blocked).
 *
 * Storage: {Zotero.DataDirectory.dir}/leadero/models/{modelName}/
 *
 * Resumability: skipped files are detected and skipped on retry (no Range header
 * yet - large model files are downloaded whole; if interrupted mid-file, the
 * partial .onnx is discarded by Zotero.HTTP.request's binary mode and re-fetched).
 *
 * @module core/embedding/ModelDownloadManager
 */

import { LEADERO_HTTP_HEADERS } from "../../utils/httpHeaders";
import { toErrorMessage } from "../../utils/error";

export interface ModelFile {
  /** Relative path within model directory (e.g., "onnx/model_quantized.onnx") */
  path: string;
  /** SHA256 hex string; absent = skip verification (deferred to a later commit) */
  sha256?: string;
  /** Optional expected size hint for progress display */
  expectedSize?: number;
}

export interface ModelSource {
  /** Mirror display name (e.g., "HuggingFace", "HF-Mirror", "ModelScope") */
  name: string;
  /**
   * Build full download URL from model id and file path.
   *
   * Different mirrors use different URL conventions:
   * - HuggingFace / hf-mirror: /resolve/main/
   * - ModelScope: /resolve/master/
   */
  buildUrl: (modelName: string, filePath: string) => string;
}

export interface ModelManifest {
  /** HuggingFace-style model id (e.g., "Xenova/all-MiniLM-L6-v2") */
  name: string;
  /** User-facing display name */
  displayName: string;
  /** Output embedding dimension */
  dimension: number;
  /** Whether this model is CPU-friendly (under ~100MB) */
  cpuFriendly: boolean;
  /** Files required to load the model locally */
  files: ModelFile[];
}

export interface DownloadProgress {
  /** File path being downloaded */
  file: string;
  /** Mirror currently being tried */
  mirror?: string;
  /** Bytes downloaded (whole-file since we don't stream yet) */
  downloadedBytes: number;
  /** Total bytes (0 if unknown) */
  totalBytes: number;
  /** Percent 0-100 */
  percent: number;
  /** True when this file is complete */
  completed: boolean;
  /** Optional status message (e.g. "mirror-failed") */
  message?: string;
}

export type ProgressCallback = (progress: DownloadProgress) => void;

const EMBEDDING_MODELS_SUBDIR = "leadero/models";

/**
 * Available local embedding models (the DEFAULT embedding path when embedding.mode="local").
 * Default: multilingual-e5-small (384-dim, bilingual ZH+EN, ~120MB).
 */
export const AVAILABLE_MODELS: ModelManifest[] = [
  {
    name: "Xenova/multilingual-e5-small",
    displayName: "E5 Small (384-dim, ~120MB quantized, multilingual ZH+EN) — recommended",
    dimension: 384,
    cpuFriendly: true,
    files: [
      { path: "config.json" },
      { path: "tokenizer.json" },
      { path: "tokenizer_config.json" },
      { path: "special_tokens_map.json" },
      { path: "sentencepiece.bpe.model", expectedSize: 5_320_000 },
      { path: "onnx/model_quantized.onnx", expectedSize: 120_000_000 },
    ],
  },
  {
    name: "Xenova/all-MiniLM-L6-v2",
    displayName: "MiniLM L6 v2 (384-dim, ~22MB quantized, English only)",
    dimension: 384,
    cpuFriendly: true,
    files: [
      { path: "config.json" },
      { path: "tokenizer.json" },
      { path: "tokenizer_config.json" },
      { path: "special_tokens_map.json" },
      { path: "onnx/model_quantized.onnx", expectedSize: 22_500_000 },
    ],
  },
  {
    name: "Xenova/paraphrase-multilingual-mpnet-base-v2",
    displayName: "MPNet Base v2 (768-dim, ~280MB quantized, multilingual)",
    dimension: 768,
    cpuFriendly: false,
    files: [
      { path: "config.json" },
      { path: "tokenizer.json" },
      { path: "tokenizer_config.json" },
      { path: "special_tokens_map.json" },
      { path: "sentencepiece.bpe.model", expectedSize: 5_320_000 },
      { path: "onnx/model_quantized.onnx", expectedSize: 292_000_000 },
    ],
  },
  {
    name: "Xenova/multilingual-e5-large",
    displayName: "E5 Large (1024-dim, ~560MB quantized, multilingual)",
    dimension: 1024,
    cpuFriendly: false,
    files: [
      { path: "config.json" },
      { path: "tokenizer.json" },
      { path: "tokenizer_config.json" },
      { path: "special_tokens_map.json" },
      { path: "sentencepiece.bpe.model", expectedSize: 5_320_000 },
      { path: "quant_config.json" },
      { path: "onnx/model_quantized.onnx", expectedSize: 589_000_000 },
    ],
  },
];

/**
 * Default mirror order. Tried sequentially per file until one succeeds.
 *
 * - HuggingFace: canonical source, fastest globally but slow/blocked in CN
 * - HF-Mirror: community CN mirror of HuggingFace, same URL shape
 * - ModelScope: Alibaba-hosted CN registry, different URL convention;
 *   may not mirror every Xenova model — 404s fall through to next mirror
 */
export const DEFAULT_MIRRORS: ModelSource[] = [
  {
    name: "HuggingFace",
    buildUrl: (m, f) => `https://huggingface.co/${m}/resolve/main/${f}`,
  },
  {
    name: "HF-Mirror",
    buildUrl: (m, f) => `https://hf-mirror.com/${m}/resolve/main/${f}`,
  },
  {
    name: "ModelScope",
    buildUrl: (m, f) => `https://modelscope.cn/models/${m}/resolve/master/${f}`,
  },
];

class ModelDownloadManager {
  /**
   * Local directory path for a model.
   * Format: {DataDirectory}/leadero/models/{modelName}
   */
  getModelDir(modelName: string): string {
    const dataDir = Zotero.DataDirectory.dir;
    if (!dataDir) {
      throw new Error("Data directory not initialized — cannot resolve model storage path");
    }
    // Split path segments by "/" so PathUtils.join receives clean components.
    // nsIFile.initWithPath on Windows rejects "/" in path components
    // (NS_ERROR_FILE_UNRECOGNIZED_PATH).
    const parts = [
      dataDir,
      ...EMBEDDING_MODELS_SUBDIR.split("/"),
      ...modelName.split("/"),
    ];
    return PathUtils.join(...parts);
  }

  /**
   * Get the manifest for a model, or null if unknown.
   */
  getManifest(modelName: string): ModelManifest | null {
    return AVAILABLE_MODELS.find((m) => m.name === modelName) ?? null;
  }

  /**
   * Check if a model is fully downloaded (all files exist on disk).
   */
  async isModelDownloaded(modelName: string): Promise<boolean> {
    const manifest = this.getManifest(modelName);
    if (!manifest) return false;

    const modelDir = this.getModelDir(modelName);
    for (const file of manifest.files) {
      const filePath = PathUtils.join(modelDir, ...file.path.split("/"));
      try {
        const exists = await IOUtils.exists(filePath);
        if (!exists) return false;
      } catch (e) {
        Zotero.debug("[Leadero] ModelDownloadManager: " + e);
        return false;
      }
    }
    return true;
  }

  /**
   * Download a model from multiple mirrors with fallback.
   *
   * Already-downloaded files are skipped silently. If any file fails on all
   * mirrors, the operation aborts and returns success=false.
   */
  async downloadModel(
    modelName: string,
    onProgress?: ProgressCallback,
  ): Promise<{ success: boolean; error?: string }> {
    const manifest = this.getManifest(modelName);
    if (!manifest) {
      return { success: false, error: `Unknown model: ${modelName}` };
    }

    const modelDir = this.getModelDir(modelName);
    await IOUtils.makeDirectory(modelDir);

    for (const file of manifest.files) {
      const filePath = PathUtils.join(modelDir, ...file.path.split("/"));

      // Ensure parent subdir exists (e.g., onnx/)
      const parentDir = PathUtils.parent(filePath);
      if (parentDir) {
        try {
          if (!(await IOUtils.exists(parentDir))) {
            await IOUtils.makeDirectory(parentDir);
          }
        } catch (e) {
          Zotero.debug("[Leadero] ModelDownloadManager: " + e);
          // may already exist, ignore
        }
      }

      // Skip if already downloaded
      if (await IOUtils.exists(filePath)) {
        if (onProgress) {
          onProgress({
            file: file.path,
            downloadedBytes: 0,
            totalBytes: 0,
            percent: 100,
            completed: true,
          });
        }
        continue;
      }

      let lastError = "";
      let downloaded = false;

      for (const mirror of DEFAULT_MIRRORS) {
        const url = mirror.buildUrl(manifest.name, file.path);
        try {
          if (onProgress) {
            onProgress({
              file: file.path,
              mirror: mirror.name,
              downloadedBytes: 0,
              totalBytes: file.expectedSize ?? 0,
              percent: 0,
              completed: false,
            });
          }

          await this.downloadFile(url, filePath, file, mirror.name, onProgress);
          downloaded = true;
          break;
        } catch (e: any) {
          lastError = `${mirror.name}: ${toErrorMessage(e)}`;
          // Notify UI about mirror failure before trying the next one
          if (onProgress) {
            onProgress({
              file: file.path,
              mirror: mirror.name,
              downloadedBytes: 0,
              totalBytes: 0,
              percent: 0,
              completed: false,
              message: "mirror-failed",
            });
          }
        }
      }

      if (!downloaded) {
        return {
          success: false,
          error: `Failed to download ${file.path} from all mirrors. Last error: ${lastError}`,
        };
      }
    }

    return { success: true };
  }

  private async downloadFile(
    url: string,
    destPath: string,
    file: ModelFile,
    mirrorName: string,
    onProgress?: ProgressCallback,
  ): Promise<void> {
    // Size-based timeout per mirror attempt:
    // - Small files (configs, tokenizers) get 30 s — no need to wait 30 min
    //   if the mirror is unreachable.
    // - Large files (quantized ONNX) get 10 min per mirror, 30 min total
    //   across 3 mirrors.
    const timeout = (file.expectedSize ?? 0) > 5_000_000 ? 600_000 : 30_000;

    // errorDelayMax: 0 disables Zotero.HTTP's built-in 5xx retry loop
    // (default 1 hour) so we fall through to the next mirror immediately.
    // requestObserver receives the XHR after open() / before send(), letting
    // us attach an onprogress listener for real-time download progress.
    // `as any` is required because Zotero's typings don't expose these options.
    const response = await Zotero.HTTP.request("GET", url, {
      headers: { ...LEADERO_HTTP_HEADERS },
      responseType: "arraybuffer",
      timeout,
      errorDelayMax: 0,
      requestObserver: (xhr: XMLHttpRequest) => {
        if (!onProgress) return;
        xhr.addEventListener("progress", (e: ProgressEvent) => {
          if (e.lengthComputable && e.total > 0) {
            onProgress({
              file: file.path,
              mirror: mirrorName,
              downloadedBytes: e.loaded,
              totalBytes: e.total,
              percent: Math.round((e.loaded / e.total) * 100),
              completed: false,
            });
          } else if (e.loaded > 0) {
            // Server didn't send Content-Length; show bytes downloaded
            onProgress({
              file: file.path,
              mirror: mirrorName,
              downloadedBytes: e.loaded,
              totalBytes: 0,
              percent: 0,
              completed: false,
            });
          }
        });
      },
    } as any);

    if (response.status >= 400) {
      throw new Error(`HTTP ${response.status}`);
    }

    const buf = response.response as ArrayBuffer;
    if (!buf || buf.byteLength === 0) {
      throw new Error("Empty response body");
    }

    // IOUtils.write requires Uint8Array; convert from ArrayBuffer.
    await IOUtils.write(destPath, new Uint8Array(buf));

    if (onProgress) {
      const total = buf.byteLength;
      onProgress({
        file: file.path,
        mirror: mirrorName,
        downloadedBytes: total,
        totalBytes: total,
        percent: 100,
        completed: true,
      });
    }
  }

  /**
   * Remove a downloaded model from disk.
   *
   * Errors propagate to the caller — the previous "give up silently"
   * behaviour left users staring at a stale "Ready" status after a failed
   * delete (refreshEmbeddingStatus just re-found the files still on disk).
   * Callers (prefEvents) catch and show a visible alert so the user knows
   * to retry or delete manually.
   */
  async deleteModel(modelName: string): Promise<void> {
    const modelDir = this.getModelDir(modelName);
    await IOUtils.remove(modelDir, { recursive: true });
  }

  /**
   * List all downloaded models (checks files on disk for each manifest entry).
   */
  async listDownloadedModels(): Promise<string[]> {
    const downloaded: string[] = [];
    for (const model of AVAILABLE_MODELS) {
      if (await this.isModelDownloaded(model.name)) {
        downloaded.push(model.name);
      }
    }
    return downloaded;
  }
}

export default new ModelDownloadManager();
