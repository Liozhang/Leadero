/** reader skill handlers. */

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
        const annResult = await this.getAnnotations({ itemId: args.itemId });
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
   */
  async summarizeSection(args: { itemId: number; startPage: number; endPage?: number }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    // Get full-text content
    const pdfResult = await this.getPdfText({ itemId: args.itemId, maxPages: args.endPage || args.startPage + 5 });
    if (pdfResult.error) {
      return { error: pdfResult.error };
    }

    const text = pdfResult.text as string;
    // Rough page-based extraction (~5000 chars per page)
    const startChar = (args.startPage - 1) * 5000;
    const endChar = (args.endPage || args.startPage + 1) * 5000;
    const sectionText = text.slice(startChar, endChar);

    if (!sectionText.trim()) {
      return { error: "No text found in the specified page range" };
    }

    return {
      paperTitle: item.getField("title"),
      pageRange: `${args.startPage}${args.endPage ? `-${args.endPage}` : ""}`,
      sectionText,
      totalChars: sectionText.length,
    };
  },

  // ==================== Cross-Paper Synthesis ====================

  /**
   * Answer a question using semantic search across papers in a collection.
   */

};

export default handlers;
