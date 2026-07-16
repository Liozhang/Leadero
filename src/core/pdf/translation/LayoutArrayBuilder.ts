/**
 * LayoutArrayBuilder — Convert DocLayout-YOLO detections into the 2D layout
 * classification array consumed by ParagraphAssembler.
 *
 * Ported from PDFMathTranslate `pdf2zh/high_level.py:134-159`. The DocLayout-YOLO
 * model outputs bounding boxes in *image pixel space* (y-down); the assembler
 * consumes a classification array indexed in *PDF user space* (y-up, points).
 * This module bridges the two: it builds a `width × height` Int32Array in PDF
 * point space and rasterizes each detection box into it.
 *
 * Two-pass fill (high_level.py:140-159):
 *   1. Non-abandon boxes (text/title/caption/...) → region value = boxIndex + 2
 *   2. Abandon boxes (figure/table/isolate_formula/formula_caption) → overwrite 0
 * The second pass wins, so an isolated formula sitting inside a text region is
 * correctly marked abandon.
 *
 * @module core/pdf/translation/LayoutArrayBuilder
 */

import type { DocLayoutResult, YoloDetection } from "../layout/DocLayoutOnnxDetector";
import type { LayoutArray } from "./translationIR";

// ─── Abandon classes (high_level.py:138 vcls) ────────────────────────
//
// DocStructBench class names → those treated as "abandon" regions where text
// is force-classified as formula (converter.py:243 cls==0 → cur_v=True):
//   picture=figure, table=table, formula=isolate_formula, caption=formula_caption
// ("abandon" itself isn't in the DocStructBench set, but kept for safety.)
const ABANDON_CLASS_NAMES = new Set([
  "abandon",
  "figure",
  "table",
  "isolate_formula",
  "formula_caption",
  // DocStructBench equivalents (DOCSTRUCTBENCH_CLASS_NAMES in DocLayoutOnnxDetector)
  "picture",
  "formula",
  "caption",
]);

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Build the layout classification array for one page.
 *
 * @param detection Result from DocLayoutOnnxDetector.predict() — boxes in image
 *   pixel coordinates (y-down).
 * @param imageWidth Pixel width of the rasterized page fed to the detector.
 * @param imageHeight Pixel height of the rasterized page fed to the detector.
 * @param pageWidthPt Page width in PDF points (PDF user space).
 * @param pageHeightPt Page height in PDF points.
 * @returns LayoutArray in PDF-point space; data[y*width+x] gives the class id.
 */
export function buildLayoutArray(
  detection: DocLayoutResult,
  imageWidth: number,
  imageHeight: number,
  pageWidthPt: number,
  pageHeightPt: number,
): LayoutArray {
  // The layout array lives in PDF-point space so the assembler can index it
  // directly with character x/y (which are in points). Round to integer point
  // resolution — sufficient for paragraph grouping.
  const width = Math.max(1, Math.round(pageWidthPt));
  const height = Math.max(1, Math.round(pageHeightPt));
  const data = new Int32Array(width * height).fill(1); // 1 = background

  // Scale: image pixel → PDF point. Boxes come in pixel coords; the same
  // physical region maps to point coords via this ratio.
  const sx = pageWidthPt / imageWidth;
  const sy = pageHeightPt / imageHeight;

  const abandonNameSet = resolveAbandonNames(detection.classNames);

  // Pass 1: non-abandon boxes → value = boxIndex + 2 (high_level.py:140-148)
  let textBoxIndex = 0;
  for (const box of detection.boxes) {
    const name = detection.classNames[box.cls];
    if (abandonNameSet.has(name)) continue;
    fillBox(data, width, height, box, sx, sy, pageHeightPt, textBoxIndex + 2);
    textBoxIndex++;
  }

  // Pass 2: abandon boxes → overwrite 0 (high_level.py:149-159, runs second so it wins)
  for (const box of detection.boxes) {
    const name = detection.classNames[box.cls];
    if (!abandonNameSet.has(name)) continue;
    fillBox(data, width, height, box, sx, sy, pageHeightPt, 0);
  }

  return { data, width, height };
}

/**
 * Read the layout class at PDF-point coordinates (x, y), clamped to bounds.
 * Mirrors converter.py:236-237 `np.clip(int(child.x0), 0, w-1)`.
 */
export function getLayoutCls(layout: LayoutArray, x: number, y: number): number {
  const cx = Math.max(0, Math.min(layout.width - 1, Math.round(x)));
  const cy = Math.max(0, Math.min(layout.height - 1, Math.round(y)));
  return layout.data[cy * layout.width + cx];
}

// ─── Internals ───────────────────────────────────────────────────────

/**
 * Fill a box region in the layout array. Converts image-space (y-down) box to
 * PDF-space (y-up) and applies the ±1px expansion from high_level.py:142-146.
 *
 * The y-flip: image y0 (top) ↔ PDF y1 (top is higher in PDF). The +1/-1 nudge
 * expands the box by ~1 point to avoid gaps at box edges (converter.py relies
 * on contiguous coverage for paragraph grouping).
 */
function fillBox(
  data: Int32Array,
  width: number,
  height: number,
  box: YoloDetection,
  sx: number,
  sy: number,
  pageHeightPt: number,
  value: number,
): void {
  // box.xyxy is [x1,y1,x2,y2] in image pixel space (y-down)
  const [ix0, iy0, ix1, iy1] = box.xyxy;
  // Scale pixel → point
  let px0 = ix0 * sx;
  let px1 = ix1 * sx;
  // Flip y: image top (iy0) maps to PDF high y. high_level.py: y0 = h - y1 - 1, y1 = h - y0 + 1.
  // The asymmetric -1/+1 is applied below via `expand` (approximated in point space).
  let py0 = pageHeightPt - iy1 * sy;
  let py1 = pageHeightPt - iy0 * sy;
  // ±1 pixel expansion (high_level.py:142-146). Approximated in point space as the
  // pixel→point scale; the asymmetric -1/+1 from the original is small vs box size.
  const expand = Math.max(sx, sy);
  px0 = px0 - expand;
  px1 = px1 + expand;
  py0 = py0 - expand;
  py1 = py1 + expand;
  // Clamp + round to array indices. x clamps to width, y clamps to HEIGHT (not width).
  const x0i = Math.max(0, Math.min(width - 1, Math.round(px0)));
  const x1i = Math.max(0, Math.min(width - 1, Math.round(px1)));
  const y0i = Math.max(0, Math.min(height - 1, Math.round(py0)));
  const y1i = Math.max(0, Math.min(height - 1, Math.round(py1)));
  if (x1i < x0i || y1i < y0i) return;
  for (let y = y0i; y <= y1i; y++) {
    const rowOff = y * width;
    for (let x = x0i; x <= x1i; x++) {
      data[rowOff + x] = value;
    }
  }
}

/**
 * Resolve which class names are "abandon" for this model. Uses the model's own
 * `classNames` so it stays correct if a different DocLayout-YOLO export is loaded.
 */
function resolveAbandonNames(classNames: string[]): Set<string> {
  const set = new Set<string>();
  for (const name of classNames) {
    if (ABANDON_CLASS_NAMES.has(name)) set.add(name);
  }
  // Always include the canonical names so ABANDON_CLASS_NAMES works even if the
  // model reports slightly different spellings (we check membership by name).
  ABANDON_CLASS_NAMES.forEach((n) => set.add(n));
  return set;
}
