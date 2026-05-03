/** reader skill handlers. */

import itemsHandlers from "./items";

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
      nearbyAnnotations: [] as any[],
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
      } catch {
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

    const { extractPageRange } = await import("../atomic/pdf-text-extractor");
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

};

export default handlers;
