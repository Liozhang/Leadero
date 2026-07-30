/**
 * translatePdfLayout — Orchestrator for layout-preserving PDF translation.
 *
 * Wires together the three pipeline stages on a single PDF page:
 *   A. assembleParagraphs  — characters → paragraphs + formula groups
 *   B. translateParagraphs — translate each paragraph, preserving {vn}
 *   C. renderLayoutPreserving — write translated text at original coords
 *
 * ── Dependency injection ──
 * Two collaborators are injected rather than imported, because both depend on
 * runtime context the core layer doesn't own:
 *   - `rasterizePage`: produces the pixel buffer DocLayout-YOLO needs. Zotero's
 *     SpiderMonkey main thread has no Canvas (see ScanDetector / pdf-image-
 *     extractor notes), so rasterization must happen in a reader iframe in
 *     production. Tests inject a PyMuPDF-based rasterizer.
 *   - `translate`: wraps LeaderoAPI.translate.translateText, which requires the
 *     bridge + model router to be loaded. Injecting it keeps the pipeline
 *     testable before the bridge is wired and avoids a circular import.
 *
 * @module core/pdf/translation/translatePdfLayout
 */

import { loadDocument, getPage } from "../PdfJsEngine";
import { getRawTextItems } from "../PdfPageAnalyzer";
import { extractLineSegments } from "../PdfStructAnalyzer";
import { DocLayoutOnnxDetector } from "../layout/DocLayoutOnnxDetector";
import { buildLayoutArray } from "./LayoutArrayBuilder";
import { assembleParagraphs } from "./ParagraphAssembler";
import {
  translateParagraphs,
  formulaPreservingPrompt,
  type ParagraphTranslator,
} from "./translateParagraphs";
import { renderLayoutPreserving } from "./LayoutPreservingRenderer";

// ─── Injected collaborators ───────────────────────────────────────────

/**
 * Produce an RGB pixel buffer for a page, plus its pixel dimensions. The
 * orchestrator calls this to feed DocLayout-YOLO. Production impl renders in a
 * reader iframe (Canvas-capable); tests use PyMuPDF or a pre-rendered PNG.
 */
export type PageRasterizer = (args: {
  attachmentId: number;
  pageNum: number; // 1-indexed
  /** Desired pixel width; height follows aspect ratio. ~1000 matches YOLO imgsz. */
  targetWidth: number;
}) => Promise<{ rgb: Uint8Array; width: number; height: number }>;

// ─── Options ─────────────────────────────────────────────────────────

export interface TranslatePageOptions {
  attachmentId: number;
  /** 1-indexed page number. */
  pageNum: number;
  targetLanguage: string;
  sourceLanguage?: string;
  /** Rasterizer for the layout detector (see PageRasterizer). */
  rasterizePage: PageRasterizer;
  /** Translator for paragraph text (typically wraps LeaderoAPI.translate). */
  translate: ParagraphTranslator;
  /** Optional detector cache key — reuse a loaded model across pages. */
  detector?: DocLayoutOnnxDetector;
  /** Path/ArrayBuffer to the ONNX model (required if detector not passed). */
  modelPath?: string | ArrayBuffer;
  /**
   * Optional CJK font bytes (TTF/OTF) for embedding. Pass once and reuse across
   * pages; when omitted, non-Latin glyphs degrade to '?' (StandardFonts fallback).
   * Production loads this from ModelDownloadManager (e.g. Noto Sans SC ~18MB).
   */
  cjkFontBytes?: ArrayBuffer | Uint8Array;
  /** Latin font bytes for the Latin runs in mixed CJK+Latin paragraphs. */
  latinFontBytes?: ArrayBuffer | Uint8Array;
}

export interface TranslatePageResult {
  bytes: Uint8Array;
  stats: {
    paragraphs: number;
    formulas: number;
    formulasDropped: number;
    paragraphsRendered: number;
    overflowed: number;
    translationFailures: number;
  };
}

// ─── Orchestrator ────────────────────────────────────────────────────

/**
 * Translate one PDF page end-to-end (A → B → C) and return translated PDF bytes.
 */
export async function translatePdfPage(
  opts: TranslatePageOptions,
): Promise<TranslatePageResult> {
  const { attachmentId, pageNum, targetLanguage, sourceLanguage } = opts;

  // ── Load page + extract text/lines (A-stage inputs) ──
  const doc = await loadDocument(attachmentId);
  const page = await getPage(doc, pageNum);
  const viewport = page.getViewport({ scale: 1.0 });
  const pageWidth = viewport.width;
  const pageHeight = viewport.height;

  const rawItems = await getRawTextItems(page);
  const lines = await extractLineSegments(page);

  // ── Rasterize + run layout detection ──
  const raster = await opts.rasterizePage({
    attachmentId,
    pageNum,
    targetWidth: Math.round(pageWidth),
  });
  const detector = opts.detector ?? new DocLayoutOnnxDetector();
  const ownsDetector = !opts.detector;
  if (!detector.isLoaded) {
    if (!opts.modelPath) {
      throw new Error(
        "translatePdfPage: detector not loaded and no modelPath provided",
      );
    }
    await detector.load(opts.modelPath);
  }
  const detection = await detector.predict(raster.rgb, raster.height, raster.width);
  if (ownsDetector) detector.dispose();

  // ── A: assemble paragraphs ──
  const layout = buildLayoutArray(
    detection,
    raster.width,
    raster.height,
    pageWidth,
    pageHeight,
  );
  const assembly = assembleParagraphs(rawItems, layout, pageWidth, lines);

  // ── B: translate ──
  const { results: translated, status } = await translateParagraphs(
    assembly.texts,
    opts.translate,
    targetLanguage,
    sourceLanguage,
  );
  const translationFailures = status.filter((s) => s.failed).length;

  // ── C: render ──
  const render = await renderLayoutPreserving(assembly, translated, {
    targetLanguage,
    pageWidth,
    pageHeight,
    cjkFontBytes: opts.cjkFontBytes,
    latinFontBytes: opts.latinFontBytes,
  });

  return {
    bytes: render.bytes,
    stats: {
      paragraphs: assembly.paragraphs.length,
      formulas: assembly.formulas.length,
      formulasDropped: render.stats.formulasDropped,
      paragraphsRendered: render.stats.paragraphsRendered,
      overflowed: render.stats.overflowed,
      translationFailures,
    },
  };
}

// Re-export the prompt helper so the orchestrator's caller can build a translator.
export { formulaPreservingPrompt };
export type { ParagraphTranslator };
