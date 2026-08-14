/**
 * PDF Body Text Extractor Atomic Capability
 *
 * Extracts clean body text via the OpenDataLoader analysis pipeline:
 * - Header/footer/page-number removal (handled inside OpenDataLoader)
 * - Reading-order-corrected text
 * - Structured Markdown output preserving tables
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

import { analyzePdf } from "../../../pdf/PdfAnalyzerPipeline";
import { toErrorMessage } from "../../../../utils/error";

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
 * Unlike the plain text extractor (pdf-text-extractor.ts) which returns
 * cached per-item fulltext, this returns the full structured analysis output
 * (body text + markdown + filtered header/footer elements).
 *
 * @param itemId - Zotero parent item ID
 * @param maxPages - Maximum pages to analyze (default: all)
 */
export async function extractPdfBodyText(
  itemId: number,
  maxPages?: number,
): Promise<BodyTextResult> {
  try {
    const analysis = await analyzePdf(itemId, { maxPages });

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

    return {
      success: true,
      itemId,
      totalPages: analysis.totalPages,
      analyzedPages: analysis.pages.length,
      text: analysis.filteredText,
      markdown: analysis.filteredMarkdown,
      charCount: analysis.filteredMarkdown.length,
      filteredElements,
      processingMs: analysis.processingMs,
    };
  } catch (e) {
    return {
      success: false,
      itemId,
      totalPages: 0,
      analyzedPages: 0,
      text: "",
      markdown: "",
      charCount: 0,
      filteredElements: [],
      processingMs: 0,
      error: toErrorMessage(e, "Body text extraction failed"),
    };
  }
}
