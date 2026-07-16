/**
 * ParagraphAssembler — Stage A of layout-preserving translation.
 *
 * Ported from PDFMathTranslate `pdf2zh/converter.py:228-342` (the "# A. 原文档解析"
 * section). Walks page characters in z-order and groups them into paragraphs +
 * formula groups using the multi-stack algorithm, driven by the layout
 * classification array (which regions are text vs abandon).
 *
 * The assembler is the hardest-to-port piece because it is stateful and
 * order-dependent: it tracks the previous character (`xt` / `xt_cls`) and
 * decides, per character, whether to continue the current paragraph, start a
 * new one, or flush the accumulating formula buffer. Everything is strictly
 * sequential — no forEach / concurrency (converter.py:229 `for child in ltpage`).
 *
 * Input: RawTextItem[] (pdf.js, item-level) + LayoutArray + LineSegment[]
 * Output: AssemblyResult (texts/paragraphs/formulas/globalLines)
 *
 * @module core/pdf/translation/ParagraphAssembler
 */

import type { RawTextItem } from "../PdfIR";
import type { LineSegment } from "../PdfStructAnalyzer";
import type {
  AssemblyResult,
  FormulaGroup,
  LayoutArray,
  LtCharLike,
  LtLineLike,
  Paragraph,
} from "./translationIR";
import { getLayoutCls } from "./LayoutArrayBuilder";

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Assemble characters into paragraphs + formula groups.
 *
 * @param items Raw text items from pdf.js getTextContent() — MUST be in
 *   original (unsorted) z-order, as converter.py relies on draw order. Do NOT
 *   use analyzePage()'s sorted output here.
 * @param layout Layout classification array (from LayoutArrayBuilder).
 * @param pageWidth Page width in points (for vmax threshold).
 * @param lines Vector lines from extractLineSegments().
 */
export function assembleParagraphs(
  items: RawTextItem[],
  layout: LayoutArray,
  pageWidth: number,
  lines: LineSegment[],
): AssemblyResult {
  // Decompose item-level RawTextItems into per-character LtCharLike, preserving
  // order. pdf.js gives one item per "text run" (same font/size); converter.py's
  // pdfminer gives one LTChar per glyph. We split runs into glyphs here.
  const chars: LtCharLike[] = [];
  for (const item of items) {
    if (!item.str) continue;
    decomposeItem(item, chars);
  }

  // ── Multi-stack state (converter.py:172-188) ──
  const sstk: string[] = []; // paragraph text stack (may contain {vn})
  const pstk: Paragraph[] = []; // paragraph geometry stack
  const var_: LtCharLike[][] = []; // formula char groups
  const varl: LtLineLike[][] = []; // formula line groups
  const varf: number[] = []; // formula vertical-offset corrections
  const vlen: number[] = []; // formula widths (filled at the end)
  const lstk: LtLineLike[] = []; // global (non-formula) lines

  let vstk: LtCharLike[] = []; // current formula char buffer
  let vlstk: LtLineLike[] = []; // current formula line buffer
  let vfix = 0; // current formula vertical offset
  let vbkt = 0; // bracket-pair counter (formula continuation)
  let xt: LtCharLike | null = null; // previous char
  let xtCls = -1; // previous char's layout class
  const vmax = pageWidth / 4; // inline-formula max width threshold

  // ── A. Walk characters (converter.py:229-316) ──
  for (const child of chars) {
    let curV = false;
    const cls = getLayoutCls(layout, child.x0, child.y0);

    // Bullet anchor: force abandon so bullets don't seed text paragraphs (converter.py:239)
    const effectiveCls = child.text === "•" ? 0 : cls;

    // Formula detection (converter.py:242-248)
    const isFormulaFont = vflag(child.fontname, child.text);
    const lastTextLen = sstk.length > 0 ? sstk[sstk.length - 1].trim().length : 0;
    const lastSize = pstk.length > 0 ? pstk[pstk.length - 1].size : child.size;
    const isSubscript =
      effectiveCls === xtCls && lastTextLen > 1 && child.size < lastSize * 0.79;
    const isVerticalFont = child.matrix[0] === 0 && child.matrix[3] === 0;
    if (
      effectiveCls === 0 || // abandon region
      isSubscript || // subscript/superscript
      isFormulaFont || // LaTeX/symbol font
      isVerticalFont // vertical typesetting
    ) {
      curV = true;
    }

    // Bracket-pair formula continuation (converter.py:250-256)
    if (!curV) {
      if (vstk.length > 0 && child.text === "(") {
        curV = true;
        vbkt += 1;
      }
      if (vbkt > 0 && child.text === ")") {
        curV = true;
        vbkt -= 1;
      }
    }

    // Formula-end detection (converter.py:257-281)
    const formulaEnds =
      !curV || // char isn't a formula char
      effectiveCls !== xtCls || // different paragraph group
      (sstk.length > 0 &&
        sstk[sstk.length - 1] !== "" &&
        xt !== null &&
        Math.abs(child.x0 - xt.x0) > vmax); // large inline shift

    if (formulaEnds && vstk.length > 0) {
      // Vertical offset correction from text to the formula's right (converter.py:267-272)
      if (
        !curV &&
        effectiveCls === xtCls &&
        xt !== null &&
        child.x0 > Math.max(...vstk.map((v) => v.x0))
      ) {
        vfix = vstk[0].y0 - child.y0;
      }
      // Pure-formula paragraph: disable further connection (converter.py:273-274)
      if (sstk.length > 0 && sstk[sstk.length - 1] === "") {
        xtCls = -1;
      }
      // Flush formula group with {vn} placeholder (converter.py:275-281)
      if (sstk.length === 0) sstk.push(""); // ensure a paragraph exists
      sstk[sstk.length - 1] += `{v${var_.length}}`;
      var_.push(vstk);
      varl.push(vlstk);
      varf.push(vfix);
      vstk = [];
      vlstk = [];
      vfix = 0;
    }

    // New paragraph or continuation (converter.py:283-292)
    if (vstk.length === 0) {
      if (effectiveCls === xtCls && xt !== null && pstk.length > 0) {
        // Same paragraph
        if (child.x0 > xt.x1 + 1) {
          // inline gap → space (converter.py:285-286)
          sstk[sstk.length - 1] += " ";
        } else if (child.x1 < xt.x0) {
          // line retreat → space + brk mark (converter.py:287-289)
          sstk[sstk.length - 1] += " ";
          pstk[pstk.length - 1].brk = true;
        }
      } else {
        // New paragraph (converter.py:290-292)
        sstk.push("");
        pstk.push({
          y: child.y0,
          x: child.x0,
          x0: child.x0,
          x1: child.x0,
          y0: child.y0,
          y1: child.y1,
          size: child.size,
          brk: false,
        });
      }
    }

    if (!curV) {
      // Text into stack — adjust paragraph size for drop-cap/large initials (converter.py:294-300)
      const p = pstk[pstk.length - 1];
      const lastText = sstk[sstk.length - 1];
      if (
        (child.size > p.size || lastText.trim().length === 1) &&
        child.text !== " "
      ) {
        p.y -= child.size - p.size;
        p.size = child.size;
      }
      sstk[sstk.length - 1] += child.text;
    } else {
      // Formula char into buffer — offset correction from text on its left (converter.py:302-308)
      if (
        vstk.length === 0 &&
        effectiveCls === xtCls &&
        xt !== null &&
        child.x0 > xt.x0
      ) {
        vfix = child.y0 - xt.y0;
      }
      vstk.push(child);
    }

    // Update paragraph bbox envelope (converter.py:310-313) — unconditional, after stack ops
    if (pstk.length > 0) {
      const p = pstk[pstk.length - 1];
      p.x0 = Math.min(p.x0, child.x0);
      p.x1 = Math.max(p.x1, child.x1);
      p.y0 = Math.min(p.y0, child.y0);
      p.y1 = Math.max(p.y1, child.y1);
    }

    xt = child;
    xtCls = effectiveCls;
  }

  // ── End-of-page residual formula flush (converter.py:332-337) ──
  if (vstk.length > 0) {
    if (sstk.length === 0) sstk.push("");
    sstk[sstk.length - 1] += `{v${var_.length}}`;
    var_.push(vstk);
    varl.push(vlstk);
    varf.push(vfix);
  }

  // ── Compute formula widths (converter.py:339-342) ──
  const formulas: FormulaGroup[] = [];
  for (let i = 0; i < var_.length; i++) {
    const grp = var_[i];
    const left = grp.length > 0 ? grp[0].x0 : 0;
    const right = grp.reduce((mx, v) => Math.max(mx, v.x1), left);
    vlen.push(right - left);
    formulas.push({
      chars: grp,
      lines: varl[i] ?? [],
      fix: varf[i] ?? 0,
      width: right - left,
    });
  }

  // ── Lines: assign to formulas or global (converter.py:319-329) ──
  // Note: converter.py processes LTLine inline during the char walk, using the
  // current xt_cls. Here lines are processed after; we approximate by assigning
  // a line to the global stack unless it falls inside a known abandon region.
  for (const seg of lines) {
    const mid = getLayoutCls(layout, (seg.x1 + seg.x2) / 2, (seg.y1 + seg.y2) / 2);
    if (mid === 0) {
      // Line in abandon region → likely belongs to a formula/table; attach to
      // the nearest formula group by spatial proximity is complex — for Phase 1
      // we park such lines globally and revisit. (converter.py attaches via xt_cls.)
      lstk.push(lineSegToLtLine(seg));
    } else {
      lstk.push(lineSegToLtLine(seg));
    }
  }

  return { texts: sstk, paragraphs: pstk, formulas, globalLines: lstk };
}

// ─── Item decomposition (pdf.js item → per-char LtCharLike) ──────────

/**
 * Split a pdf.js RawTextItem into per-character LtCharLike entries.
 *
 * pdf.js gives one item per text run with a single `transform` and a total
 * `width`. converter.py's pdfminer yields per-glyph LTChar. We approximate
 * per-glyph geometry by distributing the run width evenly across characters —
 * accurate for monospace, approximate for proportional fonts. This is the main
 * fidelity gap vs the Python reference; Phase 2 can measure per-glyph width via
 * font metrics if layout fidelity demands it.
 */
function decomposeItem(item: RawTextItem, out: LtCharLike[]): void {
  const str = item.str;
  if (!str) return;
  const a = item.transform[0]; // scaleX ≈ font size
  const fontSize = Math.abs(a) || 12;
  // Per-char advance: distribute total width evenly. Falls back to fontSize*0.5
  // when width is 0 (spacing markers).
  const perCharWidth =
    str.length > 0 && item.width > 0 ? item.width / str.length : fontSize * 0.5;
  let x = item.transform[4]; // start x
  const y = item.transform[5]; // baseline y
  // Approximate glyph height from font size; pdf.js doesn't give per-glyph height.
  const glyphH = fontSize;
  for (let i = 0; i < str.length; i++) {
    const ch = str[i];
    const code = ch.codePointAt(0) ?? 0;
    out.push({
      x0: x,
      x1: x + perCharWidth,
      y0: y,
      y1: y + glyphH,
      size: fontSize,
      matrix: item.transform,
      fontname: item.fontName,
      text: ch,
      cid: code,
    });
    x += perCharWidth;
  }
}

// ─── Formula font detection (converter.py:191-225 vflag) ─────────────

// LaTeX / symbol font-family regex (converter.py:205-208). fontname is first
// split on "+" to drop subset prefixes (e.g. "ABCDEF+CMSY10" → "CMSY10").
const LATEX_FONT_RE =
  /(CM[^R]|MS.M|XY|MT|BL|RM|EU|LA|RS|LINE|LCIRCLE|TeX-|rsfs|txsy|wasy|stmary|.*Mono|.*Code|.*Ital|.*Sym|.*Math)/;

/**
 * Detect whether a character is a formula/symbol glyph by font name + unicode
 * category. Ported from converter.py vflag (the self.vfont/self.vchar user
 * override paths are omitted in Phase 1 — always use the built-in heuristics).
 */
function vflag(fontname: string, char: string): boolean {
  // cid placeholder detection (converter.py:198)
  if (char.startsWith("(cid:")) return true;

  // Font-name rule (converter.py:197, 205-208)
  const fn = (fontname || "").split("+").pop() || "";
  if (LATEX_FONT_RE.test(fn)) return true;

  // Unicode-category rule (converter.py:215-224)
  if (char && char !== " ") {
    const code = char.codePointAt(0) ?? 0;
    // Modifier letters, nonspacing marks, modifier symbols, math symbols,
    // line/paragraph/space separators → formula. Greek block 0x370..0x3FF.
    const cat = unicodeCategory(code);
    if (
      cat === "Lm" ||
      cat === "Mn" ||
      cat === "Sk" ||
      cat === "Sm" ||
      cat === "Zl" ||
      cat === "Zp" ||
      cat === "Zs" ||
      (code >= 0x370 && code < 0x400)
    ) {
      return true;
    }
  }
  return false;
}

/**
 * Minimal Unicode general-category derivation without the full ICU table.
 * Covers the categories converter.py checks via unicodedata.category().
 */
function unicodeCategory(code: number): string {
  // ASCII fast paths
  if (code >= 0x30 && code <= 0x39) return "Nd"; // digits
  if (code >= 0x41 && code <= 0x5a) return "Lu"; // A-Z
  if (code >= 0x61 && code <= 0x7a) return "Ll"; // a-z
  if (code === 0x20) return "Zs"; // space
  // Combining marks: 0x0300–0x036F (Mn)
  if (code >= 0x0300 && code <= 0x036f) return "Mn";
  // Math operators: 0x2200–0x22FF (Sm), plus superscript/subscript ranges
  if (code >= 0x2200 && code <= 0x22ff) return "Sm";
  if (code >= 0x2070 && code <= 0x2079) return "No"; // superscript digits (not Sm)
  if (code >= 0x2080 && code <= 0x2089) return "No";
  // Modifier symbols: 0x02B0–0x02FF (Lm modifier letters), 0x0300 already Mn
  if (code >= 0x02b0 && code <= 0x02ff) return "Lm";
  if (code >= 0x0700 && code <= 0x074f) return "Mn"; // Syriac combining
  // Default: assume letter for CJK & other scripts (not a formula category)
  return "Lo";
}

function lineSegToLtLine(seg: LineSegment): LtLineLike {
  return {
    x0: Math.min(seg.x1, seg.x2),
    x1: Math.max(seg.x1, seg.x2),
    y0: Math.min(seg.y1, seg.y2),
    y1: Math.max(seg.y1, seg.y2),
    linewidth: 0.5,
  };
}
