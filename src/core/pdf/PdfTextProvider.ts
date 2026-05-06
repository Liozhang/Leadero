/**
 * PdfTextProvider — Unified PDF text extraction with three-layer fallback.
 *
 * Layer 1: Zotero.PDFWorker.getFullText() — on-demand extraction via pdf.js worker
 * Layer 2: item.attachmentText — async getter, reads cache or triggers extraction
 * Layer 3: SQL fulltextItems — existing Zotero fulltext cache
 *
 * Replaces scattered, broken API calls across the codebase.
 * Multiple files were calling non-existent methods like
 * Zotero.Fulltext.getFullText() and Zotero.Fulltext.getItemContent().
 */

export interface PdfTextResult {
  text: string;
  source: "pdfworker" | "attachmentText" | "fulltext-cache";
  totalPages?: number;
  extractedPages?: number;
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
        return {
          text: result.text,
          source: "pdfworker",
          totalPages: result.totalPages,
          extractedPages: result.extractedPages,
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
        // attachmentText doesn't return page counts, estimate from text
        const estimatedPages = Math.ceil(text.length / 3000);
        return {
          text,
          source: "attachmentText",
          totalPages: estimatedPages,
          extractedPages: Math.min(estimatedPages, maxPages ?? estimatedPages),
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
      const text = maxPages
        ? fullContent.slice(0, maxPages * 5000)
        : fullContent;
      return { text, source: "fulltext-cache" };
    }
  } catch {
    // Fall through
  }

  return null;
}

/**
 * Get text for a specific page of a PDF attachment.
 * Uses full text with proportional page splitting.
 */
export async function getPdfPageText(
  attachmentId: number,
  pageNumber: number, // 1-indexed
  maxChars: number = 4000,
): Promise<string | null> {
  const result = await getPdfFullText(attachmentId, null);
  if (!result) return null;

  const totalChars = result.text.length;
  const totalPages = result.totalPages || Math.ceil(totalChars / 3000);

  if (pageNumber < 1 || pageNumber > totalPages) return null;

  // Proportional split based on page count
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
