/**
 * Builtin skill handler registry.
 * Each function corresponds to a SkillConfig.handler name.
 *
 * Comprehensive Zotero operations including:
 * - Search and retrieval
 * - Note management (CRUD)
 * - Tag management
 * - Collection management
 * - Field modifications
 * - Batch operations
 * - Export functionality
 */

export const executeSkill = {
  // === Search and Retrieval ===

  async searchItems(args: { query: string; maxResults?: number }): Promise<any> {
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

    return notes.map((note) => ({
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

    // Get PDF attachments
    const attachmentIds = item.getAttachments().filter((id) => {
      const att = Zotero.Items.get(id);
      return att && att.isPDFAttachment();
    });

    const annotations: any[] = [];

    for (const attId of attachmentIds) {
      const att = Zotero.Items.get(attId);
      if (!att) continue;

      // Get annotations from this attachment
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

    return {
      total: annotations.length,
      annotations,
    };
  },

  async createNote(
    args: { content: string; parentItemId?: number },
  ): Promise<any> {
    const note = new Zotero.Item("note");
    note.setNote(args.content);

    if (args.parentItemId) {
      const parent = await Zotero.Items.getAsync(args.parentItemId);
      if (parent) {
        note.parentID = parent.id;
      }
    }

    await note.saveTx();
    return { id: note.id, success: true };
  },

  async getPdfText(
    args: { itemId: number; maxPages?: number },
  ): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    // Find PDF attachment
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
      // Use Zotero's built-in full-text indexing
      const fullPath = att.getFilePath();
      if (!fullPath) {
        return { error: "Cannot determine file path" };
      }

      // Try to get cached full-text content
      const sql =
        "SELECT content FROM fulltextItems WHERE itemID = ? AND synced = 1";
      const rows = (await Zotero.DB.queryAsync(sql, [att.id])) as Array<{
        content: string;
      }>;

      if (rows && rows.length > 0 && rows[0].content) {
        const maxPages = args.maxPages || 20;
        const text = rows[0].content;
        return {
          text: text.slice(0, maxPages * 5000), // Rough page limit
          source: "fulltext-cache",
          totalChars: text.length,
        };
      }

      return { error: "Full-text content not available. Try re-indexing the PDF." };
    } catch (e: any) {
      return { error: `Failed to extract text: ${e.message}` };
    }
  },

  // === Note Management (CRUD) ===

  async updateNote(args: { noteId: number; content: string }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    note.setNote(args.content);
    await note.saveTx();

    return {
      id: note.id,
      success: true,
      updated: note.dateModified,
    };
  },

  async deleteNote(args: { noteId: number }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    await note.eraseTx();

    return {
      id: args.noteId,
      success: true,
      deleted: true,
    };
  },

  async appendToNote(args: { noteId: number; content: string }): Promise<any> {
    const note = await Zotero.Items.getAsync(args.noteId);
    if (!note) {
      throw new Error(`Note ${args.noteId} not found`);
    }
    if (!note.isNote()) {
      throw new Error(`Item ${args.noteId} is not a note`);
    }

    const currentContent = note.getNote() || "";
    note.setNote(currentContent + "\n\n" + args.content);
    await note.saveTx();

    return {
      id: note.id,
      success: true,
      newLength: (note.getNote() || "").length,
    };
  },

  // === Tag Management ===

  async addTags(args: { itemId: number; tags: string[] }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      throw new Error(`Item ${args.itemId} not found`);
    }

    // Add each tag
    for (const tag of args.tags) {
      item.addTag(tag);
    }

    await item.saveTx();

    return {
      id: item.id,
      success: true,
      addedTags: args.tags,
      allTags: item.getTags().map((t) => t.tag),
    };
  },

  async removeTags(args: { itemId: number; tags: string[] }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      throw new Error(`Item ${args.itemId} not found`);
    }

    // Remove each tag
    for (const tag of args.tags) {
      item.removeTag(tag);
    }

    await item.saveTx();

    return {
      id: item.id,
      success: true,
      removedTags: args.tags,
      allTags: item.getTags().map((t) => t.tag),
    };
  },

  async setTags(args: { itemId: number; tags: string[] }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      throw new Error(`Item ${args.itemId} not found`);
    }

    // Clear existing tags
    const existingTags = item.getTags();
    for (const tagObj of existingTags) {
      item.removeTag(tagObj.tag);
    }

    // Add new tags
    for (const tag of args.tags) {
      item.addTag(tag);
    }

    await item.saveTx();

    return {
      id: item.id,
      success: true,
      allTags: item.getTags().map((t) => t.tag),
    };
  },

  // === Collection Management ===

  async createCollection(args: { name: string; parentCollectionId?: number }): Promise<any> {
    const collection = new Zotero.Collection();
    collection.name = args.name;

    if (args.parentCollectionId) {
      const parent = await Zotero.Collections.getAsync(args.parentCollectionId);
      if (parent) {
        collection.parentID = parent.id;
      }
    }

    await collection.saveTx();

    return {
      id: collection.id,
      name: collection.name,
      success: true,
    };
  },

  async addToCollection(args: { itemId: number; collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    await collection.addItem(args.itemId);

    return {
      itemId: args.itemId,
      collectionId: args.collectionId,
      success: true,
    };
  },

  async getCollections(args: { includeItemCount?: boolean }): Promise<any> {
    // Get all collections using Zotero.DB query
    const sql = "SELECT collectionID FROM collections";
    const rows = (await Zotero.DB.queryAsync(sql)) as Array<{ collectionID: number }>;

    const result = [];

    for (const row of rows) {
      const collection = await Zotero.Collections.getAsync(row.collectionID);
      if (!collection) continue;

      const info: any = {
        id: collection.id,
        name: collection.name,
        parentID: collection.parentID,
      };

      if (args.includeItemCount) {
        const childIds = collection.getChildItems();
        info.itemCount = childIds.length;
      }

      result.push(info);
    }

    return {
      total: result.length,
      collections: result,
    };
  },

  // === Field Modification ===

  async updateItemField(args: {
    itemId: number;
    field: string;
    value: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      throw new Error(`Item ${args.itemId} not found`);
    }

    // Validate field name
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

  // === Batch Operations ===

  async batchUpdateTags(args: { itemIds: number[]; action: "add" | "remove"; tags: string[] }): Promise<any> {
    const results = [];

    for (const itemId of args.itemIds) {
      try {
        if (args.action === "add") {
          await this.addTags({ itemId, tags: args.tags });
          results.push({ itemId, success: true });
        } else {
          await this.removeTags({ itemId, tags: args.tags });
          results.push({ itemId, success: true });
        }
      } catch (e: any) {
        results.push({
          itemId,
          success: false,
          error: e.message,
        });
      }
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  // === Export Functions ===

  async exportNotes(args: { itemId?: number; format?: "markdown" | "json" }): Promise<any> {
    const notes = await this.getNotes(args);

    if (args.format === "json") {
      return {
        format: "json",
        count: notes.length,
        data: JSON.stringify(notes, null, 2),
      };
    } else if (args.format === "markdown") {
      const md = notes
        .map((note: any) => {
          const date = new Date(note.dateAdded).toLocaleDateString();
          return `# Note (${date})\n\n${note.note}\n\n---\n`;
        })
        .join("\n");

      return {
        format: "markdown",
        count: notes.length,
        data: md,
      };
    } else {
      // Default: plain text
      return {
        format: "text",
        count: notes.length,
        data: notes.map((n: any) => `[${n.dateAdded}] ${n.note}`).join("\n\n"),
      };
    }
  },
};
