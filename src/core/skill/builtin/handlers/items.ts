/** items skill handlers. */

import pdfFinder from "../../../metadata/PDFFinder";
import modelRouter from "../../../ai/ModelRouter";
import { getPdfFullText } from "../../../pdf/PdfTextProvider";
import progressWindowManager from "../../../progress/ProgressWindowManager";
import { LEADERO_HTTP_HEADERS } from "../../../../utils/httpHeaders";

function normalizeDOI(doi: string): string {
  return doi.replace(/^https?:\/\/doi\.org\//i, "").trim().toLowerCase();
}

// ── Shared Helpers ─────────────────────────────────────────────

/**
 * DOI SQL batch query — returns Map<normalizedDoi, itemId>.
 * Respects SQLite IN clause limit (≤ 999).
 */
async function batchQueryDois(dois: string[]): Promise<Map<string, number>> {
  const doiToItemId = new Map<string, number>();
  const uniqueDois = [...new Set(dois.map(normalizeDOI))];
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
      // SQL not available — skip
    }
  }
  return doiToItemId;
}

/**
 * CrossRef title→DOI search with 2 retries + exponential backoff.
 * Returns DOI string or null.
 */
async function crossrefTitleToDoi(title: string): Promise<string | null> {
  const maxRetries = 2;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      const cxUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(title)}&rows=1&sort=relevance`;
      const cxResp = await Zotero.HTTP.request("GET", cxUrl, {
        headers: {
          Accept: "application/json",
          ...LEADERO_HTTP_HEADERS,
        },
        timeout: 15000,
        errorDelayMax: 0,
      } as any);
      const cxData = JSON.parse(cxResp.responseText ?? "");
      const cxItems = cxData.message?.items || [];
      if (cxItems.length > 0 && cxItems[0].DOI) {
        return cxItems[0].DOI;
      }
      return null;
    } catch {
      if (attempt < maxRetries) {
        await new Promise(r => setTimeout(r, 1000 * (attempt + 1)));
      }
    }
  }
  return null;
}

/**
 * Semantic Scholar title→DOI fallback.
 * Returns DOI string or null.
 */
async function s2TitleToDoi(title: string, year?: string): Promise<string | null> {
  try {
    const { getPref } = await import("../../../../utils/prefs");
    const ssKey = getPref("apis.semanticScholar.apiKey") as string;
    let url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(title)}&limit=1&fields=externalIds`;
    if (year) url += `&year=${encodeURIComponent(year)}`;
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...LEADERO_HTTP_HEADERS,
    };
    if (ssKey) headers["x-api-key"] = ssKey;

    const resp = await Zotero.HTTP.request("GET", url, {
      headers,
      timeout: 15000,
      errorDelayMax: 0,
    } as any);

    if (resp.status === 429) return null;

    const data = JSON.parse(resp.responseText ?? "");
    const papers = data.data || [];
    if (papers.length > 0 && papers[0].externalIds?.DOI) {
      return papers[0].externalIds.DOI;
    }
    return null;
  } catch {
    return null;
  }
}

/** Sleep helper for batch delay */
function sleep(ms: number): Promise<void> {
  return new Promise(r => setTimeout(r, ms));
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

  /**
   * List all non-deleted item IDs in the library (excluding notes and attachments).
   * Returns IDs in batches of 500 for large libraries.
   * Use this when you need to enumerate items before a bulk operation like deleteItem.
   */
  async listAllItems(args: { libraryID?: number; itemType?: string }): Promise<any> {
    const libraryID = args.libraryID ?? 0;
    const itemTypeFilter = args.itemType;
    const BATCH = 500;
    let offset = 0;
    const allIds: number[] = [];

    while (true) {
      let sql = `
        SELECT i.itemID FROM items i
        WHERE i.libraryID = ?
          AND i.deleted = 0
          AND i.itemTypeID NOT IN (1, 14)
      `;
      const params: any[] = [libraryID];
      if (itemTypeFilter) {
        sql += ` AND i.itemTypeID = (SELECT it.itemTypeID FROM itemTypes it WHERE it.typeName = ?)`;
        params.push(itemTypeFilter);
      }
      sql += ` ORDER BY i.dateAdded DESC LIMIT ? OFFSET ?`;
      params.push(BATCH, offset);

      const rows = await Zotero.DB.queryAsync(sql, params) as Array<{ itemID: number }>;
      if (rows.length === 0) break;
      allIds.push(...rows.map((r) => r.itemID));
      if (rows.length < BATCH) break;
      offset += BATCH;
    }

    return {
      total: allIds.length,
      itemIds: allIds,
      libraryID,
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

  async getItemNotes(args: { itemId?: number }): Promise<any> {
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

  /**
   * Resolve references: parse PDF → extract citations → DOI match → create leadero:cites relations.
   * Automatically bridges to Zotero native Related (dc:relation) so matches appear in the Related tab.
   * Set autoLink=false to skip the bridge step.
   */
  async resolveReferences(args: {
    itemIds: number[];
    force?: boolean;
    autoLink?: boolean;
  }): Promise<any> {
    const { default: doiIndex } = await import("../../../citation/DOIIndex");
    const { default: resolver } = await import("../../../citation/CitationResolver");
    const relMgr = (await import("../../../relations/RelationManager")).default;
    const { RelationType } = await import("../../../relations/RelationManager");
    const { default: referenceExtractor } = await import("../../../citation/ReferenceExtractor");

    if (!doiIndex.isBuilt()) {
      await doiIndex.build();
    }

    const results: any[] = [];
    let totalReferences = 0;

    for (const itemId of args.itemIds) {
      try {
        const summary = await resolver.resolveFromPDF(itemId, args.force);
        totalReferences += summary.totalReferences;

        const cites = await relMgr.getRelationsByType(itemId, RelationType.LEADERO_CITES);
        const sourceItem = Zotero.Items.get(itemId);
        const matched: any[] = [];
        for (const [targetItemId] of cites) {
          const targetItem = Zotero.Items.get(targetItemId);
          if (!targetItem) continue;
          matched.push({
            targetItemId,
            targetTitle: targetItem.getField("title") || `Item ${targetItemId}`,
            targetDOI: (targetItem.getField("DOI") || "").trim() || undefined,
          });
        }

        results.push({
          itemId,
          title: sourceItem ? sourceItem.getField("title") : `Item ${itemId}`,
          totalReferences: summary.totalReferences,
          matchedCount: matched.length,
          matched,
          error: null,
        });
      } catch (e: any) {
        results.push({
          itemId,
          title: Zotero.Items.get(itemId)?.getField("title") || `Item ${itemId}`,
          totalReferences: 0,
          matchedCount: 0,
          matched: [],
          error: e.message,
        });
      }
    }

    const totalMatched = results.reduce((s, r) => s + r.matchedCount, 0);

    // Auto-bridge leadero:cites → dc:relation (step 2)
    let linkSummary = null;
    if (args.autoLink !== false && totalMatched > 0) {
      try {
        linkSummary = await referenceExtractor.extractAndRelate(args.itemIds);
      } catch {
        // Non-critical: dc:relation creation failed but leadero:cites already exists
      }
    }

    return {
      success: true,
      processed: args.itemIds.length,
      totalReferences,
      totalMatched,
      linkSummary: linkSummary ? {
        newlyRelated: linkSummary.newlyRelated,
        alreadyRelated: linkSummary.alreadyRelated,
      } : undefined,
      results,
    };
  },

  /**
   * Link extracted references: read leadero:cites → add Zotero native Related (dc:relation).
   * This is step 2 of the extract-and-link pipeline. Requires resolveReferences to have been run first.
   */
  async linkExtractedReferences(args: {
    itemIds: number[];
  }): Promise<any> {
    const { default: referenceExtractor } = await import("../../../citation/ReferenceExtractor");

    // Bridge leadero:cites → dc:relation (Zotero native Related)
    // ReferenceExtractor reads existing leadero:cites relations and adds dc:relation if missing
    const summary = await referenceExtractor.extractAndRelate(args.itemIds);

    const results = summary.results.map((r) => ({
      itemId: r.sourceItemId,
      targetItemId: r.targetItemId,
      targetTitle: r.targetTitle,
      wasAlreadyRelated: r.wasAlreadyRelated,
    }));

    return {
      success: true,
      processed: args.itemIds.length,
      totalNew: summary.newlyRelated,
      totalExisted: summary.alreadyRelated,
      results,
    };
  },

  async linkCitations(args: {
    itemId?: number;
    collectionId?: number;
    dryRun?: boolean;
    mode?: "link" | "analyze";
  }): Promise<any> {
    const dryRun = args.dryRun ?? false;
    const isAnalyzeMode = args.mode === "analyze";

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

    const { default: citationResolver } = await import("../../../citation/CitationResolver");

    const allResults: any[] = [];
    let totalReferences = 0;
    let referencesWithDOI = 0;
    let doiMatched = 0;
    let titleMatched = 0;
    let titleSkipped = 0;
    let totalLinked = 0;
    let totalUnmatched = 0;

    for (const sourceId of itemIds) {
      const sourceItem = Zotero.Items.get(sourceId);
      if (!sourceItem) continue;

      // Extract references using CitationResolver (analyzePdf + extractReferences)
      const { references } = await citationResolver.extractReferencesFromPDF(sourceId);
      totalReferences += references.length;

      const links: any[] = [];
      const unmatched: any[] = [];

      for (const ref of references) {
        if (ref.doi) referencesWithDOI++;

        // Match using CitationResolver's 3-tier strategy
        const match = citationResolver.matchReferenceLocally(ref);
        if (!match || match.itemId === sourceId) {
          unmatched.push({ text: ref.text, doi: ref.doi, title: ref.title, year: ref.year, authors: ref.authors });
          totalUnmatched++;
          continue;
        }

        const targetItem = Zotero.Items.get(match.itemId);
        if (!targetItem) {
          unmatched.push({ text: ref.text, doi: ref.doi, title: ref.title });
          totalUnmatched++;
          continue;
        }

        const isNew = !sourceItem.relatedItems.includes(targetItem.key);
        const matchMethod = ref.doi ? "doi" : "title";
        links.push({
          referenceText: ref.text,
          matchMethod,
          doi: ref.doi,
          title: ref.title,
          year: ref.year,
          targetItemId: match.itemId,
          targetTitle: targetItem.getField("title"),
          confidence: match.confidence,
          isNew,
        });
        if (ref.doi) doiMatched++;
        else titleMatched++;
      }

      // --- Apply relations (in transaction) ---
      if (!isAnalyzeMode && !dryRun && links.length > 0) {
        await Zotero.DB.executeTransaction(async () => {
          for (const link of links) {
            if (!link.isNew) continue;
            const target = Zotero.Items.get(link.targetItemId);
            if (target) {
              sourceItem.addRelatedItem(target);
            }
          }
          // Use save() not saveTx() — we're already inside executeTransaction
          await sourceItem.save();
        });
        totalLinked += links.filter((l) => l.isNew).length;
      }

      allResults.push({
        sourceItemId: sourceId,
        sourceTitle: sourceItem.getField("title"),
        links,
        unmatched,
      });
    }

    const matched = doiMatched + titleMatched;
    const summary = isAnalyzeMode
      ? `Analyzed ${totalReferences} references (${referencesWithDOI} with DOI). Matched ${matched} in library, ${totalUnmatched} not found.`
      : dryRun
        ? `[dry-run] Found ${totalReferences} references (${referencesWithDOI} with DOI). Matched ${matched} in library. No relations created.`
        : `Linked ${totalLinked}/${matched} matched references from ${totalReferences} total (${referencesWithDOI} with DOI, ${titleMatched} by title).`;
    return {
      success: true,
      summary,
      processed: itemIds.length,
      totalReferences,
      referencesWithDOI,
      doiMatched,
      titleMatched,
      matched,
      linked: totalLinked,
      totalUnmatched,
      results: allResults,
    };
  },

  // ── Two-Step Reference Import Pipeline ──────────────────────

  /**
   * Step 1: Analyze references — extract, match, classify into four categories.
   * Thin wrapper around linkCitations({ mode: "analyze" }) with ProgressWindow.
   */
  async analyzeReferences(args: {
    itemId: number;
    limit?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const pwId = progressWindowManager.create({
      title: "Analyzing References",
      canClose: false,
    });
    if (pwId) progressWindowManager.startLoading(pwId);

    try {
      const result = await this.linkCitations({ itemId: args.itemId, mode: "analyze" });

      if (!result.success || !result.results?.[0]) {
        return result;
      }

      const itemResult = result.results[0];
      const alreadyLinked: any[] = [];
      const inLibraryNotLinked: any[] = [];
      const canImport: any[] = [];
      const cannotImport: any[] = [];

      for (const link of itemResult.links) {
        if (link.isNew) {
          inLibraryNotLinked.push({
            text: link.referenceText,
            targetItemId: link.targetItemId,
            targetTitle: link.targetTitle,
            matchMethod: link.matchMethod,
          });
        } else {
          alreadyLinked.push({
            text: link.referenceText,
            targetItemId: link.targetItemId,
            targetTitle: link.targetTitle,
            matchMethod: link.matchMethod,
          });
        }
      }

      const limit = Math.min(args.limit || 100, 200);
      let canImportCount = 0;
      for (const u of itemResult.unmatched) {
        if (canImportCount >= limit) {
          cannotImport.push(u);
          continue;
        }
        if (u.doi || u.title) {
          canImport.push(u);
          canImportCount++;
        } else {
          cannotImport.push(u);
        }
      }

      if (pwId) {
        progressWindowManager.addLines(pwId, [
          `Total: ${result.totalReferences} references`,
          `Already linked: ${alreadyLinked.length}`,
          `In library (not linked): ${inLibraryNotLinked.length}`,
          `Can import: ${canImport.length}`,
          `Cannot import: ${cannotImport.length}`,
        ].join("\n"));
        progressWindowManager.showSuccess(pwId, "Analysis complete");
      }

      const summary = `Found ${result.totalReferences} references: ${alreadyLinked.length} already linked, ${inLibraryNotLinked.length} in library but not linked, ${canImport.length} can be imported, ${cannotImport.length} cannot be imported automatically.`;

      return {
        success: true,
        itemId: args.itemId,
        title: itemResult.sourceTitle,
        totalReferences: result.totalReferences,
        alreadyLinked,
        inLibraryNotLinked,
        canImport,
        cannotImport,
        summary,
      };
    } catch (e: any) {
      if (pwId) progressWindowManager.showError(pwId, `Analysis failed: ${e.message}`);
      throw e;
    } finally {
      if (pwId) {
        setTimeout(() => progressWindowManager.close(pwId), 3000);
      }
    }
  },

  /**
   * Step 2: Import missing references — batch import with CrossRef+S2, create dc:relation.
   */
  async importMissingReferences(args: {
    itemId: number;
    references: any[];
    collectionId?: number;
    maxImports?: number;
  }): Promise<any> {
    const sourceItem = await Zotero.Items.getAsync(args.itemId);
    if (!sourceItem) throw new Error(`Item ${args.itemId} not found`);

    const maxImports = Math.min(args.maxImports || 50, 100);
    const refs = args.references.slice(0, maxImports);
    if (refs.length === 0) {
      return { success: true, total: 0, imported: 0, failed: 0, skipped: 0, results: [], summary: "No references to import." };
    }

    const pwId = progressWindowManager.create({
      title: "Importing References",
      canClose: false,
    });
    if (pwId) {
      progressWindowManager.startLoading(pwId);
      progressWindowManager.setProgress(pwId, 0);
    }

    const results: any[] = [];
    let imported = 0;
    let failed = 0;
    let skipped = 0;

    // Deduplicate by DOI
    const seenDois = new Set<string>();
    const uniqueRefs: any[] = [];
    for (const ref of refs) {
      if (ref.doi) {
        const norm = normalizeDOI(ref.doi);
        if (seenDois.has(norm)) continue;
        seenDois.add(norm);
      }
      uniqueRefs.push(ref);
    }

    // Resolve collection: use provided or source item's first collection
    let collectionId = args.collectionId;
    if (!collectionId) {
      const collections = sourceItem.getCollections();
      if (collections.length > 0) {
        collectionId = collections[0];
      }
    }

    const MetadataExtractor = (await import("../../../metadata/MetadataExtractor")).default;

    // Pre-load library DOIs for re-check (analyze→import time gap)
    const allDoisInRefs = uniqueRefs.filter((r) => r.doi).map((r) => normalizeDOI(r.doi!));
    const existingDoiMap = allDoisInRefs.length > 0 ? await batchQueryDois(allDoisInRefs) : new Map<string, number>();

    // Track which item keys we've already added relation to (avoid stale sourceItem.relatedItems)
    const addedRelationKeys = new Set<string>(sourceItem.relatedItems || []);

    // Helper: add relation if not already present, using local tracking set
    const addRelationIfNeeded = async (targetItem: any) => {
      if (!targetItem || targetItem.id === sourceItem.id) return false;
      if (addedRelationKeys.has(targetItem.key)) return true;
      await Zotero.DB.executeTransaction(async () => {
        sourceItem.addRelatedItem(targetItem);
        // Use save() not saveTx() — we're already inside executeTransaction
        await sourceItem.save();
      });
      addedRelationKeys.add(targetItem.key);
      return true;
    };

    try {
      for (let i = 0; i < uniqueRefs.length; i++) {
        const ref = uniqueRefs[i];
        const percent = Math.round(((i + 1) / uniqueRefs.length) * 100);
        if (pwId) {
          progressWindowManager.addLines(pwId, `[${i + 1}/${uniqueRefs.length}] ${ref.title || ref.doi || "Importing..."}`);
          progressWindowManager.setProgress(pwId, percent);
        }

        try {
          let doi = ref.doi ? normalizeDOI(ref.doi!) : undefined;
          let matchMethod: string | undefined;

          // If DOI exists, check if item already in library (re-check after analyze gap)
          if (doi && existingDoiMap.has(doi)) {
            const existingId = existingDoiMap.get(doi)!;
            if (existingId !== sourceItem.id) {
              const existingItem = Zotero.Items.get(existingId);
              await addRelationIfNeeded(existingItem);
              results.push({ text: ref.text, success: true, itemId: existingId, title: existingItem?.getField("title"), doi: ref.doi, matchMethod: "existing" });
              skipped++;
              continue;
            }
          }

          // Resolve DOI if missing
          if (!doi && ref.title) {
            doi = await crossrefTitleToDoi(ref.title);
            if (doi) {
              matchMethod = "crossref-title";
              // Track resolved DOI to prevent duplicate creation later
              const normResolved = normalizeDOI(doi);
              if (seenDois.has(normResolved)) {
                // Another ref already created this — skip
                results.push({ text: ref.text, success: false, error: "Duplicate DOI resolved", doi });
                skipped++;
                continue;
              }
              seenDois.add(normResolved);
            } else {
              doi = await s2TitleToDoi(ref.title, ref.year);
              if (doi) {
                matchMethod = "s2-title";
                const normResolved = normalizeDOI(doi);
                if (seenDois.has(normResolved)) {
                  results.push({ text: ref.text, success: false, error: "Duplicate DOI resolved", doi });
                  skipped++;
                  continue;
                }
                seenDois.add(normResolved);
              }
            }
          }

          if (!doi) {
            results.push({ text: ref.text, success: false, error: "No DOI found via CrossRef or Semantic Scholar" });
            failed++;
            continue;
          }

          // Re-check after DOI resolution (newly resolved DOI might exist in library)
          const normDoi = normalizeDOI(doi);
          if (existingDoiMap.has(normDoi)) {
            const existingId = existingDoiMap.get(normDoi)!;
            const existingItem = Zotero.Items.get(existingId);
            await addRelationIfNeeded(existingItem);
            results.push({ text: ref.text, success: true, itemId: existingId, title: existingItem?.getField("title"), doi, matchMethod: matchMethod || "existing" });
            skipped++;
            continue;
          }

          // Import via MetadataExtractor
          const metadata = await MetadataExtractor.extract("doi", doi);
          if (!metadata.success) {
            results.push({ text: ref.text, success: false, error: metadata.error || "Failed to extract metadata", doi });
            failed++;
            continue;
          }

          const newItemId = await MetadataExtractor.createItemFromMetadata(metadata, collectionId);
          if (!newItemId) {
            results.push({ text: ref.text, success: false, error: "Failed to create Zotero item", doi });
            failed++;
            continue;
          }

          const newItem = Zotero.Items.get(newItemId);

          // Establish dc:relation
          if (newItem) {
            await addRelationIfNeeded(newItem);
          }

          results.push({
            text: ref.text,
            success: true,
            itemId: newItemId,
            title: newItem?.getField("title") || metadata.title,
            doi,
            matchMethod: matchMethod || "doi",
          });
          imported++;

          // Throttle if we used network resolution
          if (matchMethod) await sleep(500);
        } catch (e: any) {
          results.push({ text: ref.text, success: false, error: e.message });
          failed++;
        }
      }
    } finally {
      if (pwId) {
        if (failed === 0) {
          progressWindowManager.showSuccess(pwId, `Imported ${imported}, skipped ${skipped}`);
        } else {
          progressWindowManager.showWarning(pwId, `Imported ${imported}, skipped ${skipped}, failed ${failed}`);
        }
        setTimeout(() => progressWindowManager.close(pwId), 3000);
      }
    }

    const summary = `Imported ${imported} new references, skipped ${skipped} (already in library), failed ${failed} from ${uniqueRefs.length} total.`;

    return {
      success: true,
      total: uniqueRefs.length,
      imported,
      failed,
      skipped,
      results,
      summary,
    };
  },

  /**
   * Read a specific section from the cached paper structure tree.
   * Instant memory lookup — no PDF extraction involved.
   */
  async readSection(args: {
    itemId: number;
    sectionHeading: string;
  }): Promise<any> {
    try {
      const { default: sectionTreeCache } = await import("../../../pdf/SectionTreeCache");
      const { findSectionByHeading, listAllHeadings } = await import("../../../pdf/SectionTreeBuilder");

      const tree = sectionTreeCache.get(args.itemId);
      if (!tree) {
        return { success: false, error: "Paper structure not loaded. The paper may not have been parsed yet, or there is no PDF attachment." };
      }

      const section = findSectionByHeading(tree, args.sectionHeading);
      if (!section) {
        // List available headings for the AI to retry
        const available = listAllHeadings(tree.sections);
        return {
          success: false,
          error: `Section "${args.sectionHeading}" not found. Available sections:\n${available}`,
        };
      }

      return {
        success: true,
        headingText: section.headingText,
        level: section.level,
        startPage: section.startPage,
        endPage: section.endPage,
        charCount: section.charCount,
        text: section.text,
        children: section.children.map(c => ({
          headingText: c.headingText,
          level: c.level,
          startPage: c.startPage,
          endPage: c.endPage,
          charCount: c.charCount,
        })),
      };
    } catch (e: any) {
      return { success: false, error: `Failed to read section: ${e.message}` };
    }
  },

};

export default handlers;
