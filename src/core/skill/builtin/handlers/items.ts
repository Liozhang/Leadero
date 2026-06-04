/** items skill handlers. */

import pdfFinder from "../../../metadata/PDFFinder";
import modelRouter from "../../../ai/ModelRouter";
import { getPdfFullText } from "../../../pdf/PdfTextProvider";

function normalizeDOI(doi: string): string {
  return doi.replace(/^https?:\/\/doi\.org\//i, "").trim().toLowerCase();
}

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
    for (const itemId of args.itemIds) {
      try {
        await Zotero.DB.executeTransaction(async () => {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            throw new Error("Item not found");
          }
          const title = item.getField("title") || `Item ${itemId}`;
          item.deleted = true;
          await item.save();
          results.push({ itemId, title, success: true, deleted: true });
        });
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }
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
    const result: any = {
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
    // Include related items (dc:relation) if any
    const relatedKeys = item.relatedItems || [];
    if (relatedKeys.length > 0) {
      result.relatedItems = relatedKeys.slice(0, 20).map((key: string) => {
        const relItem = Zotero.Items.getByLibraryAndKey(item.libraryID, key);
        if (!relItem) return { key };
        return {
          id: relItem.id,
          key,
          title: relItem.getField("title") || "",
          firstCreator: relItem.getField("firstCreator") || "",
        };
      });
    }
    return result;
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

    // Determine PDF attachment IDs to search for annotations.
    // Reader context passes the PDF attachment ID directly;
    // Library context passes the parent item ID.
    let attachmentIds: number[];
    if (item.isPDFAttachment?.()) {
      // Item is already a PDF attachment — use it directly
      attachmentIds = [item.id];
    } else {
      // Item is a parent library item — find its PDF attachments
      attachmentIds = item.getAttachments().filter((id) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });
    }

    const annotations: any[] = [];
    for (const attId of attachmentIds) {
      const att = Zotero.Items.get(attId);
      if (!att) continue;
      // Use direct API instead of Zotero.Search for efficiency
      const annotItems = att.getAnnotations();
      for (const annotation of annotItems) {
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
      const maxPages = Math.max(1, Math.min(50, args.maxPages || 20));
      const result = await getPdfFullText(att.id, maxPages);

      if (!result || !result.text) {
        return { error: "Full-text content not available. Try re-indexing the PDF." };
      }

      const rawText = result.text;
      const MAX_CHARS = 30000;

      // Truncate if needed, with clear indication to the consumer
      let text = rawText;
      let truncationNote = "";
      if (rawText.length > MAX_CHARS) {
        text = rawText.slice(0, MAX_CHARS);
        truncationNote = `[text truncated: showing ${MAX_CHARS.toLocaleString()} of ${rawText.length.toLocaleString()} characters]\n\n`;
      }

      const provider = modelRouter.resolve("extract.pdf-evidence");
      if (provider && rawText.length > 3000) {
        try {
          const { z } = await import("zod");
          const extracted = await provider.generateObject!(
            {
              messages: [{
                role: "user" as const,
                content: `Extract key evidence and a concise summary from the following document for research goal: "${args.goal || "general research"}".\n\n## Document Content\n${text}\n\n## Instructions\nExtract the most relevant evidence (facts, findings, data points, claims) and provide a concise summary. Focus on information directly related to the research goal. Ignore boilerplate, acknowledgments, and irrelevant sections.`,
              }],
            },
            z.object({
              evidence: z.string().describe("Key evidence extracted from the document"),
              summary: z.string().describe("Concise summary of the document's relevant content"),
            }),
          );

          return {
            text: `${truncationNote}Source: ${sourceId}\n\nEvidence in document:\n${extracted.object.evidence}\n\nSummary:\n${extracted.object.summary}`,
            source: "extracted",
            totalChars: rawText.length,
            truncated: rawText.length > MAX_CHARS,
          };
        } catch {
          // Fall through to plain text return
        }
      }

      return {
        text: `${truncationNote}Source: ${sourceId}\n\n${text}`,
        source: result.source,
        totalChars: rawText.length,
        truncated: rawText.length > MAX_CHARS,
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
        // Slice to the requested page range if startPage > 1
        // Native converter starts from page 1, so trim front pages.
        let markdown = result.markdown;
        if (args.startPage && args.startPage > 1) {
          // Split by page markers: pages[0]=preamble, pages[1]=page1, pages[N]=pageN
          const pages = markdown.split(/\n---\n### Page \d+\n/);
          const startIdx = Math.min(args.startPage, pages.length);
          const endIdx = args.endPage ? Math.min(args.endPage + 1, pages.length) : pages.length;
          markdown = pages.slice(startIdx, endIdx).join('\n');
        }
        // Cache the result
        await AICache.set(CacheKeys.nativeMarkdown(args.itemId), markdown);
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

  async linkCitations(args: {
    itemId?: number;
    collectionId?: number;
    dryRun?: boolean;
  }): Promise<any> {
    const dryRun = args.dryRun ?? false;

    // Resolve items to process
    let itemIds: number[];
    if (args.itemId) {
      const item = await Zotero.Items.getAsync(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      itemIds = [item.id];
    } else if (args.collectionId) {
      const coll = await Zotero.Collections.getAsync(args.collectionId);
      if (!coll) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = coll.getChildItems()
        .map((i: any) => i.id || i)
        .filter((id: number) => {
          const it = Zotero.Items.get(id);
          return it && !it.isNote() && !it.isAttachment();
        });
    } else {
      throw new Error("Either itemId or collectionId is required");
    }

    const { extractPdfTextByPage } = await import("../atomic/pdf-text-extractor");
    const { extractReferences } = await import("../atomic/reference-extractor");

    const allResults: any[] = [];
    let totalReferences = 0;
    let referencesWithDOI = 0;
    let doiMatched = 0;
    let titleMatched = 0;
    let titleSkipped = 0;
    let totalLinked = 0;

    for (const sourceId of itemIds) {
      const sourceItem = Zotero.Items.get(sourceId);
      if (!sourceItem) continue;

      // Extract PDF full text
      const textResult = await extractPdfTextByPage(sourceId);
      if (!textResult.success) continue;

      const fullText = textResult.pages.map((p: any) => p.text).join("\n");
      const refs = extractReferences(fullText);
      totalReferences += refs.length;

      // Separate refs with DOI vs without
      const withDOI = refs.filter((r) => r.doi);
      const withoutDOI = refs.filter((r) => !r.doi && r.title);
      referencesWithDOI += withDOI.length;

      const links: any[] = [];

      // --- Tier 1: DOI exact match (SQL batch) ---
      const doiToItemId = new Map<string, number>();
      if (withDOI.length > 0) {
        const doiList = withDOI.map((r) => normalizeDOI(r.doi!));
        const uniqueDois = [...new Set(doiList)];
        for (let i = 0; i < uniqueDois.length; i += 999) {
          const batch = uniqueDois.slice(i, i + 999);
          const ph = batch.map(() => "?").join(",");
          try {
            const rows = await Zotero.DB.queryAsync(
              `SELECT I.itemID, LOWER(IDV.value) AS doi FROM itemData ID
               JOIN itemDataValues IDV ON ID.valueID = IDV.valueID
               JOIN items I ON I.itemID = ID.itemID
               JOIN fields F ON ID.fieldID = F.fieldID
               WHERE F.fieldName = 'DOI' AND LOWER(IDV.value) IN (${ph})`,
              batch,
            );
            for (const row of rows as any[]) {
              doiToItemId.set(row.doi, row.itemID);
            }
          } catch {
            // SQL fallback not available — skip DOI batch
          }
        }

        for (const ref of withDOI) {
          const doi = normalizeDOI(ref.doi!);
          const targetId = doiToItemId.get(doi);
          if (!targetId || targetId === sourceId) continue;

          const targetItem = Zotero.Items.get(targetId);
          if (!targetItem) continue;

          const isNew = !sourceItem.relatedItems.includes(targetItem.key);
          if (isNew) links.push({
            referenceText: ref.text,
            matchMethod: "doi",
            doi: ref.doi,
            targetItemId: targetId,
            targetTitle: targetItem.getField("title"),
            isNew,
          });
          doiMatched++;
        }
      }

      // --- Tier 2: Title exact match + year (only unique results) ---
      for (const ref of withoutDOI) {
        const s = new Zotero.Search();
        (s as any).libraryID = Zotero.Libraries.userLibraryID;
        s.addCondition("title", "is", ref.title);
        if (ref.year) s.addCondition("date", "contains", ref.year);
        s.addCondition("itemType", "isNot", "attachment");
        s.addCondition("itemType", "isNot", "note");
        const ids = await s.search();

        if (ids.length === 0) continue;

        if (ids.length > 1) {
          titleSkipped++;
          continue;
        }

        const targetId = ids[0];
        if (targetId === sourceId) continue;

        const targetItem = Zotero.Items.get(targetId);
        if (!targetItem) continue;

        const isNew = !sourceItem.relatedItems.includes(targetItem.key);
        if (isNew) links.push({
          referenceText: ref.text,
          matchMethod: "title+year",
          title: ref.title,
          year: ref.year,
          targetItemId: targetId,
          targetTitle: targetItem.getField("title"),
          isNew,
        });
        titleMatched++;
      }

      // --- Apply relations (in transaction) ---
      if (!dryRun && links.length > 0) {
        await Zotero.DB.executeTransaction(async () => {
          for (const link of links) {
            if (!link.isNew) continue;
            const target = Zotero.Items.get(link.targetItemId);
            if (target) {
              sourceItem.addRelatedItem(target);
            }
          }
          await sourceItem.saveTx();
        });
        totalLinked += links.filter((l) => l.isNew).length;
      }

      allResults.push({
        sourceItemId: sourceId,
        sourceTitle: sourceItem.getField("title"),
        links,
      });
    }

    const matched = doiMatched + titleMatched;
    const summary = dryRun
      ? `[dry-run] Found ${totalReferences} references (${referencesWithDOI} with DOI). Matched ${matched} in library. No relations created.`
      : `Linked ${totalLinked}/${matched} matched references from ${totalReferences} total (${referencesWithDOI} with DOI, ${titleMatched} by title+year).`;
    return {
      success: true,
      summary,
      processed: itemIds.length,
      totalReferences,
      referencesWithDOI,
      doiMatched,
      titleMatched,
      matched,
      titleSkipped,
      linked: totalLinked,
      results: allResults,
    };
  },

};

export default handlers;
