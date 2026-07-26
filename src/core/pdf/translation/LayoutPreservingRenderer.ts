/**
 * LayoutPreservingRenderer — Stage C of layout-preserving translation.
 *
 * Ported from PDFMathTranslate `pdf2zh/converter.py:367-528` (the "# C. 新文档排版"
 * section). Renders translated text back into the PDF at the original paragraph
 * coordinates, with line-wrapping and dynamic line-height adjustment so the
 * translation fits within the original paragraph's bounding box.
 *
 * ── Phase 1 simplifications (documented for honest scope) ──
 * The Python reference writes raw PDF content-stream operators (BT...ET, Tf/Tm/TJ)
 * via PyMuPDF and re-renders formula glyphs at their captured positions. That
 * full fidelity requires:
 *   (a) injecting content streams into pdf-lib's object tree (pdf-image-extractor.ts
 *       shows the ctx.enumerateIndirectObjects pattern), and
 *   (b) precise per-glyph width measurement via embedded CJK font metrics.
 *
 * Phase 1 instead uses pdf-lib's high-level `drawText` + `drawTextWithOptions` on
 * a fresh output page sized to match the source. This produces a valid, viewable
 * translated PDF that proves the A→B→C pipeline end-to-end. Gaps vs the reference:
 *   - Formulas ({vn}) are rendered as their plain-text fallback, not re-positioned
 *     glyphs. (Stage A still captures them; Stage C just doesn't re-emit vector math.)
 *   - Line wrapping uses pdf-lib's word wrap at the paragraph x1 boundary, which
 *     approximates but doesn't exactly match converter.py's per-glyph advance loop.
 * These are tracked for Phase 2 — see research doc §6.2 "布局重建".
 *
 * @module core/pdf/translation/LayoutPreservingRenderer
 */

import { PDFDocument, PDFFont, StandardFonts, rgb } from "pdf-lib";
// @pdf-lib/fontkit is the sibling package required to embed non-standard fonts
// (CJK, custom TTFs). It is a direct dependency (see package.json) — pdf-lib lists
// it as a devDependency only, so it does NOT ship with pdf-lib; we must register
// it explicitly via pdfDoc.registerFontkit() before embedFont() can subset a TTF.
// The module exports a `create(buffer)` function plus Font/Glyph interfaces; pdf-lib
// calls `fontkit.create(fontData)` (CustomFontEmbedder.ts), so we pass the whole
// module namespace as the fontkit instance.
import * as fontkit from "@pdf-lib/fontkit";
import type { AssemblyResult, Paragraph } from "./translationIR";

// ─── Line-height presets (converter.py:377-381 LANG_LINEHEIGHT_MAP) ──

const LANG_LINEHEIGHT_MAP: Record<string, number> = {
  "zh-cn": 1.4,
  "zh-tw": 1.4,
  "zh-hans": 1.4,
  "zh-hant": 1.4,
  zh: 1.4,
  ja: 1.1,
  ko: 1.2,
  en: 1.2,
  "en-us": 1.2,
  ar: 1.0,
  ru: 0.8,
  uk: 0.8,
  ta: 0.8,
};

// ─── Public API ──────────────────────────────────────────────────────

export interface RenderOptions {
  /** Target language code, used to pick line-height preset (converter.py:381). */
  targetLanguage: string;
  /** Page dimensions in points (must match the source page). */
  pageWidth: number;
  pageHeight: number;
  /**
   * Optional CJK (or other non-Latin) font bytes — a TTF/OTF buffer for the
   * target script. When provided, the renderer registers fontkit and embeds the
   * font with subsetting, so CJK glyphs actually render. When omitted, falls back
   * to StandardFonts (Helvetica) and un-encodable glyphs become '?'.
   *
   * Production caller loads this once (e.g. Noto Sans SC from ModelDownloadManager)
   * and passes the same buffer across pages.
   */
  cjkFontBytes?: ArrayBuffer | Uint8Array;
  /**
   * Original source PDF bytes — when provided, the renderer LOADS the source PDF
   * and overlays the translation on the matching page (drawn over white masks that
   * cover the original text). This preserves ALL original vector content (figures,
   * charts, table grid lines, backgrounds) at full fidelity — no rasterization.
   * When omitted, falls back to the white-page mode (text only, figures lost).
   *
   * `sourcePageIndex` (0-indexed) selects which page of the source to overlay.
   */
  sourcePdfBytes?: ArrayBuffer | Uint8Array;
  sourcePageIndex?: number;
}

export interface RenderResult {
  /** Bytes of the translated PDF (single page). */
  bytes: Uint8Array;
  /** Diagnostics: how many paragraphs rendered, how many formulas dropped. */
  stats: {
    paragraphsRendered: number;
    formulasDropped: number;
    overflowed: number;
    /** Raster images composited back onto the page (ODL path only). */
    imagesRendered: number;
    imagesDropped: number;
  };
}

/**
 * Render translated paragraphs into a fresh single-page PDF at original coords.
 *
 * Coordinate translation: converter.py works in PDF user space (y up). pdf-lib's
 * `drawText` also uses y-up from the page's bottom-left, so coordinates pass
 * through directly — EXCEPT pdf-lib's y is the text *baseline*, while
 * `Paragraph.y` is the top-of-glyph region captured by the assembler. We shift
 * down by one line so the first line sits where the source paragraph began.
 *
 * @param assembly Stage A output (paragraphs + formulas).
 * @param translated Stage B output (translated texts, aligned with assembly.paragraphs).
 */
export async function renderLayoutPreserving(
  assembly: AssemblyResult,
  translated: string[],
  options: RenderOptions,
): Promise<RenderResult> {
  const { targetLanguage, pageWidth, pageHeight } = options;
  const lineHeight = LANG_LINEHEIGHT_MAP[targetLanguage.toLowerCase()] ?? 1.1;

  // Document creation: when sourcePdfBytes is provided, LOAD the original PDF so
  // the translated page overlays the source — preserving all vector content
  // (figures, charts, table lines, backgrounds) at full fidelity. Otherwise fall
  // back to creating a fresh white-page document (text + composited images only).
  const overlayMode = !!options.sourcePdfBytes;
  const pdfDoc = overlayMode
    ? await PDFDocument.load(options.sourcePdfBytes as any)
    : await PDFDocument.create();

  // Font selection: prefer the injected CJK font (covers full glyph range, so the
  // sanitizeForFont fallback below becomes a no-op). Fall back to Standard Helvetica
  // when no CJK font is provided — Latin still renders, non-Latin becomes '?'.
  let font: PDFFont;
  let useCJK = false;
  if (options.cjkFontBytes) {
    // fontkit must be registered before embedFont can subset a custom TTF.
    // @pdf-lib/fontkit is a sibling dependency (pdf-lib lists it as devDep only).
    pdfDoc.registerFontkit(fontkit);
    try {
      font = await pdfDoc.embedFont(options.cjkFontBytes as any, {
        subset: true, // embed only glyphs actually used → keeps output small
      });
      useCJK = true;
    } catch {
      // Corrupt/unsupported font buffer — degrade to Standard rather than abort.
      font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    }
  } else {
    font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  }

  // In overlay mode, pick the matching source page; otherwise create a fresh page.
  let page: ReturnType<PDFDocument["addPage"]>;
  if (overlayMode) {
    const pages = pdfDoc.getPages();
    const idx = Math.min(options.sourcePageIndex ?? 0, pages.length - 1);
    page = pages[idx];
  } else {
    page = pdfDoc.addPage([pageWidth, pageHeight]);
  }
  const stats = {
    paragraphsRendered: 0,
    formulasDropped: 0,
    overflowed: 0,
    imagesRendered: 0,
    imagesDropped: 0,
  };

  for (
    let i = 0;
    i < assembly.paragraphs.length && i < translated.length;
    i++
  ) {
    const p = assembly.paragraphs[i];
    let text = translated[i];
    if (!text) continue;

    // Strip {vn} formula placeholders — Phase 1 renders text only. Track dropped
    // formulas so the diagnostic makes the fidelity gap visible.
    const stripped = stripFormulaPlaceholders(text);
    if (stripped.dropped > 0) stats.formulasDropped += stripped.dropped;
    text = stripped.text;
    if (!text.trim()) continue;

    // In overlay mode, cover the original text with a white rectangle so the
    // source text doesn't bleed through under the translation. In white-page
    // mode the page is already blank — no mask needed.
    if (overlayMode) {
      page.drawRectangle({
        x: p.x0 - 1,
        y: page.getHeight() - p.y1 - 1,
        width: (p.x1 - p.x0) + 2,
        height: (p.y1 - p.y0) + 2,
        color: rgb(1, 1, 1),
      });
    }

    renderParagraph(page, font, p, text, lineHeight, useCJK, stats);
    stats.paragraphsRendered++;
  }

  // Composite raster images back onto the page (white-page mode only). In overlay
  // mode the original images are already in the source PDF — skip to avoid
  // double-drawing and wasted embed work.
  if (!overlayMode && assembly.images && assembly.images.length > 0) {
    for (const img of assembly.images) {
      try {
        const embedded = await embedDataUri(pdfDoc, img.dataUri);
        if (!embedded) {
          stats.imagesDropped++;
          continue;
        }
        page.drawImage(embedded, {
          x: img.bbox.x,
          y: img.bbox.y,
          width: img.bbox.width,
          height: img.bbox.height,
        });
        stats.imagesRendered++;
      } catch {
        // Bad data URI / unsupported format — degrade gracefully, keep going.
        stats.imagesDropped++;
      }
    }
  }

  const bytes = await pdfDoc.save();
  return { bytes, stats };
}

// ─── Overlay mode: translate all pages in one source document ─────────

/**
 * Overlay-mode batch renderer: LOADS the source PDF once, overlays translated
 * text on every page (white masks over original text + translated text drawn on
 * top), preserving ALL original vector content (figures, charts, table lines,
 * backgrounds) at full fidelity. Saves once → returns the complete document.
 *
 * This is the high-fidelity path: no rasterization, text stays selectable,
 * output size ≈ source size. Use this when sourcePdfBytes is available;
 * fall back to per-page renderLayoutPreserving (white-page mode) otherwise.
 *
 * @param assemblies Per-page geometry + texts (from odlAnalysisToAssembly).
 * @param translatedSets Per-page translated text arrays, aligned with assemblies.
 */
export async function renderOverlayTranslated(
  sourcePdfBytes: ArrayBuffer | Uint8Array,
  assemblies: AssemblyResult[],
  translatedSets: string[][],
  options: {
    targetLanguage: string;
    cjkFontBytes?: ArrayBuffer | Uint8Array;
  },
): Promise<{ bytes: Uint8Array; stats: RenderResult["stats"] }> {
  const lineHeight =
    LANG_LINEHEIGHT_MAP[options.targetLanguage.toLowerCase()] ?? 1.1;

  // Normalize to a clean Uint8Array (handles ArrayBuffer, byteOffset views,
  // and cross-realm typed arrays that confuse pdf-lib's type checks).
  const cleanBytes =
    sourcePdfBytes instanceof Uint8Array
      ? sourcePdfBytes.byteOffset === 0 &&
        sourcePdfBytes.byteLength === sourcePdfBytes.buffer.byteLength
        ? sourcePdfBytes
        : sourcePdfBytes.slice()
      : new Uint8Array(sourcePdfBytes);
  const pdfDoc = await PDFDocument.load(cleanBytes);

  let font: PDFFont;
  let useCJK = false;
  if (options.cjkFontBytes) {
    pdfDoc.registerFontkit(fontkit);
    try {
      font = await pdfDoc.embedFont(options.cjkFontBytes as any, {
        subset: true,
      });
      useCJK = true;
    } catch {
      font = await pdfDoc.embedFont(StandardFonts.Helvetica);
    }
  } else {
    font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  }

  const pages = pdfDoc.getPages();
  const stats = {
    paragraphsRendered: 0,
    formulasDropped: 0,
    overflowed: 0,
    imagesRendered: 0,
    imagesDropped: 0,
  };

  for (let i = 0; i < assemblies.length && i < pages.length; i++) {
    const assembly = assemblies[i];
    const translated = translatedSets[i] ?? [];
    const page = pages[i];

    for (
      let j = 0;
      j < assembly.paragraphs.length && j < translated.length;
      j++
    ) {
      const p = assembly.paragraphs[j];
      let text = translated[j];
      if (!text) continue;
      const stripped = stripFormulaPlaceholders(text);
      if (stripped.dropped > 0) stats.formulasDropped += stripped.dropped;
      text = stripped.text;
      if (!text.trim()) continue;

      // White mask over the original text so it doesn't bleed through.
      page.drawRectangle({
        x: p.x0 - 1,
        y: page.getHeight() - p.y1 - 1,
        width: p.x1 - p.x0 + 2,
        height: p.y1 - p.y0 + 2,
        color: rgb(1, 1, 1),
      });
      renderParagraph(page, font, p, text, lineHeight, useCJK, stats);
      stats.paragraphsRendered++;
    }
  }

  const bytes = await pdfDoc.save();
  return { bytes, stats };
}

// ─── Paragraph rendering with dynamic line height (converter.py:513-516) ─

/**
 * Render one paragraph, shrinking line-height until the wrapped text fits the
 * original paragraph height (converter.py:515-516 `while (lidx+1)*size*lh > height`).
 */
function renderParagraph(
  page: ReturnType<PDFDocument["addPage"]>,
  font: PDFFont,
  p: Paragraph,
  text: string,
  defaultLineHeight: number,
  useCJK: boolean,
  stats: { overflowed: number },
): void {
  const size = p.size;
  const maxWidth = Math.max(10, p.x1 - p.x0); // wrap width = paragraph right - left boundary
  const height = Math.max(size, p.y1 - p.y0); // original paragraph height

  // Sanitize glyphs the font can't encode. With the embedded CJK font this is a
  // near-no-op (it covers the full CJK + Latin range); with StandardFonts fallback
  // it replaces un-encodable code points (ligatures ﬁﬂ, CJK, emoji) with '?' so
  // width measurement / drawing don't throw.
  const safe = useCJK ? text : sanitizeForFont(text, font);

  // pdf-lib measures wrapped lines; iterate shrinking line height to fit (converter.py:513-516)
  let lh = defaultLineHeight;
  const lines =
    safe.length === 0
      ? [safe]
      : font.widthOfTextAtSize(safe, size) > maxWidth
        ? wrapText(safe, maxWidth, font, size)
        : [safe];
  while (lines.length * size * lh > height && lh >= 1) {
    lh -= 0.05;
  }
  if (lines.length * size * lh > height) {
    stats.overflowed++; // still doesn't fit after shrinking to lh=1.0 — render anyway
  }

  // Baseline: converter.py renders at p.y (top), descending by line height per line.
  // pdf-lib drawText y is the baseline; shift down by `size` so first line top ≈ p.y.
  let baselineY = page.getHeight() - p.y - size;
  for (const line of lines) {
    if (line.length === 0) {
      baselineY -= size * lh;
      continue;
    }
    try {
      page.drawText(line, {
        x: p.x0,
        y: baselineY,
        size,
        font,
        color: rgb(0, 0, 0),
      });
    } catch {
      // Glyph missing in StandardFonts (e.g. CJK) — skip silently; Phase 2 font embedding fixes this.
    }
    baselineY -= size * lh;
  }
}

// ─── Helpers ─────────────────────────────────────────────────────────

/**
 * Replace glyphs the font cannot encode with '?'. pdf-lib's StandardFonts throw
 * on WinAnsi-incompatible code points (ligatures ﬁﬂ, CJK, emoji) during BOTH
 * width measurement and drawing, which would abort the whole render. We probe
 * per character with `font.encodeText` (cheap) and swap failures for '?'.
 *
 * Phase 2 removes this by embedding a CJK font (Noto) that covers these ranges.
 */
function sanitizeForFont(text: string, font: PDFFont): string {
  let out = "";
  for (const ch of text) {
    try {
      font.encodeText(ch);
      out += ch;
    } catch {
      out += "?";
    }
  }
  // Collapse runs of '?' and trim — avoids ugly streaks from fully-CJK paragraphs
  return out.replace(/\?{2,}/g, "…").trim();
}

/**
 * Tolerant formula-placeholder stripper. converter.py uses the same regex on the
 * consume side (converter.py:410-411) — `\{\s*v[\d\s]+\}`, case-insensitive — so
 * even if the translator mangled spacing, we still recognize and drop the token.
 * Phase 1 drops formulas entirely (no vector re-render); Phase 2 will emit them.
 */
function stripFormulaPlaceholders(text: string): {
  text: string;
  dropped: number;
} {
  const re = /\{\s*v[\d\s]+\}/gi;
  const matches = text.match(re);
  return {
    text: text.replace(re, "").trim(),
    dropped: matches ? matches.length : 0,
  };
}

/**
 * Embed a `data:image/...;base64,...` URI into the pdf document, picking the
 * right embedder by MIME. Returns null on an unparseable/unsupported URI so the
 * caller can count it as dropped without aborting the whole page render.
 *
 * pdf-lib only exposes `embedPng` and `embedJpg`; other formats (gif/webp/svg)
 * are not supported and fall through to null.
 */
async function embedDataUri(
  pdfDoc: PDFDocument,
  dataUri: string,
): Promise<ReturnType<PDFDocument["embedPng"]> | null> {
  const match = dataUri.match(/^data:image\/([a-z+]+);base64,(.+)$/i);
  if (!match) return null;
  const [, mimeRaw, b64] = match;
  const mime = mimeRaw.toLowerCase();
  // atob is available in both Zotero's chrome realm (window) and Node test env.
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  if (mime === "png") return await pdfDoc.embedPng(bytes);
  if (mime === "jpeg" || mime === "jpg") return await pdfDoc.embedJpg(bytes);
  return null;
}

/**
 * Greedy word wrap by measured width. Approximates converter.py's per-glyph
 * advance loop (converter.py:409-497) at coarser (word) granularity.
 */
function wrapText(
  text: string,
  maxWidth: number,
  font: PDFFont,
  size: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const candidate = current ? current + " " + word : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth || !current) {
      current = candidate;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}
