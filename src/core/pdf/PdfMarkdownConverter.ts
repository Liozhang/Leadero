/**
 * PdfMarkdownConverter — PDF → Markdown via the configured backend.
 *
 * Delegates to PdfAnalyzerPipeline which handles backend selection (OpenDataLoader
 * or MinerU) and the fallback cascade. Both backends produce the same
 * PdfDocumentAnalysis IR, from which markdown is rendered.
 */

import { analyzePdf } from "./PdfAnalyzerPipeline";
import { PdfParseError } from "./PdfParseError";

export interface PdfMarkdownResult {
  markdown: string;
  source: "opendataloader-pdf" | "mineru-api";
  stats: { pageCount: number; wordCount: number; processingMs: number };
}

/**
 * Convert a Zotero item's PDF attachment to Markdown.
 *
 * @param itemId Zotero parent item ID (not attachment ID)
 * @param options.maxPages Optional page limit
 * @param options.signal Abort signal
 * @throws PdfParseError when all backends are unavailable or parsing fails
 */
export async function convertPdfToMarkdown(
  itemId: number,
  options?: { maxPages?: number; signal?: AbortSignal },
): Promise<PdfMarkdownResult> {
  const analysis = await analyzePdf(itemId, {
    maxPages: options?.maxPages,
    signal: options?.signal,
  });

  const markdown = analysis.filteredMarkdown;
  if (!markdown || markdown.trim().length === 0) {
    throw new PdfParseError("no-text");
  }

  return {
    markdown,
    source:
      analysis.source === "tier2-mineru-api" ? "mineru-api" : "opendataloader-pdf",
    stats: {
      pageCount: analysis.totalPages,
      wordCount: analysis.filteredText.split(/\s+/).filter(Boolean).length,
      processingMs: analysis.processingMs,
    },
  };
}
