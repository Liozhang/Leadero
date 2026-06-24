/**
 * ReaderTextRectResolver — Resolve text → PDF rects using Zotero Reader's cached page data.
 *
 * When the Reader has a PDF open, `_pdfPages[pageIndex].chars` contains every character
 * with its position. This module replicates the core logic from Zotero's
 * reader/src/pdf/selection.js (getTextFromChars, getRectsFromChars, getSortIndex)
 * to convert a text search into precise annotation rects — without loading pdfjs-dist.
 */

// ─── Types from Zotero Reader's pdfPages structure ──────────────────────

export interface ReaderChar {
  c: string;
  rect: number[];
  inlineRect: number[];
  ignorable?: boolean;
  spaceAfter?: boolean;
  lineBreakAfter?: boolean;
  paragraphBreakAfter?: boolean;
}

export interface PdfPageData {
  chars: ReaderChar[];
  viewBox: number[];
}

// ─── Replicated from Zotero selection.js ───────────────────────────────

function getTextFromChars(chars: ReaderChar[]): string {
  const parts: string[] = [];
  for (const char of chars) {
    if (!char.ignorable) {
      parts.push(char.c);
      if (char.spaceAfter || char.lineBreakAfter) {
        parts.push(" ");
      }
    }
    if (!char.ignorable && char.paragraphBreakAfter) {
      parts.push(" ");
    }
  }
  return parts.join("").trim();
}

function getRectsFromChars(chars: ReaderChar[]): number[][] {
  const lineRects: number[][] = [];
  let currentLineRect: number[] | null = null;

  for (const char of chars) {
    if (char.ignorable) continue;
    if (!currentLineRect) {
      currentLineRect = char.inlineRect.slice();
    }
    currentLineRect = [
      Math.min(currentLineRect[0], char.inlineRect[0]),
      Math.min(currentLineRect[1], char.inlineRect[1]),
      Math.max(currentLineRect[2], char.inlineRect[2]),
      Math.max(currentLineRect[3], char.inlineRect[3]),
    ];
    if (char.lineBreakAfter) {
      lineRects.push(currentLineRect);
      currentLineRect = null;
    }
  }
  if (currentLineRect) {
    lineRects.push(currentLineRect);
  }
  return lineRects;
}

function getClosestOffset(chars: ReaderChar[], rect: number[]): number {
  let dist = Infinity;
  let idx = 0;
  for (let i = 0; i < chars.length; i++) {
    if (chars[i].ignorable) continue;
    const charRect = chars[i].inlineRect;
    const cx = (charRect[0] + charRect[2]) / 2;
    const cy = (charRect[1] + charRect[3]) / 2;
    const rx = (rect[0] + rect[2]) / 2;
    const ry = (rect[1] + rect[3]) / 2;
    const d = (cx - rx) ** 2 + (cy - ry) ** 2;
    if (d < dist) {
      dist = d;
      idx = i;
    }
  }
  return idx;
}

function getTopMostRect(rects: number[][]): number[] | undefined {
  return rects.slice().sort((a, b) => b[3] - a[3])[0];
}

function getSortIndex(
  pdfPages: Record<number, PdfPageData>,
  pageIndex: number,
  rects: number[][],
): string {
  const page = pdfPages[pageIndex];
  const offset = page?.chars?.length ? getClosestOffset(page.chars, getTopMostRect(rects)!) : 0;
  const viewBox = page?.viewBox || [0, 0, 612, 792];
  const pageHeight = viewBox[3] - viewBox[1];
  const topRect = getTopMostRect(rects);
  const top = topRect ? Math.max(0, pageHeight - topRect[3]) : 0;

  return [
    String(pageIndex).slice(0, 5).padStart(5, "0"),
    String(offset).slice(0, 6).padStart(6, "0"),
    String(Math.floor(top)).slice(0, 5).padStart(5, "0"),
  ].join("|");
}

// ─── Normalization ──────────────────────────────────────────────────────

function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

// ─── Public API ────────────────────────────────────────────────────────

export interface ResolvedRects {
  pageIndex: number;
  rects: number[][];
  sortIndex: string;
  matchedText: string;
}

/**
 * Find text in Reader's cached pdfPages and return annotation rects.
 *
 * @param pdfPages - Reader's `_internalReader._primaryView._pdfPages`
 * @param text - Text to locate (will be normalized for matching)
 * @param pageIndex - Optional 0-based page index to narrow search
 * @returns Match result or null if not found
 */
export function resolveTextRectsFromReader(
  pdfPages: Record<number, PdfPageData>,
  text: string,
  pageIndex?: number,
): ResolvedRects | null {
  const searchText = normalize(text);
  if (!searchText) return null;

  const pageKeys = Object.keys(pdfPages).map(Number);
  if (pageKeys.length === 0) return null;

  const targets = pageIndex !== undefined ? [pageIndex] : pageKeys;

  for (const pi of targets) {
    const page = pdfPages[pi];
    if (!page?.chars?.length) continue;

    const pageText = normalize(getTextFromChars(page.chars));
    const pos = pageText.indexOf(searchText);
    if (pos === -1) continue;

    // Map normalized text position back to char indices
    // Build mapping: normalized char index → raw char index
    let normIdx = 0;
    let startChar = -1;
    let endChar = -1;

    for (let i = 0; i < page.chars.length; i++) {
      const char = page.chars[i];
      if (char.ignorable) continue;

      if (normIdx === pos) startChar = i;
      if (normIdx === pos + searchText.length - 1) endChar = i;

      normIdx++;
      // Count whitespace emitted by getTextFromChars: one space per flag
      if (char.spaceAfter || char.lineBreakAfter) {
        normIdx++;
      }
      if (char.paragraphBreakAfter) {
        normIdx++;
      }
    }

    // Fallback: clamp to valid range
    if (startChar < 0) startChar = 0;
    if (endChar < 0) endChar = page.chars.length - 1;
    if (startChar > endChar) continue;

    const matchedChars = page.chars.slice(startChar, endChar + 1);
    const rects = getRectsFromChars(matchedChars);
    const sortIndex = getSortIndex(pdfPages, pi, rects);

    if (rects.length > 0) {
      return {
        pageIndex: pi,
        rects,
        sortIndex,
        matchedText: pageText.substring(pos, pos + searchText.length),
      };
    }
  }

  return null;
}
