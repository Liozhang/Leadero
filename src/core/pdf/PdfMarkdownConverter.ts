/**
 * PdfMarkdownConverter — Self-contained PDF → Markdown conversion using @pdf2md/core.
 *
 * Uses pdf.js internally for text extraction with heuristic heading detection
 * and block grouping. No external service required (unlike opendataloader-pdf).
 *
 * Limitations:
 * - 15MB max file size
 * - No OCR (scanned PDFs not supported)
 * - No password-protected PDFs
 * - Tables/formulas are approximate Markdown
 */

import { MAX_FILE_SIZE } from "@pdf2md/core";
import type { ConvertOptions } from "@pdf2md/core";

import { readAttachmentAsArrayBuffer } from "./PdfJsEngine";
import { analyzePdf } from "./PdfAnalyzerPipeline";
import { PREF_PREFIX } from "../../utils/constants";
import { toErrorMessage } from "../../utils/error";

export interface PdfMarkdownResult {
  success: boolean;
  markdown?: string;
  source: "native" | "opendataloader-pdf";
  stats?: { pageCount: number; wordCount: number; processingMs: number };
  error?: string;
}

export function isNativePdfParserEnabled(): boolean {
  try {
    return Zotero.Prefs.get(`${PREF_PREFIX}.pdfParser.native.enabled`, true) as boolean;
  } catch {
    return true;
  }
}

/**
 * Convert a PDF attachment to Markdown using the built-in converter.
 *
 * Strategy:
 * 1. If `itemId` is provided and OpenDataLoader is enabled, try ODL first.
 * 2. Fall back to native @pdf2md/core conversion.
 */
export async function convertPdfToMarkdown(
  attachmentId: number,
  options?: { maxPages?: number; signal?: AbortSignal; itemId?: number },
): Promise<PdfMarkdownResult> {
  try {
    // ------------------------------------------------------------------
    // Strategy 1: OpenDataLoader (when itemId is available)
    // ------------------------------------------------------------------
    if (options?.itemId) {
      try {
        const odlAnalysis = await analyzePdf(options.itemId, {
          source: "opendataloader",
          maxPages: options.maxPages,
          signal: options.signal,
        });

        if (
          odlAnalysis.filteredMarkdown &&
          odlAnalysis.filteredMarkdown.length > 100
        ) {
          return {
            success: true,
            markdown: odlAnalysis.filteredMarkdown,
            source: "opendataloader-pdf",
            stats: {
              pageCount: odlAnalysis.totalPages,
              wordCount: odlAnalysis.filteredText.split(/\s+/).filter(Boolean).length,
              processingMs: odlAnalysis.processingMs,
            },
          };
        }
      } catch {
        // ODL may fail (Java missing, JAR missing, parse error, etc.)
        // Fall through to native conversion below.
      }
    }

    // ------------------------------------------------------------------
    // Strategy 2: Native @pdf2md/core converter
    // ------------------------------------------------------------------
    const arrayBuffer = await readAttachmentAsArrayBuffer(attachmentId);

    // Size check
    if (arrayBuffer.byteLength > MAX_FILE_SIZE) {
      return {
        success: false,
        source: "native",
        error: `PDF file too large (${(arrayBuffer.byteLength / 1024 / 1024).toFixed(1)}MB, max ${MAX_FILE_SIZE / 1024 / 1024}MB)`,
      };
    }

    // Dynamically import to avoid bundling when not used
    const { convert } = await import("@pdf2md/core");

    const convertOptions: ConvertOptions = {};
    if (options?.maxPages) convertOptions.maxPages = options.maxPages;
    if (options?.signal) convertOptions.signal = options.signal;

    // In Zotero's SpiderMonkey, import.meta.url is not reliable for worker loading.
    // Disable pdf.js worker to use fake-worker (main thread) mode instead.
    try {
      const pdfjsModule = await import("pdfjs-dist");
      if (pdfjsModule?.GlobalWorkerOptions) {
        pdfjsModule.GlobalWorkerOptions.workerSrc = "";
      }
    } catch {
      // pdfjs-dist may not resolve in bundled context — ignore
    }

    const result = await convert(arrayBuffer, convertOptions);

    if (result.status === "failed" || !result.markdown.trim()) {
      const errorMsg = result.messages?.find((m) => m.severity === "error")?.message || "Conversion produced no output";
      return { success: false, source: "native", error: errorMsg };
    }

    return {
      success: true,
      markdown: result.markdown,
      source: "native",
      stats: {
        pageCount: result.stats.pageCount,
        wordCount: result.stats.wordCount,
        processingMs: result.stats.processingMs,
      },
    };
  } catch (e: any) {
    return {
      success: false,
      source: "native",
      error: toErrorMessage(e, "Unknown conversion error"),
    };
  }
}
