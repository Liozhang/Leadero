/**
 * PDF Page Extractor
 *
 * Extracts text from the currently viewed page in the Zotero PDF Reader.
 */

const MAX_PAGE_CHARS = 4000;

export interface PageContext {
  itemId: number;
  pageNumber: number;
  text: string;
  title: string;
}

/**
 * Get the current page text from the active Zotero PDF Reader tab.
 */
export async function getCurrentPageText(): Promise<PageContext | null> {
  try {
    const win = Zotero.getMainWindow();
    if (!win) return null;

    // Find the active reader instance
    const reader = (win as any).ZoteroReader;
    if (!reader) return null;

    // Get current tab's reader state
    const tabID = (win as any).Zotero_Tabs?.selectedID;
    if (!tabID) return null;

    const readerInstance = (Zotero as any).Reader.getByTabID(tabID);
    if (!readerInstance) return null;

    // Get the item ID from the reader
    const itemID = readerInstance.itemID;
    if (!itemID) return null;

    // Get current page number (1-indexed)
    let currentPage = 1;
    try {
      const internalReader = readerInstance._internalReader;
      if (internalReader?._lastView) {
        currentPage = internalReader._lastView.currentPageNumber || 1;
      } else if (readerInstance.currentPageNumber) {
        currentPage = readerInstance.currentPageNumber;
      }
    } catch {
      // Use default page 1
    }

    // Get full text and page offsets
    const Fulltext = (Zotero as any).Fulltext;
    if (!Fulltext) return null;

    const attachmentId = getFirstPdfAttachment(itemID);
    if (!attachmentId) return null;

    const fullText = await Fulltext.getFullText(attachmentId) as string | undefined;
    if (!fullText) {
      // Fallback: query fulltextItems table
      const rows = await (Zotero.DB as any).queryAsync(
        "SELECT content FROM fulltextItems WHERE itemID = ?",
        [attachmentId],
      ) as Array<{ content: string }>;
      if (!rows?.[0]?.content) return null;

      // Estimate page: ~5000 chars per page
      const text = rows[0].content;
      const start = (currentPage - 1) * 5000;
      const end = Math.min(start + 5000, text.length);
      const pageText = text.slice(start, end).trim();

      const item = await Zotero.Items.getAsync(itemID);
      return {
        itemId: itemID,
        pageNumber: currentPage,
        text: pageText.slice(0, MAX_PAGE_CHARS),
        title: item?.getDisplayName() || `Item ${itemID}`,
      };
    }

    // Try to get page offsets for precise slicing
    const pages = await Fulltext.getPages(attachmentId) as
      | Array<{ index: number; chars: number }>
      | undefined;

    if (pages && pages.length > 0) {
      const pageIndex = currentPage - 1;
      const startOffset = pages[pageIndex]?.chars || 0;
      const endOffset = pages[pageIndex + 1]?.chars || fullText.length;
      const pageText = fullText.slice(startOffset, endOffset).trim();

      const item = await Zotero.Items.getAsync(itemID);
      return {
        itemId: itemID,
        pageNumber: currentPage,
        text: pageText.slice(0, MAX_PAGE_CHARS),
        title: item?.getDisplayName() || `Item ${itemID}`,
      };
    }

    // Fallback: heuristic page split
    const start = (currentPage - 1) * 5000;
    const end = Math.min(start + 5000, fullText.length);
    const pageText = fullText.slice(start, end).trim();

    const item = await Zotero.Items.getAsync(itemID);
    return {
      itemId: itemID,
      pageNumber: currentPage,
      text: pageText.slice(0, MAX_PAGE_CHARS),
      title: item?.getDisplayName() || `Item ${itemID}`,
    };
  } catch {
    return null;
  }
}

/**
 * Check if a PDF Reader tab is currently active.
 */
export function isPdfReaderActive(): boolean {
  try {
    const win = Zotero.getMainWindow();
    if (!win) return false;

    const tabID = (win as any).Zotero_Tabs?.selectedID;
    if (!tabID) return false;

    const readerInstance = (Zotero as any).Reader.getByTabID(tabID);
    return !!readerInstance;
  } catch {
    return false;
  }
}

function getFirstPdfAttachment(itemId: number): number | null {
  const item = Zotero.Items.get(itemId);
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
