/** pdf skill handlers. */

import pdfFinder from "../../../metadata/PDFFinder";

const handlers = {
  async findAndAttachPDF(args: {
    itemId?: number;
    collectionId?: number;
    itemIds?: number[];
    force?: boolean;
    includeSciHub?: boolean;
    batchMode?: "sequential" | "smart" | "parallel";
    concurrency?: number;
  }): Promise<any> {
    // Single-item shortcut (backward compatible)
    if (args.itemId != null && !args.collectionId && !args.itemIds) {
      return await this.downloadForItem(args.itemId, args);
    }

    // Batch mode: resolve target items
    let itemIds: number[] = [];
    if (args.itemIds?.length) {
      itemIds = args.itemIds;
    } else if (args.collectionId) {
      const collection = Zotero.Collections.get(args.collectionId);
      if (collection) {
        itemIds = collection.getChildItems().map((i: any) => i.id);
      }
    }

    if (itemIds.length === 0) {
      return { total: 0, success: 0, failed: 0, details: [] };
    }

    const mode = args.batchMode || "smart";
    const concurrency = args.concurrency || 2;

    if (mode === "sequential") {
      const details = [];
      for (const id of itemIds) {
        const result = await this.downloadForItem(id, args);
        details.push({ itemId: id, success: result.success, reason: result.reason });
      }
      const success = details.filter(d => d.success).length;
      return { total: itemIds.length, success, failed: itemIds.length - success, details };
    }

    // smart or parallel: use semaphore
    const { Semaphore } = await import("../../../../utils/Semaphore");
    const sem = new Semaphore(mode === "parallel" ? itemIds.length : concurrency);

    const promises = itemIds.map(async (id) => {
      await sem.acquire();
      try {
        const result = await this.downloadForItem(id, args);
        return { itemId: id, success: result.success, reason: result.reason };
      } finally {
        sem.release();
      }
    });

    const details = await Promise.all(promises);
    const success = details.filter(d => d.success).length;
    return { total: itemIds.length, success, failed: itemIds.length - success, details };
  },

  async downloadForItem(
    itemId: number,
    opts: { force?: boolean; includeSciHub?: boolean },
  ): Promise<any> {
    try {
      const item = await Zotero.Items.getAsync(itemId);
      if (!item) return { success: false, reason: `Item ${itemId} not found`, itemId };

      if (!opts.force && pdfFinder.itemHasPDF(itemId)) {
        return { success: false, reason: "Item already has a PDF attachment", itemId };
      }

      const doi = (item.getField("DOI") || "").replace(/^https?:\/\/doi\.org\//, "");
      const url = item.getField("url") || "";
      const arxivId = pdfFinder.extractArxivIdFromDoi(doi) || pdfFinder.extractArxivIdFromUrl(url);

      if (!doi && !arxivId) {
        return { success: false, reason: "No DOI or arXiv ID", itemId };
      }

      const result = await pdfFinder.findPDF({
        doi: doi || undefined,
        arxivId: arxivId || undefined,
        includeSciHub: opts.includeSciHub ?? true,
      });

      if (!result) {
        return { success: false, reason: "No free PDF found", itemId, doi };
      }

      // Validate URL protocol
      if (!result.url.startsWith("http://") && !result.url.startsWith("https://")) {
        return { success: false, reason: "Invalid PDF URL protocol", itemId };
      }

      const attachment = await (Zotero as any).Attachments.importFromURL({
        url: result.url,
        parentItemID: itemId,
        contentType: "application/pdf",
      });

      return {
        success: true,
        itemId,
        attachmentId: attachment?.id,
        source: result.source,
        pdfUrl: result.url,
      };
    } catch (e: any) {
      return { success: false, reason: e.message || "Download failed", itemId };
    }
  },

  async downloadPdfFromUrl(args: {
    itemId: number;
    url: string;
    title?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const attachment = await (Zotero as any).Attachments.importFromURL({
      url: args.url,
      parentItemID: args.itemId,
      contentType: "application/pdf",
      title: args.title,
    });

    return {
      success: true,
      itemId: args.itemId,
      attachmentId: attachment?.id,
      url: args.url,
    };
  },

  async attachWebSnapshot(args: {
    itemId: number;
    url: string;
    title?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const attachment = await (Zotero as any).Attachments.importFromURL({
      url: args.url,
      parentItemID: args.itemId,
      contentType: "text/html",
      title: args.title,
    });

    return {
      success: true,
      itemId: args.itemId,
      attachmentId: attachment?.id,
      url: args.url,
    };
  },
};

export default handlers;
