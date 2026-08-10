/**
 * PDF Page Extractor
 *
 * Extracts text from the currently viewed page in the Zotero PDF Reader.
 * Uses PdfTextProvider's parsed page boundaries for accurate per-page extraction.
 * When OpenDataLoader is enabled, tries ODL first for cleaner structured text.
 */

import { getPdfFullText, getFirstPdfAttachment } from "./PdfTextProvider";
import { getPref } from "../../utils/prefs";
import { analyzePdf } from "./PdfAnalyzerPipeline";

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
export async function getCurrentPageText(signal?: AbortSignal): Promise<PageContext | null> {
  try {
    const win = Zotero.getMainWindow();
    if (!win) return null;

    const tabID = (win as any).Zotero_Tabs?.selectedID;
    if (!tabID) return null;

    const readerInstance = (Zotero as any).Reader.getByTabID(tabID);
    if (!readerInstance) return null;

    const itemID = readerInstance.itemID;
    if (!itemID) return null;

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

    const attachmentId = getFirstPdfAttachment(itemID);
    if (!attachmentId) return null;

    // Try OpenDataLoader first when enabled (cleaner structured text)
    let pageText = "";
    const useOdl = getPref("pdfParser.opendataloader.enabled") as boolean;
    if (useOdl) {
      try {
        const analysis = await analyzePdf(itemID, {
          source: "opendataloader",
          maxPages: currentPage,
          signal,
        });
        if (analysis.pages.length > 0 && currentPage <= analysis.pages.length) {
          const page = analysis.pages[currentPage - 1];
          pageText = page.textBlocks.map(tb => tb.text).join('\n');
        }
      } catch {
        // Fall through to PdfTextProvider
      }
    }

    if (!pageText) {
      const result = await getPdfFullText(attachmentId, null);
      if (!result) return null;

      // Use parsed pages when available (real \f boundaries from pdfworker)
      if (result.pages && result.pages.length > 0) {
        const totalPages = result.pages.length;
        if (currentPage < 1 || currentPage > totalPages) currentPage = 1;
        pageText = result.pages[currentPage - 1]?.text || "";
      } else {
        // Fallback: proportional split
        const totalPages = result.totalPages || Math.ceil(result.text.length / 3000);
        if (currentPage < 1 || currentPage > totalPages) currentPage = 1;
        const charsPerPage = result.text.length / totalPages;
        const start = Math.floor((currentPage - 1) * charsPerPage);
        const end = Math.min(Math.floor(currentPage * charsPerPage), result.text.length);
        pageText = result.text.slice(start, end).trim();
      }
    }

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

export { getFirstPdfAttachment };
