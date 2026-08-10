/**
 * PDF Body Text Extractor Atomic Capability
 *
 * Extracts clean body text from PDFs with:
 * - Header/footer/page-number removal
 * - Dual-column reading order correction
 * - Structured Markdown output preserving tables
 *
 * Uses the PdfAnalyzerPipeline internally.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

import { analyzePdf } from "../../../pdf/PdfAnalyzerPipeline";
import type { AnalyzeOptions } from "../../../pdf/PdfIR";
import { getPref } from "../../../../utils/prefs";

export interface BodyTextResult {
  success: boolean;
  itemId: number;
  totalPages: number;
  analyzedPages: number;
  /** Clean body text with headers/footers filtered */
  text: string;
  /** Structured Markdown with tables, formulas, chart placeholders */
  markdown: string;
  /** Character count of the markdown output */
  charCount: number;
  /** Pages with dual-column layout detected */
  columnPages: number[];
  /** Elements that were filtered out (headers, footers, page numbers) */
  filteredElements: Array<{
    text: string;
    type: string;
    occurrences: number;
  }>;
  processingMs: number;
  error?: string;
}

/**
 * Extract clean body text from a PDF.
 *
 * Unlike the plain text extractor (pdf-text-extractor.ts) which uses
 * Zotero's cached fulltext, this uses direct pdf.js analysis to produce
 * reading-order-corrected, header-filtered body text.
 *
 * @param itemId - Zotero parent item ID
 * @param maxPages - Maximum pages to analyze (default: all)
 */
export async function extractPdfBodyText(
  itemId: number,
  maxPages?: number,
): Promise<BodyTextResult> {
  try {
    const useOdl = getPref("pdfParser.opendataloader.enabled") as boolean;
    const options: AnalyzeOptions = {
      maxPages,
      source: useOdl ? "opendataloader" : "pdfjs",
    };

    const analysis = await analyzePdf(itemId, options);

    if (analysis.totalPages === 0) {
      return {
        success: false,
        itemId,
        totalPages: 0,
        analyzedPages: 0,
        text: "",
        markdown: "",
        charCount: 0,
        columnPages: [],
        filteredElements: [],
        processingMs: analysis.processingMs,
        error: analysis.filteredMarkdown || "No PDF attachment found",
      };
    }

    // Deduplicate filtered elements
    const seen = new Set<string>();
    const filteredElements: Array<{
      text: string;
      type: string;
      occurrences: number;
    }> = [];

    for (const page of analysis.pages) {
      for (const elem of page.repeatedElements) {
        const key = `${elem.text}|${elem.region}`;
        if (!seen.has(key)) {
          seen.add(key);
          filteredElements.push({
            text: elem.text,
            type: elem.region,
            occurrences: elem.occurrences,
          });
        }
      }
    }

    const columnPages = analysis.pages
      .filter((p) => p.columns !== null)
      .map((p) => p.pageNumber);

    return {
      success: true,
      itemId,
      totalPages: analysis.totalPages,
      analyzedPages: analysis.pages.length,
      text: analysis.filteredText,
      markdown: analysis.filteredMarkdown,
      charCount: analysis.filteredMarkdown.length,
      columnPages,
      filteredElements,
      processingMs: analysis.processingMs,
    };
  } catch (e: any) {
    return {
      success: false,
      itemId,
      totalPages: 0,
      analyzedPages: 0,
      text: "",
      markdown: "",
      charCount: 0,
      columnPages: [],
      filteredElements: [],
      processingMs: 0,
      error: `Body text extraction failed: ${e.message}`,
    };
  }
}
