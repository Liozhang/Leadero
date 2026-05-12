/** items skill handlers. */

import pdfFinder from "../../../metadata/PDFFinder";
import modelRouter from "../../../ai/ModelRouter";
import { getPdfFullText } from "../../../pdf/PdfTextProvider";

const handlers = {

  async searchLibrary(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = args.maxResults || 10;
    const s = new Zotero.Search();
    s.addCondition("quicksearch-titleCreatorYear", "contains", args.query);
    s.addCondition("itemType", "isNot", "attachment");
    const ids = await s.search();

    const items = ids
      .slice(0, maxResults)
      .map((id) => {
        const item = Zotero.Items.get(id);
        if (!item || item.isNote() || item.isAttachment()) return null;
        return {
          id: item.id,
          title: item.getField("title"),
          firstCreator: item.getField("firstCreator"),
          date: item.getField("date"),
          itemType: item.itemType,
        };
      })
      .filter(Boolean);

    return {
      total: ids.length,
      returned: items.length,
      items,
    };
  },

  async deleteItem(args: { itemIds: number[] }): Promise<any> {
    const results: any[] = [];
    await Zotero.DB.executeTransaction(async () => {
      for (const itemId of args.itemIds) {
        try {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            results.push({ itemId, success: false, error: "Item not found" });
            continue;
          }
          const title = item.getField("title") || `Item ${itemId}`;
          item.deleted = true;
          await item.save();
          results.push({ itemId, title, success: true, deleted: true });
        } catch (e: any) {
          results.push({ itemId, success: false, error: e.message });
        }
      }
    });
    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async listMissingPdfs(args: {
    collectionId?: number;
    fromYear?: number;
    toYear?: number;
    itemType?: string;
    maxResults?: number;
  }): Promise<any> {
    const maxResults = args.maxResults || 50;
    let itemIds: number[] = [];

    if (args.collectionId) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = collection.getChildItems()
        .map((item: any) => item.id || item)
        .filter((id: number) => {
          const item = Zotero.Items.get(id);
          return item && !item.isNote() && !item.isAttachment();
        });
    } else {
      const s = new Zotero.Search();
      s.addCondition("itemType", "isNot", "attachment");
      s.addCondition("itemType", "isNot", "note");
      if (args.itemType) {
        s.addCondition("itemType", "is", args.itemType);
      }
      itemIds = await s.search();
    }

    const results: any[] = [];
    for (const id of itemIds) {
      if (results.length >= maxResults) break;
      if (pdfFinder.itemHasPDF(id)) continue;
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) continue;
      const dateStr = item.getField("date") || "";
      const yearMatch = dateStr.match(/\b(19|20)\d{2}\b/);
      const year = yearMatch ? parseInt(yearMatch[0]) : null;
      if (args.fromYear && (year === null || year < args.fromYear)) continue;
      if (args.toYear && (year === null || year > args.toYear)) continue;
      results.push({
        id: item.id,
        title: item.getField("title"),
        firstCreator: item.getField("firstCreator"),
        date: dateStr,
        year,
        itemType: item.itemType,
        doi: (item.getField("DOI") || "").replace(/^https?:\/\/doi\.org\//, ""),
      });
    }

    return {
      total: results.length,
      scanned: itemIds.length,
      items: results,
    };
  },

  async getItem(args: { itemId: number }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      throw new Error(`Item ${args.itemId} not found`);
    }
    return {
      id: item.id,
      title: item.getField("title"),
      abstractNote: item.getField("abstractNote"),
      firstCreator: item.getField("firstCreator"),
      date: item.getField("date"),
      DOI: item.getField("DOI"),
      url: item.getField("url"),
      itemType: item.itemType,
      tags: item.getTags().map((t) => t.tag),
      collections: item.getCollections(),
    };
  },

  async getNotes(args: { itemId?: number }): Promise<any> {
    let notes: Zotero.Item[];
    if (args.itemId) {
      const item = await Zotero.Items.getAsync(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      notes = Zotero.Items.get(item.getNotes());
    } else {
      const s = new Zotero.Search();
      s.addCondition("itemType", "is", "note");
      const ids = await s.search();
      notes = Zotero.Items.get(ids.slice(0, 50));
    }
    return notes.filter(Boolean).map((note) => ({
      id: note.id,
      note: note.getNote(),
      dateAdded: note.dateAdded,
      dateModified: note.dateModified,
      tags: note.getTags().map((t) => t.tag),
      parentItem: note.parentItemID,
    }));
  },

  async getAnnotations(args: { itemId: number }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const attachmentIds = item.getAttachments().filter((id) => {
      const att = Zotero.Items.get(id);
      return att && att.isPDFAttachment();
    });

    const annotations: any[] = [];
    for (const attId of attachmentIds) {
      const att = Zotero.Items.get(attId);
      if (!att) continue;
      const s = new Zotero.Search();
      s.addCondition("itemType", "is", "annotation");
      s.addCondition("parentItemID", "is", String(attId));
      const ids = await s.search();
      for (const id of ids) {
        const annotation = Zotero.Items.get(id);
        if (!annotation) continue;
        annotations.push({
          id: annotation.id,
          type: annotation.annotationType,
          text: annotation.annotationText || "",
          comment: annotation.annotationComment || "",
          color: annotation.annotationColor,
          pageLabel: annotation.annotationPageLabel,
          tags: annotation.getTags().map((t) => t.tag),
        });
      }
    }
    return { total: annotations.length, annotations };
  },

  async getPdfText(
    args: { itemId: number; maxPages?: number; goal?: string },
  ): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const doi = (item.getField("DOI") || "").replace(/^https?:\/\/doi\.org\//, "");
    const sourceId = doi || `Zotero-${args.itemId}`;

    const attachmentIds = item.getAttachments().filter((id) => {
      const att = Zotero.Items.get(id);
      return att && att.isPDFAttachment();
    });

    if (attachmentIds.length === 0) {
      return { error: "No PDF attachment found for this item" };
    }

    const att = Zotero.Items.get(attachmentIds[0]);
    if (!att || !att.getFilePath()) {
      return { error: "PDF file not accessible" };
    }

    try {
      const maxPages = args.maxPages || 20;
      const result = await getPdfFullText(att.id, maxPages);

      if (!result || !result.text) {
        return { error: "Full-text content not available. Try re-indexing the PDF." };
      }

      const rawText = result.text;

      if (rawText.length <= 3000) {
        return {
          text: `Source: ${sourceId}\n\n${rawText}`,
          source: result.source,
          totalChars: rawText.length,
        };
      }

      const provider = modelRouter.resolve("extract.pdf-evidence");
      if (provider) {
        try {
          const { z } = await import("zod");
          const extracted = await provider.generateObject(
            {
              messages: [{
                role: "user" as const,
                content: `Extract key evidence and a concise summary from the following document for research goal: "${args.goal || "general research"}".\n\n## Document Content\n${rawText.slice(0, 25000)}\n\n## Instructions\nExtract the most relevant evidence (facts, findings, data points, claims) and provide a concise summary. Focus on information directly related to the research goal. Ignore boilerplate, acknowledgments, and irrelevant sections.`,
              }],
            },
            z.object({
              evidence: z.string().describe("Key evidence extracted from the document"),
              summary: z.string().describe("Concise summary of the document's relevant content"),
            }),
          );

          return {
            text: `Source: ${sourceId}\n\nEvidence in document:\n${extracted.object.evidence}\n\nSummary:\n${extracted.object.summary}`,
            source: "extracted",
            totalChars: rawText.length,
          };
        } catch {
          const truncated = rawText.slice(0, Math.floor(rawText.length * 0.7));
          return {
            text: `Source: ${sourceId}\n\n${truncated.slice(0, 8000)}`,
            source: "truncated",
            totalChars: rawText.length,
          };
        }
      }

      return {
        text: `Source: ${sourceId}\n\n${rawText.slice(0, 8000)}`,
        source: result.source,
        totalChars: rawText.length,
      };
    } catch (e: any) {
      return { error: `Failed to extract text: ${e.message}` };
    }
  },

  async parsePdfToMarkdown(
    args: { itemId: number; startPage?: number; endPage?: number },
  ): Promise<any> {
    // Try MinerU first (if enabled and configured)
    const { parseItemPdfToMarkdown } = await import("../atomic/mineru-pdf-parser");
    const mineruResult = await parseItemPdfToMarkdown(args.itemId, {
      startPage: args.startPage,
      endPage: args.endPage,
    });

    if (mineruResult.success) {
      return {
        markdown: mineruResult.markdown,
        imageCount: Object.keys(mineruResult.images).length,
        source: "mineru",
        taskId: mineruResult.taskId,
      };
    }

    // Fallback to native PDF → Markdown converter
    try {
      const { getFirstPdfAttachment } = await import("../../../pdf/PdfTextProvider");
      const { convertPdfToMarkdown } = await import("../../../pdf/PdfMarkdownConverter");
      const { default: AICache, CacheKeys } = await import("../../../cache/AICache");

      const attID = getFirstPdfAttachment(args.itemId);
      if (!attID) {
        return { error: "No PDF attachment found" };
      }

      const maxPages = args.endPage
        ? args.endPage - (args.startPage || 1) + 1
        : undefined;

      const result = await convertPdfToMarkdown(attID, { maxPages });
      if (result.success && result.markdown) {
        // Cache the result
        await AICache.set(CacheKeys.nativeMarkdown(args.itemId), result.markdown);
        return {
          markdown: result.markdown,
          source: "native",
          stats: result.stats,
        };
      }

      return { error: result.error || "Native conversion failed" };
    } catch (e: any) {
      return { error: e.message || "PDF to Markdown conversion failed" };
    }
  },

  async updateItemField(args: {
    itemId: number;
    field: string;
    value: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      throw new Error(`Item ${args.itemId} not found`);
    }

    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];

    if (!validFields.includes(args.field)) {
      throw new Error(`Invalid field: ${args.field}`);
    }

    item.setField(args.field, args.value);
    await item.saveTx();

    return {
      id: item.id,
      field: args.field,
      value: args.value,
      success: true,
    };
  },

};

export default handlers;
