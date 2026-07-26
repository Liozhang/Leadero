/**
 * TableDetector — Detect table structures from PDF text coordinates.
 *
 * Dual-strategy approach:
 * Strategy 1 (Edge-intersection): Snap+join line segments from getOperatorList()
 *   and virtual edges from text alignment into clean edges, find intersections,
 *   and extract cells/tables. Based on pdfplumber's algorithm
 *   (Anssi Nurminen's thesis).
 *
 * Strategy 2 (Text-first fallback): Cluster text by y-coordinate into rows,
 *   find column alignment, assemble grid. Used when edge-intersection
 *   finds no tables.
 *
 * No runtime dependencies — pure coordinate geometry.
 */

import type { PdfTextBlock, BBox, PdfTable, PdfTableRow, PdfTableCell } from "../PdfIR";
import type { LineSegment } from "../PdfStructAnalyzer";

// ─── Internal types ─────────────────────────────────────────────────

/** Unified edge representation (PDF coords: y increases upward). */
interface Edge {
  left: number;
  right: number;
  bottom: number;
  top: number;
  orientation: "h" | "v";
}

/** Intersection point data: which edges pass through this point. */
interface IntersectionData {
  v: Edge[];
  h: Edge[];
}

/** Cell bounding box as [left, bottom, right, top]. */
type CellBBox = [number, number, number, number];

// ─── Configuration ───────────────────────────────────────────────────

const SNAP_TOLERANCE = 3;
const JOIN_TOLERANCE = 3;
const INTERSECTION_TOLERANCE = 3;
const MIN_BLOCKS_VERTICAL = 3;
const MIN_BLOCKS_HORIZONTAL = 1;

const ROW_TOLERANCE_RATIO = 0.5;
const MIN_ROWS = 2;
const MIN_COLS = 2;
const MIN_TABLE_CELLS = 6;

// ─── Point key utilities ────────────────────────────────────────────

/** Encode (x, y) as a string key (x10 precision avoids float issues). */
function ptKey(x: number, y: number): string {
  return `${Math.round(x * 10)},${Math.round(y * 10)}`;
}

function ptX10(key: string): number {
  return Number(key.split(",")[0]);
}

function ptY10(key: string): number {
  return Number(key.split(",")[1]);
}

// ─── 1-D clustering ─────────────────────────────────────────────────

function clusterByProperty<T>(
  items: T[],
  getProp: (item: T) => number,
  tolerance: number,
): T[][] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => getProp(a) - getProp(b));
  const clusters: T[][] = [];
  let current: T[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (getProp(sorted[i]) - getProp(current[0]) <= tolerance) {
      current.push(sorted[i]);
    } else {
      clusters.push(current);
      current = [sorted[i]];
    }
  }
  clusters.push(current);
  return clusters;
}

// ─── Edge conversion ────────────────────────────────────────────────

function lineSegmentToEdge(seg: LineSegment): Edge {
  if (seg.isHorizontal) {
    const y = (seg.y1 + seg.y2) / 2;
    return {
      left: Math.min(seg.x1, seg.x2),
      right: Math.max(seg.x1, seg.x2),
      bottom: y,
      top: y,
      orientation: "h",
    };
  }
  const x = (seg.x1 + seg.x2) / 2;
  return {
    left: x,
    right: x,
    bottom: Math.min(seg.y1, seg.y2),
    top: Math.max(seg.y1, seg.y2),
    orientation: "v",
  };
}

// ─── Edge preprocessing (snap + join) ───────────────────────────────

/**
 * Snap nearby edges to their average position.
 * H-edges snap by y; V-edges snap by x.
 */
function snapEdges(edges: Edge[], tolerance: number): Edge[] {
  const hEdges = edges.filter(e => e.orientation === "h");
  const vEdges = edges.filter(e => e.orientation === "v");

  const snappedH = snapByProperty(
    hEdges,
    e => e.bottom,
    tolerance,
    (e, val) => ({ ...e, bottom: val, top: val }),
  );
  const snappedV = snapByProperty(
    vEdges,
    e => e.left,
    tolerance,
    (e, val) => ({ ...e, left: val, right: val }),
  );

  return [...snappedH, ...snappedV];
}

function snapByProperty<T>(
  items: T[],
  getProp: (item: T) => number,
  tolerance: number,
  setProp: (item: T, value: number) => T,
): T[] {
  if (items.length === 0) return [];
  const sorted = [...items].sort((a, b) => getProp(a) - getProp(b));
  const result: T[] = [];
  let cluster: T[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    if (getProp(sorted[i]) - getProp(cluster[0]) <= tolerance) {
      cluster.push(sorted[i]);
    } else {
      const avg = cluster.reduce((s, it) => s + getProp(it), 0) / cluster.length;
      result.push(...cluster.map(it => setProp(it, avg)));
      cluster = [sorted[i]];
    }
  }
  const avg = cluster.reduce((s, it) => s + getProp(it), 0) / cluster.length;
  result.push(...cluster.map(it => setProp(it, avg)));
  return result;
}

/** Merge collinear, overlapping edges along the same axis. */
function joinEdgeGroup(edges: Edge[], tolerance: number): Edge[] {
  if (edges.length === 0) return [];
  const isH = edges[0].orientation === "h";
  const getMin = isH ? (e: Edge) => e.left : (e: Edge) => e.bottom;
  const getMax = isH ? (e: Edge) => e.right : (e: Edge) => e.top;
  const extend = isH
    ? (e: Edge, val: number) => ({ ...e, right: val })
    : (e: Edge, val: number) => ({ ...e, top: val });

  const sorted = [...edges].sort((a, b) => getMin(a) - getMin(b));
  const joined: Edge[] = [sorted[0]];

  for (let i = 1; i < sorted.length; i++) {
    const last = joined[joined.length - 1];
    const curr = sorted[i];
    if (getMin(curr) <= getMax(last) + tolerance) {
      if (getMax(curr) > getMax(last)) {
        joined[joined.length - 1] = extend(last, getMax(curr));
      }
    } else {
      joined.push(curr);
    }
  }
  return joined;
}

/** Snap then join edges: produces clean, non-overlapping edges. */
function mergeEdges(edges: Edge[]): Edge[] {
  if (edges.length === 0) return [];

  const snapped = snapEdges(edges, SNAP_TOLERANCE);

  // Group by (orientation, snapped-position)
  const groups = new Map<string, Edge[]>();
  for (const edge of snapped) {
    const pos = edge.orientation === "h" ? edge.bottom : edge.left;
    const key = `${edge.orientation},${Math.round(pos)}`;
    const group = groups.get(key) || [];
    group.push(edge);
    groups.set(key, group);
  }

  const result: Edge[] = [];
  for (const [, group] of groups) {
    result.push(...joinEdgeGroup(group, JOIN_TOLERANCE));
  }
  return result;
}

// ─── Intersection → Cell → Table pipeline ───────────────────────────

/** Find all crossing points between horizontal and vertical edges. */
function edgesToIntersections(
  edges: Edge[],
  tolerance: number = INTERSECTION_TOLERANCE,
): Map<string, IntersectionData> {
  const vEdges = edges.filter(e => e.orientation === "v");
  const hEdges = edges.filter(e => e.orientation === "h");

  const intersections = new Map<string, IntersectionData>();

  for (const v of vEdges) {
    const vX = v.left;
    for (const h of hEdges) {
      const hY = h.bottom;
      if (
        vX >= h.left - tolerance &&
        vX <= h.right + tolerance &&
        hY >= v.bottom - tolerance &&
        hY <= v.top + tolerance
      ) {
        const key = ptKey(vX, hY);
        if (!intersections.has(key)) {
          intersections.set(key, { v: [], h: [] });
        }
        const data = intersections.get(key)!;
        data.v.push(v);
        data.h.push(h);
      }
    }
  }
  return intersections;
}

/** Check if two intersection points share an edge along the given axis. */
function edgeConnects(
  key1: string,
  key2: string,
  intersections: Map<string, IntersectionData>,
  vertical: boolean,
): boolean {
  const d1 = intersections.get(key1);
  const d2 = intersections.get(key2);
  if (!d1 || !d2) return false;

  if (vertical) {
    const set = new Set(d1.v);
    return d2.v.some(e => set.has(e));
  }
  const set = new Set(d1.h);
  return d2.h.some(e => set.has(e));
}

/**
 * Find all rectangular cells from the intersection grid.
 * Validates that edges actually connect all four corners.
 */
function intersectionsToCells(
  intersections: Map<string, IntersectionData>,
): CellBBox[] {
  const points = [...intersections.keys()];
  // Sort by (x, y) ascending
  points.sort((a, b) => ptX10(a) - ptX10(b) || ptY10(a) - ptY10(b));

  const cells: CellBBox[] = [];

  for (let i = 0; i < points.length - 1; i++) {
    const pt = points[i];
    const rest = points.slice(i + 1);

    // Same x → above (larger y in PDF coords)
    const above = rest.filter(p => ptX10(p) === ptX10(pt));
    // Same y → right (larger x)
    const right = rest.filter(p => ptY10(p) === ptY10(pt));

    for (const aboveKey of above) {
      if (!edgeConnects(pt, aboveKey, intersections, true)) continue;

      for (const rightKey of right) {
        if (!edgeConnects(pt, rightKey, intersections, false)) continue;

        // Corner = (right_x, above_y)
        const cornerKey = `${ptX10(rightKey)},${ptY10(aboveKey)}`;
        if (
          intersections.has(cornerKey) &&
          edgeConnects(cornerKey, rightKey, intersections, true) &&
          edgeConnects(cornerKey, aboveKey, intersections, false)
        ) {
          cells.push([
            ptX10(pt) / 10,
            ptY10(pt) / 10,
            ptX10(rightKey) / 10,
            ptY10(aboveKey) / 10,
          ]);
        }
      }
    }
  }
  return cells;
}

/**
 * Group cells into separate tables by corner adjacency.
 * Cells sharing a corner point belong to the same table.
 */
function cellsToTables(cells: CellBBox[]): CellBBox[][] {
  if (cells.length === 0) return [];

  function cellCorners(cell: CellBBox): string[] {
    return [
      ptKey(cell[0], cell[1]),
      ptKey(cell[0], cell[3]),
      ptKey(cell[2], cell[1]),
      ptKey(cell[2], cell[3]),
    ];
  }

  const remaining = [...cells];
  const tables: CellBBox[][] = [];
  let currentCorners = new Set<string>();
  let currentCells: CellBBox[] = [];

  while (remaining.length > 0) {
    const initialCount = currentCells.length;

    for (let i = remaining.length - 1; i >= 0; i--) {
      const cell = remaining[i];
      const corners = cellCorners(cell);

      if (currentCells.length === 0) {
        currentCells.push(cell);
        corners.forEach(c => currentCorners.add(c));
        remaining.splice(i, 1);
      } else {
        const shared = corners.some(c => currentCorners.has(c));
        if (shared) {
          currentCells.push(cell);
          corners.forEach(c => currentCorners.add(c));
          remaining.splice(i, 1);
        }
      }
    }

    if (currentCells.length === initialCount) {
      if (currentCells.length > 1) {
        tables.push([...currentCells]);
      }
      currentCorners = new Set<string>();
      currentCells = [];
    }
  }

  if (currentCells.length > 1) {
    tables.push([...currentCells]);
  }

  // Sort tables top-to-bottom, left-to-right
  tables.sort((a, b) => {
    const aTop = Math.max(...a.map(c => c[3]));
    const bTop = Math.max(...b.map(c => c[3]));
    if (aTop !== bTop) return bTop - aTop; // higher y first (top of page)
    return Math.min(...a.map(c => c[0])) - Math.min(...b.map(c => c[0]));
  });

  return tables;
}

// ─── Words-to-edges strategy ────────────────────────────────────────

/**
 * Create virtual horizontal edges from text row alignment.
 * Each row of text produces a top-edge and bottom-edge.
 */
function _wordsToEdgesH(
  blocks: PdfTextBlock[],
  minBlocks: number = MIN_BLOCKS_HORIZONTAL,
): Edge[] {
  const nonEmpty = blocks.filter(b => b.text.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  // Cluster by top of text block (bbox.y + bbox.height in PDF coords)
  const clusters = clusterByProperty(nonEmpty, b => b.bbox.y + b.bbox.height, 3);
  const largeClusters = clusters.filter(c => c.length >= minBlocks);
  if (largeClusters.length === 0) return [];

  const rects = largeClusters.map(cluster => ({
    left: Math.min(...cluster.map(b => b.bbox.x)),
    right: Math.max(...cluster.map(b => b.bbox.x + b.bbox.width)),
    bottom: Math.min(...cluster.map(b => b.bbox.y)),
    top: Math.max(...cluster.map(b => b.bbox.y + b.bbox.height)),
  }));

  const minLeft = Math.min(...rects.map(r => r.left));
  const maxRight = Math.max(...rects.map(r => r.right));

  const edges: Edge[] = [];
  for (const r of rects) {
    edges.push({ left: minLeft, right: maxRight, bottom: r.top, top: r.top, orientation: "h" });
    edges.push({ left: minLeft, right: maxRight, bottom: r.bottom, top: r.bottom, orientation: "h" });
  }
  return edges;
}

/**
 * Create virtual vertical edges from text column alignment.
 * Looks at left-edge, right-edge, and center alignment.
 */
function _wordsToEdgesV(
  blocks: PdfTextBlock[],
  minBlocks: number = MIN_BLOCKS_VERTICAL,
): Edge[] {
  const nonEmpty = blocks.filter(b => b.text.trim().length > 0);
  if (nonEmpty.length === 0) return [];

  const byLeft = clusterByProperty(nonEmpty, b => b.bbox.x, 3);
  const byRight = clusterByProperty(nonEmpty, b => b.bbox.x + b.bbox.width, 3);
  const byCenter = clusterByProperty(nonEmpty, b => b.bbox.x + b.bbox.width / 2, 3);

  const allClusters = [...byLeft, ...byRight, ...byCenter];
  allClusters.sort((a, b) => b.length - a.length);
  const largeClusters = allClusters.filter(c => c.length >= minBlocks);
  if (largeClusters.length === 0) return [];

  // Compute bounding boxes for each cluster
  const bboxes = largeClusters.map(cluster => ({
    left: Math.min(...cluster.map(b => b.bbox.x)),
    right: Math.max(...cluster.map(b => b.bbox.x + b.bbox.width)),
    bottom: Math.min(...cluster.map(b => b.bbox.y)),
    top: Math.max(...cluster.map(b => b.bbox.y + b.bbox.height)),
  }));

  // Condense overlapping bboxes
  const condensed: typeof bboxes = [];
  for (const bbox of bboxes) {
    const overlaps = condensed.some(c =>
      bbox.left < c.right + 1 && bbox.right > c.left - 1 &&
      bbox.bottom < c.top + 1 && bbox.top > c.bottom - 1,
    );
    if (!overlaps) condensed.push(bbox);
  }
  if (condensed.length === 0) return [];

  condensed.sort((a, b) => a.left - b.left);
  const minBottom = Math.min(...condensed.map(b => b.bottom));
  const maxTop = Math.max(...condensed.map(b => b.top));

  const edges: Edge[] = [];
  for (const b of condensed) {
    edges.push({ left: b.left, right: b.left, bottom: minBottom, top: maxTop, orientation: "v" });
  }
  // Rightmost edge
  const maxRight = Math.max(...condensed.map(b => b.right));
  edges.push({ left: maxRight, right: maxRight, bottom: minBottom, top: maxTop, orientation: "v" });

  return edges;
}

// ─── Grid building from cells ───────────────────────────────────────

/** Check if a text block's center falls within a cell bbox. */
function blockInCell(block: PdfTextBlock, cell: CellBBox): boolean {
  const cx = block.bbox.x + block.bbox.width / 2;
  const cy = block.bbox.y + block.bbox.height / 2;
  return cx >= cell[0] && cx < cell[2] && cy >= cell[1] && cy < cell[3];
}

/** Find unique sorted values with tolerance-based deduplication. */
function uniqueSorted(values: number[], tolerance: number = 1): number[] {
  const sorted = [...values].sort((a, b) => a - b);
  const result: number[] = [sorted[0]];
  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] - result[result.length - 1] > tolerance) {
      result.push(sorted[i]);
    }
  }
  return result;
}

/** Map cell list to row/column grid and assign text blocks. */
function cellsToPdfTable(
  cells: CellBBox[],
  blocks: PdfTextBlock[],
  pageNumber: number,
): PdfTable | null {
  // Unique y-positions (descending = top of page first in PDF coords)
  const rowYs = uniqueSorted(cells.map(c => c[1]), 1).reverse();
  const colXs = uniqueSorted(cells.map(c => c[0]), 1);

  if (rowYs.length < MIN_ROWS || colXs.length < MIN_COLS) return null;
  if (cells.length < MIN_TABLE_CELLS) return null;

  // Build grid lookup
  const grid = new Map<string, CellBBox>();
  for (const cell of cells) {
    const matchedY = rowYs.find(y => Math.abs(y - cell[1]) <= 1);
    const matchedX = colXs.find(x => Math.abs(x - cell[0]) <= 1);
    if (matchedY !== undefined && matchedX !== undefined) {
      grid.set(`${Math.round(matchedX)},${Math.round(matchedY)}`, cell);
    }
  }

  // Build PdfTableRow[]
  const rows: PdfTableRow[] = [];
  for (const y of rowYs) {
    const rowCells: PdfTableCell[] = [];
    for (const x of colXs) {
      const key = `${Math.round(x)},${Math.round(y)}`;
      const cell = grid.get(key);
      if (cell) {
        const matching = blocks.filter(b => blockInCell(b, cell));
        const text = matching.map(b => b.text.trim()).join(" ").trim();
        rowCells.push({
          text,
          colspan: 1,
          rowspan: 1,
          bbox: { x: cell[0], y: cell[1], width: cell[2] - cell[0], height: cell[3] - cell[1] },
        });
      } else {
        rowCells.push({ text: "", colspan: 1, rowspan: 1, bbox: { x, y, width: 0, height: 0 } });
      }
    }
    rows.push({ cells: rowCells });
  }

  const left = Math.min(...cells.map(c => c[0]));
  const bottom = Math.min(...cells.map(c => c[1]));
  const right = Math.max(...cells.map(c => c[2]));
  const top = Math.max(...cells.map(c => c[3]));

  const filledCells = rows.flatMap(r => r.cells).filter(c => c.text.length > 0).length;
  const totalCells = rowYs.length * colXs.length;
  const confidence = Math.min(0.95, 0.6 + (filledCells / totalCells) * 0.25);

  return {
    pageNumber,
    bbox: { x: left, y: bottom, width: right - left, height: top - bottom },
    rows,
    confidence,
  };
}

// ─── Caption detection ──────────────────────────────────────────────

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

// ─── Old text-first algorithm (fallback) ────────────────────────────

interface RowCandidate {
  y: number;
  fontSize: number;
  items: PdfTextBlock[];
}

function clusterRows(blocks: PdfTextBlock[]): RowCandidate[] {
  if (blocks.length === 0) return [];

  const sorted = [...blocks].sort((a, b) => b.bbox.y - a.bbox.y);
  const rows: RowCandidate[] = [];
  let currentRow: RowCandidate | null = null;

  for (const block of sorted) {
    if (block.text.trim().length === 0) continue;

    const y = block.bbox.y;
    const fontSize = block.fontSize || 12;
    const tolerance = fontSize * ROW_TOLERANCE_RATIO;

    if (currentRow && Math.abs(currentRow.y - y) < tolerance) {
      currentRow.items.push(block);
      currentRow.y =
        (currentRow.y * (currentRow.items.length - 1) + y) /
        currentRow.items.length;
    } else {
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

interface ColumnBoundary {
  x: number;
  width: number;
}

function findColumnBoundaries(rows: RowCandidate[]): ColumnBoundary[] {
  const xPositions: number[] = [];
  for (const row of rows) {
    for (const item of row.items) {
      xPositions.push(item.bbox.x);
    }
  }

  if (xPositions.length < MIN_COLS * 2) return [];
  xPositions.sort((a, b) => a - b);

  const tolerance = 15;
  const clusters: Array<{ x: number; count: number }> = [];

  for (const x of xPositions) {
    const existing = clusters.find(c => Math.abs(c.x - x) < tolerance);
    if (existing) {
      existing.x = (existing.x * existing.count + x) / (existing.count + 1);
      existing.count++;
    } else {
      clusters.push({ x, count: 1 });
    }
  }

  const multiRowClusters = clusters.filter(c => c.count >= 2);
  multiRowClusters.sort((a, b) => a.x - b.x);
  if (multiRowClusters.length < MIN_COLS) return [];

  return multiRowClusters.map((c, i) => {
    const nextX = i < multiRowClusters.length - 1
      ? multiRowClusters[i + 1].x
      : c.x + 100;
    return { x: c.x, width: nextX - c.x - 5 };
  });
}

function assembleGrid(rows: RowCandidate[], columns: ColumnBoundary[]): PdfTableRow[] {
  const gridRows: PdfTableRow[] = [];
  const colTolerance = 10;

  for (const row of rows) {
    const cells: PdfTableCell[] = [];
    for (const col of columns) {
      const matchingItems = row.items.filter(
        item =>
          Math.abs(item.bbox.x - col.x) < colTolerance ||
          (item.bbox.x >= col.x - colTolerance && item.bbox.x < col.x + col.width),
      );
      const text = matchingItems.map(i => i.text.trim()).join(" ").trim();
      const cellBBox: BBox = matchingItems.length > 0
        ? {
            x: Math.min(...matchingItems.map(i => i.bbox.x)),
            y: Math.min(...matchingItems.map(i => i.bbox.y)),
            width: Math.max(...matchingItems.map(i => i.bbox.x + i.bbox.width)) -
              Math.min(...matchingItems.map(i => i.bbox.x)),
            height: Math.max(...matchingItems.map(i => i.bbox.height)),
          }
        : { x: col.x, y: row.y, width: col.width, height: row.fontSize };

      cells.push({ text, colspan: 1, rowspan: 1, bbox: cellBBox });
    }
    gridRows.push({ cells });
  }
  return gridRows;
}

function computeTableBBox(rows: PdfTableRow[]): BBox {
  const allCells = rows.flatMap(r => r.cells);
  const nonEmptyCells = allCells.filter(c => c.text.length > 0);
  if (nonEmptyCells.length === 0) return { x: 0, y: 0, width: 0, height: 0 };

  return {
    x: Math.min(...nonEmptyCells.map(c => c.bbox.x)),
    y: Math.min(...nonEmptyCells.map(c => c.bbox.y)),
    width: Math.max(...nonEmptyCells.map(c => c.bbox.x + c.bbox.width)) -
      Math.min(...nonEmptyCells.map(c => c.bbox.x)),
    height: Math.max(...nonEmptyCells.map(c => c.bbox.y + c.bbox.height)) -
      Math.min(...nonEmptyCells.map(c => c.bbox.y)),
  };
}

function detectTablesByText(
  blocks: PdfTextBlock[],
  pageNumber: number,
): PdfTable[] {
  if (blocks.length < MIN_TABLE_CELLS) return [];

  const rows = clusterRows(blocks);
  if (rows.length < MIN_ROWS) return [];

  const columns = findColumnBoundaries(rows);
  if (columns.length < MIN_COLS) return [];

  if (rows.length * columns.length < MIN_TABLE_CELLS) return [];

  const gridRows = assembleGrid(rows, columns);
  const tableBBox = computeTableBBox(gridRows);

  const cellFillRate =
    gridRows.flatMap(r => r.cells).filter(c => c.text.length > 0).length /
    (gridRows.length * columns.length);

  const confidence = Math.min(0.95, 0.5 + cellFillRate * 0.2);
  const caption = findCaption(blocks, tableBBox, pageNumber);

  return [{
    pageNumber,
    bbox: tableBBox,
    rows: gridRows,
    caption: caption || undefined,
    confidence,
  }];
}

// ─── Public API ─────────────────────────────────────────────────────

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
  // ─── Strategy 1: Edge-intersection (line segments only) ────────
  if (lineSegments && lineSegments.length > 0) {
    const edges = lineSegments
      .filter(s => s.isHorizontal || s.isVertical)
      .map(lineSegmentToEdge);

    if (edges.length > 0) {
      const merged = mergeEdges(edges);
      if (merged.length > 0) {
        const intersections = edgesToIntersections(merged);
        const cells = intersectionsToCells(intersections);
        const cellTables = cellsToTables(cells);

        if (cellTables.length > 0) {
          const tables: PdfTable[] = [];
          for (const tableCells of cellTables) {
            const table = cellsToPdfTable(tableCells, blocks, pageNumber);
            if (table) {
              const caption = findCaption(blocks, table.bbox, pageNumber);
              if (caption) table.caption = caption;
              tables.push(table);
            }
          }
          if (tables.length > 0) return tables;
        }
      }
    }
  }

  // ─── Strategy 2: Text-first fallback ──────────────────────────
  return detectTablesByText(blocks, pageNumber);
}
