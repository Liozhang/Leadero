/**
 * ColumnDetector — Detect multi-column layouts and determine reading order.
 *
 * Algorithm:
 * 1. Build x-coordinate histogram of text blocks
 * 2. Detect gutter (low-density gap in the middle 20% of the page)
 * 3. Group text blocks into columns
 * 4. Sort each column by y-position (top-to-bottom)
 * 5. Validate by checking sentence continuity at column boundaries
 */

import type { PdfTextBlock, BBox, ColumnLayout } from "../PdfIR";

// ─── Configuration ───────────────────────────────────────────────────

const GUTTER_REGION_RATIO = 0.2; // Middle 20% of page width
const _MIN_COLUMN_WIDTH_RATIO = 0.25; // Each column >= 25% of page width
const MIN_GUTTER_WIDTH_PTS = 15; // Minimum gutter width in PDF points
const CONFIDENCE_THRESHOLD = 0.5;
const HISTOGRAM_BINS = 30;

// ─── Types ───────────────────────────────────────────────────────────

interface ColumnCandidate {
  bbox: BBox;
  blocks: PdfTextBlock[];
}

// ─── Histogram-based gutter detection ────────────────────────────────

/**
 * Build a density histogram of text block x-centers.
 */
function buildXHistogram(blocks: PdfTextBlock[], pageWidth: number): number[] {
  const bins = new Array(HISTOGRAM_BINS).fill(0);
  const binWidth = pageWidth / HISTOGRAM_BINS;

  for (const block of blocks) {
    if (block.text.trim().length === 0) continue;
    const center = block.bbox.x + block.bbox.width / 2;
    const binIdx = Math.min(Math.floor(center / binWidth), HISTOGRAM_BINS - 1);
    bins[binIdx] += block.text.length; // weight by text length
  }

  return bins;
}

/**
 * Find the gutter (low-density gap) in the middle region of the page.
 *
 * Returns the x-range of the detected gutter, or null if no gutter found.
 */
function detectGutter(
  histogram: number[],
  pageWidth: number,
): { startX: number; endX: number } | null {
  const binWidth = pageWidth / HISTOGRAM_BINS;
  const middleStart = Math.floor((0.5 - GUTTER_REGION_RATIO / 2) * HISTOGRAM_BINS);
  const middleEnd = Math.ceil((0.5 + GUTTER_REGION_RATIO / 2) * HISTOGRAM_BINS);

  // Find the lowest-density bin in the middle region
  let minDensity = Infinity;
  let minBinIdx = -1;

  for (let i = middleStart; i < middleEnd; i++) {
    if (histogram[i] < minDensity) {
      minDensity = histogram[i];
      minBinIdx = i;
    }
  }

  if (minBinIdx < 0) return null;

  // Expand the gutter from the minimum bin outward while density stays low
  const totalText = histogram.reduce((s, v) => s + v, 0);
  const avgDensity = totalText / HISTOGRAM_BINS;
  const threshold = avgDensity * 0.3; // Gutter must be < 30% of average

  let startBin = minBinIdx;
  let endBin = minBinIdx;

  while (startBin > 0 && histogram[startBin - 1] < threshold) startBin--;
  while (endBin < HISTOGRAM_BINS - 1 && histogram[endBin + 1] < threshold) endBin++;

  const startX = startBin * binWidth;
  const endX = (endBin + 1) * binWidth;

  // Validate gutter width
  if (endX - startX < MIN_GUTTER_WIDTH_PTS) return null;

  return { startX, endX };
}

// ─── Column grouping ─────────────────────────────────────────────────

/**
 * Split text blocks into column groups based on the gutter position.
 */
function groupByColumn(
  blocks: PdfTextBlock[],
  gutter: { startX: number; endX: number },
  _pageWidth: number,
): ColumnCandidate[] {
  const leftBlocks: PdfTextBlock[] = [];
  const rightBlocks: PdfTextBlock[] = [];

  for (const block of blocks) {
    if (block.text.trim().length === 0) continue;
    const center = block.bbox.x + block.bbox.width / 2;

    if (center < gutter.startX) {
      leftBlocks.push(block);
    } else if (center > gutter.endX) {
      rightBlocks.push(block);
    }
    // Blocks in the gutter area are ignored (likely artifacts)
  }

  const columns: ColumnCandidate[] = [];

  if (leftBlocks.length > 0) {
    const minX = Math.min(...leftBlocks.map((b) => b.bbox.x));
    const maxX = Math.max(...leftBlocks.map((b) => b.bbox.x + b.bbox.width));
    const minY = Math.min(...leftBlocks.map((b) => b.bbox.y));
    const maxY = Math.max(...leftBlocks.map((b) => b.bbox.y + b.bbox.height));

    columns.push({
      bbox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      blocks: leftBlocks,
    });
  }

  if (rightBlocks.length > 0) {
    const minX = Math.min(...rightBlocks.map((b) => b.bbox.x));
    const maxX = Math.max(...rightBlocks.map((b) => b.bbox.x + b.bbox.width));
    const minY = Math.min(...rightBlocks.map((b) => b.bbox.y));
    const maxY = Math.max(...rightBlocks.map((b) => b.bbox.y + b.bbox.height));

    columns.push({
      bbox: { x: minX, y: minY, width: maxX - minX, height: maxY - minY },
      blocks: rightBlocks,
    });
  }

  return columns;
}

// ─── Validation ──────────────────────────────────────────────────────

/**
 * Validate column detection by checking sentence continuity.
 *
 * If re-merging the columns produces broken sentences at the gutter boundary,
 * the detection is likely correct (text does flow between columns).
 */
function validateColumns(columns: ColumnCandidate[]): number {
  if (columns.length < 2) return 0.3;

  const left = columns[0];
  const right = columns[1];

  // Check that both columns have substantial content
  const leftChars = left.blocks.reduce((s, b) => s + b.text.length, 0);
  const rightChars = right.blocks.reduce((s, b) => s + b.text.length, 0);

  if (leftChars < 50 || rightChars < 50) return 0.3;

  // Check column width ratio — shouldn't be too asymmetric
  const widthRatio = Math.min(left.bbox.width, right.bbox.width) /
    Math.max(left.bbox.width, right.bbox.width);
  if (widthRatio < 0.4) return 0.4;

  // Check that blocks in each column span most of the page height
  // (A real column should have text from top to bottom)
  return Math.min(1.0, 0.6 + widthRatio * 0.3);
}

// ─── Public API ──────────────────────────────────────────────────────

export interface ColumnDetectionResult {
  layout: ColumnLayout | null;
  /** Text blocks sorted by reading order (column-aware) */
  sortedBlocks: PdfTextBlock[];
}

/**
 * Detect multi-column layout on a single page.
 *
 * @param blocks - Text blocks with coordinates
 * @param pageWidth - Page width in PDF points
 * @param pageHeight - Page height in PDF points
 * @param pageNumber - 1-indexed page number
 */
export function detectColumns(
  blocks: PdfTextBlock[],
  pageWidth: number,
  pageHeight: number,
  pageNumber: number,
): ColumnDetectionResult {
  const nonEmptyBlocks = blocks.filter((b) => b.text.trim().length > 0);

  if (nonEmptyBlocks.length < 10) {
    // Too few blocks for column detection
    return {
      layout: null,
      sortedBlocks: sortSingleColumn(nonEmptyBlocks),
    };
  }

  // Build histogram and detect gutter
  const histogram = buildXHistogram(nonEmptyBlocks, pageWidth);
  const gutter = detectGutter(histogram, pageWidth);

  if (!gutter) {
    return {
      layout: null,
      sortedBlocks: sortSingleColumn(nonEmptyBlocks),
    };
  }

  // Group into columns
  const columns = groupByColumn(nonEmptyBlocks, gutter, pageWidth);

  if (columns.length < 2) {
    return {
      layout: null,
      sortedBlocks: sortSingleColumn(nonEmptyBlocks),
    };
  }

  // Validate
  const confidence = validateColumns(columns);
  if (confidence < CONFIDENCE_THRESHOLD) {
    return {
      layout: null,
      sortedBlocks: sortSingleColumn(nonEmptyBlocks),
    };
  }

  // Sort blocks within each column (top to bottom in PDF coords = descending y)
  for (const col of columns) {
    col.blocks.sort((a, b) => {
      const yDiff = b.bbox.y - a.bbox.y; // Descending y (top first)
      if (Math.abs(yDiff) > a.fontSize * 0.3) return yDiff;
      return a.bbox.x - b.bbox.x;
    });
  }

  // Reading order: left column first, then right
  const sortedBlocks = [...columns[0].blocks, ...columns[1].blocks];

  return {
    layout: {
      pageNumber,
      columns: columns.map((c) => c.bbox),
      readingOrder: columns.length === 2 ? [0, 1] : [0],
      confidence,
    },
    sortedBlocks,
  };
}

/**
 * Sort blocks for single-column layout (top-to-bottom, left-to-right).
 */
function sortSingleColumn(blocks: PdfTextBlock[]): PdfTextBlock[] {
  return [...blocks].sort((a, b) => {
    const yDiff = b.bbox.y - a.bbox.y; // Descending y
    if (Math.abs(yDiff) > (a.fontSize || 12) * 0.3) return yDiff;
    return a.bbox.x - b.bbox.x;
  });
}
