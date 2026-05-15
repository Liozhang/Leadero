/**
 * PdfPageAnalyzer — Extracts structured text blocks from a single PDF page.
 *
 * Uses pdf.js getTextContent() API to obtain per-character coordinates,
 * then assembles them into PdfTextBlock[] with bounding boxes, font info,
 * and spatial metadata.
 *
 * This is the foundation for all higher-level detectors (columns, tables, etc.)
 */

import type { PdfTextBlock, BBox } from "./PdfIR";

// ─── Types for pdf.js text content ───────────────────────────────────

interface TextItem {
  str: string;
  dir: string;
  transform: number[]; // [scaleX, skewY, skewX, scaleY, x, y]
  width: number;
  height: number;
  fontName: string;
  hasEOL: boolean;
}

interface TextMarkedContent {
  type: string;
  id: string;
}

type TextContentItem = TextItem | TextMarkedContent;

function isTextItem(item: TextContentItem): item is TextItem {
  return "str" in item;
}

// ─── Transform helper ────────────────────────────────────────────────

/**
 * Extract position and size from pdf.js transform matrix.
 *
 * Transform: [scaleX, skewY, skewX, scaleY, translateX, translateY]
 * PDF coordinate system: origin at bottom-left, y increases upward.
 */
function transformToBBox(transform: number[], width: number, height: number): BBox {
  const x = transform[4];
  const y = transform[5];
  const fontSize = Math.abs(transform[0]) || Math.abs(transform[3]) || 12;

  return {
    x,
    y,
    width: width || fontSize * 0.6, // approximate if width is 0
    height: height || fontSize,
  };
}

// ─── Text block assembly ─────────────────────────────────────────────

/**
 * Merge adjacent text items on the same line into blocks.
 *
 * Items are merged when:
 * - Same font name
 * - Similar y position (within fontSize * 0.3)
 * - Close x proximity (gap < fontSize * 0.5)
 */
function mergeAdjacentItems(items: TextItem[]): PdfTextBlock[] {
  if (items.length === 0) return [];

  const blocks: PdfTextBlock[] = [];
  let current: PdfTextBlock | null = null;

  for (const item of items) {
    if (!item.str && !item.hasEOL) continue;

    const fontSize = Math.abs(item.transform[0]) || Math.abs(item.transform[3]) || 12;
    const bbox = transformToBBox(item.transform, item.width, item.height);

    // Start new block on EOL or first item
    if (item.hasEOL || current === null) {
      if (current && current.text.trim().length > 0) {
        blocks.push(current);
      }
      if (item.str) {
        current = {
          text: item.str,
          bbox,
          fontSize,
          fontName: item.fontName,
          hasEOL: item.hasEOL,
        };
      } else {
        current = null;
      }
      continue;
    }

    // Check if we should merge with current block
    const shouldMerge =
      current.fontName === item.fontName &&
      Math.abs(current.bbox.y - bbox.y) < fontSize * 0.3 &&
      Math.abs(current.bbox.x + current.bbox.width - bbox.x) < fontSize * 0.8;

    if (shouldMerge) {
      // Extend current block
      current.text += item.str;
      // Guard: if new item overlaps current (starts before current ends), extend to cover both
      if (bbox.x < current.bbox.x + current.bbox.width) {
        current.bbox.width = Math.max(
          current.bbox.width,
          bbox.x + bbox.width - current.bbox.x,
        );
      } else {
        current.bbox.width = bbox.x + bbox.width - current.bbox.x;
      }
      current.bbox.height = Math.max(current.bbox.height, bbox.height);
      current.hasEOL = item.hasEOL;
    } else {
      // Push current, start new
      if (current.text.trim().length > 0) {
        blocks.push(current);
      }
      current = {
        text: item.str,
        bbox,
        fontSize,
        fontName: item.fontName,
        hasEOL: item.hasEOL,
      };
    }
  }

  if (current && current.text.trim().length > 0) {
    blocks.push(current);
  }

  return blocks;
}

// ─── Main API ────────────────────────────────────────────────────────

export interface PageAnalysisResult {
  textBlocks: PdfTextBlock[];
  /** Raw text items for advanced analysis (table/formula detectors) */
  rawItems: TextItem[];
  pageWidth: number;
  pageHeight: number;
}

/**
 * Extract structured text blocks from a single PDF page.
 *
 * @param pageProxy - pdf.js page proxy object from getPage()
 * @returns Analyzed text blocks with coordinates
 */
export async function analyzePage(pageProxy: any): Promise<PageAnalysisResult> {
  const viewport = pageProxy.getViewport({ scale: 1.0 });
  const textContent = await pageProxy.getTextContent();

  // Filter and sort text items
  const textItems: TextItem[] = textContent.items
    .filter(isTextItem)
    .filter((item: TextItem) => item.str.trim().length > 0 || item.hasEOL);

  // Sort by reading order: top-to-bottom (descending y), left-to-right (ascending x)
  textItems.sort((a, b) => {
    const ay = a.transform[5];
    const by = b.transform[5];
    const fontSize = Math.abs(a.transform[0]) || 12;

    // Same line threshold
    if (Math.abs(ay - by) > fontSize * 0.3) {
      return by - ay; // Higher y first (PDF y goes up)
    }
    return a.transform[4] - b.transform[4]; // Left to right
  });

  const textBlocks = mergeAdjacentItems(textItems);

  return {
    textBlocks,
    rawItems: textItems,
    pageWidth: viewport.width,
    pageHeight: viewport.height,
  };
}

/**
 * Get text content items without merging (for low-level analysis).
 *
 * Returns raw TextItem[] sorted by position, useful for table detection
 * where individual character positions matter.
 */
export async function getRawTextItems(pageProxy: any): Promise<TextItem[]> {
  const textContent = await pageProxy.getTextContent();
  return textContent.items.filter(isTextItem);
}
