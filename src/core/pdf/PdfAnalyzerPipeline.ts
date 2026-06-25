/**
 * PdfAnalyzerPipeline — Orchestrates the full PDF analysis pipeline.
 *
 * Flow:
 * 1. Load PDF via PdfJsEngine
 * 2. For each page: extract text blocks via PdfPageAnalyzer
 * 3. Cross-page: detect headers/footers
 * 4. Per-page: detect columns, then re-sort text
 * 5. Assemble into PdfDocumentAnalysis IR
 * 6. Render to structured Markdown
 *
 * This module ties together all detectors and produces the final output.
 */

import type {
  PdfPageAnalysis,
  PdfDocumentAnalysis,
  AnalyzeOptions,
  PdfTextBlock,
  RawTextItem,
} from "./PdfIR";
import { loadDocument, getPage, getPageCount } from "./PdfJsEngine";
import { getFirstPdfAttachment } from "./PdfTextProvider";
import { analyzePage } from "./PdfPageAnalyzer";
import { detectColumns } from "./layout/ColumnDetector";
import { detectHeadersAndFooters } from "./layout/HeaderFooterDetector";
import { detectTables } from "./layout/TableDetector";
import { detectFormulas } from "./layout/FormulaDetector";
import { detectCharts } from "./layout/ChartDetector";
import { extractLineSegments, detectDrawingClusters, getStructElements } from "./PdfStructAnalyzer";
import { detectScanPage } from "./layout/ScanDetector";
import { classifyBlock } from "./layout/SectionDetector";
import { getPref } from "../../utils/prefs";
import { PREF_PREFIX } from "../../utils/constants";

function isAnalysisEnabled(): boolean {
  try {
    return getPref("pdfAnalysis.enabled") as boolean;
  } catch {
    return true;
  }
}

function isFeatureEnabled(feature: string, defaultVal = true): boolean {
  try {
    return getPref(`pdfAnalysis.${feature}` as any) as boolean;
  } catch {
    return defaultVal;
  }
}

// ─── Markdown rendering ──────────────────────────────────────────────

/**
 * Estimate body font size across all pages for heading classification.
 *
 * Two-pass approach to avoid heading bias:
 * 1. First pass: collect all font sizes and compute median
 * 2. Second pass: only include blocks within 1.5x of median for weighted mode
 *    (excludes headings which are typically >1.5x body size)
 */
function computeGlobalBodyFontSize(pages: PdfPageAnalysis[]): number {
  // Collect all font sizes for median computation
  const allSizes: number[] = [];
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      const weight = Math.max(1, Math.floor(block.text.length / 20));
      for (let i = 0; i < weight; i++) {
        allSizes.push(rounded);
      }
    }
  }

  if (allSizes.length === 0) return 10;

  // Compute median
  allSizes.sort((a, b) => a - b);
  const mid = Math.floor(allSizes.length / 2);
  const median = allSizes.length % 2 !== 0
    ? allSizes[mid]
    : (allSizes[mid - 1] + allSizes[mid]) / 2;

  // Second pass: weighted mode, excluding sizes > 1.5x median (likely headings)
  const upperBound = median * 1.5;
  const sizeCounts = new Map<number, number>();
  for (const page of pages) {
    for (const block of page.textBlocks) {
      const rounded = Math.round(block.fontSize * 2) / 2;
      if (rounded > upperBound) continue; // Skip likely headings
      const weight = Math.max(1, Math.floor(block.text.length / 20));
      sizeCounts.set(rounded, (sizeCounts.get(rounded) ?? 0) + weight);
    }
  }

  if (sizeCounts.size === 0) return median; // Fallback to median if all filtered

  let bestSize = 10;
  let bestCount = 0;
  for (const [size, count] of sizeCounts) {
    if (count > bestCount) {
      bestCount = count;
      bestSize = size;
    }
  }
  return bestSize;
}

/**
 * Render page analysis results into structured Markdown.
 *
 * Section headings are detected via font size + pattern matching and
 * converted to ## / ### markdown headers so paper-structure-parser.ts
 * can split the document into named sections (Abstract, Methods, etc.).
 *
 * Figure/table captions are rendered with **[Caption]** markers.
 */
function renderMarkdown(pages: PdfPageAnalysis[]): string {
  const parts: string[] = [];
  const bodyFontSize = computeGlobalBodyFontSize(pages);

  for (const page of pages) {
    const hasContent = page.textBlocks.length > 0;

    if (!hasContent && page.tables.length === 0 && page.formulas.length === 0) {
      continue;
    }

    // Add page marker (bold text, not a heading, to avoid conflicts with heading detection)
    parts.push(`\n---\n**[Page ${page.pageNumber}]**\n`);

    // Add detected tables
    for (const table of page.tables) {
      parts.push(renderTableMarkdown(table));
    }

    // Add formula placeholders
    for (const formula of page.formulas) {
      const label = formula.isDisplay ? "Display Formula" : "Inline Formula";
      const text = formula.textRepresentation || "(formula image)";
      parts.push(`\n**[${label}]** ${text}\n`);
    }

    // Add chart descriptions
    for (const chart of page.chartAreas) {
      parts.push(`\n**[${chart.detectedType}]** (chart area detected)\n`);
    }

    // Add body text with heading/caption classification
    for (const block of page.textBlocks) {
      const trimmed = block.text.trim();
      if (!trimmed) continue;

      const { role, level, confidence } = classifyBlock(block, bodyFontSize);

      if (role === "heading" && confidence >= 0.5) {
        const hashes = "#".repeat(level || 2);
        parts.push(`\n${hashes} ${trimmed}\n`);
      } else if (role === "subheading" && confidence >= 0.5) {
        const hashes = "#".repeat(level || 3);
        parts.push(`\n${hashes} ${trimmed}\n`);
      } else if (role === "caption") {
        parts.push(`\n**${trimmed}**`);
        parts.push(`<!-- image available: use extractPaperImages tool to retrieve -->\n`);
      } else {
        parts.push(trimmed);
      }
    }
  }

  return parts.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

function renderTableMarkdown(table: any): string {
  if (!table.rows || table.rows.length === 0) return "";

  const parts: string[] = ["\n| "];
  const colCount = Math.max(...table.rows.map((r: any) => r.cells.length));

  // Header row
  if (table.rows.length > 0) {
    const headerCells = table.rows[0].cells.map((c: any) => c.text.trim()).join(" | ");
    parts.push(headerCells + " |");
    parts.push("\n| " + Array(colCount).fill("---").join(" | ") + " |");

    // Data rows
    for (let i = 1; i < table.rows.length; i++) {
      const cells = table.rows[i].cells.map((c: any) => c.text.trim()).join(" | ");
      parts.push("\n| " + cells + " |");
    }
  }

  if (table.caption) {
    parts.push(`\n*${table.caption}*\n`);
  }

  parts.push("\n");
  return parts.join("");
}

// ─── Main pipeline ───────────────────────────────────────────────────

/**
 * Analyze a PDF document and produce a structured IR.
 *
 * @param itemId - Zotero parent item ID (not attachment ID)
 * @param options - Analysis options
 */
export async function analyzePdf(
  itemId: number,
  options?: AnalyzeOptions,
): Promise<PdfDocumentAnalysis> {
  const startTime = Date.now();

  // Check if analysis is enabled
  if (!isAnalysisEnabled()) {
    return {
      source: "tier1-pdfjs",
      totalPages: 0,
      pages: [],
      allTables: [],
      allFormulas: [],
      allChartAreas: [],
      allCitations: [],
      filteredText: "",
      filteredMarkdown: "PDF analysis is disabled. Enable it in Leadero preferences.",
      confidence: 0,
      hasRawItems: false,
      processingMs: Date.now() - startTime,
    };
  }

  // Resolve attachment
  const attachmentId = getFirstPdfAttachment(itemId);
  if (!attachmentId) {
    return {
      source: "tier1-pdfjs",
      totalPages: 0,
      pages: [],
      allTables: [],
      allFormulas: [],
      allChartAreas: [],
      allCitations: [],
      filteredText: "",
      filteredMarkdown: "No PDF attachment found.",
      confidence: 0,
      hasRawItems: false,
      processingMs: Date.now() - startTime,
    };
  }

  // Load document
  const doc = await loadDocument(attachmentId);
  const totalPages = getPageCount(doc);
  const maxPages = options?.maxPages || totalPages;

  // Phase 1: Extract text blocks per page
  const pageResults: Array<{
    pageNumber: number;
    textBlocks: PdfTextBlock[];
    rawItems?: RawTextItem[];
    pageWidth: number;
    pageHeight: number;
    pageProxy?: any; // Keep for operator list extraction
  }> = [];

  for (let i = 1; i <= Math.min(maxPages, totalPages); i++) {
    if (options?.signal?.aborted) break;

    try {
      const pageProxy = await getPage(doc, i);
      const result = await analyzePage(pageProxy);
      pageResults.push({
        pageNumber: i,
        textBlocks: result.textBlocks,
        rawItems: options?.preserveRawItems ? result.rawItems : undefined,
        pageWidth: result.pageWidth,
        pageHeight: result.pageHeight,
        pageProxy,
      });
    } catch {
      // Skip pages that fail to parse
      pageResults.push({
        pageNumber: i,
        textBlocks: [],
        pageWidth: 612, // Default US Letter
        pageHeight: 792,
      });
    }
  }

  // Phase 2: Cross-page header/footer detection
  let filteredByPage = pageResults;
  let allRepeatedElements: any[] = [];

  if (isFeatureEnabled("headerFooterFilter")) {
    const hfResult = detectHeadersAndFooters(
      pageResults.map((p) => ({
        pageNumber: p.pageNumber,
        textBlocks: p.textBlocks,
        pageHeight: p.pageHeight,
      })),
    );
    allRepeatedElements = hfResult.repeatedElements;

    // Filter blocks by removing texts that matched repeated elements
    const removalTexts = new Set(allRepeatedElements.map((e) => e.text));
    filteredByPage = pageResults.map((p) => ({
      ...p,
      textBlocks: p.textBlocks.filter((b) => !removalTexts.has(b.text)),
    }));
  }

  // Phase 3: Per-page column detection + table detection
  const pageAnalyses: PdfPageAnalysis[] = [];
  const allTables: any[] = [];

  for (const page of filteredByPage) {
    let sortedBlocks = page.textBlocks;
    let columnLayout = null;

    if (isFeatureEnabled("columnDetection")) {
      const colResult = detectColumns(
        page.textBlocks,
        page.pageWidth,
        page.pageHeight,
        page.pageNumber,
      );
      columnLayout = colResult.layout;
      sortedBlocks = colResult.sortedBlocks;
    }

    // Table detection
    let tables: any[] = [];
    let lineSegments: any[] | undefined;
    let drawingClusters: any[] | undefined;
    let structElements: any[] | undefined;

    // Extract operator list and structure tree (used by multiple detectors)
    if (page.pageProxy) {
      try {
        if (isFeatureEnabled("tableDetection") || isFeatureEnabled("chartDetection")) {
          lineSegments = await extractLineSegments(page.pageProxy);
        }
      } catch { /* operatorList may fail */ }
      try {
        if (isFeatureEnabled("chartDetection")) {
          drawingClusters = await detectDrawingClusters(page.pageProxy);
        }
      } catch { /* drawing cluster detection may fail */ }
      try {
        if (isFeatureEnabled("formulaDetection")) {
          structElements = await getStructElements(page.pageProxy, page.pageNumber);
        }
      } catch { /* struct tree may not be available */ }
    }

    if (isFeatureEnabled("tableDetection") && page.textBlocks.length >= 6) {
      tables = detectTables(page.textBlocks, page.pageNumber, lineSegments);
      allTables.push(...tables);
    }

    // Formula detection
    let formulas: any[] = [];
    if (isFeatureEnabled("formulaDetection")) {
      formulas = detectFormulas(page.textBlocks, page.pageNumber, structElements);
    }

    // Chart detection
    let chartAreas: any[] = [];
    if (isFeatureEnabled("chartDetection") && drawingClusters && drawingClusters.length > 0) {
      chartAreas = detectCharts(
        drawingClusters, page.textBlocks, page.pageNumber,
        page.pageWidth, page.pageHeight,
      );
    }

    pageAnalyses.push({
      pageNumber: page.pageNumber,
      width: page.pageWidth,
      height: page.pageHeight,
      textBlocks: sortedBlocks,
      rawItems: page.rawItems,
      regions: [],
      tables,
      columns: columnLayout,
      chartAreas,
      formulas,
      repeatedElements: allRepeatedElements.filter(
        (e) => e.pageNumber === page.pageNumber,
      ),
      citations: [],
      isScanned: detectScanPage(
        page.textBlocks,
        page.pageWidth,
        page.pageHeight,
        drawingClusters?.map((c) => ({ width: c.bbox.width, height: c.bbox.height })),
      ).isScanned,
    });
  }

  // Assemble final result
  const filteredText = pageAnalyses
    .flatMap((p) => p.textBlocks.map((b) => b.text))
    .join("\n");

  const filteredMarkdown = renderMarkdown(pageAnalyses);

  // Calculate overall confidence
  const confidence = calculateConfidence(pageAnalyses);

  return {
    source: "tier1-pdfjs",
    totalPages,
    pages: pageAnalyses,
    allTables,
    allFormulas: pageAnalyses.flatMap((p) => p.formulas),
    allChartAreas: pageAnalyses.flatMap((p) => p.chartAreas),
    allCitations: [],
    filteredText,
    filteredMarkdown,
    confidence,
    hasRawItems: !!options?.preserveRawItems,
    processingMs: Date.now() - startTime,
  };
}

function calculateConfidence(pages: PdfPageAnalysis[]): number {
  if (pages.length === 0) return 0;

  const pageConfidences = pages.map((p) => {
    let conf = 0.5; // Base confidence for text extraction

    if (p.columns && p.columns.confidence > 0.5) conf += 0.1;
    if (p.tables.length > 0) conf += 0.1;
    if (p.formulas.length > 0) conf += 0.05;
    if (p.repeatedElements.length > 0) conf += 0.05; // We detected and filtered them

    return Math.min(1.0, conf);
  });

  return pageConfidences.reduce((s, c) => s + c, 0) / pageConfidences.length;
}
