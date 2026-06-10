/**
 * PdfJsEngine — pdf.js document loader with LRU cache.
 *
 * Loads PDF documents via pdf.js in fake-worker mode (no Web Worker)
 * for compatibility with Zotero's SpiderMonkey runtime.
 *
 * Reuses the worker-disable pattern from PdfMarkdownConverter.ts.
 */

import type { PDFDocumentProxy } from "pdfjs-dist";

// ─── LRU Cache ───────────────────────────────────────────────────────

interface CachedDoc {
  doc: PDFDocumentProxy;
  lastAccess: number;
}

const MAX_CACHED_DOCS = 3;

const docCache = new Map<number, CachedDoc>();

function evictOldest(): void {
  if (docCache.size <= MAX_CACHED_DOCS) return;

  let oldestKey = -1;
  let oldestTime = Infinity;
  for (const [key, val] of docCache) {
    if (val.lastAccess < oldestTime) {
      oldestTime = val.lastAccess;
      oldestKey = key;
    }
  }
  if (oldestKey >= 0) {
    const entry = docCache.get(oldestKey);
    if (entry) {
      entry.doc.destroy().catch(() => {});
    }
    docCache.delete(oldestKey);
  }
}

// ─── Module-level pdf.js initialization ──────────────────────────────

let pdfjsInitialized = false;

async function ensurePdfJs(): Promise<typeof import("pdfjs-dist")> {
  const pdfjs = await import("pdfjs-dist");

  if (!pdfjsInitialized) {
    // Disable Web Worker — use fake-worker (main thread) mode
    // Required for SpiderMonkey compatibility
    if (pdfjs.GlobalWorkerOptions) {
      pdfjs.GlobalWorkerOptions.workerSrc = "";
    }
    pdfjsInitialized = true;
  }

  return pdfjs;
}

// ─── Binary file reading ─────────────────────────────────────────────

export async function readAttachmentAsArrayBuffer(attachmentId: number): Promise<ArrayBuffer> {
  const att = Zotero.Items.get(attachmentId);
  if (!att) throw new Error(`Attachment ${attachmentId} not found`);

  const filePath = att.getFilePath();
  if (!filePath) throw new Error(`No file path for attachment ${attachmentId}`);

  const IOUtils = (globalThis as any).IOUtils;
  if (IOUtils && IOUtils.read) {
    const bytes: Uint8Array = await IOUtils.read(filePath);
    return bytes.buffer as ArrayBuffer;
  }

  throw new Error(
    `IOUtils.read is not available — binary fallback via charCodeAt corrupts PDF data. ` +
    `This should not happen on Zotero 7+. attachment=${attachmentId}`,
  );
}

// ─── Public API ──────────────────────────────────────────────────────

/**
 * Load a PDF document, using cache when available.
 *
 * @param attachmentId - Zotero attachment item ID
 * @returns PDFDocumentProxy for page access
 */
export async function loadDocument(
  attachmentId: number,
): Promise<PDFDocumentProxy> {
  // Check cache
  const cached = docCache.get(attachmentId);
  if (cached) {
    cached.lastAccess = Date.now();
    return cached.doc;
  }

  // Load from disk
  const pdfjs = await ensurePdfJs();
  const arrayBuffer = await readAttachmentAsArrayBuffer(attachmentId);

  const loadingTask = pdfjs.getDocument({
    data: arrayBuffer,
    useWorkerFetch: false,
    isEvalSupported: false,
    useSystemFonts: true,
  });

  const doc = await loadingTask.promise;

  // Cache
  docCache.set(attachmentId, { doc, lastAccess: Date.now() });
  if (docCache.size > MAX_CACHED_DOCS) {
    evictOldest();
  }

  return doc;
}

/**
 * Get a single page proxy from a loaded document.
 *
 * @param doc - Loaded PDFDocumentProxy
 * @param pageNum - 1-indexed page number
 */
export async function getPage(
  doc: PDFDocumentProxy,
  pageNum: number,
): Promise<any> {
  return doc.getPage(pageNum);
}

/**
 * Get total page count of a loaded document.
 */
export function getPageCount(doc: PDFDocumentProxy): number {
  return doc.numPages;
}

/**
 * Unload a specific document from cache.
 */
export async function unloadDocument(attachmentId: number): Promise<void> {
  const entry = docCache.get(attachmentId);
  if (entry) {
    await entry.doc.destroy().catch(() => {});
    docCache.delete(attachmentId);
  }
}

/**
 * Clear all cached documents.
 */
export async function clearCache(): Promise<void> {
  for (const [, entry] of docCache) {
    await entry.doc.destroy().catch(() => {});
  }
  docCache.clear();
}

/**
 * Get the first PDF attachment ID for a parent item.
 * Re-exported from PdfTextProvider for backward compatibility.
 */
export { getFirstPdfAttachment as getFirstPdfAttachmentId } from "./PdfTextProvider";
