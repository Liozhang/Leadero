/**
 * TextRectResolver — Find text in PDF and return precise annotation rects.
 *
 * Uses PdfJsEngine + PdfPageAnalyzer for character-level matching.
 * Does NOT require Zotero Reader to be open — loads PDF independently.
 */

import { loadDocument, getPage } from "./PdfJsEngine";
import { getRawTextItems } from "./PdfPageAnalyzer";
import type { RawTextItem } from "./PdfIR";

export interface ResolvedRects {
  pageIndex: number;
  rects: number[][];
  matchedText: string;
}

// ─── Normalization ────────────────────────────────────────────────────

/**
 * Normalize whitespace for matching (collapse runs to single space).
 * PDF text extraction often inserts extra spaces or breaks words across lines.
 */
function normalize(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

/**
 * Build the full page text from raw items, tracking offset boundaries.
 * Returns the normalized text and a mapping from character index in the
 * normalized text back to the raw item index.
 */
function buildPageText(items: RawTextItem[]): { text: string; itemMap: number[] } {
  const parts: string[] = [];
  const itemMap: number[] = [];

  for (let i = 0; i < items.length; i++) {
    if (!items[i].str) continue;
    parts.push(items[i].str);
    // Each character in the original string maps to this item index
    for (let j = 0; j < items[i].str.length; j++) {
      itemMap.push(i);
    }
  }

  return {
    text: normalize(parts.join("")),
    itemMap,
  };
}

/**
 * Convert a range of raw text items into PDF rects.
 * Groups consecutive characters by line (similar y-position), then
 * produces [x1, y1, x2, y2] for each line segment.
 */
function itemsToRects(
  items: RawTextItem[],
  startItemIdx: number,
  endItemIdx: number,
): number[][] {
  if (startItemIdx >= items.length || endItemIdx < 0 || startItemIdx > endItemIdx) {
    return [];
  }

  const rects: number[][] = [];
  // Group characters into line segments by y-position proximity
  let lineStart = startItemIdx;

  for (let i = startItemIdx; i <= endItemIdx; i++) {
    const item = items[i];
    const fontSize = Math.abs(item.transform[0]) || Math.abs(item.transform[3]) || 12;

    // Check if this item starts a new line
    const isNewLine =
      i > startItemIdx &&
      item.str.length > 0 &&
      (Math.abs(item.transform[5] - items[i - 1].transform[5]) > fontSize * 0.5 ||
        item.transform[4] < items[i - 1].transform[4] - fontSize * 2);

    if (isNewLine) {
      // Flush the current line
      flushLine(items, lineStart, i - 1, rects);
      lineStart = i;
    }
  }

  // Flush the last line
  flushLine(items, lineStart, endItemIdx, rects);

  return rects;
}

/**
 * Compute a single rect for a run of items on the same line.
 * Rect format: [x1, y1, x2, y2] where (x1,y1)=bottom-left, (x2,y2)=top-right.
 */
function flushLine(
  items: RawTextItem[],
  from: number,
  to: number,
  rects: number[][],
): void {
  if (from > to || from >= items.length) return;

  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;

  for (let i = from; i <= to && i < items.length; i++) {
    const item = items[i];
    if (!item.str) continue;

    const fontSize = Math.abs(item.transform[0]) || Math.abs(item.transform[3]) || 12;
    const x = item.transform[4];
    const y = item.transform[5];
    const w = item.width || fontSize * 0.6;
    const h = fontSize;

    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x + w);
    maxY = Math.max(maxY, y + h);
  }

  if (isFinite(minX)) {
    rects.push([minX, minY, maxX, maxY]);
  }
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Find text in a PDF and return precise annotation rects.
 *
 * @param attachmentId - Zotero PDF attachment item ID
 * @param text - The text to locate (will be normalized for matching)
 * @param pageIndex - Optional 0-based page index to narrow search (disambiguates duplicate text)
 * @returns Match result with pageIndex, rects, and matched text, or null if not found
 */
export async function resolveTextRects(options: {
  attachmentId: number;
  text: string;
  pageIndex?: number;
}): Promise<ResolvedRects | null> {
  const { attachmentId, text, pageIndex } = options;
  const searchText = normalize(text);

  if (!searchText) return null;

  const doc = await loadDocument(attachmentId);
  const totalPages = doc.numPages;

  // Determine page range
  const startPage = pageIndex !== undefined ? pageIndex + 1 : 1;
  const endPage = pageIndex !== undefined ? pageIndex + 1 : totalPages;

  for (let p = startPage; p <= endPage; p++) {
    const pageProxy = await getPage(doc, p);
    const rawItems = await getRawTextItems(pageProxy);

    if (rawItems.length === 0) continue;

    const { text: pageText, itemMap } = buildPageText(rawItems);
    const pos = pageText.indexOf(searchText);

    if (pos === -1) continue;

    // Map normalized text position back to raw item indices
    // The search text spans from pos to pos + searchText.length in normalized text
    // itemMap maps each normalized char index to a raw item index
    const startIdx = itemMap[pos] ?? 0;
    const endIdx = itemMap[pos + searchText.length - 1] ?? (rawItems.length - 1);

    const rects = itemsToRects(rawItems, startIdx, endIdx);

    if (rects.length > 0) {
      return {
        pageIndex: p - 1, // Convert to 0-based
        rects,
        matchedText: pageText.substring(pos, pos + searchText.length),
      };
    }
  }

  return null;
}
