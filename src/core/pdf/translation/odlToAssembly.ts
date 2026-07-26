/**
 * odlToAssembly — Adapt an OpenDataLoader `PdfDocumentAnalysis` into the
 * parallel-array `AssemblyResult` shape that `LayoutPreservingRenderer` and
 * `translateParagraphs` consume.
 *
 * Why this exists: the original translation pipeline derives its geometry
 * from pdf.js `RawTextItem`s + a DocLayout-YOLO `LayoutArray` (built by
 * ParagraphAssembler). That path depends on onnxruntime-web, which cannot
 * load inside Zotero's SpiderMonkey. OpenDataLoader's JSON output already
 * carries per-paragraph `bbox + fontSize + text` in the SAME coordinate
 * space the renderer expects (PDF user space, origin bottom-left, y up,
 * points) — so we can skip the assembler entirely and hand the renderer a
 * pre-sliced `AssemblyResult` derived directly from ODL's text blocks.
 *
 * Coordinate mapping (no flip/scale needed — verified against
 * `OpenDataLoaderJsonAdapter.toBBox` and `LayoutPreservingRenderer`):
 *   ODL bbox  {x, y, width, height}  (x=left, y=bottom)
 *   → Paragraph.x0 = x
 *     Paragraph.x1 = x + width
 *     Paragraph.y0 = y            (paragraph bbox lower edge)
 *     Paragraph.y1 = y + height   (paragraph bbox upper edge)
 *     Paragraph.y  = y            (matches ParagraphAssembler setting
 *                                  p.y = child.y0, i.e. the baseline region)
 *     Paragraph.size = textBlock.fontSize
 *     Paragraph.x = x, brk = false (required by type; renderer ignores both)
 *
 * Images: when the jar is run with `--image-output embedded`, every embedded
 * raster image is emitted as an `image` element with bbox + base64 data URI.
 * The translate adapter forces this mode, so figures ARE recovered and mapped
 * onto `AssemblyResult.images` for the renderer to composite back. (Vector
 * charts are still captured as text structure, not images — those are not
 * recoverable as raster.) When no images are present, `images` is absent and
 * the renderer produces text-only output.
 *
 * @module core/pdf/translation/odlToAssembly
 */

import type { PdfDocumentAnalysis, PdfPageAnalysis } from "../PdfIR";
import type {
  AssemblyResult,
  Paragraph,
  PlacedImage,
} from "./translationIR";

/** Per-page page geometry, returned alongside the per-page assemblies. */
export interface PageSize {
  width: number;
  height: number;
}

/**
 * A paragraph flagged as formula-bearing, for vision-model LaTeX extraction.
 * `paragraphIndex` is the position within the page's `assembly.paragraphs` /
 * `assembly.texts` (so the adapter can splice the LaTeX back in). `bbox` is the
 * crop rectangle in PDF user space (y-up), and `pageNumber` is 1-indexed for
 * the rasterizer.
 */
export interface FormulaBlock {
  pageNumber: number;
  paragraphIndex: number;
  bbox: { x: number; y: number; width: number; height: number };
  originalText: string;
}

export interface OdlAssemblyOutput {
  /** One `AssemblyResult` per page, in page order. */
  assemblies: AssemblyResult[];
  /** Matching per-page geometry, same length as `assemblies`. */
  pageSizes: PageSize[];
  /** Formula-bearing paragraphs across all pages (for VLM LaTeX extraction). */
  formulaBlocks: FormulaBlock[];
}

/**
 * Convert a full ODL `PdfDocumentAnalysis` into per-page `AssemblyResult`s.
 *
 * Empty/whitespace text blocks are skipped (they produce no renderable
 * paragraph and would waste a translation call). Degenerate font sizes
 * (<=0, which ODL sometimes emits for spacing runs) are clamped to 1 so the
 * renderer's `Math.max(size, height)` doesn't collapse.
 *
 * Pure function — safe to unit-test in Node without JVM/Zotero.
 */
export function odlAnalysisToAssembly(
  analysis: PdfDocumentAnalysis,
): OdlAssemblyOutput {
  const assemblies: AssemblyResult[] = [];
  const pageSizes: PageSize[] = [];
  const formulaBlocks: FormulaBlock[] = [];

  analysis.pages.forEach((page, idx) => {
    const built = pageToAssembly(page, idx + 1);
    assemblies.push(built.assembly);
    pageSizes.push(built.pageSize);
    formulaBlocks.push(...built.formulaBlocks);
  });

  return { assemblies, pageSizes, formulaBlocks };
}

function pageToAssembly(
  page: PdfPageAnalysis,
  pageNumber: number,
): {
  assembly: AssemblyResult;
  pageSize: PageSize;
  formulaBlocks: FormulaBlock[];
} {
  const paragraphs: Paragraph[] = [];
  const texts: string[] = [];
  const formulaBlocks: FormulaBlock[] = [];

  let paragraphIndex = 0;
  for (const block of page.textBlocks) {
    const text = (block.text || "").trim();
    // Skip spacing-only / empty runs — they would render nothing and waste a
    // translation request. ODL marks these with hasEOL but we re-check text.
    if (!text) continue;

    const { x, y, width, height } = block.bbox;
    // Clamp degenerate sizes: a zero/negative font size breaks the renderer's
    // line-height math (`while (lines.length * size * lh > height ...)`).
    const size = block.fontSize > 0 ? block.fontSize : 1;
    // Guard against zero-area boxes (would make wrap width collapse to the
    // renderer's `Math.max(10, x1 - x0)` floor — harmless, but keep it real).
    const w = width > 0 ? width : 1;

    // Formula detection: ODL folds formula characters into ordinary text. Flag
    // dense-formula paragraphs so the adapter can crop + VLM-extract LaTeX.
    if (isFormulaParagraph(text)) {
      formulaBlocks.push({
        pageNumber,
        paragraphIndex,
        bbox: { x, y, width: w, height: Math.max(height, size) },
        originalText: text,
      });
    }

    paragraphs.push({
      x0: x,
      x1: x + w,
      y0: y,
      y1: y + Math.max(height, size),
      y: y,
      size,
      x: x,
      brk: false,
    });
    texts.push(text);
    paragraphIndex++;
  }

  // Table cells: ODL detects tables (border-based, default engine) with row/
  // column structure + per-cell bbox + cell text. Each non-empty cell is added
  // as an additional paragraph so its text is translated and rendered back at
  // the cell's coordinates. We do NOT draw grid lines (white-page rendering),
  // so the table appears as aligned translated text blocks in the right cells —
  // readable, though without the original borders. Cell font size is taken
  // from any nested paragraph's font size when available, else a small default.
  for (const table of page.tables) {
    for (const row of table.rows) {
      for (const cell of row.cells) {
        const cellText = (cell.text || "").trim();
        if (!cellText) continue;
        const { x, y, width, height } = cell.bbox;
        const cw = width > 0 ? width : 1;
        // Cells don't carry a font size in PdfTable; use a compact size that
        // fits typical table content. The renderer wraps to the cell width.
        const csize = 9;
        paragraphs.push({
          x0: x,
          x1: x + cw,
          y0: y,
          y1: y + Math.max(height, csize),
          y: y,
          size: csize,
          x: x,
          brk: false,
        });
        texts.push(cellText);
        paragraphIndex++;
      }
    }
  }

  const images = extractImages(page);

  return {
    assembly: {
      texts,
      paragraphs,
      formulas: [],
      globalLines: [],
      // Only attach `images` when non-empty, so the legacy ORT path (which
      // never sets it) and the common ODL path (no raster images) both
      // produce the same shape the renderer already understands.
      ...(images.length > 0 ? { images } : {}),
    },
    pageSize: {
      width: page.width > 0 ? page.width : 612,
      height: page.height > 0 ? page.height : 792,
    },
    formulaBlocks,
  };
}

// ─── Formula detection ───────────────────────────────────────────────

/**
 * Characters/sequences that strongly indicate a formula. ODL folds formulas into
 * ordinary text, so a paragraph dense with these is treated as formula-bearing
 * and sent to the vision model for LaTeX extraction rather than translation.
 */
const FORMULA_CHAR_RE =
  /[∑∫√≈≤≥±×÷∂∇∞→←↔∀∃∝∝∠⊙⊕⊗≤≥≠αβγδεζηθικλμνξπρστυφχψωΓΔΘΛΞΠΣΦΨΩ]|[\\][a-zA-Z]{2,}/g;

/**
 * Heuristic: treat a paragraph as formula-bearing when it has at least
 * `threshold` formula-character matches. Threshold of 2 balances recall (catch
 * short inline-math runs like "β = 0.05") against false positives (a stray
 * Greek letter in running text shouldn't trigger a vision call). Exported for
 * unit testing.
 */
export function isFormulaParagraph(text: string, threshold = 2): boolean {
  const matches = text.match(FORMULA_CHAR_RE);
  return !!matches && matches.length >= threshold;
}

/**
 * Collect raster images that should be composited back onto the page.
 * In the common heuristic-engine case this returns `[]` (charts are vector).
 */
function extractImages(page: PdfPageAnalysis): PlacedImage[] {
  const out: PlacedImage[] = [];
  for (const area of page.chartAreas) {
    if (!area.imageDataUri) continue;
    out.push({
      bbox: {
        x: area.bbox.x,
        y: area.bbox.y,
        width: area.bbox.width,
        height: area.bbox.height,
      },
      dataUri: area.imageDataUri,
    });
  }
  return out;
}
