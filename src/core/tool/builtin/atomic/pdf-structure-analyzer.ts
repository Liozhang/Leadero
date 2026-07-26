/**
 * PDF Structure Analysis Atomic Capability
 *
 * Wraps the PdfAnalyzerPipeline for AI agent consumption.
 * Provides full layout analysis: columns, tables, formulas, charts,
 * header/footer detection, and structured Markdown output.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

import { analyzePdf } from "../../../pdf/PdfAnalyzerPipeline";
import type { PdfDocumentAnalysis, AnalyzeOptions } from "../../../pdf/PdfIR";
import { getPref } from "../../../../utils/prefs";

export interface StructureAnalysisResult {
  success: boolean;
  itemId: number;
  totalPages: number;
  analyzedPages: number;
  tables: Array<{
    pageNumber: number;
    caption?: string;
    rows: number;
    columns: number;
    confidence: number;
  }>;
  formulas: Array<{
    pageNumber: number;
    isDisplay: boolean;
    text?: string;
    confidence: number;
  }>;
  charts: Array<{
    pageNumber: number;
    type: string;
    hasAxes: boolean;
    hasLegend: boolean;
    confidence: number;
  }>;
  columnPages: number[];
  scannedPages: number[];
  confidence: number;
  processingMs: number;
  markdown?: string;
  error?: string;
}

/**
 * Perform full PDF structure analysis.
 *
 * Returns a summary suitable for AI agent consumption,
 * optionally including the full structured Markdown.
 *
 * @param itemId - Zotero parent item ID (not attachment ID)
 * @param options - Analysis options
 * @param includeMarkdown - Whether to include the full Markdown output
 */
export async function analyzePdfStructure(
  itemId: number,
  options?: AnalyzeOptions,
  includeMarkdown?: boolean,
): Promise<StructureAnalysisResult> {
  try {
    const useOdl = getPref("pdfParser.opendataloader.enabled") as boolean;
    const analysis: PdfDocumentAnalysis = await analyzePdf(itemId, {
      ...options,
      source: options?.source ?? (useOdl ? "opendataloader" : "pdfjs"),
    });

    if (analysis.totalPages === 0) {
      return {
        success: false,
        itemId,
        totalPages: 0,
        analyzedPages: 0,
        tables: [],
        formulas: [],
        charts: [],
        columnPages: [],
        scannedPages: [],
        confidence: 0,
        processingMs: analysis.processingMs,
        error: analysis.filteredMarkdown || "No PDF attachment found",
      };
    }

    // Build summary
    const tables = analysis.allTables.map((t) => ({
      pageNumber: t.pageNumber,
      caption: t.caption,
      rows: t.rows.length,
      columns: t.rows.length > 0 ? t.rows[0].cells.length : 0,
      confidence: Math.round(t.confidence * 100) / 100,
    }));

    const formulas = analysis.allFormulas.map((f) => ({
      pageNumber: f.pageNumber,
      isDisplay: f.isDisplay,
      text: f.textRepresentation?.slice(0, 200),
      confidence: Math.round(f.confidence * 100) / 100,
    }));

    const charts = analysis.allChartAreas.map((c) => ({
      pageNumber: c.pageNumber,
      type: c.detectedType,
      hasAxes: c.hasAxes,
      hasLegend: c.hasLegend,
      confidence: Math.round(c.confidence * 100) / 100,
    }));

    const columnPages = analysis.pages
      .filter((p) => p.columns !== null)
      .map((p) => p.pageNumber);

    const scannedPages = analysis.pages
      .filter((p) => p.isScanned)
      .map((p) => p.pageNumber);

    return {
      success: true,
      itemId,
      totalPages: analysis.totalPages,
      analyzedPages: analysis.pages.length,
      tables,
      formulas,
      charts,
      columnPages,
      scannedPages,
      confidence: Math.round(analysis.confidence * 100) / 100,
      processingMs: analysis.processingMs,
      markdown: includeMarkdown ? analysis.filteredMarkdown : undefined,
    };
  } catch (e: any) {
    return {
      success: false,
      itemId,
      totalPages: 0,
      analyzedPages: 0,
      tables: [],
      formulas: [],
      charts: [],
      columnPages: [],
      scannedPages: [],
      confidence: 0,
      processingMs: 0,
      error: `PDF structure analysis failed: ${e.message}`,
    };
  }
}
