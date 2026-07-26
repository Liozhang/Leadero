/**
 * PDF Text Extraction Atomic Capability
 *
 * Enhanced text extraction from PDFs with page-level granularity.
 * Uses PdfTextProvider's \f-delimited page parsing for real page boundaries.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

import {
  getPdfFullText,
  getFirstPdfAttachment,
  type PageText,
} from "../../../pdf/PdfTextProvider";
import { getPref } from "../../../../utils/prefs";
import { analyzePdf } from "../../../pdf/PdfAnalyzerPipeline";

export interface ExtractTextResult {
  success: boolean;
  itemId: number;
  totalPages: number;
  pages: PageText[];
  totalChars: number;
  source: "pdfworker" | "attachmentText" | "fulltext-cache" | "fulltext-index" | "grobid" | "opendataloader-pdf";
  error?: string;
}

/**
 * Extract full text from a PDF attachment, split by real pages.
 *
 * Uses PdfTextProvider which parses \f (form feed) delimiters from
 * Zotero's pdf-worker output for accurate page boundaries.
 * Falls back to proportional splitting for cached/legacy sources.
 *
 * @param itemId - Zotero item ID (parent item, not attachment)
 * @param maxPages - Maximum pages to extract (default: all)
 * @returns Structured page-by-page text extraction
 */
export async function extractPdfTextByPage(
  itemId: number,
  maxPages?: number,
  signal?: AbortSignal,
): Promise<ExtractTextResult> {
  const attachmentId = getFirstPdfAttachment(itemId);
  if (!attachmentId) {
    return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "No PDF attachment" };
  }

  const att = Zotero.Items.get(attachmentId);
  if (!att || !att.getFilePath()) {
    return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "PDF not accessible" };
  }

  try {
    // Strategy 1: OpenDataLoader (cleaner structured text, when enabled)
    const useOdl = getPref("pdfParser.opendataloader.enabled") as boolean;
    if (useOdl) {
      try {
        const analysis = await analyzePdf(itemId, {
          source: "opendataloader",
          maxPages: maxPages ?? undefined,
          signal,
        });
        if (analysis.totalPages > 0 && analysis.pages.length > 0) {
          let pages: PageText[] = analysis.pages.map((p) => ({
            pageNumber: p.pageNumber,
            text: p.textBlocks.map((tb) => tb.text).join("\n"),
            charCount: p.textBlocks.reduce((sum, tb) => sum + tb.text.length, 0),
          }));
          if (maxPages && pages.length > maxPages) {
            pages = pages.slice(0, maxPages);
          }
          return {
            success: true,
            itemId,
            totalPages: analysis.totalPages,
            pages,
            totalChars: analysis.filteredText.length,
            source: "opendataloader-pdf",
          };
        }
      } catch {
        // Fall through to PdfTextProvider
      }
    }

    // Strategy 2: PdfTextProvider (pdfworker / attachmentText / fulltext-cache)
    const result = await getPdfFullText(attachmentId, maxPages ?? null);
    if (!result || !result.text) {
      return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "Full-text content not available. Re-index the PDF in Zotero." };
    }

    // Use parsed pages from PdfTextProvider (real \f boundaries when available)
    let pages = result.pages || [];
    if (pages.length === 0) {
      // No parsed pages — shouldn't happen with updated PdfTextProvider, but safety net
      const totalPages = result.totalPages || Math.ceil(result.text.length / 3000);
      const charsPerPage = result.text.length / totalPages;
      pages = [];
      for (let i = 0; i < totalPages; i++) {
        const start = Math.floor(i * charsPerPage);
        const end = Math.min(Math.floor((i + 1) * charsPerPage), result.text.length);
        const pageText = result.text.slice(start, end).trim();
        pages.push({ pageNumber: i + 1, text: pageText, charCount: pageText.length });
      }
    }

    // Apply maxPages limit to parsed pages
    if (maxPages && pages.length > maxPages) {
      pages = pages.slice(0, maxPages);
    }

    return {
      success: true,
      itemId,
      totalPages: result.totalPages || pages.length,
      pages,
      totalChars: result.text.length,
      source: result.source === "pdfworker" ? "pdfworker" :
              result.source === "attachmentText" ? "attachmentText" : "fulltext-cache",
    };
  } catch (e: any) {
    return {
      success: false,
      itemId,
      totalPages: 0,
      pages: [],
      totalChars: 0,
      source: "fulltext-cache",
      error: `Extraction failed: ${e.message}`,
    };
  }
}

/**
 * Get raw text content from a PDF (convenience wrapper).
 * Combines pages into a single string.
 *
 * @param itemId - Zotero item ID
 * @param maxPages - Maximum pages to extract
 * @returns Combined text or error
 */
export async function getPdfText(
  itemId: number,
  maxPages?: number
): Promise<{ success: boolean; text: string; pageCount: number; error?: string }> {
  const result = await extractPdfTextByPage(itemId, maxPages);
  if (!result.success) {
    return { success: false, text: "", pageCount: 0, error: result.error };
  }
  const combined = result.pages.map(p => p.text).join("\n\n");
  return { success: true, text: combined, pageCount: result.totalPages };
}

/**
 * Extract text from a specific page range.
 *
 * Convenience wrapper around extractPdfTextByPage.
 *
 * @param itemId - Zotero item ID
 * @param startPage - Start page (1-indexed, inclusive)
 * @param endPage - End page (inclusive, optional: defaults to startPage)
 * @returns Combined text from the page range
 */
export async function extractPageRange(
  itemId: number,
  startPage: number,
  endPage?: number
): Promise<{ success: boolean; text: string; pageRange: string; error?: string }> {
  const end = endPage || startPage;
  if (startPage > end) {
    return { success: false, text: "", pageRange: `${startPage}-${end}`, error: "startPage cannot exceed endPage" };
  }

  const result = await extractPdfTextByPage(itemId, end);

  if (!result.success) {
    return { success: false, text: "", pageRange: `${startPage}-${end}`, error: result.error };
  }

  // Slice to requested range
  const startIdx = startPage - 1;
  const endIdx = end;
  const requestedPages = result.pages.slice(startIdx, endIdx);
  const combined = requestedPages.map(p => p.text).join("\n\n");

  return {
    success: true,
    text: combined,
    pageRange: `${startPage}${endPage ? `-${endPage}` : ""}`,
  };
}

/**
 * Get page count for a PDF.
 * Uses PdfTextProvider's totalPages metadata when available,
 * falls back to \f delimiter count or proportional estimate.
 */
export async function getPdfPageCount(itemId: number): Promise<number> {
  const attachmentId = getFirstPdfAttachment(itemId);
  if (!attachmentId) return 0;

  try {
    const result = await getPdfFullText(attachmentId, null);
    if (result?.totalPages) return result.totalPages;
    if (result?.pages?.length) return result.pages.length;
  } catch {
    // Fall through
  }

  return 0;
}
