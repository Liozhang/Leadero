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
 * - Reader copilot (explain, summarize)
 * - Cross-paper synthesis (Q&A, compare, cluster)
 */

import EmbeddingsManager from "../../ai/EmbeddingsManager";
import EmbeddingStore from "../../search/EmbeddingStore";
import MetadataExtractor from "../../metadata/MetadataExtractor";
import pdfFinder from "../../metadata/PDFFinder";
import { getPrefDynamic } from "../../../utils/prefs";
import type { TaskData } from "../../../types/task";

// New skill modules
import feedSkills from "./feedSkills";
import duplicateSkills from "./duplicateSkills";
import retractionSkills from "./retractionSkills";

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
          // Use erase() not eraseTx() — we're already inside executeTransaction
          await item.erase();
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

    const existingTags = item.getTags();
    for (const tagObj of existingTags) {
      item.removeTag(tagObj.tag);
    }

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

  async addToCollection(args: { itemIds: number[]; collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    await Zotero.DB.executeTransaction(async () => {
      await collection.addItems(args.itemIds);
    });

    return {
      itemIds: args.itemIds,
      collectionId: args.collectionId,
      total: args.itemIds.length,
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

  async removeFromCollection(args: { itemIds: number[]; collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    await Zotero.DB.executeTransaction(async () => {
      await collection.removeItems(args.itemIds);
    });

    return {
      itemIds: args.itemIds,
      collectionId: args.collectionId,
      total: args.itemIds.length,
      success: true,
    };
  },

  async moveToCollection(args: { itemIds: number[]; fromCollectionId?: number; toCollectionId: number }): Promise<any> {
    const targetCollection = await Zotero.Collections.getAsync(args.toCollectionId);
    if (!targetCollection) {
      throw new Error(`Target collection ${args.toCollectionId} not found`);
    }

    if (args.fromCollectionId) {
      const fromCollection = await Zotero.Collections.getAsync(args.fromCollectionId);
      if (!fromCollection) {
        throw new Error(`Source collection ${args.fromCollectionId} not found`);
      }
    }

    // Batch all operations in a single transaction
    await Zotero.DB.executeTransaction(async () => {
      if (args.fromCollectionId) {
        await (fromCollection as any).removeItems(args.itemIds);
      }
      await targetCollection.addItems(args.itemIds);
    });

    return {
      total: args.itemIds.length,
      succeeded: args.itemIds.length,
      failed: 0,
    };
  },

  async deleteCollection(args: { collectionId: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) {
      throw new Error(`Collection ${args.collectionId} not found`);
    }

    const name = collection.name;
    const childItems = collection.getChildItems();
    await collection.eraseTx();

    return {
      id: args.collectionId,
      name,
      success: true,
      note: "Collection deleted. Items inside are preserved in the library.",
      affectedItemCount: childItems.length,
    };
  },

  // === External Academic Search ===

  async searchExternalArticles(args: {
    query: string;
    source?: "semantic-scholar" | "crossref";
    year?: string;
    maxResults?: number;
    author?: string;
    journal?: string;
    sort?: string;
  }): Promise<any> {
    const source = args.source || "semantic-scholar";
    const maxResults = Math.min(args.maxResults || 10, 20);
    const filters = { author: args.author, journal: args.journal, sort: args.sort };

    try {
      if (source === "semantic-scholar") {
        return await this.searchSemanticScholar(args.query, args.year, maxResults, filters);
      } else {
        return await this.searchCrossRef(args.query, args.year, maxResults, filters);
      }
    } catch (e: any) {
      return { error: `Search failed: ${e.message}`, total: 0, articles: [] };
    }
  },

  async searchSemanticScholar(query: string, year?: string, limit?: number, filters?: { author?: string; journal?: string; sort?: string }): Promise<any> {
    const maxResults = limit || 10;
    let searchQuery = query;
    if (filters?.author) {
      searchQuery = `author:${filters.author} ${query}`;
    }
    let url = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(searchQuery)}&limit=${maxResults}&fields=paperId,title,authors,year,abstract,externalIds,citationCount,url`;

    if (year) {
      url += `&year=${encodeURIComponent(year)}`;
    }

    const headers: Record<string, string> = { "Accept": "application/json" };
    const ssKey = getPrefDynamic("apis.semanticScholar.apiKey") as string;
    if (ssKey) headers["x-api-key"] = ssKey;

    const response = await Zotero.HTTP.request("GET", url, {
      headers,
    } as any);

    if (response.status >= 400) {
      return { error: `Semantic Scholar API error: ${response.status}`, total: 0, articles: [] };
    }

    const data = JSON.parse(response.responseText);
    const papers = data.data || [];

    const articles = papers.map((paper: any) => ({
      title: paper.title || "",
      authors: (paper.authors || []).map((a: any) => a.name).join(", "),
      year: paper.year,
      abstract: paper.abstract || "",
      doi: paper.externalIds?.DOI || "",
      citationCount: paper.citationCount || 0,
      url: paper.url || "",
      source: "semantic-scholar" as const,
    }));

    return {
      total: data.total || articles.length,
      returned: articles.length,
      source: "semantic-scholar",
      articles,
    };
  },

  async searchCrossRef(query: string, year?: string, limit?: number, filters?: { author?: string; journal?: string; sort?: string }): Promise<any> {
    const maxResults = limit || 10;

    // Build filter parts
    const filterParts: string[] = [];
    if (year) {
      const yearNum = parseInt(year, 10);
      if (!isNaN(yearNum)) {
        filterParts.push(`from-pub-date:${yearNum}`, `until-pub-date:${yearNum}`);
      } else if (year.includes("-")) {
        const [from, to] = year.split("-");
        filterParts.push(`from-pub-date:${from.trim()}`, `until-pub-date:${to.trim()}`);
      }
    }
    if (filters?.journal) {
      filterParts.push(`container-title:${filters.journal}`);
    }

    let url = `https://api.crossref.org/works?query=${encodeURIComponent(query)}&rows=${maxResults}&sort=${filters?.sort || "relevance"}`;

    if (filterParts.length > 0) {
      url += `&filter=${filterParts.join(",")}`;
    }
    if (filters?.author) {
      url += `&query.author=${encodeURIComponent(filters.author)}`;
    }

    const response = await Zotero.HTTP.request("GET", url, {
      headers: { "Accept": "application/json" },
    } as any);

    if (response.status >= 400) {
      return { error: `CrossRef API error: ${response.status}`, total: 0, articles: [] };
    }

    const data = JSON.parse(response.responseText);
    const items = data.message?.items || [];

    const articles = items.map((item: any) => ({
      title: (item.title || [""])[0] || "",
      authors: (item.author || []).map((a: any) =>
        `${a.given || ""} ${a.family || ""}`.trim()
      ).join(", "),
      year: item.published?.["date-parts"]?.[0]?.[0] || "",
      abstract: item.abstract || "",
      doi: item.DOI || "",
      containerTitle: (item["container-title"] || [""])[0] || "",
      citationCount: item["is-referenced-by-count"] || 0,
      url: item.URL || "",
      source: "crossref" as const,
    }));

    return {
      total: data.message?.["total-results"] || articles.length,
      returned: articles.length,
      source: "crossref",
      articles,
    };
  },

  async importArticleByDOI(args: { dois: string[]; collectionId?: number }): Promise<any> {
    const results: any[] = [];
    for (const rawDoi of args.dois) {
      const doi = rawDoi.trim().replace(/^https?:\/\/doi\.org\//, "");
      if (!doi) {
        results.push({ doi: rawDoi, success: false, error: "Empty DOI" });
        continue;
      }
      try {
        const metadata = await MetadataExtractor.extract("doi", doi);
        if (!metadata.success) {
          results.push({ doi, success: false, error: metadata.error || "Failed to extract metadata" });
          continue;
        }
        const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
        if (!itemId) {
          results.push({ doi, success: false, error: "Failed to create item" });
          continue;
        }
        const item = Zotero.Items.get(itemId);
        results.push({
          success: true,
          itemId,
          title: item?.getField("title") || metadata.title || "",
          doi,
          imported: true,
        });
      } catch (e: any) {
        results.push({ doi, success: false, error: e.message });
      }
    }
    return {
      total: args.dois.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async importArticleByArXiv(args: { arxivId: string; collectionId?: number }): Promise<any> {
    const arxivId = args.arxivId.trim()
      .replace(/^https?:\/\/arxiv\.org\/abs\//, "")
      .replace(/^https?:\/\/arxiv\.org\//, "");

    if (!arxivId) {
      return { error: "No arXiv ID provided" };
    }

    try {
      const metadata = await MetadataExtractor.extract("arxiv", arxivId);
      if (!metadata.success) {
        return { error: metadata.error || "Failed to extract metadata from arXiv" };
      }

      const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
      if (!itemId) {
        return { error: "Failed to create Zotero item from metadata" };
      }

      const item = Zotero.Items.get(itemId);
      return {
        success: true,
        itemId,
        title: item?.getField("title") || metadata.title || "",
        arxivId,
        imported: true,
      };
    } catch (e: any) {
      return { error: `Import failed: ${e.message}` };
    }
  },

  async importArticleByTitle(args: { title: string; collectionId?: number }): Promise<any> {
    const title = args.title.trim();
    if (!title) {
      return { error: "No title provided" };
    }

    try {
      // Search CrossRef by exact title to find DOI
      const url = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(title)}&rows=1&sort=relevance`;
      const response = await Zotero.HTTP.request("GET", url, {
        headers: { "Accept": "application/json" },
      } as any);

      if (response.status >= 400) {
        return { error: `CrossRef API error: ${response.status}` };
      }

      const data = JSON.parse(response.responseText);
      const items = data.message?.items || [];

      if (items.length === 0 || !items[0].DOI) {
        return { error: `No DOI found for title: "${title}"`, title };
      }

      const doi = items[0].DOI;
      const matchedTitle = (items[0].title || [""])[0] || title;

      const metadata = await MetadataExtractor.extract("doi", doi);
      if (!metadata.success) {
        return { error: metadata.error || "Failed to extract metadata from DOI" };
      }

      const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
      if (!itemId) {
        return { error: "Failed to create Zotero item from metadata" };
      }

      const item = Zotero.Items.get(itemId);
      return {
        success: true,
        itemId,
        title: item?.getField("title") || matchedTitle,
        doi,
        imported: true,
      };
    } catch (e: any) {
      return { error: `Import by title failed: ${e.message}` };
    }
  },

  async importArticleByUrl(args: { url: string; collectionId?: number }): Promise<any> {
    const url = args.url.trim();
    if (!url) {
      return { error: "No URL provided" };
    }

    try {
      const metadata = await MetadataExtractor.extract("url", url);
      if (!metadata.success) {
        return { error: metadata.error || "Failed to extract metadata from URL" };
      }

      const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
      if (!itemId) {
        return { error: "Failed to create Zotero item from metadata" };
      }

      const item = Zotero.Items.get(itemId);
      return {
        success: true,
        itemId,
        title: item?.getField("title") || metadata.title || "",
        url,
        imported: true,
      };
    } catch (e: any) {
      return { error: `Import failed: ${e.message}` };
    }
  },

  async importArticleByISBN(args: { isbn: string; collectionId?: number }): Promise<any> {
    const isbn = args.isbn.trim().replace(/[^0-9X]/gi, "");
    if (!isbn) {
      return { error: "No ISBN provided" };
    }

    try {
      const metadata = await MetadataExtractor.extract("isbn", isbn);
      if (!metadata.success) {
        return { error: metadata.error || "Failed to extract metadata from ISBN" };
      }

      const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
      if (!itemId) {
        return { error: "Failed to create Zotero item from metadata" };
      }

      const item = Zotero.Items.get(itemId);
      return {
        success: true,
        itemId,
        title: item?.getField("title") || metadata.title || "",
        isbn,
        imported: true,
      };
    } catch (e: any) {
      return { error: `Import failed: ${e.message}` };
    }
  },

  async importArticleByPMID(args: { pmid: string; collectionId?: number }): Promise<any> {
    const pmid = args.pmid.trim();
    if (!pmid) {
      return { error: "No PubMed ID provided" };
    }

    try {
      const metadata = await MetadataExtractor.extract("pmid", pmid);
      if (!metadata.success) {
        return { error: metadata.error || "Failed to extract metadata from PubMed ID" };
      }

      const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
      if (!itemId) {
        return { error: "Failed to create Zotero item from metadata" };
      }

      const item = Zotero.Items.get(itemId);
      return {
        success: true,
        itemId,
        title: item?.getField("title") || metadata.title || "",
        pmid,
        imported: true,
      };
    } catch (e: any) {
      return { error: `Import failed: ${e.message}` };
    }
  },

  // === Extended Academic Search ===

  async searchOpenAlex(args: { query: string; year?: string; maxResults?: number; author?: string; journal?: string; sort?: string }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      // Build filter parts
      const filterParts: string[] = [];
      if (args.year) {
        const yearNum = parseInt(args.year, 10);
        if (!isNaN(yearNum)) {
          filterParts.push(`publication_year:${yearNum}`);
        } else if (args.year.includes("-")) {
          filterParts.push(`publication_year:${args.year}`);
        }
      }
      if (args.journal) {
        filterParts.push(`primary_location.source.display_name:${args.journal}`);
      }
      if (args.author) {
        filterParts.push(`authorships.author.display_name:${args.author}`);
      }

      const sortMap: Record<string, string> = {
        relevance: "relevance_score:desc",
        cited: "cited_by_count:desc",
        published: "publication_date:desc",
      };

      let url = `https://api.openalex.org/works?search=${encodeURIComponent(args.query)}&per_page=${maxResults}&select=id,doi,title,authorships,publication_year,abstract_inverted_index,primary_location,cited_by_count,open_access`;

      if (filterParts.length > 0) {
        url += `&filter=${filterParts.join(",")}`;
      }
      if (args.sort && sortMap[args.sort]) {
        url += `&sort=${sortMap[args.sort]}`;
      }

      // Polite pool access via email
      const openalexKey = getPrefDynamic("apis.openalex.apiKey") as string;
      if (openalexKey) {
        url += `&mailto=${encodeURIComponent(openalexKey)}`;
      }

      const response = await Zotero.HTTP.request("GET", url, {
        headers: { "Accept": "application/json" },
        timeout: 30000,
      } as any);

      if (response.status >= 400) {
        return { error: `OpenAlex API error: ${response.status}`, total: 0, articles: [], source: "openalex" };
      }

      const data = JSON.parse(response.responseText);
      const results = data.results || [];

      const articles = results.map((work: any) => {
        const authors = (work.authorships || [])
          .map((a: any) => a.author?.display_name || a.author?.name || "")
          .filter(Boolean)
          .join(", ");

        let abstract = "";
        if (work.abstract_inverted_index) {
          const words: { word: string; pos: number }[] = [];
          for (const [word, positions] of Object.entries(work.abstract_inverted_index) as [string, number[]][]) {
            for (const pos of positions) words.push({ word, pos });
          }
          words.sort((a, b) => a.pos - b.pos);
          abstract = words.map(w => w.word).join(" ");
        }

        return {
          title: work.title || "",
          authors,
          year: work.publication_year || "",
          abstract,
          doi: work.doi || "",
          url: work.id ? `https://openalex.org/works/${work.id.replace("https://openalex.org/", "")}` : "",
          oaUrl: work.open_access?.oa_url || "",
          pdfUrl: work.open_access?.oa_url || "",
          citationCount: work.cited_by_count || 0,
          source: "openalex" as const,
        };
      });

      return {
        total: data.meta?.count || results.length,
        returned: articles.length,
        source: "openalex",
        articles,
      };
    } catch (e: any) {
      return { error: `OpenAlex search failed: ${e.message}`, total: 0, articles: [], source: "openalex" };
    }
  },

  async searchArxiv(args: { query: string; maxResults?: number; author?: string; sort?: string }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      let searchQuery = args.query;
      if (args.author) {
        searchQuery += ` au:${args.author}`;
      }
      const sortParam = args.sort === "submittedDate" ? "&sortBy=submittedDate&sortOrder=descending" : "&sortBy=relevance";
      const url = `https://export.arxiv.org/api/query?search_query=all:${encodeURIComponent(searchQuery)}&start=0&max_results=${maxResults}${sortParam}`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: { "Accept": "application/atom+xml" },
        responseType: "text",
        timeout: 30000,
      } as any);

      if (response.status >= 400) {
        return { error: `arXiv API error: ${response.status}`, total: 0, articles: [], source: "arxiv" };
      }

      const parser = new DOMParser();
      const doc = parser.parseFromString(response.responseText, "text/xml");
      const entries = doc.querySelectorAll("entry");

      const articles = Array.from<Element>(entries).map((entry) => {
        const title = (entry.querySelector("title")?.textContent || "").replace(/\s+/g, " ").trim();
        const authors = Array.from<Element>(entry.querySelectorAll("author > name"))
          .map(el => el.textContent?.trim() || "")
          .filter(Boolean)
          .join(", ");
        const abstract = (entry.querySelector("summary")?.textContent || "").replace(/\s+/g, " ").trim();
        const published = entry.querySelector("published")?.textContent || "";
        const year = published ? new Date(published).getFullYear() : "";
        const id = entry.querySelector("id")?.textContent || "";

        const pdfLink = entry.querySelector('link[title="pdf"]');
        const pdfUrl = pdfLink?.getAttribute("href") || "";

        const doiEl = entry.querySelector("doi");
        const doi = doiEl?.textContent || "";

        return {
          title,
          authors,
          year,
          abstract,
          doi,
          url: id || "",
          pdfUrl,
          citationCount: 0,
          source: "arxiv" as const,
        };
      });

      return {
        total: parseInt(doc.querySelector("opensearch:totalResults")?.textContent || "0", 10),
        returned: articles.length,
        source: "arxiv",
        articles,
      };
    } catch (e: any) {
      return { error: `arXiv search failed: ${e.message}`, total: 0, articles: [], source: "arxiv" };
    }
  },

  async searchBiorxiv(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      const url = `https://api.biorxiv.org/details/biorxiv/${encodeURIComponent(args.query)}/0/${maxResults}`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: { "Accept": "application/json" },
        timeout: 30000,
      } as any);

      if (response.status >= 400) {
        return { error: `bioRxiv API error: ${response.status}`, total: 0, articles: [], source: "biorxiv" };
      }

      const data = JSON.parse(response.responseText);
      const messages = data.messages || [];
      const total = data.total || 0;
      const papers = data.collection || [];

      if (messages.length > 0 && messages[0].status === "error") {
        return { error: messages[0].content || "bioRxiv search error", total: 0, articles: [], source: "biorxiv" };
      }

      const articles = papers.map((paper: any) => {
        const doi = paper.doi || "";
        const version = paper.version || "1";
        const pdfUrl = doi
          ? `https://www.biorxiv.org/content/${doi}v${version}.full.pdf`
          : "";

        return {
          title: paper.title || "",
          authors: paper.authors || "",
          year: paper.date ? new Date(paper.date).getFullYear() : "",
          abstract: paper.abstract || "",
          doi,
          url: doi ? `https://doi.org/${doi}` : "",
          pdfUrl,
          citationCount: 0,
          source: "biorxiv" as const,
        };
      });

      return { total, returned: articles.length, source: "biorxiv", articles };
    } catch (e: any) {
      return { error: `bioRxiv search failed: ${e.message}`, total: 0, articles: [], source: "biorxiv" };
    }
  },

  async searchCORE(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 20);
    try {
      const url = `https://api.core.ac.uk/v3/search/works?q=${encodeURIComponent(args.query)}&limit=${maxResults}`;

      const headers: Record<string, string> = { "Accept": "application/json" };
      const coreApiKey = getPrefDynamic("apis.core.apiKey") as string;
      if (coreApiKey) {
        headers["Authorization"] = `Bearer ${coreApiKey}`;
      }

      const response = await Zotero.HTTP.request("GET", url, {
        headers,
        timeout: 30000,
      } as any);

      if (response.status === 401 || response.status === 403) {
        return {
          error: "CORE API requires a free API key. Register at https://core.ac.uk/services/api to get one. Set it in preferences.",
          total: 0,
          articles: [],
          source: "core",
        };
      }

      if (response.status >= 400) {
        return { error: `CORE API error: ${response.status}`, total: 0, articles: [], source: "core" };
      }

      const data = JSON.parse(response.responseText);
      const results = data.results || [];

      const articles = results.map((item: any) => {
        const authors = (item.authors || [])
          .map((a: any) => a.name || `${a.given || ""} ${a.family || ""}`.trim())
          .filter(Boolean)
          .join(", ");

        return {
          title: item.title || "",
          authors,
          year: item.yearPublished || item.publishedDate?.substring(0, 4) || "",
          abstract: item.description || item.abstract || "",
          doi: item.doi || "",
          url: item.sourceFulltextUrls?.[0] || item.downloadUrl || item.url || "",
          pdfUrl: item.downloadUrl || "",
          oaUrl: item.downloadUrl || item.sourceFulltextUrls?.[0] || "",
          citationCount: 0,
          source: "core" as const,
        };
      });

      return {
        total: data.totalCount || data.totalHits || results.length,
        returned: articles.length,
        source: "core",
        articles,
      };
    } catch (e: any) {
      return { error: `CORE search failed: ${e.message}`, total: 0, articles: [], source: "core" };
    }
  },

  async searchEuropePMC(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      const url = `https://www.ebi.ac.uk/europepmc/webservices/rest/search?query=${encodeURIComponent(args.query)}&resultType=core&format=json&pageSize=${maxResults}`;

      const response = await Zotero.HTTP.request("GET", url, {
        headers: { "Accept": "application/json" },
        timeout: 30000,
      } as any);

      if (response.status >= 400) {
        return { error: `Europe PMC API error: ${response.status}`, total: 0, articles: [], source: "europe-pmc" };
      }

      const data = JSON.parse(response.responseText);
      const resultList = data.resultList?.result || [];

      const articles = resultList.map((item: any) => {
        let pdfUrl = "";
        const ftUrls = item.fullTextUrlList?.fullTextUrl || [];
        for (const ft of ftUrls) {
          if (ft.documentStyle === "pdf") {
            pdfUrl = ft.url || "";
            break;
          }
        }
        if (!pdfUrl && item.pmcid) {
          pdfUrl = `https://www.ncbi.nlm.nih.gov/pmc/articles/${item.pmcid}/pdf/`;
        }

        return {
          title: item.title || "",
          authors: item.authorString || "",
          year: item.pubYear || "",
          abstract: item.abstractText || "",
          doi: item.doi || "",
          url: item.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${item.pmid}/` : (item.doi ? `https://doi.org/${item.doi}` : ""),
          pdfUrl,
          oaUrl: pdfUrl || "",
          citationCount: item.citationCount || 0,
          isOpenAccess: item.isOpenAccess === "Y",
          source: "europe-pmc" as const,
        };
      });

      return {
        total: parseInt(data.hitCount || "0", 10),
        returned: articles.length,
        source: "europe-pmc",
        articles,
      };
    } catch (e: any) {
      return { error: `Europe PMC search failed: ${e.message}`, total: 0, articles: [], source: "europe-pmc" };
    }
  },

  async searchDimensions(args: { query: string; maxResults?: number }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    try {
      const apiKey = getPrefDynamic("apis.dimensions.apiKey") as string;
      if (!apiKey) {
        return { error: "Dimensions API requires an API key. Set it in preferences.", total: 0, articles: [], source: "dimensions" };
      }

      const dsl = JSON.stringify({
        type: "documents",
        include_fields: ["title", "authors", "year", "abstract", "doi", "link", "times_cited"],
        limit: maxResults,
        search_documents: args.query,
      });

      const resp = await Zotero.HTTP.request("POST", "https://api.dimensions.ai/dsl/v2", {
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${apiKey}`,
        },
        body: dsl,
        timeout: 30000,
      } as any);

      if (resp.status >= 400) {
        return { error: `Dimensions API error: ${resp.status}`, total: 0, articles: [], source: "dimensions" };
      }

      const data = JSON.parse(resp.responseText);
      const docs = data.documents || [];

      const articles = docs.map((doc: any) => ({
        title: doc.title || "",
        authors: (doc.authors || [])
          .map((a: any) => a.first_name ? `${a.first_name} ${a.last_name}` : a.full_name)
          .filter(Boolean)
          .join(", "),
        year: doc.year || "",
        abstract: doc.abstract || "",
        doi: doc.doi || "",
        url: doc.link || "",
        citationCount: doc.times_cited || 0,
        source: "dimensions" as const,
      }));

      return { total: docs.length, returned: articles.length, source: "dimensions", articles };
    } catch (e: any) {
      return { error: `Dimensions search failed: ${e.message}`, total: 0, articles: [], source: "dimensions" };
    }
  },

  async searchWeb(args: { query: string; provider?: string; maxResults?: number }): Promise<any> {
    // Dynamic import to avoid issues at load time
    const webSearch = (await import("../../search/WebSearchProvider")).default;
    return webSearch.search(args);
  },

  // === Unified Academic Search ===

  async callSearchAPI(source: string, query: string, year?: string, limit?: number, filters?: { author?: string; journal?: string; sort?: string }): Promise<any> {
    switch (source) {
      case "openalex": return this.searchOpenAlex({ query, year, maxResults: limit, author: filters?.author, journal: filters?.journal, sort: filters?.sort });
      case "semantic-scholar": return this.searchSemanticScholar(query, year, limit, filters);
      case "crossref": return this.searchCrossRef(query, year, limit, filters);
      case "arxiv": return this.searchArxiv({ query, maxResults: limit, author: filters?.author, sort: filters?.sort });
      case "biorxiv": return this.searchBiorxiv({ query, maxResults: limit });
      case "core": return this.searchCORE({ query, maxResults: limit });
      case "europe-pmc": return this.searchEuropePMC({ query, maxResults: limit });
      case "dimensions": return this.searchDimensions({ query, maxResults: limit });
      default: return { articles: [] };
    }
  },

  deduplicateArticles(articles: any[]): any[] {
    const seen = new Map<string, any>();

    for (const article of articles) {
      if (article.doi) {
        const key = article.doi.toLowerCase().trim();
        if (!seen.has(key)) {
          seen.set(key, article);
        } else {
          this.mergeArticleInfo(seen.get(key)!, article);
        }
        continue;
      }

      const titleKey = article.title.toLowerCase().replace(/[^a-z0-9]/g, "");
      if (titleKey.length < 10) continue;
      if (!seen.has(titleKey)) {
        seen.set(titleKey, article);
      } else {
        this.mergeArticleInfo(seen.get(titleKey)!, article);
      }
    }

    return Array.from(seen.values());
  },

  mergeArticleInfo(target: any, source: any): void {
    if (!target.abstract && source.abstract) target.abstract = source.abstract;
    if (!target.pdfUrl && source.pdfUrl) target.pdfUrl = source.pdfUrl;
    if (!target.oaUrl && source.oaUrl) target.oaUrl = source.oaUrl;
    if (!target.citationCount && source.citationCount) target.citationCount = source.citationCount;
    if (!target.doi && source.doi) target.doi = source.doi;
    if (!target.sources) target.sources = [target.source];
    if (!target.sources.includes(source.source)) target.sources.push(source.source);
  },

  async searchAcademicLiterature(args: {
    query: string;
    year?: string;
    maxResults?: number;
    sources?: string[];
    author?: string;
    journal?: string;
    sort?: string;
  }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 20, 50);
    const perApi = Math.min(Math.ceil(maxResults / 3), 10);

    const allSources = ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions"];
    const sources = args.sources?.length
      ? args.sources.filter((s) => allSources.includes(s))
      : allSources;

    const filters = { author: args.author, journal: args.journal, sort: args.sort };

    const promises = sources.map((source) =>
      this.callSearchAPI(source, args.query, args.year, perApi, filters).catch(() => ({ articles: [] as any[] }))
    );
    const results = await Promise.allSettled(promises);

    const allArticles: any[] = [];
    for (const result of results) {
      if (result.status === "fulfilled" && result.value?.articles) {
        allArticles.push(...result.value.articles);
      }
    }

    const deduped = this.deduplicateArticles(allArticles);
    const articles = deduped.slice(0, maxResults);

    return {
      total: deduped.length,
      returned: articles.length,
      sourcesSearched: sources.length,
      articles,
      note: `Searched ${sources.length} databases, ${allArticles.length} total results, ${deduped.length} after deduplication`,
    };
  },

  // === Research & Discovery ===

  async getCitationChain(args: {
    doi?: string;
    paperTitle?: string;
    direction?: "references" | "citations" | "both";
    maxResults?: number;
  }): Promise<any> {
    const direction = args.direction || "both";
    const maxResults = Math.min(args.maxResults || 20, 50);

    let paperId = "";
    if (args.doi) {
      paperId = `DOI:${args.doi.trim().replace(/^https?:\/\/doi\.org\//, "")}`;
    } else if (args.paperTitle) {
      // Search for paper first to get its ID
      try {
        const searchUrl = `https://api.semanticscholar.org/graph/v1/paper/search?query=${encodeURIComponent(args.paperTitle)}&limit=1&fields=paperId,externalIds`;
        const resp = await Zotero.HTTP.request("GET", searchUrl, {
          headers: { "Accept": "application/json" },
        } as any);
        if (resp.status >= 400) {
          return { error: `Search failed: ${resp.status}` };
        }
        const data = JSON.parse(resp.responseText);
        if (!data.data || data.data.length === 0) {
          return { error: "Paper not found on Semantic Scholar" };
        }
        paperId = data.data[0].paperId;
      } catch (e: any) {
        return { error: `Paper lookup failed: ${e.message}` };
      }
    } else {
      return { error: "Provide either 'doi' or 'paperTitle'" };
    }

    const result: any = { paperId, direction };

    try {
      if (direction === "references" || direction === "both") {
        const refUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/references?limit=${maxResults}&fields=paperId,title,authors,year,externalIds,citationCount`;
        const refResp = await Zotero.HTTP.request("GET", refUrl, {
          headers: { "Accept": "application/json" },
        } as any);
        if (refResp.status < 400) {
          const refData = JSON.parse(refResp.responseText);
          result.references = (refData.data || []).map((r: any) => ({
            title: r.citedPaper?.title || "",
            authors: (r.citedPaper?.authors || []).map((a: any) => a.name).join(", "),
            year: r.citedPaper?.year,
            doi: r.citedPaper?.externalIds?.DOI || "",
            citationCount: r.citedPaper?.citationCount || 0,
          }));
          result.referenceCount = refData.data?.length || 0;
        }
      }

      if (direction === "citations" || direction === "both") {
        const citeUrl = `https://api.semanticscholar.org/graph/v1/paper/${paperId}/citations?limit=${maxResults}&fields=paperId,title,authors,year,externalIds,citationCount`;
        const citeResp = await Zotero.HTTP.request("GET", citeUrl, {
          headers: { "Accept": "application/json" },
        } as any);
        if (citeResp.status < 400) {
          const citeData = JSON.parse(citeResp.responseText);
          result.citations = (citeData.data || []).map((r: any) => ({
            title: r.citingPaper?.title || "",
            authors: (r.citingPaper?.authors || []).map((a: any) => a.name).join(", "),
            year: r.citingPaper?.year,
            doi: r.citingPaper?.externalIds?.DOI || "",
            citationCount: r.citingPaper?.citationCount || 0,
          }));
          result.citationCount = citeData.data?.length || 0;
        }
      }

      // Check which papers already exist in the Zotero library
      const allDois = [
        ...(result.references || []).map((r: any) => r.doi),
        ...(result.citations || []).map((r: any) => r.doi),
      ].filter(Boolean);

      if (allDois.length > 0) {
        const inLibrary: string[] = [];
        for (const doi of allDois) {
          const s = new Zotero.Search();
          s.addCondition("DOI", "is", doi);
          const ids = await s.search();
          if (ids.length > 0) inLibrary.push(doi);
        }
        result.alreadyInLibrary = inLibrary;
      }

      return result;
    } catch (e: any) {
      return { error: `Citation chain failed: ${e.message}` };
    }
  },

  async sortByRelevance(args: { question: string; collectionId?: number; itemIds?: number[]; topK?: number }): Promise<any> {
    const topK = args.topK || 20;
    let itemIds = args.itemIds || [];

    // If collection specified, get items from it
    if (args.collectionId && itemIds.length === 0) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = collection.getChildItems()
        .map((item: any) => item.id || item)
        .filter((id: any) => {
          const item = Zotero.Items.get(id);
          return item && !item.isNote() && !item.isAttachment();
        });
    }

    if (itemIds.length === 0) {
      return { error: "No items to sort" };
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await EmbeddingsManager.embedText(args.question);
    } catch (e: any) {
      return { error: `Failed to embed question: ${e.message}` };
    }

    const model = "text-embedding-3-small";
    const stored = await EmbeddingStore.getEmbeddingsForItems(itemIds, model);

    if (stored.length > 0) {
      const cosineSim = (a: number[], b: number[]): number => {
        let dot = 0, normA = 0, normB = 0;
        for (let i = 0; i < a.length; i++) {
          dot += a[i] * b[i]; normA += a[i] * a[i]; normB += b[i] * b[i];
        }
        return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
      };

      const scored = stored.map((entry) => ({
        itemId: entry.itemId,
        similarity: cosineSim(queryEmbedding, entry.embedding),
      }));
      scored.sort((a, b) => b.similarity - a.similarity);

      const ranked = scored.slice(0, topK).map((s, i) => {
        const item = Zotero.Items.get(s.itemId);
        return {
          rank: i + 1,
          itemId: s.itemId,
          title: item?.getField("title") || "",
          firstCreator: item?.getField("firstCreator") || "",
          date: item?.getField("date") || "",
          relevance: Math.round(s.similarity * 100),
        };
      });

      return { total: itemIds.length, ranked, method: "embedding" };
    }

    // Fallback: use title+abstract for keyword matching
    const items = itemIds.map((id: number) => Zotero.Items.get(id)).filter(Boolean);
    const keywords = args.question.toLowerCase().split(/\s+/).filter((w: string) => w.length > 2);

    const scored = items.map((item: any) => {
      const text = `${item.getField("title") || ""} ${item.getField("abstractNote") || ""}`.toLowerCase();
      const score = keywords.reduce((acc: number, kw: string) => acc + (text.includes(kw) ? 1 : 0), 0);
      return { item, score };
    });

    scored.sort((a, b) => b.score - a.score);

    const ranked = scored.slice(0, topK).filter((s) => s.score > 0).map((s, i) => ({
      rank: i + 1,
      itemId: s.item.id,
      title: s.item.getField("title") || "",
      firstCreator: s.item.getField("firstCreator") || "",
      date: s.item.getField("date") || "",
      relevance: Math.round((s.score / keywords.length) * 100),
    }));

    return { total: itemIds.length, ranked, method: "keyword" };
  },

  async searchAnnotations(args: { query: string; collectionId?: number; itemIds?: number[]; topK?: number }): Promise<any> {
    const topK = args.topK || 15;
    let itemIds = args.itemIds || [];

    if (args.collectionId && itemIds.length === 0) {
      const collection = await Zotero.Collections.getAsync(args.collectionId);
      if (!collection) throw new Error(`Collection ${args.collectionId} not found`);
      itemIds = collection.getChildItems().map((item: any) => item.id || item);
    }

    if (itemIds.length === 0) {
      // Search all library items with PDFs
      const s = new Zotero.Search();
      s.addCondition("itemType", "is", "journalArticle");
      const ids = await s.search();
      itemIds = ids.slice(0, 100);
    }

    const allAnnotations: Array<{ id: number; text: string; itemId: number; pageLabel?: string; comment?: string }> = [];
    for (const itemId of itemIds) {
      try {
        const annResult = await this.getAnnotations({ itemId });
        for (const ann of annResult.annotations) {
          if (ann.text && ann.text.trim()) {
            allAnnotations.push({
              id: ann.id, text: ann.text, itemId,
              pageLabel: ann.pageLabel, comment: ann.comment,
            });
          }
        }
      } catch { /* skip */ }
    }

    if (allAnnotations.length === 0) {
      return { total: 0, annotations: [], note: "No annotations found" };
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await EmbeddingsManager.embedText(args.query);
    } catch (e: any) {
      const keywords = args.query.toLowerCase().split(/\s+/).filter((w) => w.length > 2);
      const matched = allAnnotations
        .map((ann) => {
          const text = `${ann.text} ${ann.comment || ""}`.toLowerCase();
          const score = keywords.reduce((acc, kw) => acc + (text.includes(kw) ? 1 : 0), 0);
          return { ...ann, score };
        })
        .filter((a) => a.score > 0)
        .sort((a, b) => b.score - a.score)
        .slice(0, topK);

      return { total: allAnnotations.length, method: "keyword", annotations: matched };
    }

    // Semantic search with embeddings
    const results: Array<{ ann: typeof allAnnotations[0]; similarity: number }> = [];
    for (const ann of allAnnotations) {
      try {
        const emb = await EmbeddingsManager.embedText(ann.text.slice(0, 500));
        let dot = 0, normA = 0, normB = 0;
        for (let i = 0; i < emb.length; i++) {
          dot += emb[i] * queryEmbedding[i];
          normA += emb[i] * emb[i];
          normB += queryEmbedding[i] * queryEmbedding[i];
        }
        const similarity = dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
        results.push({ ann, similarity });
      } catch { /* skip */ }
    }

    results.sort((a, b) => b.similarity - a.similarity);
    const topResults = results.slice(0, topK).filter((r) => r.similarity >= 0.4);

    const annotations = topResults.map((r) => {
      const item = Zotero.Items.get(r.ann.itemId);
      return {
        text: r.ann.text,
        comment: r.ann.comment || "",
        pageLabel: r.ann.pageLabel || "",
        similarity: Math.round(r.similarity * 100),
        paperTitle: item?.getField("title") || "",
        paperAuthor: item?.getField("firstCreator") || "",
        itemId: r.ann.itemId,
      };
    });

    return { total: allAnnotations.length, method: "semantic", annotations };
  },

  async draftReview(args: { collectionId: number; topic?: string; structure?: string; maxPapers?: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length === 0) {
      return { error: "Collection is empty" };
    }

    const maxPapers = args.maxPapers || 50;
    const papers = childIds.slice(0, maxPapers).map((id: number) => {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) return null;
      return {
        id: item.id,
        title: item.getField("title") || "",
        authors: item.getField("firstCreator") || "",
        year: item.getField("date") || "",
        abstract: item.getField("abstractNote") || "",
        publicationTitle: item.getField("publicationTitle") || "",
        doi: item.getField("DOI") || "",
        tags: item.getTags().map((t: any) => t.tag),
      };
    }).filter(Boolean);

    // Extract common themes from tags
    const tagCounts: Record<string, number> = {};
    for (const paper of papers) {
      for (const tag of paper.tags) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
      }
    }
    const commonTags = Object.entries(tagCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 20)
      .map(([tag, count]) => ({ tag, count }));

    const yearCounts: Record<string, number> = {};
    for (const paper of papers) {
      const year = (paper.year || "").slice(0, 4);
      if (year && /^\d{4}$/.test(year)) {
        yearCounts[year] = (yearCounts[year] || 0) + 1;
      }
    }
    const timeline = Object.entries(yearCounts)
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([year, count]) => ({ year, count }));

    return {
      collectionName: collection.name,
      topic: args.topic || collection.name,
      totalPapers: papers.length,
      papers,
      commonTags,
      timeline,
      structure: args.structure || "chronological",
      instruction: "Based on the provided papers, draft a literature review. Organize by theme or chronology. Include proper citations (Author, Year). Cover: introduction, methodology trends, key findings, gaps, and conclusion.",
    };
  },

  async findResearchGaps(args: { collectionId: number; researchArea?: string; maxPapers?: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length < 3) {
      return { error: "Need at least 3 papers to analyze gaps" };
    }

    const maxPapers = args.maxPapers || 50;
    const papers = childIds.slice(0, maxPapers).map((id: number) => {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) return null;
      return {
        id: item.id,
        title: item.getField("title") || "",
        abstract: item.getField("abstractNote") || "",
        tags: item.getTags().map((t: any) => t.tag),
        year: (item.getField("date") || "").slice(0, 4),
      };
    }).filter(Boolean);

    // Analyze tag/method coverage
    const tagCounts: Record<string, number> = {};
    const tagPapers: Record<string, string[]> = {};
    for (const paper of papers) {
      for (const tag of paper.tags) {
        tagCounts[tag] = (tagCounts[tag] || 0) + 1;
        if (!tagPapers[tag]) tagPapers[tag] = [];
        tagPapers[tag].push(paper.title);
      }
    }

    // Find rare tags (potential gaps) vs dominant tags (well-covered areas)
    const wellCovered = Object.entries(tagCounts)
      .filter(([, count]) => count >= 3)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10)
      .map(([tag, count]) => ({ tag, count, papers: tagPapers[tag] }));

    const underExplored = Object.entries(tagCounts)
      .filter(([, count]) => count === 1)
      .slice(0, 10)
      .map(([tag]) => ({ tag, paper: tagPapers[tag][0] }));

    const years = papers.map((p) => p.year).filter((y) => /^\d{4}$/.test(y)).sort();
    const yearRange = years.length >= 2 ? `${years[0]}-${years[years.length - 1]}` : "N/A";

    return {
      collectionName: collection.name,
      researchArea: args.researchArea || collection.name,
      totalPapers: papers.length,
      yearRange,
      wellCoveredAreas: wellCovered,
      underExploredTags: underExplored,
      papers: papers.map((p) => ({ title: p.title, year: p.year, tags: p.tags })),
      instruction: "Analyze the provided papers to identify research gaps. Consider: (1) What topics are well-studied vs barely touched? (2) What methods dominate and what alternatives are missing? (3) What contradictions exist between findings? (4) What populations, contexts, or variables are overlooked? Provide specific, actionable research gap suggestions with evidence.",
    };
  },

  async generateHypotheses(args: { collectionId: number; researchArea?: string; maxPapers?: number }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length < 2) {
      return { error: "Need at least 2 papers to generate hypotheses" };
    }

    const maxPapers = args.maxPapers || 30;
    const papers = childIds.slice(0, maxPapers).map((id: number) => {
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) return null;
      return {
        id: item.id,
        title: item.getField("title") || "",
        authors: item.getField("firstCreator") || "",
        year: (item.getField("date") || "").slice(0, 4),
        abstract: item.getField("abstractNote") || "",
        tags: item.getTags().map((t: any) => t.tag),
      };
    }).filter(Boolean);

    // Find conflicting findings — papers with overlapping tags but different years
    const tagPairs: Array<{ tag1: string; tag2: string; count: number }> = [];
    const tagSet = new Set<string>();
    for (const paper of papers) {
      for (const tag of paper.tags) tagSet.add(tag);
    }
    const tagsList = Array.from(tagSet);
    for (let i = 0; i < tagsList.length; i++) {
      for (let j = i + 1; j < Math.min(tagsList.length, i + 20); j++) {
        const count = papers.filter(
          (p) => p.tags.includes(tagsList[i]) && p.tags.includes(tagsList[j])
        ).length;
        if (count >= 2) {
          tagPairs.push({ tag1: tagsList[i], tag2: tagsList[j], count });
        }
      }
    }
    tagPairs.sort((a, b) => b.count - a.count);

    return {
      collectionName: collection.name,
      researchArea: args.researchArea || collection.name,
      totalPapers: papers.length,
      papers: papers.map((p) => ({
        title: p.title, authors: p.authors, year: p.year,
        abstract: p.abstract.slice(0, 300), tags: p.tags.slice(0, 5),
      })),
      relatedTopics: tagPairs.slice(0, 10),
      instruction: "Based on the provided literature, generate 3-5 testable research hypotheses. For each hypothesis: (1) State it clearly, (2) Explain the theoretical basis from existing literature, (3) Identify the research gap it addresses, (4) Suggest a feasible experimental design. Use proper citations (Author, Year).",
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

  async batchUpdateItemFields(args: { updates: Array<{ itemId: number; field: string; value: string }> }): Promise<any> {
    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];
    const results: any[] = [];
    await Zotero.DB.executeTransaction(async () => {
      for (const update of args.updates) {
        try {
          if (!validFields.includes(update.field)) {
            results.push({ itemId: update.itemId, field: update.field, success: false, error: `Invalid field: ${update.field}` });
            continue;
          }
          const item = await Zotero.Items.getAsync(update.itemId);
          if (!item) {
            results.push({ itemId: update.itemId, field: update.field, success: false, error: "Item not found" });
            continue;
          }
          item.setField(update.field, update.value);
          // Use save() not saveTx() — we're already inside executeTransaction
          await item.save();
          results.push({ itemId: update.itemId, field: update.field, value: update.value, success: true });
        } catch (e: any) {
          results.push({ itemId: update.itemId, field: update.field, success: false, error: e.message });
        }
      }
    });
    return {
      total: args.updates.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchUpdateTags(args: { itemIds: number[]; action: "add" | "remove"; tags: string[] }): Promise<any> {
    const results: any[] = [];

    await Zotero.DB.executeTransaction(async () => {
      for (const itemId of args.itemIds) {
        try {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            results.push({ itemId, success: false, error: "Item not found" });
            continue;
          }

          if (args.action === "add") {
            for (const tag of args.tags) {
              item.addTag(tag);
            }
          } else {
            for (const tag of args.tags) {
              item.removeTag(tag);
            }
          }
          // Use save() not saveTx() — we're already inside executeTransaction
          await item.save();
          results.push({ itemId, success: true });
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

  // ==================== Reader Copilot ====================

  /**
   * Explain selected text in the context of its parent paper.
   * Returns paper metadata + nearby annotations as context for the LLM.
   */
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
  async crossPaperQA(args: { question: string; collectionId: number; topK?: number }): Promise<any> {
    const topK = args.topK || 10;

    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length === 0) {
      return { error: "Collection is empty", passages: [] };
    }

    let queryEmbedding: number[];
    try {
      queryEmbedding = await EmbeddingsManager.embedText(args.question);
    } catch (e: any) {
      return { error: `Failed to embed question: ${e.message}` };
    }

    // Get embeddings for collection items
    const model = "text-embedding-3-small";
    const stored = await EmbeddingStore.getEmbeddingsForItems(childIds, model);

    if (stored.length === 0) {
      return { error: "No embeddings found for this collection. Please build the Q&A index first." };
    }

    const cosineSim = (a: number[], b: number[]): number => {
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
    };

    const scored = stored.map((entry) => ({
      itemId: entry.itemId,
      searchText: entry.searchText || "",
      similarity: cosineSim(queryEmbedding, entry.embedding),
    }));

    scored.sort((a, b) => b.similarity - a.similarity);
    const topPassages = scored.slice(0, topK).filter((p) => p.similarity >= 0.5);

    const passages = topPassages.map((p) => {
      try {
        const item = Zotero.Items.get(p.itemId);
        return {
          itemId: p.itemId,
          title: item?.getField("title") || "Unknown",
          firstCreator: item?.getField("firstCreator") || "",
          date: item?.getField("date") || "",
          searchText: p.searchText,
          similarity: Math.round(p.similarity * 100) / 100,
        };
      } catch {
        return { itemId: p.itemId, searchText: p.searchText, similarity: p.similarity };
      }
    });

    return { totalItems: childIds.length, retrievedPassages: passages.length, passages };
  },

  async comparePapers(args: { itemId1: number; itemId2: number; aspect?: string }): Promise<any> {
    const [item1, item2] = await Promise.all([
      this.getItem({ itemId: args.itemId1 }),
      this.getItem({ itemId: args.itemId2 }),
    ]);

    const [ann1, ann2] = await Promise.all([
      this.getAnnotations({ itemId: args.itemId1 }).catch(() => ({ total: 0, annotations: [] as any[] })),
      this.getAnnotations({ itemId: args.itemId2 }).catch(() => ({ total: 0, annotations: [] as any[] })),
    ]);

    return {
      aspect: args.aspect || "overall",
      paper1: { ...item1, annotationCount: ann1.total },
      paper2: { ...item2, annotationCount: ann2.total },
      paper1Annotations: ann1.annotations.slice(0, 20),
      paper2Annotations: ann2.annotations.slice(0, 20),
    };
  },

  async clusterAnnotations(args: { itemIds: number[]; similarityThreshold?: number; maxClusters?: number }): Promise<any> {
    const threshold = args.similarityThreshold ?? 0.7;
    const maxClusters = args.maxClusters ?? 8;

    const allAnnotations: Array<{ id: number; text: string; itemId: number; pageLabel?: string }> = [];
    for (const itemId of args.itemIds) {
      try {
        const result = await this.getAnnotations({ itemId });
        for (const ann of result.annotations) {
          if (ann.text && ann.text.trim()) {
            allAnnotations.push({
              id: ann.id,
              text: ann.text,
              itemId,
              pageLabel: ann.pageLabel,
            });
          }
        }
      } catch {
      }
    }

    if (allAnnotations.length === 0) {
      return { totalAnnotations: 0, clusters: [] };
    }

    // Generate embeddings for each annotation
    const embeddings: number[][] = [];
    for (const ann of allAnnotations) {
      try {
        const emb = await EmbeddingsManager.embedText(ann.text.slice(0, 500));
        embeddings.push(emb);
      } catch {
        embeddings.push([]);
      }
    }

    const valid = allAnnotations
      .map((ann, i) => ({ ann, emb: embeddings[i] }))
      .filter((x) => x.emb.length > 0);

    if (valid.length === 0) {
      return { totalAnnotations: allAnnotations.length, clusters: [], error: "Failed to generate embeddings" };
    }

    const cosineSim = (a: number[], b: number[]): number => {
      let dot = 0, normA = 0, normB = 0;
      for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i];
        normA += a[i] * a[i];
        normB += b[i] * b[i];
      }
      return dot / (Math.sqrt(normA) * Math.sqrt(normB) + 1e-8);
    };

    let clusters: Array<{ indices: number[] }> = valid.map((_, i) => ({ indices: [i] }));

    while (clusters.length > maxClusters) {
      let bestSim = -1, bestI = 0, bestJ = 1;
      for (let i = 0; i < clusters.length; i++) {
        for (let j = i + 1; j < clusters.length; j++) {
          let totalSim = 0, count = 0;
          for (const ci of clusters[i].indices) {
            for (const cj of clusters[j].indices) {
              totalSim += cosineSim(valid[ci].emb, valid[cj].emb);
              count++;
            }
          }
          const avgSim = totalSim / count;
          if (avgSim > bestSim) {
            bestSim = avgSim;
            bestI = i;
            bestJ = j;
          }
        }
      }

      if (bestSim < threshold) break;

      clusters[bestI].indices.push(...clusters[bestJ].indices);
      clusters.splice(bestJ, 1);
    }

    // Build result with enriched annotations
    const result = clusters.map((cluster, idx) => {
      const clusterAnns = cluster.indices.map((i) => {
        const v = valid[i];
        const item = Zotero.Items.get(v.ann.itemId);
        return {
          id: v.ann.id,
          text: v.ann.text,
          itemId: v.ann.itemId,
          pageLabel: v.ann.pageLabel,
          paperTitle: item?.getField("title") || "",
        };
      });

      // Simple label: first 50 chars of most central annotation
      const label = clusterAnns.length > 0
        ? clusterAnns[0].text.slice(0, 80) + (clusterAnns[0].text.length > 80 ? "..." : "")
        : `Cluster ${idx + 1}`;

      return {
        id: idx + 1,
        label,
        size: clusterAnns.length,
        annotations: clusterAnns,
      };
    });

    return { totalAnnotations: allAnnotations.length, clusterCount: result.length, clusters: result };
  },

  /**
   * Synthesize annotations from a collection into a structured note.
   */
  async synthesizeNotes(args: { collectionId: number; noteTitle?: string; includeComparison?: boolean }): Promise<any> {
    const collection = await Zotero.Collections.getAsync(args.collectionId);
    if (!collection) throw new Error(`Collection ${args.collectionId} not found`);

    const childIds = collection.getChildItems().map((item: any) => item.id || item);
    if (childIds.length === 0) {
      return { error: "Collection is empty" };
    }

    const clusterResult = await this.clusterAnnotations({
      itemIds: childIds,
      similarityThreshold: 0.65,
      maxClusters: 10,
    });

    if (clusterResult.clusters.length === 0) {
      return { error: "No annotations found in this collection" };
    }

    // Build structured context for the LLM to generate a note
    const collectionName = collection.name;
    const noteTitle = args.noteTitle || `${collectionName} - Annotation Synthesis`;

    const sectionContexts = clusterResult.clusters.map((cluster: any) => {
      const grouped: Record<number, any[]> = {};
      for (const ann of cluster.annotations) {
        if (!grouped[ann.itemId]) grouped[ann.itemId] = [];
        grouped[ann.itemId].push(ann);
      }

      const byPaper = Object.entries(grouped).map(([itemId, anns]) => {
        const item = Zotero.Items.get(Number(itemId));
        return {
          paper: item ? `${item.getField("firstCreator")} (${item.getField("date")})` : "Unknown",
          annotations: anns.map((a: any) => a.text),
        };
      });

      return {
        topic: cluster.label,
        annotationCount: cluster.size,
        byPaper,
      };
    });

    return {
      collectionName,
      noteTitle,
      totalAnnotations: clusterResult.totalAnnotations,
      clusterCount: clusterResult.clusterCount,
      sections: sectionContexts,
      instruction: "Use this data to generate a structured HTML note. Create sections for each topic cluster. Under each section, list key findings from each paper with proper attribution.",
    };
  },

  // ========================================================================
  // ========================================================================

  async taskCreate(args: {
    title: string;
    description?: string;
    priority?: "low" | "medium" | "high" | "urgent";
    tags?: string[];
    dueDate?: number;
    estimatedMinutes?: number;
  }): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const task = await TaskManager.create({
      title: args.title,
      description: args.description,
      priority: args.priority,
      tags: args.tags,
      dueDate: args.dueDate,
      estimatedMinutes: args.estimatedMinutes,
    });

    return {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        createdAt: task.createdAt,
      },
    };
  },

  async taskList(args: {
    status?: ("pending" | "in_progress" | "completed" | "failed" | "cancelled")[];
    priority?: ("low" | "medium" | "high" | "urgent")[];
    tags?: string[];
    searchQuery?: string;
    includeCompleted?: boolean;
    limit?: number;
  }): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const tasks = await TaskManager.list({
      status: args.status,
      priority: args.priority,
      tags: args.tags,
      searchQuery: args.searchQuery,
      includeCompleted: args.includeCompleted ?? false,
      limit: args.limit || 20,
      sortBy: "created_at",
      sortOrder: "desc",
    });

    return {
      total: tasks.length,
      tasks: tasks.map((t: TaskData) => ({
        id: t.id,
        title: t.title,
        description: t.description,
        status: t.status,
        priority: t.priority,
        tags: t.tags,
        dueDate: t.dueDate,
        createdAt: t.createdAt,
        updatedAt: t.updatedAt,
      })),
    };
  },

  async taskGet(args: { taskId: string }): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const task = await TaskManager.get(args.taskId);

    if (!task) {
      return {
        success: false,
        error: "Task not found",
      };
    }

    return {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        description: task.description,
        status: task.status,
        priority: task.priority,
        tags: task.tags,
        dueDate: task.dueDate,
        estimatedMinutes: task.estimatedMinutes,
        actualMinutes: task.actualMinutes,
        createdAt: task.createdAt,
        updatedAt: task.updatedAt,
        completedAt: task.completedAt,
      },
    };
  },

  async taskUpdate(args: {
    taskId: string;
    title?: string;
    description?: string;
    status?: "pending" | "in_progress" | "completed" | "failed" | "cancelled";
    priority?: "low" | "medium" | "high" | "urgent";
    tags?: string[];
    dueDate?: number;
    estimatedMinutes?: number;
    actualMinutes?: number;
  }): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const updateData: any = {};
    if (args.title !== undefined) updateData.title = args.title;
    if (args.description !== undefined) updateData.description = args.description;
    if (args.status !== undefined) updateData.status = args.status;
    if (args.priority !== undefined) updateData.priority = args.priority;
    if (args.tags !== undefined) updateData.tags = args.tags;
    if (args.dueDate !== undefined) updateData.dueDate = args.dueDate;
    if (args.estimatedMinutes !== undefined) updateData.estimatedMinutes = args.estimatedMinutes;
    if (args.actualMinutes !== undefined) updateData.actualMinutes = args.actualMinutes;

    const task = await TaskManager.update(args.taskId, updateData);

    if (!task) {
      return {
        success: false,
        error: "Task not found or update failed",
      };
    }

    return {
      success: true,
      task: {
        id: task.id,
        title: task.title,
        status: task.status,
        priority: task.priority,
        updatedAt: task.updatedAt,
      },
    };
  },

  async taskDelete(args: { taskId: string }): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const success = await TaskManager.delete(args.taskId);

    return {
      success,
      message: success ? "Task deleted" : "Task not found",
    };
  },

  async taskStats(args: {}): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const stats = await TaskManager.getStats();

    return {
      total: stats.total,
      byStatus: stats.byStatus,
      byPriority: stats.byPriority,
      overdue: stats.overdue,
      dueToday: stats.dueToday,
      completedRecently: stats.completedRecently,
    };
  },

  async taskSearch(args: { query: string }): Promise<any> {
    const TaskManager = require("../../task/TaskManager").default;

    const tasks = await TaskManager.search(args.query);

    return {
      total: tasks.length,
      tasks: tasks.map((t: TaskData) => ({
        id: t.id,
        title: t.title,
        status: t.status,
        priority: t.priority,
        tags: t.tags,
      })),
    };
  },

  // === Background Tasks (Follower) ===

  async dispatchBackgroundTask(args: {
    taskName: string;
    taskPrompt: string;
    maxIterations?: number;
  }): Promise<any> {
    const agentSessionManager = require("../../agent/AgentSessionManager").default;
    const leaderId = agentSessionManager.getCurrentLeaderId();
    if (!leaderId) {
      return { success: false, error: "No active session context" };
    }

    const SoulManager = require("../../soul/SoulManager").default;
    const soulId = SoulManager.getActiveSoulId();

    const sessions = await agentSessionManager.spawnFollowers(leaderId, soulId, [
      {
        name: args.taskName,
        abbreviation: args.taskName.substring(0, 6),
        prompt: args.taskPrompt,
      },
    ]);

    // Ensure TaskScheduler is running
    const taskScheduler = require("../../agent/TaskScheduler").default;
    if (!taskScheduler.getStatus().running) {
      taskScheduler.start();
    }

    return {
      success: true,
      taskId: sessions[0].id,
      taskName: args.taskName,
      status: "queued",
    };
  },

  async checkTaskStatus(args: { taskId: string }): Promise<any> {
    const agentSessionManager = require("../../agent/AgentSessionManager").default;
    const session = agentSessionManager.getSession(args.taskId);
    if (!session) {
      return { success: false, error: "Task not found" };
    }

    return {
      success: true,
      taskId: session.id,
      taskName: session.name,
      status: session.status,
      currentIteration: session.currentIteration,
      maxIterations: session.maxIterations,
      result: session.result
        ? {
            success: session.result.success,
            output: session.result.output,
            iterations: session.result.iterations,
          }
        : undefined,
      error: session.error
        ? {
            type: session.error.type,
            message: session.error.message,
            retryCount: session.error.retryCount,
          }
        : undefined,
    };
  },

  async cancelTask(args: { taskId: string }): Promise<any> {
    const agentSessionManager = require("../../agent/AgentSessionManager").default;
    const session = agentSessionManager.getSession(args.taskId);
    if (!session) {
      return { success: false, error: "Task not found" };
    }

    if (session.status !== "queued" && session.status !== "waiting" && session.status !== "running") {
      return { success: false, error: `Cannot cancel task in status: ${session.status}` };
    }

    agentSessionManager.cancelFollowers(session.leaderSessionId);
    return {
      success: true,
      taskId: args.taskId,
      taskName: session.name,
      status: "cancelled",
    };
  },

  // === PDF & Attachment Management ===

  async findAndAttachPDF(args: {
    itemId: number;
    force?: boolean;
    includeSciHub?: boolean;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    // Check existing PDF
    if (!args.force && pdfFinder.itemHasPDF(args.itemId)) {
      return {
        success: false,
        reason: "Item already has a PDF attachment",
        itemId: args.itemId,
      };
    }

    // Extract DOI and arXiv ID
    const doi = (item.getField("DOI") || "").replace(/^https?:\/\/doi\.org\//, "");
    const url = item.getField("url") || "";
    let arxivId = pdfFinder.extractArxivIdFromDoi(doi) || pdfFinder.extractArxivIdFromUrl(url);

    if (!doi && !arxivId) {
      return {
        success: false,
        reason: "Item has no DOI or arXiv ID — cannot search for PDF",
        itemId: args.itemId,
      };
    }

    // Search all sources
    const result = await pdfFinder.findPDF({
      doi: doi || undefined,
      arxivId: arxivId || undefined,
      includeSciHub: args.includeSciHub ?? true,
    });

    if (!result) {
      return {
        success: false,
        reason: "No free PDF found from any source",
        itemId: args.itemId,
        doi,
      };
    }

    // Download and attach
    const attachment = await (Zotero as any).Attachments.importFromURL({
      url: result.url,
      parentItemID: args.itemId,
      contentType: "application/pdf",
    });

    return {
      success: true,
      itemId: args.itemId,
      attachmentId: attachment?.id,
      source: result.source,
      pdfUrl: result.url,
    };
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

  // ============================================================
  // Feed Management Skills
  // ============================================================

  async rssSubscribe(args: {
    url: string;
    name?: string;
    refreshHours?: number;
  }): Promise<any> {
    return feedSkills["rss-subscribe"](args, null);
  },

  async rssListFeeds(_args: Record<string, never>): Promise<any> {
    return feedSkills["rss-list-feeds"]({}, null);
  },

  async rssUpdateFeed(args: { feedKey: string }): Promise<any> {
    return feedSkills["rss-update-feed"](args, null);
  },

  async rssListItems(args: {
    feedKey?: string;
    unreadOnly?: boolean;
    limit?: number;
  }): Promise<any> {
    return feedSkills["rss-list-items"](args, null);
  },

  async rssDiscoverFromUrl(args: { url: string }): Promise<any> {
    return feedSkills["rss-discover-from-url"](args, null);
  },

  // ============================================================
  // Duplicate Detection & Management Skills
  // ============================================================

  async duplicatesFind(args: { libraryID?: number; limit?: number }): Promise<any> {
    return duplicateSkills["duplicates-find"](args, null);
  },

  async duplicatesMerge(args: {
    primaryItemID: number;
    secondaryItemID: number;
    mergeAttachments?: boolean;
    mergeNotes?: boolean;
    mergeTags?: boolean;
  }): Promise<any> {
    return duplicateSkills["duplicates-merge"](args, null);
  },

  async duplicatesGetForItem(args: { itemID: number }): Promise<any> {
    return duplicateSkills["duplicates-get-for-item"](args, null);
  },

  async duplicatesMergeSet(args: {
    primaryItemID: number;
    secondaryItemIDs: number[];
  }): Promise<any> {
    const DuplicateAdapter = (await import("../../zotero/duplicateAdapter")).default;
    return DuplicateAdapter.mergeSet(args.primaryItemID, args.secondaryItemIDs);
  },

  // ============================================================
  // Retraction Detection Skills
  // ============================================================

  async retractionsCheck(args: { itemId: number }): Promise<any> {
    return retractionSkills["retractions-check"](args, null);
  },

  async retractionsScanLibrary(args: {
    libraryID?: number;
    collectionId?: number;
  }): Promise<any> {
    return retractionSkills["retractions-scan-library"](args, null);
  },

  async retractionsLookup(args: { identifier: string }): Promise<any> {
    return retractionSkills["retractions-lookup"](args, null);
  },
};
