/**
 * TableDetector — Detect table structures from PDF text coordinates.
 *
 * Two-phase approach:
 * Phase A: Cluster text items by y-coordinate into rows,
 *          then find vertical alignment to identify columns.
 *          ≥3 rows × ≥3 aligned columns → table candidate.
 * Phase B: Validate with line segments from getOperatorList().
 *          Horizontal/vertical lines crossing the table area
 *          strengthen the detection confidence.
 *
 * No external dependencies — pure coordinate geometry.
 */

import type { PdfTextBlock, BBox, PdfTable, PdfTableRow, PdfTableCell } from "../PdfIR";
import type { LineSegment } from "../PdfStructAnalyzer";

// ─── Configuration ───────────────────────────────────────────────────

const ROW_TOLERANCE_RATIO = 0.5; // y-tolerance = fontSize × this
const COL_TOLERANCE_RATIO = 0.4; // x-alignment tolerance = avgCharWidth × this
const MIN_ROWS = 2;
const MIN_COLS = 2;
const MIN_TABLE_CELLS = 6; // Minimum total cells for a valid table

// ─── Row clustering ──────────────────────────────────────────────────

interface RowCandidate {
  y: number; // Average y of items in this row
  fontSize: number;
  items: PdfTextBlock[];
}

/**
 * Cluster text blocks into row candidates by y-coordinate proximity.
 */
function clusterRows(blocks: PdfTextBlock[]): RowCandidate[] {
  if (blocks.length === 0) return [];

  // Sort by y descending (top of page first in PDF coords)
  const sorted = [...blocks].sort((a, b) => b.bbox.y - a.bbox.y);

  const rows: RowCandidate[] = [];
  let currentRow: RowCandidate | null = null;

  for (const block of sorted) {
    if (block.text.trim().length === 0) continue;

    const y = block.bbox.y;
    const fontSize = block.fontSize || 12;
    const tolerance = fontSize * ROW_TOLERANCE_RATIO;

    if (currentRow && Math.abs(currentRow.y - y) < tolerance) {
      // Same row
      currentRow.items.push(block);
      // Update average y
      currentRow.y =
        (currentRow.y * (currentRow.items.length - 1) + y) /
        currentRow.items.length;
    } else {
      // New row
      if (currentRow && currentRow.items.length >= 2) {
        rows.push(currentRow);
      }
      currentRow = { y, fontSize, items: [block] };
    }
  }

  if (currentRow && currentRow.items.length >= 2) {
    rows.push(currentRow);
  }

  return rows;
}

// ─── Column alignment detection ──────────────────────────────────────

interface ColumnBoundary {
  x: number;
  width: number;
}

/**
 * Find vertically aligned column positions across multiple rows.
 *
 * Strategy: Collect all item x-start positions, cluster them,
 * and check that multiple rows share similar x-positions.
 */
function findColumnBoundaries(rows: RowCandidate[]): ColumnBoundary[] {
  // Collect all x-start positions with their row index
  const xPositions: number[] = [];
  for (const row of rows) {
    for (const item of row.items) {
      xPositions.push(item.bbox.x);
    }
  }

  if (xPositions.length < MIN_COLS * 2) return [];

  // Sort x positions
  xPositions.sort((a, b) => a - b);

  // Cluster nearby x positions
  const tolerance = 15; // PDF points
  const clusters: Array<{ x: number; count: number }> = [];

  for (const x of xPositions) {
    const existing = clusters.find((c) => Math.abs(c.x - x) < tolerance);
    if (existing) {
      existing.x = (existing.x * existing.count + x) / (existing.count + 1);
      existing.count++;
    } else {
      clusters.push({ x, count: 1 });
    }
  }

  // Only keep clusters that appear in multiple rows
  const multiRowClusters = clusters.filter((c) => c.count >= 2);
  multiRowClusters.sort((a, b) => a.x - b.x);

  if (multiRowClusters.length < MIN_COLS) return [];

  // Compute column widths from gaps between clusters
  return multiRowClusters.map((c, i) => {
    const nextX = i < multiRowClusters.length - 1
      ? multiRowClusters[i + 1].x
      : c.x + 100; // Default last column width
    return {
      x: c.x,
      width: nextX - c.x - 5, // Small gap between columns
    };
  });
}

// ─── Grid assembly ───────────────────────────────────────────────────

/**
 * Assign text blocks to cells in the grid defined by rows and columns.
 */
function assembleGrid(
  rows: RowCandidate[],
  columns: ColumnBoundary[],
): PdfTableRow[] {
  const gridRows: PdfTableRow[] = [];
  const colTolerance = 10; // PDF points for column matching

  for (const row of rows) {
    const cells: PdfTableCell[] = [];

    for (const col of columns) {
      // Find items that fall within this column
      const matchingItems = row.items.filter(
        (item) =>
          Math.abs(item.bbox.x - col.x) < colTolerance ||
          (item.bbox.x >= col.x - colTolerance &&
            item.bbox.x < col.x + col.width),
      );

      const text = matchingItems
        .map((i) => i.text.trim())
        .join(" ")
        .trim();

      // Compute cell bbox from matching items
      const cellBBox: BBox = matchingItems.length > 0
        ? {
            x: Math.min(...matchingItems.map((i) => i.bbox.x)),
            y: Math.min(...matchingItems.map((i) => i.bbox.y)),
            width: Math.max(...matchingItems.map((i) => i.bbox.x + i.bbox.width)) -
              Math.min(...matchingItems.map((i) => i.bbox.x)),
            height: Math.max(...matchingItems.map((i) => i.bbox.height)),
          }
        : { x: col.x, y: row.y, width: col.width, height: row.fontSize };

      cells.push({
        text,
        colspan: 1,
        rowspan: 1,
        bbox: cellBBox,
      });
    }

    gridRows.push({ cells });
  }

  return gridRows;
}

// ─── BBox computation ────────────────────────────────────────────────

function computeTableBBox(rows: PdfTableRow[]): BBox {
  const allCells = rows.flatMap((r) => r.cells);
  const nonEmptyCells = allCells.filter((c) => c.text.length > 0);

  if (nonEmptyCells.length === 0) {
    return { x: 0, y: 0, width: 0, height: 0 };
  }

  return {
    x: Math.min(...nonEmptyCells.map((c) => c.bbox.x)),
    y: Math.min(...nonEmptyCells.map((c) => c.bbox.y)),
    width: Math.max(...nonEmptyCells.map((c) => c.bbox.x + c.bbox.width)) -
      Math.min(...nonEmptyCells.map((c) => c.bbox.x)),
    height: Math.max(...nonEmptyCells.map((c) => c.bbox.y + c.bbox.height)) -
      Math.min(...nonEmptyCells.map((c) => c.bbox.y)),
  };
}

// ─── Line segment validation ─────────────────────────────────────────

/**
 * Check how many table grid lines align with detected line segments.
 * Returns a confidence boost factor (0–0.3).
 */
function validateWithLineSegments(
  tableBBox: BBox,
  rows: PdfTableRow[],
  columns: ColumnBoundary[],
  lineSegments?: LineSegment[],
): number {
  if (!lineSegments || lineSegments.length === 0) return 0;

  // Count lines that cross the table area
  const horizontalLines = lineSegments.filter(
    (l) =>
      l.isHorizontal &&
      l.x1 >= tableBBox.x - 5 &&
      l.x2 <= tableBBox.x + tableBBox.width + 5 &&
      l.y1 >= tableBBox.y - 5 &&
      l.y1 <= tableBBox.y + tableBBox.height + 5,
  );

  const verticalLines = lineSegments.filter(
    (l) =>
      l.isVertical &&
      l.y1 >= tableBBox.y - 5 &&
      l.y2 <= tableBBox.y + tableBBox.height + 5 &&
      l.x1 >= tableBBox.x - 5 &&
      l.x1 <= tableBBox.x + tableBBox.width + 5,
  );

  const expectedH = rows.length + 1;
  const expectedV = columns.length + 1;

  const hScore = horizontalLines.length / expectedH;
  const vScore = verticalLines.length / expectedV;

  return Math.min(0.3, (hScore + vScore) * 0.15);
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Detect tables on a single page.
 *
 * @param blocks - Text blocks with coordinates
 * @param pageNumber - Page number (1-indexed)
 * @param lineSegments - Optional line segments from operator list
 */
export function detectTables(
  blocks: PdfTextBlock[],
  pageNumber: number,
  lineSegments?: LineSegment[],
): PdfTable[] {
  if (blocks.length < MIN_TABLE_CELLS) return [];

  const tables: PdfTable[] = [];

  // Step 1: Cluster into rows
  const rows = clusterRows(blocks);
  if (rows.length < MIN_ROWS) return [];

  // Step 2: Find column boundaries
  const columns = findColumnBoundaries(rows);
  if (columns.length < MIN_COLS) return [];

  // Step 3: Verify total cell count
  if (rows.length * columns.length < MIN_TABLE_CELLS) return [];

  // Step 4: Assemble grid
  const gridRows = assembleGrid(rows, columns);
  const tableBBox = computeTableBBox(gridRows);

  // Step 5: Validate with line segments (confidence boost)
  const lineBoost = validateWithLineSegments(
    tableBBox,
    gridRows,
    columns,
    lineSegments,
  );

  // Step 6: Calculate confidence
  const cellFillRate =
    gridRows.flatMap((r) => r.cells).filter((c) => c.text.length > 0).length /
    (gridRows.length * columns.length);

  const baseConfidence = 0.5 + cellFillRate * 0.2;
  const confidence = Math.min(0.95, baseConfidence + lineBoost);

  // Step 7: Find caption (look for "Table N:" text near the table bbox)
  const caption = findCaption(blocks, tableBBox, pageNumber);

  tables.push({
    pageNumber,
    bbox: tableBBox,
    rows: gridRows,
    caption: caption || undefined,
    confidence,
  });

  return tables;
}

/**
 * Look for a table caption near the table area.
 * Typically appears directly above or below the table.
 */
function findCaption(
  blocks: PdfTextBlock[],
  tableBBox: BBox,
  _pageNumber: number,
): string | null {
  const captionPatterns = [
    /^Table\s+\d+/i,
    /^表\s*\d+/,
    /^Tab\.\s*\d+/i,
  ];

  for (const block of blocks) {
    // Check if block is near the table (above or below)
    const isAbove = Math.abs(block.bbox.y + block.bbox.height - (tableBBox.y + tableBBox.height)) < 30;
    const isBelow = Math.abs(block.bbox.y - tableBBox.y) < 30;
    const isAligned = block.bbox.x >= tableBBox.x - 20 &&
      block.bbox.x <= tableBBox.x + tableBBox.width;

    if ((isAbove || isBelow) && isAligned) {
      for (const pattern of captionPatterns) {
        if (pattern.test(block.text.trim())) {
          return block.text.trim();
        }
      }
    }
  }

  return null;
}
