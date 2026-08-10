/**
 * PdfTextProvider — Unified PDF text extraction with three-layer fallback.
 *
 * Layer 1: Zotero.PDFWorker.getFullText() — on-demand extraction via pdf.js worker
 *           Returns \f (form feed) delimited text with real page boundaries.
 * Layer 2: item.attachmentText — async getter, reads cache or triggers extraction
 * Layer 3: SQL fulltextItems — existing Zotero fulltext cache
 *
 * Page boundaries:
 * - pdfworker source: real \f-delimited pages from Zotero's pdf-worker
 * - fallback sources: proportional splitting with estimated page counts
 *
 * Replaces scattered, broken API calls across the codebase.
 * Multiple files were calling non-existent methods like
 * Zotero.Fulltext.getFullText() and Zotero.Fulltext.getItemContent().
 */

export interface PageText {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface PdfTextResult {
  text: string;
  source: "pdfworker" | "attachmentText" | "fulltext-cache";
  totalPages?: number;
  extractedPages?: number;
  /** Per-page text when page boundaries are available. Populated for pdfworker source. */
  pages?: PageText[];
}

/** Split text on \f (form feed) delimiters into page structs. */
function splitOnFormFeeds(text: string, totalPages?: number): PageText[] {
  const parts = text.split("\f");
  return parts
    .map((part, idx) => ({
      pageNumber: idx + 1,
      text: part.replace(/^\n+/, "").replace(/\n+$/, ""),
      charCount: part.length,
      _idx: idx,
    }))
    .filter((p) => p.text.trim().length > 0 || (totalPages !== undefined && p._idx < totalPages))
    .map(({ _idx, ...rest }) => rest);
}

/** Split text proportionally into estimated pages. */
function splitProportional(text: string, totalPages: number): PageText[] {
  const pages: PageText[] = [];
  const charsPerPage = text.length / totalPages;
  for (let i = 0; i < totalPages; i++) {
    const start = Math.floor(i * charsPerPage);
    const end = Math.min(Math.floor((i + 1) * charsPerPage), text.length);
    const pageText = text.slice(start, end).trim();
    pages.push({ pageNumber: i + 1, text: pageText, charCount: pageText.length });
  }
  return pages;
}

/**
 * Get full text of a PDF attachment with three-layer fallback.
 * @param attachmentId Zotero attachment item ID (not parent item ID)
 * @param maxPages Optional page limit (null = all pages)
 */
export async function getPdfFullText(
  attachmentId: number,
  maxPages?: number | null,
): Promise<PdfTextResult | null> {
  // Layer 1: Zotero.PDFWorker.getFullText()
  try {
    const PDFWorker = (Zotero as any).PDFWorker;
    if (PDFWorker && typeof PDFWorker.getFullText === "function") {
      const result = await PDFWorker.getFullText(
        attachmentId,
        maxPages ?? null,
      );
      if (result && result.text && result.text.trim().length > 0) {
        // pdf-worker inserts \f between pages — parse into real page boundaries
        const pages = splitOnFormFeeds(result.text, result.totalPages);
        return {
          text: result.text,
          source: "pdfworker",
          totalPages: result.totalPages,
          extractedPages: result.extractedPages,
          pages,
        };
      }
    }
  } catch {
    // PDFWorker may fail, fall through
  }

  // Layer 2: item.attachmentText (async getter, uses PDFWorker internally)
  try {
    const att = Zotero.Items.get(attachmentId);
    if (att) {
      const text = await (att as any).attachmentText;
      if (text && text.trim().length > 0) {
        // attachmentText may or may not contain \f — try parsing first
        const hasFormFeeds = text.includes("\f");
        const totalPages = hasFormFeeds
          ? text.split("\f").length
          : Math.ceil(text.length / 4000);
        const pages = hasFormFeeds
          ? splitOnFormFeeds(text, totalPages)
          : splitProportional(text, totalPages);
        return {
          text,
          source: "attachmentText",
          totalPages,
          extractedPages: Math.min(totalPages, maxPages ?? totalPages),
          pages,
        };
      }
    }
  } catch {
    // Fall through
  }

  // Layer 3: SQL fulltextItems cache
  try {
    const rows = (await Zotero.DB.queryAsync(
      "SELECT content FROM fulltextItems WHERE itemID = ?",
      [attachmentId],
    )) as Array<{ content: string }>;

    if (rows && rows.length > 0 && rows[0].content) {
      const fullContent = rows[0].content;
      // fulltextItems cache may contain \f if indexed by pdf-worker
      const hasFormFeeds = fullContent.includes("\f");
      const estimatedTotal = hasFormFeeds
        ? fullContent.split("\f").length
        : Math.ceil(fullContent.length / 4000);
      let text: string;
      if (maxPages && hasFormFeeds) {
        const pages = fullContent.split("\f");
        text = pages.slice(0, maxPages).join("\f");
      } else if (maxPages && !hasFormFeeds) {
        text = fullContent.slice(0, maxPages * 4000);
      } else {
        text = fullContent;
      }
      const pages = hasFormFeeds
        ? splitOnFormFeeds(text, estimatedTotal)
        : splitProportional(text, estimatedTotal);
      return {
        text,
        source: "fulltext-cache",
        totalPages: estimatedTotal,
        pages,
      };
    }
  } catch {
    // Fall through
  }

  return null;
}

/**
 * Get text for a specific page of a PDF attachment.
 * Uses parsed page boundaries when available (pdfworker source),
 * falls back to proportional splitting otherwise.
 */
export async function getPdfPageText(
  attachmentId: number,
  pageNumber: number, // 1-indexed
  maxChars: number = 4000,
): Promise<string | null> {
  const result = await getPdfFullText(attachmentId, null);
  if (!result) return null;

  // Use parsed pages when available
  if (result.pages && result.pages.length > 0) {
    const page = result.pages.find((p) => p.pageNumber === pageNumber);
    return page ? page.text.slice(0, maxChars) || null : null;
  }

  // Fallback: proportional split
  const totalChars = result.text.length;
  const totalPages = result.totalPages || Math.ceil(totalChars / 4000);

  if (pageNumber < 1 || pageNumber > totalPages) return null;

  const charsPerPage = totalChars / totalPages;
  const start = Math.floor((pageNumber - 1) * charsPerPage);
  const end = Math.min(Math.floor(pageNumber * charsPerPage), totalChars);

  return result.text.slice(start, end).trim().slice(0, maxChars) || null;
}

/**
 * Get the first PDF attachment ID for a parent item.
 */
export function getFirstPdfAttachment(parentItemId: number): number | null {
  const item = Zotero.Items.get(parentItemId);
  if (!item) return null;

  const attachments = item.getAttachments();
  for (const attId of attachments) {
    const att = Zotero.Items.get(attId);
    if (att && att.isPDFAttachment()) {
      return attId;
    }
  }
  return null;
}
