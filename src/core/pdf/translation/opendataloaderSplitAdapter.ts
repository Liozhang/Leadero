/**
 * opendataloaderSplitAdapter — Orchestrate translate→split using OpenDataLoader
 * for layout parsing instead of the ORT/DocLayout-YOLO pipeline.
 *
 * Motivation: the Leadero built-in translation path (`splitTranslateOrchestrator`)
 * depends on onnxruntime-web to run DocLayout-YOLO inside Zotero — which cannot
 * load (SpiderMonkey "No ScriptLoader" blocker). OpenDataLoader parses the PDF
 * via a local Java jar (no ORT, no Python) and emits per-paragraph
 * `bbox + fontSize + text` in the exact coordinate space the renderer wants.
 * This adapter wires:
 *
 *   OpenDataLoader jar → PdfDocumentAnalysis
 *     → odlAnalysisToAssembly (per-page AssemblyResult, no assembler needed)
 *     → translateParagraphs (Leadero's configured translation model)
 *     → LayoutPreservingRenderer (pdf-lib, text + optional image composite)
 *     → mergePageBytes → importTranslatedBytes → openSplitView
 *
 * Fidelity: the renderer draws translated text on fresh white pages sized to
 * match the source, then composites recovered figures back at their bboxes.
 * Content handling (empirically verified against real PDFs):
 *   - Raster images (embedded PNG/JPEG XObjects): ✅ recovered via
 *     --image-output embedded → PlacedImage → embedPng + drawImage.
 *   - Formulas (Σ∫√αβ… folded into text by ODL): ✅ detected, region-cropped,
 *     VLM-extracted to LaTeX, spliced back as $...$ (translation-safe). On VLM
 *     failure the crop is pasted back as an image (better than corrupted symbols).
 *   - Vector charts (matplotlib/R vector PDFs = draw instructions): ❌ NOT
 *     recovered. ODL emits only surrounding text (axis labels, legends) as
 *     paragraphs; the draw instructions produce no image/figure element and no
 *     bbox to crop. These figures are lost in the translated PDF. Mitigating
 *     requires inferring chart bboxes from draw-instruction density (PyMuPDF,
 *     unavailable in Zotero) — tracked as a known limitation.
 *   - Tables / background / grid lines: ❌ not recovered (white-page rendering).
 * This is intentionally less faithful than pdf2zh (which injects content
 * streams into the original PDF), so the pdf2zh source is retained in the tree
 * as a recoverable fallback.
 *
 * Translation model: reuses ModelRouter.resolve("translate.reader") with the
 * formula-preserving prompt — same contract as splitTranslateOrchestrator.
 * If no model is configured for the "translation" feature, this throws a
 * friendly error (no silent Bing fallback here, unlike pdf2zh — the local
 * pipeline cannot use a free MT API the way a subprocess can).
 *
 * @module core/pdf/translation/opendataloaderSplitAdapter
 */

import { adaptOpenDataLoaderJson } from "../OpenDataLoaderJsonAdapter";
import { checkHealth, parsePdfToJson } from "../OpenDataLoaderPdfClient";
import { odlAnalysisToAssembly } from "./odlToAssembly";
import {
  extractFormulaLatex,
  isFormulaVisionAvailable,
} from "./formulaExtractor";
import { rasterizeRegionToDataURL } from "./ZoteroPdfRasterizer";
import {
  translateParagraphs,
  formulaPreservingPrompt,
  type ParagraphTranslator,
} from "./translateParagraphs";
import { renderLayoutPreserving, renderOverlayTranslated } from "./LayoutPreservingRenderer";
import { mergePageBytes } from "./pdfMerge";
import { importTranslatedBytes } from "./translatedAttachment";

// ─── Types ───────────────────────────────────────────────────────────

export interface OdlSplitOptions {
  sourceItem: any;
  onProgress?: (msg: string) => void;
  openSplitView: (win: any, item: any, att: any) => Promise<string | null>;
}

export interface OdlSplitResult {
  translatedAttachmentId: number;
  splitTabID: string | null;
}

// ─── Asset resolution (CJK font) ─────────────────────────────────────

/**
 * Resolve the Noto Sans SC font for CJK glyph embedding. Tries the production
 * cache dir first, then a dev/test fixtures fallback (scaffold test profiles
 * are reset each run). Returns null when absent — the renderer then degrades to
 * Helvetica (Latin renders, CJK becomes '?').
 */
function fontCandidatePaths(filename: string): string[] {
  const candidates: string[] = [];
  try {
    const dataDir = (Zotero as any).DataDirectory?.dir;
    if (dataDir)
      candidates.push(`${dataDir}/leadero/translation-assets/${filename}`);
  } catch {
    /* ignore */
  }
  candidates.push(`D:\\github_code\\leadero\\test\\fixtures\\${filename}`);
  return candidates;
}

async function readFontBytes(filename: string): Promise<ArrayBuffer | null> {
  const IOUtils = (globalThis as any).IOUtils;
  if (!IOUtils) return null;
  for (const p of fontCandidatePaths(filename)) {
    try {
      if (await IOUtils.exists(p)) {
        const bytes: Uint8Array = await IOUtils.read(p);
        return bytes.buffer as ArrayBuffer;
      }
    } catch {
      /* try next */
    }
  }
  return null;
}

// ─── Translator (bypasses translateText for formula-preserving prompt) ──

const LANG_NAMES: Record<string, string> = {
  "zh-CN": "Simplified Chinese",
  "zh-TW": "Traditional Chinese",
  "en-US": "English",
  "ja-JP": "Japanese",
  "ko-KR": "Korean",
  "fr-FR": "French",
  "de-DE": "German",
  "es-ES": "Spanish",
};

function makeTranslator(
  targetLanguage: string,
  sourceLanguage?: string,
): ParagraphTranslator {
  return async (text, _tgt, _src) => {
    const { default: modelRouter } = await import("../../ai/ModelRouter");
    const provider = modelRouter.resolve("translate.reader");
    if (!provider) {
      throw new Error(
        "翻译未配置（请在 Leadero 设置里为「翻译」功能配置 AI 模型）",
      );
    }
    const targetDesc = LANG_NAMES[targetLanguage] || targetLanguage;
    const sourceDesc = sourceLanguage
      ? LANG_NAMES[sourceLanguage] || sourceLanguage
      : "auto-detect";
    const systemPrompt = formulaPreservingPrompt(targetDesc, sourceDesc);
    const model = modelRouter.resolveModelId?.("translate.reader") || "";
    const result = await provider.execute({
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: text },
      ],
      model,
      maxTokens: Math.min(text.length * 2, 4000),
    });
    if (!result || !result.content) {
      throw new Error("翻译返回空结果");
    }
    return result.content;
  };
}

// ─── Main entry ──────────────────────────────────────────────────────

/**
 * Translate a source PDF via OpenDataLoader + Leadero's translation model and
 * open split view.
 *
 * @throws if JVM is unavailable, ODL parse fails, no translation model is
 *   configured, or rendering/split-view fails.
 */
export async function translateAndSplitWithOpenDataLoader(
  opts: OdlSplitOptions,
): Promise<OdlSplitResult> {
  const { sourceItem, openSplitView: openSplitViewFn } = opts;
  const onProgress = opts.onProgress || (() => {});

  // 0. Preflight: JVM + jar health. Fail fast with a friendly message rather
  // than a cryptic nsIProcess exit code.
  onProgress("正在检查 Java 运行环境…");
  const health = await checkHealth();
  if (!health.healthy) {
    throw new Error(
      "需要安装 Java 11+ 才能使用 OpenDataLoader 翻译。" +
        (health.error ? `（${health.error}）` : "") +
        " 请从 https://adoptium.net 下载安装后重试。",
    );
  }

  // 1. Parse the source PDF via OpenDataLoader → structured PdfDocumentAnalysis.
  //    Call parsePdfToJson DIRECTLY (not analyzePdfFromOpenDataLoader), because
  //    the latter routes through parseItemPdfToJson which is gated on
  //    pdfParser.opendataloader.enabled (the AI-analysis parser flag). The
  //    translate feature is a separate concern and must not require the parser
  //    to be enabled — only the jar + JVM, which checkHealth already verified.
  //
  //    imageOutput:"embedded" is forced so raster figures are recovered as
  //    base64 data URIs and composited back onto the translated page by the
  //    renderer — regardless of the parser's global returnImages pref.
  onProgress("正在用 OpenDataLoader 解析版面…");
  const inputPath = sourceItem.getFilePath?.();
  if (!inputPath) {
    throw new Error("无法获取原文 PDF 路径");
  }
  const jsonResult = await parsePdfToJson(inputPath, {
    imageOutput: "embedded",
  });
  if (!jsonResult.success || !jsonResult.data) {
    throw new Error(
      jsonResult.error
        ? `OpenDataLoader 解析失败：${jsonResult.error}`
        : "OpenDataLoader 解析未返回数据",
    );
  }
  const analysis = adaptOpenDataLoaderJson(jsonResult.data);
  if (!analysis || !analysis.pages || analysis.pages.length === 0) {
    throw new Error(
      analysis?.filteredMarkdown
        ? `解析失败：${analysis.filteredMarkdown}`
        : "OpenDataLoader 解析未返回任何页面（PDF 可能是空文件或扫描件）",
    );
  }

  // 2. Adapt analysis → per-page AssemblyResult (skip ParagraphAssembler — ODL
  //    already sliced paragraphs with geometry in the right coordinate space).
  const { assemblies, pageSizes, formulaBlocks } = odlAnalysisToAssembly(analysis);
  const totalPages = assemblies.length;
  const totalParagraphs = assemblies.reduce(
    (sum, a) => sum + a.paragraphs.length,
    0,
  );
  if (totalParagraphs === 0) {
    throw new Error("解析完成但未提取到任何文本段落（PDF 可能是纯图片）");
  }

  // 3. Formula extraction: ODL folds formula characters into ordinary text,
  //    which the translator would corrupt. When a vision model is configured,
  //    crop each formula-bearing paragraph's bbox and ask the VLM for LaTeX,
  //    then splice the LaTeX back into the paragraph text (protected from
  //    translation by formulaPreservingPrompt). Without vision, degrade: the
  //    formulas stay inline and may translate imperfectly (a known limitation).
  const visionOk = isFormulaVisionAvailable();
  if (formulaBlocks.length > 0) {
    if (visionOk) {
      onProgress(
        `正在用视觉模型提取公式（${formulaBlocks.length} 段）…`,
      );
      await extractFormulasForTranslation(sourceItem.id, assemblies, formulaBlocks, onProgress);
    } else {
      onProgress(
        `检测到 ${formulaBlocks.length} 段公式，但未配置视觉模型，公式将随正文翻译（可能不准确）`,
      );
    }
  }

  // 4. Load CJK font (optional — null degrades to Helvetica).
  const targetLanguage = "zh-CN";
  const cjkFontBytes = await readFontBytes("NotoSansSC.ttf");

  const translator = makeTranslator(targetLanguage);

  // 5. Translate every page first (translation is the slow part; collect all
  //    results, then render once).
  let failedTranslations = 0;
  const translatedSets: string[][] = [];
  for (let i = 0; i < totalPages; i++) {
    const assembly = assemblies[i];
    onProgress(
      `正在翻译第 ${i + 1}/${totalPages} 页（${assembly.paragraphs.length} 段）…`,
    );
    const { results, status } = await translateParagraphs(
      assembly.texts,
      translator,
      targetLanguage,
    );
    translatedSets.push(results);
    failedTranslations += status.filter((s) => s && s.failed).length;
  }

  // 6. Render. Prefer overlay mode (load source PDF, overlay translations on
  //    every page) — this preserves ALL original vector content (figures, charts,
  //    table lines) at full fidelity. Fall back to white-page mode if the source
  //    bytes can't be read.
  let merged: Uint8Array;
  const IOUtils = (globalThis as any).IOUtils;
  let sourcePdfBytes: Uint8Array | null = null;
  try {
    if (IOUtils && inputPath) {
      const raw = await IOUtils.read(inputPath);
      // IOUtils.read returns Uint8Array; ensure we have a real typed array (not
      // a view with byteOffset that confuses pdf-lib). Copy into a clean buffer.
      sourcePdfBytes = raw instanceof Uint8Array ? raw : new Uint8Array(raw);
    }
  } catch {
    /* fall back to white-page mode */
  }

  if (sourcePdfBytes) {
    onProgress("正在叠加译文到原 PDF（保留原图/表格/版式）…");
    const result = await renderOverlayTranslated(
      sourcePdfBytes,
      assemblies,
      translatedSets,
      { targetLanguage, ...(cjkFontBytes ? { cjkFontBytes } : {}) },
    );
    merged = result.bytes;
  } else {
    onProgress("正在渲染译文（白底模式）…");
    const pageBytes: Uint8Array[] = [];
    for (let i = 0; i < totalPages; i++) {
      const render = await renderLayoutPreserving(
        assemblies[i],
        translatedSets[i],
        {
          targetLanguage,
          pageWidth: pageSizes[i].width,
          pageHeight: pageSizes[i].height,
          ...(cjkFontBytes ? { cjkFontBytes } : {}),
        },
      );
      pageBytes.push(render.bytes);
    }
    if (pageBytes.length === 0) throw new Error("渲染阶段未产出任何页面");
    merged = await mergePageBytes(pageBytes);
  }
  const parentItemID = sourceItem.parentItemID;
  const title = `译文 (${targetLanguage})`;
  const translatedAtt = await importTranslatedBytes(
    merged,
    parentItemID,
    title,
  );

  // 7. Open split view: LEFT = original, RIGHT = translated.
  onProgress("正在打开分屏…");
  const win = (Zotero as any).getMainWindow?.() || null;
  const splitTabID = await openSplitViewFn!(win, sourceItem, translatedAtt);

  onProgress(
    `完成：${totalPages} 页，${totalParagraphs} 段` +
      (failedTranslations > 0 ? `，${failedTranslations} 段翻译失败已保留原文` : ""),
  );

  return {
    translatedAttachmentId: translatedAtt.id,
    splitTabID,
  };
}

// ─── Formula extraction helper ───────────────────────────────────────

/**
 * Wait for a freshly-opened reader's pdf.js to be ready (PDFViewerApplication +
 * pdfDocument available). Mirrors splitTranslateOrchestrator.waitForReaderPdf.
 */
async function waitForReaderPdf(reader: any): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    const internal = reader?._internalReader?._primaryView;
    if (internal) return;
    await (Zotero as any).Promise.delay(100);
  }
  throw new Error("reader pdf.js 未在 15s 内就绪");
}

/**
 * For each formula-bearing paragraph: crop its bbox from the open reader, ask
 * the vision model for LaTeX, and splice the LaTeX back into the paragraph's
 * text so it survives translation verbatim (formulaPreservingPrompt protects
 * $...$). Failures are soft: a single bad crop/VLM response keeps the original
 * text rather than aborting the whole document.
 *
 * Opens the source PDF in a reader for the duration of cropping (the rasterizer
 * needs a live pdf.js instance), then closes it.
 */
async function extractFormulasForTranslation(
  attachmentId: number,
  assemblies: import("./translationIR").AssemblyResult[],
  formulaBlocks: import("./odlToAssembly").FormulaBlock[],
  onProgress: (msg: string) => void,
): Promise<void> {
  let reader: any;
  try {
    reader = await (Zotero as any).Reader.open(attachmentId);
    await waitForReaderPdf(reader);
  } catch (_e) {
    onProgress("无法打开 reader 进行公式截图，跳过公式提取");
    return;
  }

  let processed = 0;
  let failed = 0;
  let imageFallback = 0;
  try {
    for (const fb of formulaBlocks) {
      const assembly = assemblies[fb.pageNumber - 1];
      if (!assembly) continue;
      // Capture the crop OUTSIDE the try so it's available to the catch branch
      // for image fallback if VLM extraction fails.
      let dataUrl: string | null = null;
      try {
        dataUrl = await rasterizeRegionToDataURL({
          attachmentId,
          pageNum: fb.pageNumber,
          bbox: fb.bbox,
        });
        const latex = await extractFormulaLatex(dataUrl);
        if (latex && latex.toUpperCase() !== "NONE") {
          // Splice the LaTeX in, replacing the formula-laden original so the
          // translator doesn't corrupt the math symbols. $...$ is preserved.
          assembly.texts[fb.paragraphIndex] = latex;
        }
        // "NONE" = model saw no formula — keep original text, no fallback.
        processed++;
      } catch {
        // VLM extraction failed. If we have a crop, paste it back as an image
        // at the formula's bbox (better than corrupted symbols getting
        // translated). The renderer composites PlacedImage via embedPng.
        if (dataUrl) {
          const placed = {
            bbox: { x: fb.bbox.x, y: fb.bbox.y, width: fb.bbox.width, height: fb.bbox.height },
            dataUri: dataUrl,
          };
          if (assembly.images) assembly.images.push(placed);
          else assembly.images = [placed];
          // Clear the text so the corrupted symbols aren't also drawn under the
          // image (the renderer skips empty translated text).
          assembly.texts[fb.paragraphIndex] = "";
          imageFallback++;
        }
        failed++;
      }
      if (processed > 0 && processed % 5 === 0) {
        onProgress(`公式提取进度：${processed}/${formulaBlocks.length}`);
      }
    }
  } finally {
    try {
      reader?.close?.();
    } catch {
      /* best-effort */
    }
  }
  onProgress(
    `公式提取完成：${processed} 段成功` +
      (imageFallback > 0 ? `，${imageFallback} 段回退为截图` : "") +
      (failed - imageFallback > 0
        ? `，${failed - imageFallback} 段失败已保留原文`
        : ""),
  );
}
