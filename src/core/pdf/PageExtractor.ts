/**
 * PDF Page Extractor
 *
 * Extracts text from the currently viewed page in the Zotero PDF Reader.
 * The full document is parsed once via OpenDataLoader and cached per item
 * (PdfTextProvider cache); the current page is sliced from the cached pages,
 * so turning pages doesn't re-spawn the JVM.
 *
 * PdfParseError propagates to the caller (initialContextBuilder) so parse
 * failures can be surfaced — no silent fallback.
 */

import { getPdfFullText } from "./PdfTextProvider";

const MAX_PAGE_CHARS = 4000;

export interface PageContext {
  itemId: number;
  pageNumber: number;
  text: string;
  title: string;
}

/**
 * Get the current page text from the active Zotero PDF Reader tab.
 *
 * Returns null when no PDF reader tab is active. Throws PdfParseError when
 * a reader IS active but OpenDataLoader parsing fails.
 */
export async function getCurrentPageText(signal?: AbortSignal): Promise<PageContext | null> {
  const win = Zotero.getMainWindow();
  if (!win) return null;

  const tabID = (win as any).Zotero_Tabs?.selectedID;
  if (!tabID) return null;

  const readerInstance = (Zotero as any).Reader.getByTabID(tabID);
  if (!readerInstance) return null;

  // reader.itemID is the ATTACHMENT item ID (see splitViewFactory usage)
  const attachmentItemId = readerInstance.itemID;
  if (!attachmentItemId) return null;

  const att = Zotero.Items.get(attachmentItemId);
  if (!att || !att.isPDFAttachment()) return null;

  let currentPage = 1;
  try {
    const internalReader = readerInstance._internalReader;
    if (internalReader?._lastView) {
      currentPage = internalReader._lastView.currentPageNumber || 1;
    } else if (readerInstance.currentPageNumber) {
      currentPage = readerInstance.currentPageNumber;
    }
  } catch (e) {
    Zotero.debug("[Leadero] PageExtractor: " + e);
    // Use default page 1
  }

  if (signal?.aborted) return null;

  // Full-document parse (cached per item) — page views reuse the cache
  const result = await getPdfFullText(attachmentItemId, null);

  let pageText = "";
  if (result.pages.length > 0) {
    if (currentPage < 1 || currentPage > result.pages.length) currentPage = 1;
    pageText = result.pages[currentPage - 1]?.text || "";
  } else {
    pageText = result.text;
  }

  const item = await Zotero.Items.getAsync(attachmentItemId);
  return {
    itemId: attachmentItemId,
    pageNumber: currentPage,
    text: pageText.slice(0, MAX_PAGE_CHARS),
    title: item?.parentItem?.getDisplayName() || item?.getDisplayName() || `Item ${attachmentItemId}`,
  };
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
  } catch (e) {
    Zotero.debug("[Leadero] PageExtractor: " + e);
    return false;
  }
}
