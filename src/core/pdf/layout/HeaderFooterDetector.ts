/**
 * HeaderFooterDetector — Detect and filter repeating page elements.
 *
 * Identifies headers, footers, page numbers, and running heads by
 * finding text patterns that repeat across pages in consistent positions.
 *
 * Algorithm:
 * 1. Collect text blocks from top/bottom 10% of each page
 * 2. Normalize text (replace digits with N, trim whitespace)
 * 3. Group identical normalized strings across pages
 * 4. If a string appears on >40% of pages at a consistent position → mark as repeated
 * 5. Return list of elements to filter from body text
 */

import type { PdfTextBlock, RepeatedElement, RepeatedRegionType } from "../PdfIR";

// ─── Configuration ───────────────────────────────────────────────────

const HEADER_REGION_RATIO = 0.10; // Top 10% of page
const FOOTER_REGION_RATIO = 0.10; // Bottom 10% of page
const MIN_OCCURRENCE_RATIO = 0.4; // Must appear on ≥40% of pages
const POSITION_TOLERANCE_PTS = 15; // Y-position tolerance in PDF points

// ─── Normalization ───────────────────────────────────────────────────

/**
 * Normalize text for cross-page comparison.
 * Replaces consecutive digits with N to handle varying page numbers.
 */
function normalizeText(text: string): string {
  return text
    .replace(/\d+/g, "N")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Check if text is a pure page number (digits, possibly with dashes/dots).
 */
function isPageNumber(text: string): boolean {
  const trimmed = text.trim();
  return /^[-–]?\d+[–-]?$/.test(trimmed) || /^N+$/.test(normalizeText(trimmed));
}

// ─── Position-based grouping ─────────────────────────────────────────

interface PositionGroup {
  normalizedText: string;
  region: "top" | "bottom";
  avgY: number;
  occurrences: Array<{
    pageNumber: number;
    originalText: string;
    bbox: { x: number; y: number; width: number; height: number };
  }>;
}

/**
 * Classify a block's vertical position as top (header) or bottom (footer).
 */
function classifyVerticalPosition(
  block: PdfTextBlock,
  pageHeight: number,
): "top" | "bottom" | "middle" {
  const blockTop = block.bbox.y + block.bbox.height;
  const blockBottom = block.bbox.y;

  // PDF coordinates: y=0 at bottom, y=pageHeight at top
  if (blockTop > pageHeight * (1 - HEADER_REGION_RATIO)) return "top";
  if (blockBottom < pageHeight * FOOTER_REGION_RATIO) return "bottom";
  return "middle";
}

// ─── Public API ──────────────────────────────────────────────────────

export interface HeaderFooterResult {
  /** Detected repeated elements to filter */
  repeatedElements: RepeatedElement[];
  /** Text blocks that survived filtering */
  filteredBlocks: PdfTextBlock[];
}

/**
 * Detect headers, footers, and page numbers across all pages.
 *
 * Must be called with data from ALL pages (or at least a representative sample)
 * for cross-page pattern detection to work.
 *
 * @param pageData - Array of { pageNumber, textBlocks, pageHeight } per page
 */
export function detectHeadersAndFooters(
  pageData: Array<{
    pageNumber: number;
    textBlocks: PdfTextBlock[];
    pageHeight: number;
  }>,
): HeaderFooterResult {
  const totalPages = pageData.length;
  if (totalPages < 3) {
    // Too few pages for reliable pattern detection
    return {
      repeatedElements: [],
      filteredBlocks: pageData.flatMap((p) => p.textBlocks),
    };
  }

  const minOccurrences = Math.max(2, Math.ceil(totalPages * MIN_OCCURRENCE_RATIO));

  // Step 1: Collect candidate blocks from header/footer regions
  const candidates: Array<{
    normalized: string;
    original: string;
    region: "top" | "bottom";
    y: number;
    pageNumber: number;
    block: PdfTextBlock;
    pageHeight: number;
  }> = [];

  for (const page of pageData) {
    for (const block of page.textBlocks) {
      const text = block.text.trim();
      if (text.length === 0 || text.length > 200) continue;

      const position = classifyVerticalPosition(block, page.pageHeight);
      if (position === "middle") continue;

      candidates.push({
        normalized: normalizeText(text),
        original: text,
        region: position,
        y: block.bbox.y,
        pageNumber: page.pageNumber,
        block,
        pageHeight: page.pageHeight,
      });
    }
  }

  // Step 2: Group by (normalizedText, region, approximate y)
  const groups = new Map<string, PositionGroup>();

  for (const c of candidates) {
    // Quantize y to group nearby positions
    const yBucket = Math.round(c.y / POSITION_TOLERANCE_PTS) * POSITION_TOLERANCE_PTS;
    const key = `${c.normalized}|${c.region}|${yBucket}`;

    let group = groups.get(key);
    if (!group) {
      group = {
        normalizedText: c.normalized,
        region: c.region,
        avgY: 0,
        occurrences: [],
      };
      groups.set(key, group);
    }

    group.occurrences.push({
      pageNumber: c.pageNumber,
      originalText: c.original,
      bbox: c.block.bbox,
    });
  }

  // Step 3: Find groups that repeat enough
  const repeatedElements: RepeatedElement[] = [];
  const _blocksToRemove = new Set<PdfTextBlock>();

  for (const group of groups.values()) {
    if (group.occurrences.length < minOccurrences) continue;

    // Calculate average y
    group.avgY =
      group.occurrences.reduce((s, o) => s + o.bbox.y, 0) /
      group.occurrences.length;

    // Determine type
    let regionType: RepeatedRegionType;
    if (group.region === "top") {
      regionType = group.occurrences.some((o) => isPageNumber(o.originalText))
        ? "page-number"
        : "running-head";
    } else {
      regionType = group.occurrences.some((o) => isPageNumber(o.originalText))
        ? "page-number"
        : "footer";
    }
    // Override: short text in header region is likely a running head
    if (group.region === "top" && regionType !== "page-number" &&
        group.normalizedText.length > 5) {
      regionType = "header";
    }

    // Record all occurrences
    for (const occ of group.occurrences) {
      repeatedElements.push({
        text: occ.originalText,
        region: regionType,
        pageNumber: occ.pageNumber,
        bbox: occ.bbox,
        occurrences: group.occurrences.length,
      });
    }
  }

  // Step 4: Build block removal set
  const removalKeys = new Set<string>();
  for (const elem of repeatedElements) {
    removalKeys.add(
      `${elem.pageNumber}|${elem.bbox.x.toFixed(1)}|${elem.bbox.y.toFixed(1)}|${elem.text}`,
    );
  }

  // Step 5: Filter
  const filteredBlocks: PdfTextBlock[] = [];
  for (const page of pageData) {
    for (const block of page.textBlocks) {
      const key =
        `${page.pageNumber}|${block.bbox.x.toFixed(1)}|${block.bbox.y.toFixed(1)}|${block.text}`;
      if (!removalKeys.has(key)) {
        filteredBlocks.push(block);
      }
    }
  }

  return { repeatedElements, filteredBlocks };
}
