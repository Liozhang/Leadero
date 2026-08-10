/**
 * Reader Annotation handlers — create highlights/underlines/notes via Zotero Reader API.
 *
 * Uses the Reader's cached pdfPages data (chars with coordinates) instead of
 * loading pdfjs-dist independently. Only available in iframe (Reader sidebar) mode.
 */

import { resolveTextRectsFromReader } from "../../../../pdf/ReaderTextRectResolver";
import { getFirstPdfAttachment } from "../../../../pdf/PdfTextProvider";
import { toErrorMessage } from "../../../../../utils/error";

const handlers = {

  async markPdfText(args: {
    attachmentId?: number;
    itemId?: number;
    type: "highlight" | "underline" | "note";
    text?: string;
    pageIndex?: number;
    comment?: string;
    color?: string;
    tags?: string[];
  }): Promise<any> {
    // Resolve attachment ID
    let attId = args.attachmentId ?? args.itemId;
    if (!attId) {
      return { success: false, error: "Provide attachmentId or itemId" };
    }

    // If itemId is a parent (not a PDF attachment), find its first PDF attachment
    if (args.itemId && !args.attachmentId) {
      const resolved = getFirstPdfAttachment(args.itemId);
      if (!resolved) {
        return { success: false, error: `Item ${args.itemId} has no PDF attachment` };
      }
      attId = resolved;
    }

    const att = await Zotero.Items.getAsync(attId);
    if (!att) {
      return { success: false, error: `Attachment ${attId} not found` };
    }
    if (!att.isPDFAttachment()) {
      return { success: false, error: `Item ${attId} is not a PDF attachment` };
    }

    if (!Zotero.Annotations?.saveFromJSON) {
      return { success: false, error: "Zotero.Annotations.saveFromJSON not available" };
    }

    try {
      // Open Reader or find existing one
      let reader: any = await (Zotero.Reader as any).open(attId);
      if (!reader) {
        reader = (Zotero.Reader as any)._readers?.find((r: any) => r.itemID === attId);
      }
      if (!reader) {
        return { success: false, error: `Failed to open Reader for attachment ${attId}` };
      }

      await reader._initPromise;
      // Wait for primary view initialization
      if (reader._internalReader?._primaryView?.initializedPromise) {
        await reader._internalReader._primaryView.initializedPromise;
      }

      const pdfPages: Record<string, any> =
        reader._internalReader?._primaryView?._pdfPages || {};

      if (Object.keys(pdfPages).length === 0) {
        return { success: false, error: "Reader page data not available — PDF may still be loading" };
      }

      const key = (Zotero as any).DataObjectUtilities.generateKey();
      const pageIdx = args.pageIndex ?? 0;
      let resolvedPage = pageIdx;
      let resolvedRects: number[][];
      let sortIndex: string;

      if (args.type === "note") {
        // Note: place at page center
        const pageData = pdfPages[pageIdx];
        if (!pageData) {
          return { success: false, error: `Page ${pageIdx} not yet rendered — scroll to it first` };
        }
        const viewBox = pageData.viewBox || [0, 0, 612, 792];
        const cx = (viewBox[0] + viewBox[2]) / 2;
        const cy = (viewBox[1] + viewBox[3]) / 2;
        resolvedRects = [[cx - 5, cy - 5, cx + 5, cy + 5]];
        sortIndex = [
          String(resolvedPage).slice(0, 5).padStart(5, "0"),
          "000000",
          String(Math.floor((viewBox[3] - viewBox[1]) / 2)).slice(0, 5).padStart(5, "0"),
        ].join("|");
      } else {
        // highlight / underline: resolve text from Reader's cached chars
        if (!args.text) {
          return { success: false, error: `Text is required for ${args.type} annotations` };
        }

        // Ensure page data is available — navigate if needed
        if (!pdfPages[pageIdx]) {
          const totalPages = reader._internalReader?._primaryView?.pagesCount ?? 0;
          if (pageIdx >= totalPages) {
            return { success: false, error: `Page ${pageIdx} is out of range (total: ${totalPages})` };
          }
          // Navigate to page and wait for render
          reader._internalReader._lastView.currentPageNumber = pageIdx + 1;
          for (let i = 0; i < 30; i++) {
            await new Promise(r => setTimeout(r, 100));
            if (pdfPages[pageIdx]) break;
          }
          if (!pdfPages[pageIdx]) {
            return { success: false, error: `Page ${pageIdx} failed to render — try scrolling to it first` };
          }
        }

        const result = resolveTextRectsFromReader(pdfPages, args.text, pageIdx);
        if (!result) {
          return {
            success: false,
            error: `Text not found in PDF: "${args.text.substring(0, 80)}${args.text.length > 80 ? "..." : ""}"`,
          };
        }

        resolvedPage = result.pageIndex;
        resolvedRects = result.rects;
        sortIndex = result.sortIndex;
      }

      // Build annotation object
      const json: any = {
        key,
        type: args.type,
        pageLabel: String(resolvedPage + 1),
        position: { pageIndex: resolvedPage, rects: resolvedRects },
        sortIndex,
        color: args.color || "#ffd400",
      };

      if (args.text) json.text = args.text;
      if (args.comment) json.comment = args.comment;
      if (args.tags && args.tags.length > 0) {
        json.tags = args.tags.map((tag) => ({ name: tag }));
      }

      // Persist via Zotero API (main process)
      await Zotero.Annotations.saveFromJSON(att, json);

      // Find the created annotation item
      const annItems = att.getAnnotations();
      let created: any = null;
      for (const ann of annItems) {
        if (ann.key === key) {
          created = ann;
          break;
        }
      }

      return {
        success: true,
        key,
        annotationId: created ? created.id : null,
        attachmentId: attId,
        pageIndex: resolvedPage,
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

};

export default handlers;
