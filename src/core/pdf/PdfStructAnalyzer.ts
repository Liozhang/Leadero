/**
 * PdfStructAnalyzer — Structure tree and operator list analysis.
 *
 * Wraps pdf.js getStructTree() and getOperatorList() APIs
 * to provide structured access to PDF logical structure and
 * rendering operators.
 *
 * - getStructTree(): Logical structure for tagged PDFs (Table, Formula, Figure, H1-H6)
 * - getOperatorList(): Raw PDF rendering operators for line/path detection
 */

import type { BBox } from "./PdfIR";

// ─── Structure tree types ────────────────────────────────────────────

export interface StructTreeNode {
  role: string;
  name: string;
  children?: StructTreeNode[];
  /** PDF annotation/object reference IDs */
  elements?: Array<{ id: string }>;
}

export interface StructTreeResult {
  children: StructTreeNode[];
}

/**
 * Parsed structure element with role and bounding box.
 */
export interface StructElement {
  role: string;
  pageNumber: number;
  bbox?: BBox;
  children: StructElement[];
}

// ─── Operator list types ─────────────────────────────────────────────

export interface LineSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** true if line is approximately horizontal */
  isHorizontal: boolean;
  /** true if line is approximately vertical */
  isVertical: boolean;
}

export interface DrawingCluster {
  bbox: BBox;
  lineCount: number;
  rectCount: number;
  curveCount: number;
  imageCount: number;
  fillOps: number;
  strokeOps: number;
}

// ─── Struct tree analysis ────────────────────────────────────────────

/**
 * Extract structured elements from a page's structure tree.
 *
 * Only works for tagged PDFs. Returns empty array for untagged PDFs.
 */
export async function getStructElements(
  pageProxy: any,
  pageNum: number,
): Promise<StructElement[]> {
  try {
    const structTree = await pageProxy.getStructTree();
    if (!structTree || !structTree.children) return [];
    return parseStructNode(structTree.children, pageNum);
  } catch {
    return [];
  }
}

function parseStructNode(
  nodes: StructTreeNode[],
  pageNum: number,
): StructElement[] {
  const elements: StructElement[] = [];

  for (const node of nodes) {
    if (!node.role) continue;

    const children = node.children ? parseStructNode(node.children, pageNum) : [];

    elements.push({
      role: node.role,
      pageNumber: pageNum,
      children,
    });
  }

  return elements;
}

// ─── Operator list analysis ──────────────────────────────────────────

/** PDF operator IDs relevant for drawing detection */
const OPS_STROKE = 1; // OPS.stroke
const OPS_FILL = 2; // OPS.fill
const OPS_MOVE_TO = 10; // OPS.moveTo
const OPS_LINE_TO = 11; // OPS.lineTo
const OPS_CURVE_TO = 12; // OPS.curveTo
const OPS_RECTANGLE = 14; // OPS.rectangle
const OPS_PAINT_PATH = 21; // OPS.paintPath
const OPS_PAINT_IMAGE = 43; // OPS.paintImageXObject

/**
 * Extract line segments from a page's operator list.
 *
 * Scans for moveTo/lineTo sequences that form straight lines.
 * Used by TableDetector for grid border detection.
 */
export async function extractLineSegments(
  pageProxy: any,
): Promise<LineSegment[]> {
  try {
    const opList = await pageProxy.getOperatorList();
    const { fnArray, argsArray } = opList;

    const lines: LineSegment[] = [];
    let currentX = 0;
    let currentY = 0;

    for (let i = 0; i < fnArray.length; i++) {
      const op = fnArray[i];
      const args = argsArray[i];

      if (op === OPS_MOVE_TO && args.length >= 2) {
        currentX = args[0];
        currentY = args[1];
      } else if (op === OPS_LINE_TO && args.length >= 2) {
        const x2 = args[0];
        const y2 = args[1];

        const dx = Math.abs(x2 - currentX);
        const dy = Math.abs(y2 - currentY);

        lines.push({
          x1: currentX,
          y1: currentY,
          x2,
          y2,
          isHorizontal: dy < 1.0 && dx > 5.0,
          isVertical: dx < 1.0 && dy > 5.0,
        });

        currentX = x2;
        currentY = y2;
      } else if (op === OPS_RECTANGLE && args.length >= 4) {
        currentX = args[0];
        currentY = args[1];
      }
    }

    return lines;
  } catch {
    return [];
  }
}

/**
 * Detect clusters of drawing operations (for chart/diagram detection).
 *
 * Groups nearby drawing ops into bounding boxes and classifies them
 * by the density of different operation types.
 */
export async function detectDrawingClusters(
  pageProxy: any,
): Promise<DrawingCluster[]> {
  try {
    const opList = await pageProxy.getOperatorList();
    const { fnArray, argsArray } = opList;

    // Collect drawing positions
    const drawPoints: Array<{
      x: number;
      y: number;
      type: "line" | "rect" | "curve" | "image" | "fill" | "stroke";
    }> = [];

    let currentX = 0;
    let currentY = 0;

    for (let i = 0; i < fnArray.length; i++) {
      const op = fnArray[i];
      const args = argsArray[i];

      if (op === OPS_MOVE_TO && args.length >= 2) {
        currentX = args[0];
        currentY = args[1];
      } else if (op === OPS_LINE_TO && args.length >= 2) {
        drawPoints.push({
          x: currentX,
          y: currentY,
          type: "line",
        });
        currentX = args[0];
        currentY = args[1];
      } else if (op === OPS_CURVE_TO) {
        drawPoints.push({ x: currentX, y: currentY, type: "curve" });
      } else if (op === OPS_RECTANGLE && args.length >= 4) {
        drawPoints.push({ x: args[0], y: args[1], type: "rect" });
      } else if (op === OPS_PAINT_IMAGE) {
        drawPoints.push({ x: currentX, y: currentY, type: "image" });
      } else if (op === OPS_STROKE) {
        drawPoints.push({ x: currentX, y: currentY, type: "stroke" });
      } else if (op === OPS_FILL || op === OPS_PAINT_PATH) {
        drawPoints.push({ x: currentX, y: currentY, type: "fill" });
      }
    }

    if (drawPoints.length < 5) return [];

    // Cluster points by proximity (grid-based clustering)
    const CLUSTER_SIZE = 30; // PDF points
    const clusterMap = new Map<string, DrawingCluster & { _points: number }>();

    for (const pt of drawPoints) {
      const cx = Math.floor(pt.x / CLUSTER_SIZE);
      const cy = Math.floor(pt.y / CLUSTER_SIZE);
      const key = `${cx},${cy}`;

      let cluster = clusterMap.get(key);
      if (!cluster) {
        cluster = {
          bbox: {
            x: cx * CLUSTER_SIZE,
            y: cy * CLUSTER_SIZE,
            width: CLUSTER_SIZE,
            height: CLUSTER_SIZE,
          },
          lineCount: 0,
          rectCount: 0,
          curveCount: 0,
          imageCount: 0,
          fillOps: 0,
          strokeOps: 0,
          _points: 0,
        };
        clusterMap.set(key, cluster);
      }

      cluster._points++;
      switch (pt.type) {
        case "line": cluster.lineCount++; break;
        case "rect": cluster.rectCount++; break;
        case "curve": cluster.curveCount++; break;
        case "image": cluster.imageCount++; break;
        case "fill": cluster.fillOps++; break;
        case "stroke": cluster.strokeOps++; break;
      }
    }

    // Merge adjacent clusters with significant drawing activity
    const MIN_OPS_FOR_CHART = 15;
    const significant = Array.from(clusterMap.values())
      .filter((c) => c._points >= MIN_OPS_FOR_CHART)
      .map(({ _points, ...rest }) => rest);

    return significant;
  } catch {
    return [];
  }
}
