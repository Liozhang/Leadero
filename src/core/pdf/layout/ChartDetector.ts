/**
 * ChartDetector — Detect vector graphic areas (charts, diagrams) in PDF pages.
 *
 * Uses operator list analysis to find dense drawing regions,
 * then classifies them by pattern matching:
 * - Aligned rectangles → bar chart
 * - Connected line segments → line chart
 * - Arc paths from common center → pie chart
 * - Scattered points → scatter plot
 *
 * Text context (axis labels, legends, captions) provides additional
 * classification signals.
 */

import type { PdfTextBlock, PdfChartArea, ChartType } from "../PdfIR";
import type { DrawingCluster } from "../PdfStructAnalyzer";

// ─── Configuration ───────────────────────────────────────────────────

const MIN_CLUSTER_OPS = 20; // Minimum drawing ops to be considered a chart
const MIN_CHART_AREA_RATIO = 0.02; // Chart must cover at least 2% of page
const MAX_CHART_AREA_RATIO = 0.6; // More than 60% is probably full-page art

// ─── Text context analysis ───────────────────────────────────────────

interface TextContext {
  hasAxisLabels: boolean;
  hasLegend: boolean;
  hasCaption: boolean;
  captionText?: string;
}

/**
 * Analyze text blocks near a chart area for context clues.
 */
function analyzeTextContext(
  chartBBox: { x: number; y: number; width: number; height: number },
  textBlocks: PdfTextBlock[],
): TextContext {
  const margin = 20; // PDF points around the chart
  const nearTexts: string[] = [];

  for (const block of textBlocks) {
    const bx = block.bbox.x;
    const by = block.bbox.y;

    const isNear =
      bx >= chartBBox.x - margin &&
      bx <= chartBBox.x + chartBBox.width + margin &&
      by >= chartBBox.y - margin &&
      by <= chartBBox.y + chartBBox.height + margin;

    if (isNear) {
      nearTexts.push(block.text.trim());
    }
  }

  // Axis labels: short numeric strings near chart edges
  const hasAxisLabels = nearTexts.some(
    (t) => t.length <= 8 && /^[\d.,\-+%]+$/.test(t),
  );

  // Legend: text near the chart with mixed alpha-numeric
  const hasLegend = nearTexts.some(
    (t) => t.length > 3 && t.length < 40 && /[a-zA-Z]/.test(t) && /\d/.test(t),
  );

  // Caption: "Figure" or "Fig." near chart
  const captionMatch = nearTexts.find(
    (t) => /^(Fig|Figure|图|Chart)\s*/i.test(t),
  );

  return {
    hasAxisLabels,
    hasLegend,
    hasCaption: !!captionMatch,
    captionText: captionMatch,
  };
}

// ─── Chart type classification ───────────────────────────────────────

/**
 * Classify a drawing cluster into a chart type based on operation patterns.
 */
function classifyChartType(cluster: DrawingCluster): ChartType {
  const { rectCount, lineCount, curveCount, fillOps, strokeOps } = cluster;

  // Bar chart: many rectangles with fill operations
  if (rectCount > 5 && fillOps > rectCount * 0.5 && lineCount < rectCount * 0.3) {
    return "bar-chart";
  }

  // Pie chart: many curves from common center with fill
  if (curveCount > 3 && fillOps > 2) {
    return "pie-chart";
  }

  // Line chart: many line segments with stroke, few fills
  if (lineCount > 5 && strokeOps > lineCount * 0.3 && fillOps < lineCount * 0.2) {
    return "line-chart";
  }

  // Scatter: many small operations but no dominant pattern
  if (rectCount < 3 && lineCount < 3 && curveCount < 3) {
    return "scatter";
  }

  // Diagram: moderate mix of operations
  return "diagram";
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Detect chart/diagram areas on a single page.
 *
 * @param clusters - Drawing clusters from operator list analysis
 * @param textBlocks - Text blocks for context analysis
 * @param pageNumber - Page number (1-indexed)
 * @param pageWidth - Page width in PDF points
 * @param pageHeight - Page height in PDF points
 */
export function detectCharts(
  clusters: DrawingCluster[],
  textBlocks: PdfTextBlock[],
  pageNumber: number,
  pageWidth: number,
  pageHeight: number,
): PdfChartArea[] {
  const pageArea = pageWidth * pageHeight;
  const charts: PdfChartArea[] = [];

  for (const cluster of clusters) {
    // Filter by cluster size
    const totalOps =
      cluster.lineCount + cluster.rectCount + cluster.curveCount +
      cluster.fillOps + cluster.strokeOps + cluster.imageCount;

    if (totalOps < MIN_CLUSTER_OPS) continue;

    // Filter by area ratio
    const clusterArea = cluster.bbox.width * cluster.bbox.height;
    const areaRatio = clusterArea / pageArea;
    if (areaRatio < MIN_CHART_AREA_RATIO || areaRatio > MAX_CHART_AREA_RATIO) continue;

    // Classify
    const detectedType = classifyChartType(cluster);

    // Analyze text context
    const context = analyzeTextContext(cluster.bbox, textBlocks);

    // Confidence based on signals
    let confidence = 0.4; // Base: we detected drawing ops
    if (context.hasAxisLabels) confidence += 0.2;
    if (context.hasLegend) confidence += 0.1;
    if (context.hasCaption) confidence += 0.2;

    charts.push({
      pageNumber,
      bbox: cluster.bbox,
      detectedType,
      hasAxes: context.hasAxisLabels,
      hasLegend: context.hasLegend,
      confidence: Math.min(0.95, confidence),
    });
  }

  return charts;
}
