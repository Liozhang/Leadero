/** reader tool handlers. */

import itemsHandlers from "../items";
import { toErrorMessage } from "../../../../../utils/error";

const handlers = {
  async explainText(args: { text: string; itemId: number; pageLabel?: string }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const context: any = {
      paperTitle: item.getField("title"),
      abstractNote: item.getField("abstractNote"),
      firstCreator: item.getField("firstCreator"),
      date: item.getField("date"),
      selectedText: args.text,
      pageLabel: args.pageLabel || "unknown",
      nearbyAnnotations: [] as unknown[],
    };

    // Get annotations from the same page if pageLabel provided
    if (args.pageLabel) {
      try {
        const annResult = await itemsHandlers.getAnnotations({ itemId: args.itemId });
        const samePage = annResult.annotations.filter(
          (a: any) => a.pageLabel === args.pageLabel && a.text !== args.text,
        );
        context.nearbyAnnotations = samePage.slice(0, 5).map((a: any) => ({
          text: a.text,
          comment: a.comment,
          type: a.type,
        }));
      } catch (e) {
        Zotero.debug("[Leadero] src\core\tool\builtin\handlers\reader\reader: " + e);
        // Non-critical: annotations are supplementary context
      }
    }

    return context;
  },

  /**
   * Summarize a section of a paper by extracting text from a page range.
   * Uses extractPageRange for centralized page boundary handling.
   */
  async summarizeSection(args: { itemId: number; startPage: number; endPage?: number }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const { extractPageRange } = await import("../../atomic/pdf-text-extractor");
    const result = await extractPageRange(args.itemId, args.startPage, args.endPage);

    if (!result.success) {
      return { error: result.error };
    }

    if (!result.text.trim()) {
      return { error: "No text found in the specified page range" };
    }

    return {
      paperTitle: item.getField("title"),
      pageRange: result.pageRange,
      sectionText: result.text,
      totalChars: result.text.length,
    };
  },

  // ==================== Cross-Paper Synthesis ====================

  /**
   * Answer a question using semantic search across papers in a collection.
   */

  // ==================== Reading Progress ====================

  async getReadingProgress(args: {
    itemId?: number;
    status?: string;
    includeTimeStats?: boolean;
  }): Promise<any> {
    const rpm = (await import("../../../../reading/ReadingProgress")).default;
    await rpm.initialize();

    if (args.itemId) {
      const entry = await rpm.getEntry(args.itemId);
      if (!entry) {
        const item = Zotero.Items.get(args.itemId);
        return { itemId: args.itemId, status: "unread", progress: 0, title: item?.getField("title") };
      }
      const item = Zotero.Items.get(args.itemId);
      const result: any = { ...entry, title: item?.getField("title") };
      if (args.includeTimeStats) {
        const timeStats = await rpm.getTimeStats(30);
        result.timeStats = timeStats;
      }
      return result;
    }

    // Library-wide stats
    const stats = await rpm.getStats();
    const filter = args.status ? { status: args.status as any } : undefined;
    const entries = await rpm.getReadingList(filter);
    const result: any = { ...stats, entries: entries.slice(0, 50) };

    if (args.includeTimeStats) {
      const timeStats = await rpm.getTimeStats(30);
      result.timeStats = timeStats;
      result.streak = await rpm.getReadingStreak();
    }

    return result;
  },

  async setReadingStatus(args: {
    itemId: number;
    status?: string;
    currentPage?: number;
    priority?: number;
  }): Promise<any> {
    const rpm = (await import("../../../../reading/ReadingProgress")).default;
    await rpm.initialize();

    if (args.status) {
      await rpm.updateStatus(args.itemId, args.status as any);
    }
    if (args.currentPage) {
      const existing = await rpm.getEntry(args.itemId);
      const totalPages = existing?.totalPages || args.currentPage;
      await rpm.updateProgress(args.itemId, args.currentPage, totalPages);
    }

    if (args.priority !== undefined) {
      await rpm.setPriority(args.itemId, args.priority);
    }

    return { itemId: args.itemId, updated: true };
  },

  /**
   * Open a PDF in the Zotero Reader and navigate to a specific location.
   * Priority: annotationKey > pageIndex > pageLabel > default
   */
  async navigateToPdf(args: {
    itemId: number;
    pageIndex?: number;
    pageLabel?: string;
    annotationKey?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { success: false, error: `Item ${args.itemId} not found` };

    const { getFirstPdfAttachment } = await import("../../../../pdf/PdfTextProvider");
    const pdfAttId = getFirstPdfAttachment(args.itemId);
    if (!pdfAttId) return { success: false, error: "No PDF attachment found" };

    try {
      const location: any = {};

      if (args.annotationKey) {
        location.annotationID = args.annotationKey;
      } else if (args.pageIndex !== undefined) {
        location.pageIndex = args.pageIndex;
      } else if (args.pageLabel) {
        // Numeric pageLabel: "5" → pageIndex 4
        const numeric = parseInt(args.pageLabel, 10);
        if (!isNaN(numeric) && String(numeric) === args.pageLabel.trim()) {
          location.pageIndex = numeric - 1;
        } else {
          // Non-numeric label (e.g. "iv"): let Zotero Reader resolve it
          location.pageLabel = args.pageLabel;
        }
      }

      // Zotero.Reader.open(itemID, location, options) — location is the 2nd
      // param itself ({annotationID, pageIndex, pageLabel}; reader.js:2872),
      // not wrapped in a {location} bag (the wrapper silently defeats
      // navigation).
      if (Object.keys(location).length > 0) {
        await (Zotero.Reader as any).open(pdfAttId, location);
      } else {
        await (Zotero.Reader as any).open(pdfAttId);
      }

      return {
        success: true,
        itemId: args.itemId,
        attachmentId: pdfAttId,
        navigatedTo: args.annotationKey
          ? `annotation ${args.annotationKey}`
          : args.pageIndex !== undefined
            ? `page index ${args.pageIndex}`
            : args.pageLabel
              ? `page label ${args.pageLabel}`
              : "default",
      };
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },
};

export default handlers;
