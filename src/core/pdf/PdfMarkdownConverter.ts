/**
 * PdfMarkdownConverter — Self-contained PDF → Markdown conversion using @pdf2md/core.
 *
 * Uses pdf.js internally for text extraction with heuristic heading detection
 * and block grouping. No external service required (unlike MinerU).
 *
 * Limitations:
 * - 15MB max file size
 * - No OCR (scanned PDFs not supported)
 * - No password-protected PDFs
 * - Tables/formulas are approximate Markdown
 */

import { MAX_FILE_SIZE } from "@pdf2md/core";
import type { ConvertOptions } from "@pdf2md/core";

const PREF_PREFIX = "extensions.zotero.leadero";

export interface PdfMarkdownResult {
  success: boolean;
  markdown?: string;
  source: "native";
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
 * Read a Zotero PDF attachment as ArrayBuffer.
 */
async function readAttachmentAsArrayBuffer(attachmentId: number): Promise<ArrayBuffer> {
  const att = Zotero.Items.get(attachmentId);
  if (!att) throw new Error(`Attachment ${attachmentId} not found`);

  const filePath = att.getFilePath();
  if (!filePath) throw new Error(`No file path for attachment ${attachmentId}`);

  // Use Zotero's IOUtils for binary file reading (returns Uint8Array)
  const IOUtils = (globalThis as any).IOUtils;
  if (IOUtils && IOUtils.read) {
    const bytes: Uint8Array = await IOUtils.read(filePath);
    return bytes.buffer as ArrayBuffer;
  }

  // Fallback: read as binary string via Zotero.File
  const content = (Zotero as any).File.getBinaryContents(filePath) as string;
  const uint8 = new Uint8Array(content.length);
  for (let i = 0; i < content.length; i++) {
    uint8[i] = content.charCodeAt(i) & 0xff;
  }
  return uint8.buffer;
}

/**
 * Convert a PDF attachment to Markdown using the built-in converter.
 */
export async function convertPdfToMarkdown(
  attachmentId: number,
  options?: { maxPages?: number; signal?: AbortSignal },
): Promise<PdfMarkdownResult> {
  try {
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
      error: e.message || "Unknown conversion error",
    };
  }
}
