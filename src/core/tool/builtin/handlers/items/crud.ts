/** Item CRUD handlers: search, list, delete, get, notes, field update, section read. */

import pdfFinder from "../../../../metadata/PDFFinder";

const crud = {

  async searchLibrary(args: {
    query: string;
    maxResults?: number;
    conditions?: Array<{ condition: string; operator: string; value: string }>;
  }): Promise<any> {
    const maxResults = args.maxResults ?? 10;
    const s = new Zotero.Search();
    // Scope to the user's personal library — an unscoped Search spans the
    // user library AND all group libraries (search.js:1333).
    (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
    s.addCondition("quicksearch-titleCreatorYear", "contains", args.query);
    s.addCondition("itemType", "isNot", "attachment");

    // Apply optional additional conditions with safe error handling
    // (addCondition validates internally and throws on unknown conditions)
    if (args.conditions) {
      for (const c of args.conditions) {
        try {
          s.addCondition(c.condition, c.operator, c.value);
        } catch (e) {
          Zotero.debug("[Leadero] src\core\tool\builtin\handlers\items\crud: " + e);
          // Skip invalid conditions silently — prevents unknown condition
          // from aborting the entire search
        }
      }
    }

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
    // 0 is not a valid Zotero library ID — "My Library" is
    // Zotero.Libraries.userLibraryID (assigned by the DB, 1 in practice).
    const libraryID = args.libraryID ?? (Zotero as any).Libraries.userLibraryID;
    const itemTypeFilter = args.itemType;
    const BATCH = 500;
    let offset = 0;
    const allIds: number[] = [];

    while (true) {
      let sql = `
        SELECT i.itemID FROM items i
        WHERE i.libraryID = ?
          AND NOT EXISTS (SELECT 1 FROM deletedItems di WHERE di.itemID = i.itemID)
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

  // deleteItem merged into the `trash` tool (handlers/library/manageTrash.ts)

  async listMissingPdfs(args: {
    collectionId?: number;
    fromYear?: number;
    toYear?: number;
    itemType?: string;
    maxResults?: number;
  }): Promise<any> {
    const maxResults = args.maxResults || 50;
    let itemIds: number[];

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
      // Scope to the user's personal library — an unscoped Search spans the
      // user library AND all group libraries (search.js:1333).
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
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

  async getItem(args: { itemId: number; includeNotes?: boolean }): Promise<any> {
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
    // List document attachments (PDF + common doc types) so callers can
    // resolve attachment IDs needed by tools like mark-pdf-text.
    // Follows the project's standard pattern: item.getAttachments() → IDs → Zotero.Items.get.
    const DOC_CONTENT_TYPES = new Set([
      "application/pdf",
      "application/msword",
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
      "application/vnd.ms-powerpoint",
      "application/vnd.openxmlformats-officedocument.presentationml.presentation",
      "application/vnd.ms-excel",
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "application/epub+zip",
      "application/x-tex",
      "application/postscript",
      "text/html",
      "text/plain",
    ]);
    const attachmentIds = item.getAttachments();
    const attachments = attachmentIds
      .map((attId: number) => {
        const att = Zotero.Items.get(attId);
        if (!att || !att.isAttachment()) return null;
        const contentType = att.attachmentContentType || "";
        if (!DOC_CONTENT_TYPES.has(contentType)) return null;
        return {
          id: att.id,
          contentType,
          filename: att.attachmentFilename || att.getField("title") || "",
        };
      })
      .filter(Boolean);
    if (attachments.length > 0) {
      result.attachments = attachments;
    }
    // includeNotes=true embeds the item's notes directly (absorbs the former
    // get-item-notes round-trip)
    if (args.includeNotes) {
      result.notes = await crud.getItemNotes({ itemId: args.itemId });
    }
    return result;
  },

  async getItemNotes(args: { itemId?: number }): Promise<any> {
    let notes: Zotero.Item[];
    if (args.itemId) {
      const item = await Zotero.Items.getAsync(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      // getAsync (array form): sync get() throws UnloadedDataException
      // instead of returning false for registered-but-unloaded IDs
      notes = (await Zotero.Items.getAsync(item.getNotes())) as Zotero.Item[];
    } else {
      const s = new Zotero.Search();
      // Scope to the user's personal library — an unscoped Search spans the
      // user library AND all group libraries (search.js:1333).
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
      s.addCondition("itemType", "is", "note");
      const ids = await s.search();
      notes = (await Zotero.Items.getAsync(ids.slice(0, 50))) as Zotero.Item[];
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

    // Use Zotero native validation when available, fallback to whitelist
    const fieldValid = (Zotero as any).ItemFields
      ? (Zotero as any).ItemFields.isValidForType(args.field, item.itemTypeID)
      : validFields.includes(args.field);

    if (!fieldValid) {
      throw new Error(`Invalid field '${args.field}' for item type ${item.itemType}`);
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
   * Read a specific section from the cached paper structure tree.
   * Instant memory lookup — no PDF extraction involved.
   */
  async readSection(args: {
    itemId: number;
    sectionHeading: string;
  }): Promise<any> {
    try {
      const { default: sectionTreeCache } = await import("../../../../pdf/SectionTreeCache");
      const { findSectionByHeading, listAllHeadings } = await import("../../../../pdf/SectionTreeBuilder");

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

export default crud;
