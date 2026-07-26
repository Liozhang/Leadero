/**
 * pdf2zhAdapter — Orchestrate translate→split using pdf2zh (Python subprocess).
 *
 * This is the "scheme B-1" adapter — replaces the ORT-based pipeline with
 * PDFMathTranslate's Python CLI, which handles layout detection + translation
 * + typesetting all server-side (in the subprocess). The output (mono PDF)
 * is saved as a Zotero attachment and opened in split view.
 *
 * Flow:
 *   1. Get source PDF path
 *   2. Create temp output dir
 *   3. Read translation service config from prefs
 *   4. Call Pdf2zhRunner.translatePdfWithPdf2zh()
 *   5. Read mono PDF bytes → importTranslatedBytes → Zotero attachment
 *   6. openSplitView(original, translated)
 *   7. Cleanup temp dir
 *
 * @module core/pdf/translation/pdf2zhAdapter
 */

import { translatePdfWithPdf2zh } from "../pdf2zh/Pdf2zhRunner";
import { importTranslatedBytes } from "./translatedAttachment";
import { getPrefDynamic } from "../../../utils/prefs";

// ─── Service env var mapping ──────────────────────────────────────────
// Maps pdf2zh service names to the env vars they read (from translator.py).
const SERVICE_ENV_KEYS: Record<string, string[]> = {
  openai: ["OPENAI_API_KEY", "OPENAI_BASE_URL"],
  deepl: ["DEEPL_AUTH_KEY"],
  deepseek: ["DEEPL_AUTH_KEY"], // deepseek uses DEEPSEEK_API_KEY actually
  ollama: ["OLLAMA_HOST"],
  gemini: ["GEMINI_API_KEY"],
  azure: ["AZURE_OPENAI_API_KEY", "AZURE_OPENAI_BASE_URL"],
  silicon: ["SILICON_API_KEY"],
  zhipu: ["ZHIPU_API_KEY"],
  tencent: ["TENCENTCLOUD_SECRET_ID", "TENCENTCLOUD_SECRET_KEY"],
  modelscope: ["MODELSCOPE_API_KEY"],
};

export interface Pdf2zhSplitOptions {
  sourceItem: any;
  onProgress?: (msg: string) => void;
  openSplitView?: (win: any, item: any, att: any) => Promise<string | null>;
}

export interface Pdf2zhSplitResult {
  translatedAttachmentId: number;
  splitTabID: string;
}

/**
 * Translate a source PDF via pdf2zh and open split view.
 *
 * Reads service/model/apiKey/langIn/langOut from prefs (pdf2zh.* prefix).
 * @throws if venv not ready, pdf2zh fails, or split view fails.
 */
export async function translateAndSplitWithPdf2zh(
  opts: Pdf2zhSplitOptions,
): Promise<Pdf2zhSplitResult> {
  const { sourceItem, openSplitView: openSplitViewFn } = opts;
  const IOUtils = (globalThis as any).IOUtils;
  const { _join } = (globalThis as any).PathUtils;

  // 1. Get source PDF path
  const inputPdfPath = sourceItem.getFilePath?.();
  if (!inputPdfPath) {
    throw new Error("无法获取原文 PDF 路径");
  }

  // 2. Create temp output dir
  const tmpDir = (Zotero as any).getTempDirectory();
  const outputDir = tmpDir.clone();
  outputDir.append(`leadero-pdf2zh-out-${Date.now()}`);
  outputDir.create(1, 0o755); // create dir

  // 3. Read config — default to Leadero's translation model, fall back to service pref
  const langIn = (getPrefDynamic("pdf2zh.langIn") as string) || "en";
  const langOut = (getPrefDynamic("pdf2zh.langOut") as string) || "zh";
  const timeout = ((getPrefDynamic("pdf2zh.timeout") as number) || 1800) * 1000;

  // Default: use Leadero's configured translation model (quick translate)
  let service: string = "openai";
  let model: string = "";
  let apiKey: string = "";
  let baseUrl: string = "";

  // Priority 1: pdf2zh-specific API key override (user explicitly set different key)
  const pdf2zhApiKey = (getPrefDynamic("pdf2zh.apiKey") as string) || "";
  const pdf2zhService = (getPrefDynamic("pdf2zh.service") as string) || "";

  if (pdf2zhApiKey) {
    // User explicitly configured pdf2zh service — use it
    service = pdf2zhService || "openai";
    model = (getPrefDynamic("pdf2zh.model") as string) || "";
    apiKey = pdf2zhApiKey;
    baseUrl = (getPrefDynamic("pdf2zh.baseUrl") as string) || "";
  } else {
    // Priority 2: auto-use Leadero's quick translate model
    try {
      const { default: ConfigManager } = await import("../../../utils/config/ConfigManager");
      const translationModelId = ConfigManager.getModelForFeature("translation");
      if (translationModelId) {
        const fullConfig = ConfigManager.getModelFullConfig(translationModelId);
        if (fullConfig) {
          apiKey = fullConfig.provider.apiKey || "";
          baseUrl = fullConfig.provider.baseUrl || "";
          model = fullConfig.model.modelId || translationModelId;
          service = "openai"; // Leadero providers are OpenAI-compatible
        }
      }
    } catch {
      /* ConfigManager not available */
    }
  }

  // Priority 3: if no AI model configured at all, fall back to Bing (free, no key)
  if (!apiKey && service !== "bing" && service !== "google") {
    service = "bing";
    model = "";
  }

  // Build service arg (service:model or just service)
  const serviceArg = model ? `${service}:${model}` : service;

  // Build env vars from config
  const envVars: Record<string, string> = {};
  const serviceName = service.split(":")[0];
  const envKeys = SERVICE_ENV_KEYS[serviceName] || [];
  for (const key of envKeys) {
    if (apiKey && key.endsWith("API_KEY")) envVars[key] = apiKey;
    if (baseUrl && key.endsWith("BASE_URL")) envVars[key] = baseUrl;
  }
  // OpenAI-compatible: also set OPENAI_MODEL if model specified
  if (serviceName === "openai" && model) {
    envVars["OPENAI_MODEL"] = model;
  }

  try {
    // 4. Translate
    opts.onProgress?.("调用 pdf2zh 翻译…");
    const result = await translatePdfWithPdf2zh({
      inputPdfPath,
      outputDir: outputDir.path,
      langIn,
      langOut,
      service: serviceArg,
      envVars,
      timeout,
      onProgress: opts.onProgress,
    });

    // 5. Read mono PDF → save as attachment
    opts.onProgress?.("保存译文…");
    const pdfBytes: Uint8Array = await IOUtils.read(result.monoPdfPath);
    const parentItemID = sourceItem.parentItemID;
    if (!parentItemID) {
      throw new Error("原文无 parent item，无法挂载译文 attachment");
    }
    const title = `Translated (${langOut})`;
    const translatedAtt = await importTranslatedBytes(
      pdfBytes,
      parentItemID,
      title,
    );

    // 6. Open split view
    opts.onProgress?.("打开分屏…");
    const win = (Zotero as any).getMainWindow();
    const splitTabID = await openSplitViewFn!(win, sourceItem, translatedAtt);
    if (!splitTabID) throw new Error("分屏打开失败");

    return {
      translatedAttachmentId: translatedAtt.id,
      splitTabID,
    };
  } finally {
    // 7. Cleanup temp output dir
    try {
      // Remove all files in outputDir, then the dir itself
      const children = await IOUtils.getChildren(outputDir.path);
      for (const child of children) {
        await IOUtils.remove(child, { recursive: true });
      }
      await IOUtils.remove(outputDir.path, { recursive: true });
    } catch {
      /* best-effort */
    }
  }
}
