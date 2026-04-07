/**
 * PDF Text Extraction Atomic Capability
 *
 * Enhanced text extraction from PDFs with page-level granularity.
 * Builds on Zotero's full-text cache but provides structured page access.
 *
 * Architecture: Atomic Capability → Used by skill handlers
 */

export interface PageText {
  pageNumber: number;
  text: string;
  charCount: number;
}

export interface ExtractTextResult {
  success: boolean;
  itemId: number;
  totalPages: number;
  pages: PageText[];
  totalChars: number;
  source: "fulltext-cache" | "fulltext-index" | "grobid";
  error?: string;
}

/**
 * Extract full text from a PDF attachment, split by pages.
 *
 * Uses Zotero's full-text cache (GROBID) when available.
 * Provides approximate page boundaries (~5000 chars per page as heuristic).
 *
 * @param itemId - Zotero item ID
 * @param maxPages - Maximum pages to extract (default: all)
 * @returns Structured page-by-page text extraction
 */
export async function extractPdfTextByPage(
  itemId: number,
  maxPages?: number
): Promise<ExtractTextResult> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) {
    return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "Item not found" };
  }

  const attachmentIds = item.getAttachments().filter((id: number) => {
    const att = Zotero.Items.get(id);
    return att && att.isPDFAttachment();
  });

  if (attachmentIds.length === 0) {
    return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "No PDF attachment" };
  }

  const att = Zotero.Items.get(attachmentIds[0]);
  if (!att || !att.getFilePath()) {
    return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "PDF not accessible" };
  }

  try {
    // Try to get cached full-text content from GROBID
    const sql = "SELECT content FROM fulltextItems WHERE itemID = ?";
    const rows = (await (Zotero.DB as any).queryAsync(sql, [att.id])) as Array<{ content: string }>;

    if (rows && rows.length > 0 && rows[0].content) {
      const fullText = rows[0].content;
      const limit = maxPages || Number.MAX_SAFE_INTEGER;

      // Rough page split: GROBID doesn't store page numbers in fulltext
      // Use ~5000 chars per page heuristic (typical academic paper)
      const CHARS_PER_PAGE = 5000;
      const pages: PageText[] = [];

      for (let i = 0; i < fullText.length && pages.length < limit; i += CHARS_PER_PAGE) {
        const pageText = fullText.slice(i, i + CHARS_PER_PAGE);
        pages.push({
          pageNumber: pages.length + 1,
          text: pageText,
          charCount: pageText.length,
        });
      }

      return {
        success: true,
        itemId,
        totalPages: pages.length,
        pages,
        totalChars: fullText.length,
        source: "fulltext-cache",
      };
    }

    // Fallback: try Fulltext API
    const Fulltext = (Zotero as any).Fulltext;
    if (Fulltext && Fulltext.getContent) {
      // This would require async Fulltext API call - simplified for now
      return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-index", error: "Fulltext index not built" };
    }

    return { success: false, itemId, totalPages: 0, pages: [], totalChars: 0, source: "fulltext-cache", error: "Full-text content not available. Re-index the PDF in Zotero." };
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
 * Get approximate page count for a PDF.
 * Quick estimate without full extraction.
 */
export async function getPdfPageCount(itemId: number): Promise<number> {
  const item = await Zotero.Items.getAsync(itemId);
  if (!item) return 0;

  const attachmentIds = item.getAttachments().filter((id: number) => {
    const att = Zotero.Items.get(id);
    return att && att.isPDFAttachment();
  });

  if (attachmentIds.length === 0) return 0;

  const att = Zotero.Items.get(attachmentIds[0]);
  if (!att || !att.getFilePath()) return 0;

  try {
    // Use Zotero's full-text content length to estimate pages
    const sql = "SELECT content FROM fulltextItems WHERE itemID = ?";
    const rows = (await (Zotero.DB as any).queryAsync(sql, [att.id])) as Array<{ content: string }>;

    if (rows && rows[0]?.content) {
      return Math.ceil(rows[0].content.length / 5000);
    }
  } catch {
    // Ignore
  }

  return 0;
}
