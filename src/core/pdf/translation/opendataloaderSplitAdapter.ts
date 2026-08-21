/**
 * opendataloaderSplitAdapter — Orchestrate translate→split using OpenDataLoader
 * for layout parsing.
 *
 * Motivation: OpenDataLoader parses the PDF via a local Java jar
 * and emits per-paragraph `bbox + fontSize + text` in the exact coordinate space the renderer wants.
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
 * OpenDataLoader renders text on fresh pages rather than injecting content
 * streams into the original PDF.
 *
 * Translation model: reuses ModelRouter.resolve("translate.reader") with the
 * formula-preserving prompt.
 * If no model is configured for the "translation" feature, this throws a
 * friendly error (no silent Bing fallback here — the local pipeline
 * cannot use a free MT API the way an external subprocess can).
 *
 * @module core/pdf/translation/opendataloaderSplitAdapter
 */

import { parsePdfWithFallback } from "../backendSelector";
import { odlAnalysisToAssembly } from "./odlToAssembly";
import {
  extractFormulaLatex,
  isFormulaVisionAvailable,
} from "./formulaExtractor";
import { rasterizeRegionToDataURL } from "./ZoteroPdfRasterizer";
import {
  translateParagraphs,
  translateAllPagesBatched,
  type ParagraphTranslator,
} from "./translateParagraphs";
import { renderLayoutPreserving, renderOverlayTranslated } from "./LayoutPreservingRenderer";
import { mergePageBytes } from "./pdfMerge";
import { importTranslatedBytes } from "./translatedAttachment";
import { getPrefDynamic } from "../../../utils/prefs";
import {
  fontLangForTarget,
  isCjkTarget,
  readFontBytesForLang,
} from "../platform";

// ─── Types ───────────────────────────────────────────────────────────

export interface OdlSplitOptions {
  sourceItem: any;
  onProgress?: (msg: string) => void;
  openSplitView: (win: any, item: any, att: any) => Promise<string | null>;
  /** Cooperative cancel signal — aborts translation mid-flight. */
  signal?: AbortSignal;
}

export interface OdlSplitResult {
  translatedAttachmentId: number;
  splitTabID: string | null;
}

// ─── Font resolution (per target language + Latin) ───────────────────

/**
 * Resolve the CJK font for a translation target language, preferring a
 * user-placed asset in `{DataDir}/leadero/translation-assets/`, then the
 * OS system-default font for that script (via the shared platform module).
 *
 * `assetsFilename` is the conventional name a user may drop into the assets
 * dir to OVERRIDE the system font (e.g. "NotoSansSC.ttf"). It's optional —
 * when absent we fall through to the system default.
 */
async function resolveCjkFont(
  targetLanguage: string,
  assetsFilename: string,
): Promise<ArrayBuffer | null> {
  // 1. User-placed override in the assets dir.
  const IOUtils = (globalThis as any).IOUtils;
  if (IOUtils) {
    try {
      const dataDir = (Zotero as any).DataDirectory?.dir;
      if (dataDir) {
        const p = `${dataDir}/leadero/translation-assets/${assetsFilename}`;
        if (await IOUtils.exists(p)) {
          const bytes: Uint8Array = await IOUtils.read(p);
          return bytes.buffer as ArrayBuffer;
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
      /* ignore */
    }
  }
  // 2. System-default font for this language's script (zh/ja/ko).
  const lang = fontLangForTarget(targetLanguage);
  return readFontBytesForLang(lang);
}

/**
 * Map a target language to the conventional user-override filename and a
 * human-readable script label (for warnings).
 */
function cjkFontDescriptor(
  targetLanguage: string,
): { filename: string; label: string } | null {
  const lang = fontLangForTarget(targetLanguage);
  switch (lang) {
    case "zh":
      return { filename: "NotoSansSC.ttf", label: "中文字体" };
    case "ja":
      return { filename: "NotoSansJP.ttf", label: "日文字体" };
    case "ko":
      return { filename: "NotoSansKR.ttf", label: "韩文字体" };
    default:
      return null; // non-CJK target — no CJK font needed
  }
}

/**
 * Resolve bold/italic CJK variants a user may have placed in the assets dir.
 * Conventional names mirror the regular font (e.g. NotoSansSC-Bold.ttf). Each
 * is optional; when absent the renderer degrades to regular for that style.
 * System fonts don't supply these, so only user-placed assets are checked.
 */
async function readCjkVariants(
  targetLanguage: string,
): Promise<{ bold: ArrayBuffer | null; italic: ArrayBuffer | null; boldItalic: ArrayBuffer | null }> {
  const IOUtils = (globalThis as any).IOUtils;
  const dataDir = (Zotero as any).DataDirectory?.dir;
  if (!IOUtils || !dataDir) {
    return { bold: null, italic: null, boldItalic: null };
  }
  const desc = cjkFontDescriptor(targetLanguage);
  const stem = desc ? desc.filename.replace(/\.ttf$/i, "") : "NotoSansSC";
  const readIfExists = async (name: string): Promise<ArrayBuffer | null> => {
    try {
      const p = `${dataDir}/leadero/translation-assets/${name}`;
      if (await IOUtils.exists(p)) {
        const bytes: Uint8Array = await IOUtils.read(p);
        return bytes.buffer as ArrayBuffer;
      }
    } catch (e) {
      Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
      /* ignore */
    }
    return null;
  };
  const [bold, italic, boldItalic] = await Promise.all([
    readIfExists(`${stem}-Bold.ttf`),
    readIfExists(`${stem}-Italic.ttf`),
    readIfExists(`${stem}-BoldItalic.ttf`),
  ]);
  return { bold, italic, boldItalic };
}

// ─── Translator (bypasses translateText for formula-preserving prompt) ──

function makeTranslator(
  targetLanguage: string,
  sourceLanguage?: string,
): ParagraphTranslator {
  return async (text, _tgt, _src) => {
    const { createTranslator } = await import("../../translation/translationEngines");
    return createTranslator(targetLanguage, sourceLanguage)(text, targetLanguage, sourceLanguage);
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

  // 0-1. Parse the source PDF via the configured backend (with fallback).
  //    The backend selector tries the primary engine first (OpenDataLoader or
  //    MinerU), and on infrastructure errors automatically falls back to the
  //    other. Both produce the same PdfDocumentAnalysis IR, so Steps 2-7 below
  //    work identically regardless of which engine succeeded.
  onProgress("正在解析 PDF 版面…");
  const inputPath = sourceItem.getFilePath?.();
  if (!inputPath) {
    throw new Error("无法获取原文 PDF 路径");
  }
  const { analysis, backend, fellBack } = await parsePdfWithFallback(inputPath, {
    imageOutput: "embedded",
    signal: opts.signal,
    onProgress,
  });
  if (!analysis || !analysis.pages || analysis.pages.length === 0) {
    throw new Error(
      analysis?.filteredMarkdown
        ? `解析失败：${analysis.filteredMarkdown}`
        : "PDF 解析未返回任何页面（PDF 可能是空文件或扫描件）",
    );
  }
  if (fellBack) {
    onProgress(
      `（已自动切换到 ${backend === "mineru" ? "OpenDataLoader" : "MinerU"}）`,
    );
  }
  // MinerU already provides clean LaTeX for equations — skip the VLM formula
  // extraction step (Step 3) that ODL needs.
  const skipFormulaVLM = backend === "mineru";

  // 2. Adapt analysis → per-page AssemblyResult (ODL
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
  //
  //    Skip this step entirely when using MinerU: MinerU already extracts
  //    equations as clean LaTeX in the layout.json, so no VLM re-extraction
  //    is needed. The formula text is already correct in the assembly.
  const visionOk = !skipFormulaVLM && isFormulaVisionAvailable();
  if (!skipFormulaVLM && formulaBlocks.length > 0) {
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

  // 4. Resolve target language (from pref, default zh-CN) and load CJK font +
  //    Resolve the CJK font for the target script (zh/ja/ko) + a Latin font for
  //    English runs, plus optional Bold/Italic variants. Warn loudly if the CJK
  //    font is missing for a CJK target — without it every glyph becomes '?'.
  const targetLanguage =
    (getPrefDynamic("translation.targetLanguage") as string | undefined) || "zh-CN";
  const cjkDesc = cjkFontDescriptor(targetLanguage);
  const cjkFontBytes = cjkDesc
    ? await resolveCjkFont(targetLanguage, cjkDesc.filename)
    : null;
  // Latin font is always resolved — used for the Latin runs in mixed paragraphs
  // (and as the sole font when the target is itself Latin).
  const latinFontBytes = await readFontBytesForLang("latin");
  const fontVariants = await readCjkVariants(targetLanguage);
  if (!cjkFontBytes && isCjkTarget(targetLanguage) && cjkDesc) {
    onProgress(
      `⚠️ 未找到${cjkDesc.label}（${cjkDesc.filename} 或系统默认字体）— 译文将显示为问号。` +
        `请将字体放入 ${(Zotero as any).DataDirectory?.dir || "<数据目录>"}/leadero/translation-assets/`,
    );
  }

  // 4b. Capture formula screenshots for visual preservation. Independent of
  //     the VLM LaTeX-extraction step above: even when VLM is unavailable or
  //     fails, we rasterize each formula-bearing region so the renderer can
  //     paste a clean image of the source math at the original bbox (instead
  //     of dropping the {vn} token and leaving dangling text). Requires the
  //     reader to be open — we open it transiently here.
  if (formulaBlocks.length > 0) {
    await captureFormulaScreenshots(
      sourceItem.id,
      assemblies,
      formulaBlocks,
      onProgress,
    );
  }

  // 5. Translate. Prefer the batched path (cross-page, token-budgeted, one LLM
  //    call per chunk) for AI engines — it gives the model cross-paragraph
  //    context and cuts call count ~25-50×. Fall back to per-page per-paragraph
  //    for traditional MT engines (Google/Bing/DeepL) which are stateless.
  let failedTranslations = 0;
  let translatedSets: string[][];

  const { supportsBatching, createAIBatchTranslator } = await import(
    "../../translation/translationEngines"
  );

  if (supportsBatching()) {
    const batchHandle = await createAIBatchTranslator(targetLanguage);
    const batchResult = await translateAllPagesBatched(
      assemblies.map((a) => a.texts),
      batchHandle.translate,
      {
        targetLanguage,
        inputBudgetChars: batchHandle.inputBudgetChars,
        outputBudgetChars: batchHandle.outputBudgetChars,
        onProgress,
        signal: opts.signal,
      },
    );
    translatedSets = batchResult.translatedSets;
    failedTranslations = batchResult.failedCount;
  } else {
    const translator = makeTranslator(targetLanguage);
    translatedSets = [];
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
  }

  // Abort check: if the user cancelled during translation, stop before
  // rendering — no point compositing a half-translated PDF.
  if (opts.signal?.aborted) {
    throw new Error("翻译已取消");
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
  } catch (e) {
    Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
    /* fall back to white-page mode */
  }

  if (sourcePdfBytes) {
    onProgress("正在叠加译文到原 PDF（保留原图/表格/版式）…");
    const result = await renderOverlayTranslated(
      sourcePdfBytes,
      assemblies,
      translatedSets,
      {
        targetLanguage,
        ...(cjkFontBytes ? { cjkFontBytes } : {}),
        ...(latinFontBytes ? { latinFontBytes } : {}),
        ...(fontVariants.bold ? { boldFontBytes: fontVariants.bold } : {}),
        ...(fontVariants.italic
          ? { italicFontBytes: fontVariants.italic }
          : {}),
        ...(fontVariants.boldItalic
          ? { boldItalicFontBytes: fontVariants.boldItalic }
          : {}),
        docTitle: `译文 (${targetLanguage})`,
      },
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
          ...(latinFontBytes ? { latinFontBytes } : {}),
          ...(fontVariants.bold ? { boldFontBytes: fontVariants.bold } : {}),
          ...(fontVariants.italic
            ? { italicFontBytes: fontVariants.italic }
            : {}),
          ...(fontVariants.boldItalic
            ? { boldItalicFontBytes: fontVariants.boldItalic }
            : {}),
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
  let splitTabID: string | null = null;
  try {
    splitTabID = await openSplitViewFn!(win, sourceItem, translatedAtt);
    onProgress(
      `完成：${totalPages} 页，${totalParagraphs} 段` +
        (failedTranslations > 0 ? `，${failedTranslations} 段翻译失败已保留原文` : ""),
    );
  } catch (e) {
    // 译文已生成并入库——失败仅发生在分屏容器打开（openSplitView 超时抛错，
    // 不再返回 null）。不能让用户以为翻译白做：结果里 translatedAttachmentId
    // 依然有效，进度条文案明确说明译文已保存。
    Zotero.debug(`[Leadero split] open split view failed after translation: ${e}`);
    onProgress(
      `完成：${totalPages} 页，${totalParagraphs} 段（译文已生成，但分屏打开失败）` +
        (failedTranslations > 0 ? `，${failedTranslations} 段翻译失败已保留原文` : ""),
    );
  }

  return {
    translatedAttachmentId: translatedAtt.id,
    splitTabID,
  };
}

// ─── Formula extraction helper ───────────────────────────────────────

/**
 * Wait for a freshly-opened reader's pdf.js to be ready (PDFViewerApplication +
 * pdfDocument available).
 */
async function waitForReaderPdf(reader: any): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < 15000) {
    // Outer reader wraps the real reader under _internalReader; direct/internal
    // readers expose _primaryView at the top level.
    const primaryView =
      reader?._internalReader?._primaryView ?? reader?._primaryView;
    if (primaryView) return;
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
  let openedNew = false;
  try {
    reader = await (Zotero as any).Reader.open(attachmentId);
    openedNew = !!reader;
    // Reader.open() returns undefined when the tab is already open — find the
    // existing reader so we can use its pdf.js instance for rasterization.
    if (!reader) {
      reader = (Zotero as any).Reader?._readers?.find(
        (r: any) => (r._itemID ?? r.itemID ?? r._attachmentId ?? r.attachmentID) === attachmentId,
      );
    }
    if (!reader) {
      onProgress("无法打开 reader 进行公式截图，跳过公式提取");
      return;
    }
    await waitForReaderPdf(reader);
  } catch (_e) {
    // Only close the reader if we opened a new one.
    if (openedNew) {
      try { reader?.close?.(); } catch (e) {         Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);  /* best-effort */ }
    }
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
      } catch (e) {
        Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
        // VLM extraction failed. If we have a crop, paste it back as an image
        // at the formula's bbox (better than corrupted symbols getting
        // translated). Store in placedFormulas (NOT assembly.images) so BOTH
        // overlay and white-page render modes composite it — overlay mode does
        // not render `assembly.images` (it skips them to avoid double-drawing
        // the source's own images), which previously caused the formula region
        // to appear as a blank white hole in the default overlay path.
        if (dataUrl) {
          const placed = {
            bbox: { x: fb.bbox.x, y: fb.bbox.y, width: fb.bbox.width, height: fb.bbox.height },
            dataUri: dataUrl,
          };
          if (!assembly.placedFormulas) assembly.placedFormulas = [];
          assembly.placedFormulas.push(placed);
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
    // Only close the reader if we opened it. Existing readers are the user's own
    // tabs and must not be closed.
    if (openedNew) {
      try {
        reader?.close?.();
      } catch (e) {
        Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
        /* best-effort */
      }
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

/**
 * Rasterize each formula-bearing paragraph's bbox and store the screenshot in
 * `assembly.placedFormulas`. This is the visual-preservation path: the renderer
 * pastes these images back at the original coordinates so formulas survive
 * translation as clean images instead of being dropped (Phase 1 behaviour)
 * or rendered as raw LaTeX text.
 *
 * Independent of `extractFormulasForTranslation` (VLM LaTeX): we capture
 * screenshots regardless of whether a vision model is configured, so formulas
 * are always preserved visually. When VLM is also available, both run — the
 * LaTeX splice gives selectable text and the screenshot is a fallback.
 *
 * Opens the source PDF in a reader transiently (the rasterizer needs a live
 * pdf.js instance), then closes it. Failures are soft: a single bad crop is
 * skipped without aborting the whole document.
 */
async function captureFormulaScreenshots(
  attachmentId: number,
  assemblies: import("./translationIR").AssemblyResult[],
  formulaBlocks: import("./odlToAssembly").FormulaBlock[],
  onProgress: (msg: string) => void,
): Promise<void> {
  let reader: any;
  let openedNew = false;
  try {
    reader = await (Zotero as any).Reader.open(attachmentId);
    openedNew = !!reader;
    // Reader.open() returns undefined when the tab is already open — find the
    // existing reader so we can use its pdf.js instance for rasterization.
    if (!reader) {
      reader = (Zotero as any).Reader?._readers?.find(
        (r: any) => (r._itemID ?? r.itemID ?? r._attachmentId ?? r.attachmentID) === attachmentId,
      );
    }
    if (!reader) {
      onProgress("无法打开 reader 进行公式截图，公式将以文本形式处理");
      return;
    }
    await waitForReaderPdf(reader);
  } catch (_e) {
    // Only close the reader if we opened a new one.
    if (openedNew) {
      try { reader?.close?.(); } catch (e) {         Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);  /* best-effort */ }
    }
    onProgress("无法打开 reader 进行公式截图，公式将以文本形式处理");
    return;
  }

  let captured = 0;
  let failed = 0;
  try {
    for (const fb of formulaBlocks) {
      const assembly = assemblies[fb.pageNumber - 1];
      if (!assembly) continue;
      try {
        const dataUrl = await rasterizeRegionToDataURL({
          attachmentId,
          pageNum: fb.pageNumber,
          bbox: fb.bbox,
        });
        if (dataUrl) {
          // Initialize the placedFormulas array if the assembler didn't.
          if (!assembly.placedFormulas) assembly.placedFormulas = [];
          assembly.placedFormulas.push({
            bbox: {
              x: fb.bbox.x,
              y: fb.bbox.y,
              width: fb.bbox.width,
              height: fb.bbox.height,
            },
            dataUri: dataUrl,
          });
          captured++;
        } else {
          failed++;
        }
      } catch (e) {
        Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
        failed++;
      }
      if (captured > 0 && captured % 5 === 0) {
        onProgress(`公式截图进度：${captured}/${formulaBlocks.length}`);
      }
    }
  } finally {
    // Only close the reader if we opened it. Existing readers are the user's own
    // tabs and must not be closed.
    if (openedNew) {
      try {
        reader?.close?.();
      } catch (e) {
        Zotero.debug("[Leadero] opendataloaderSplitAdapter: " + e);
        /* best-effort */
      }
    }
  }
  onProgress(
    `公式截图完成：${captured} 段成功` +
      (failed > 0 ? `，${failed} 段失败` : ""),
  );
}
