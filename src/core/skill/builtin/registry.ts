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
import AIProviderRegistry from "../../ai/AIProviderRegistry";
import modelRouter from "../../ai/ModelRouter";
import EmbeddingStore from "../../search/EmbeddingStore";
import MetadataExtractor from "../../metadata/MetadataExtractor";
import pdfFinder from "../../metadata/PDFFinder";
import { getPref, getPrefDynamic } from "../../../utils/prefs";
import { getString } from "../../../utils/locale";
import type { TaskData } from "../../../types/task";
import type { AIFeature } from "../../../types/config";
import ConfigManager from "../../../utils/config/ConfigManager";

// New skill modules
import feedSkills from "./feedSkills";
import duplicateSkills from "./duplicateSkills";
import retractionSkills from "./retractionSkills";
import DuplicateAdapter from "../../zotero/duplicateAdapter";
import FulltextSearch from "../../search/FulltextSearch";
import SoulManager from "../../soul/SoulManager";

// Utility modules
import { ClipboardManager } from "../../utils/ClipboardManager";

/**
 * Feature assignment for skills that call AIProviderRegistry.getActive().
 *
 * Keys MUST be skill.id (kebab-case), NOT handler names (camelCase).
 * Only include skills whose handler calls getActive() internally.
 * - getPdfText uses modelRouter.resolve("extract.pdf-evidence") directly → NOT listed
 * - Skills returning data for agent processing (no AI call) → NOT listed
 */
export const SKILL_FEATURE_MAP: Record<string, AIFeature> = {
  // Translation: dedicated language task
  "translate-text": "translation",
  "extract-paper-keywords": "chat",

  // Metadata: paper metadata extraction, structured output
  "score-paper": "metadata",

  // Vision: image analysis (figures, charts)
  "analyze-paper-figures": "vision",

  // Image generation: text-to-image
  "generate-image": "image-gen",
};

/** Auto-detect identifier type from string pattern */
function detectIdentifierType(id: string): "doi" | "arxiv" | "pmid" | "isbn" | "url" | "title" {
  if (/^10\.\d{4,}\/.+/.test(id)) return "doi";
  if (/^https?:\/\/doi\.org\//i.test(id)) return "doi";
  if (/^\d{4}\.\d{4,5}(v\d+)?$/.test(id)) return "arxiv";
  if (/^https?:\/\/arxiv\.org\//i.test(id)) return "arxiv";
  if (/^\d{1,8}$/.test(id) && id.length <= 8) return "pmid";
  if (/^(?:\d{9}[\dXx]|\d{13})$/.test(id.replace(/[-\s]/g, ""))) return "isbn";
  if (/^https?:\/\//i.test(id)) return "url";
  return "title";
}

export const executeSkill = {

  // === Undo Support ===
  // capturePreState() is called BEFORE handler execution to snapshot pre-operation state.
  // captureUndo() is called AFTER handler execution to build revert closures using pre-state.
  // SkillManager orchestrates the two-phase capture.

  // === Search and Retrieval ===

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
          // Soft delete: move to trash instead of permanent erase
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
    args: { itemId: number; maxPages?: number; goal?: string },
  ): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    // Source identifier for evidence traceability (Tongyi rational field)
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
      const fullPath = att.getFilePath();
      if (!fullPath) {
        return { error: "Cannot determine file path" };
      }

      const sql =
        "SELECT content FROM fulltextItems WHERE itemID = ? AND synced = 1";
      const rows = (await Zotero.DB.queryAsync(sql, [att.id])) as Array<{
        content: string;
      }>;

      if (rows && rows.length > 0 && rows[0].content) {
        const maxPages = args.maxPages || 20;
        const rawText = rows[0].content.slice(0, maxPages * 5000);

        // Short text: return directly (abstracts, short papers)
        if (rawText.length <= 3000) {
          return {
            text: `Source: ${sourceId}\n\n${rawText}`,
            source: "fulltext-cache",
            totalChars: rawText.length,
          };
        }

        // Tongyi Visit mode: two-stage evidence extraction for long texts
        const provider = modelRouter.resolve("extract.pdf-evidence");
        if (provider) {
          try {
            const { z } = await import("zod");
            const result = await provider.generateObject(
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
              text: `Source: ${sourceId}\n\nEvidence in document:\n${result.object.evidence}\n\nSummary:\n${result.object.summary}`,
              source: "extracted",
              totalChars: rawText.length,
            };
          } catch {
            // Tongyi progressive truncation: try 70%, then cap at 8000
            const truncated = rawText.slice(0, Math.floor(rawText.length * 0.7));
            return {
              text: `Source: ${sourceId}\n\n${truncated.slice(0, 8000)}`,
              source: "truncated",
              totalChars: rawText.length,
            };
          }
        }

        // No provider available: simple truncation fallback
        return {
          text: `Source: ${sourceId}\n\n${rawText.slice(0, 8000)}`,
          source: "fulltext-cache",
          totalChars: rawText.length,
        };
      }

      return { error: "Full-text content not available. Try re-indexing the PDF." };
    } catch (e: any) {
      return { error: `Failed to extract text: ${e.message}` };
    }
  },

  async parsePdfToMarkdown(
    args: { itemId: number; startPage?: number; endPage?: number },
  ): Promise<any> {
    const { parseItemPdfToMarkdown } = await import("./atomic/mineru-pdf-parser");
    const result = await parseItemPdfToMarkdown(args.itemId, {
      startPage: args.startPage,
      endPage: args.endPage,
    });

    if (!result.success) {
      return { error: result.error };
    }

    return {
      markdown: result.markdown,
      imageCount: Object.keys(result.images).length,
      source: "mineru",
      taskId: result.taskId,
    };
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

    // Soft delete: move to trash instead of permanent erase
    note.deleted = true;
    await note.saveTx();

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

  async updateTags(args: { itemIds: number[]; action: "add" | "remove" | "set"; tags: string[] }): Promise<any> {
    const results: any[] = [];
    const isSingle = args.itemIds.length === 1;

    await Zotero.DB.executeTransaction(async () => {
      for (const itemId of args.itemIds) {
        try {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            results.push({ itemId, success: false, error: "Item not found" });
            continue;
          }

          if (args.action === "set") {
            const existingTags = item.getTags();
            for (const tagObj of existingTags) {
              item.removeTag(tagObj.tag);
            }
            for (const tag of args.tags) {
              item.addTag(tag);
            }
          } else if (args.action === "add") {
            for (const tag of args.tags) {
              item.addTag(tag);
            }
          } else {
            for (const tag of args.tags) {
              item.removeTag(tag);
            }
          }

          await item.save();
          results.push({
            itemId,
            success: true,
            allTags: item.getTags().map((t) => t.tag),
          });
        } catch (e: any) {
          results.push({ itemId, success: false, error: e.message });
        }
      }
    });

    if (isSingle && results.length === 1 && results[0].success) {
      return { id: args.itemIds[0], success: true, ...results[0] };
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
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

    let fromCollection: any = null;
    if (args.fromCollectionId) {
      fromCollection = await Zotero.Collections.getAsync(args.fromCollectionId);
      if (!fromCollection) {
        throw new Error(`Source collection ${args.fromCollectionId} not found`);
      }
    }

    // Batch all operations in a single transaction
    await Zotero.DB.executeTransaction(async () => {
      if (args.fromCollectionId && fromCollection) {
        await fromCollection.removeItems(args.itemIds);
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
    // Soft delete: move to trash instead of permanent erase
    collection.deleted = true;
    await collection.saveTx();

    return {
      id: args.collectionId,
      name,
      success: true,
      note: "Collection moved to trash. Items inside are preserved in the library.",
      affectedItemCount: childItems.length,
    };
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

  async importArticle(args: {
    identifiers: string[];
    type?: "doi" | "arxiv" | "pmid" | "isbn" | "url" | "title";
    collectionId?: number;
  }): Promise<any> {
    const results: any[] = [];

    for (const rawId of args.identifiers) {
      const id = rawId.trim();
      if (!id) {
        results.push({ identifier: rawId, success: false, error: "Empty identifier" });
        continue;
      }

      try {
        // Determine type: explicit or auto-detect
        let type = args.type;
        if (!type) {
          type = detectIdentifierType(id);
        }

        let extractedId = id;
        // Normalize identifiers
        if (type === "doi") {
          extractedId = id.replace(/^https?:\/\/doi\.org\//, "");
        } else if (type === "arxiv") {
          extractedId = id
            .replace(/^https?:\/\/arxiv\.org\/abs\//, "")
            .replace(/^https?:\/\/arxiv\.org\//, "");
        } else if (type === "isbn") {
          extractedId = id.replace(/[^0-9X]/gi, "");
        }

        // Title: search CrossRef first to find DOI
        if (type === "title") {
          const cxUrl = `https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(id)}&rows=1&sort=relevance`;
          const cxResp = await Zotero.HTTP.request("GET", cxUrl, {
            headers: { "Accept": "application/json" },
          } as any);
          const cxData = JSON.parse(cxResp.responseText);
          const cxItems = cxData.message?.items || [];
          if (cxItems.length === 0 || !cxItems[0].DOI) {
            results.push({ identifier: id, success: false, error: `No DOI found for title: "${id}"` });
            continue;
          }
          extractedId = cxItems[0].DOI;
          type = "doi";
        }

        const metadata = await MetadataExtractor.extract(type, extractedId);
        if (!metadata.success) {
          results.push({ identifier: id, success: false, error: metadata.error || "Failed to extract metadata" });
          continue;
        }

        const itemId = await MetadataExtractor.createItemFromMetadata(metadata, args.collectionId);
        if (!itemId) {
          results.push({ identifier: id, success: false, error: "Failed to create item" });
          continue;
        }

        const item = Zotero.Items.get(itemId);
        results.push({
          success: true,
          itemId,
          title: item?.getField("title") || metadata.title || "",
          identifier: id,
          type,
          imported: true,
        });
      } catch (e: any) {
        results.push({ identifier: id, success: false, error: e.message });
      }
    }

    return {
      total: args.identifiers.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  // === Academic Search API implementations (called by searchAcademicLiterature) ===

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

  async searchPubMed(args: { query: string; maxResults?: number; year?: string }): Promise<any> {
    const maxResults = Math.min(args.maxResults || 10, 25);
    const apiKey = getPrefDynamic("apis.pubmed.apiKey") as string;

    try {
      // Step 1: ESearch - get PMIDs
      let searchUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&term=${encodeURIComponent(args.query)}&retmode=json&retmax=${maxResults}&tool=leadero`;
      if (apiKey) searchUrl += `&api_key=${encodeURIComponent(apiKey)}`;
      if (args.year) searchUrl += `&mindate=${args.year}&maxdate=${args.year}&datetype=pdat`;

      const searchResp = await Zotero.HTTP.request("GET", searchUrl, {
        headers: { Accept: "application/json" },
        timeout: 15000,
      } as any);

      if (searchResp.status >= 400) {
        return { error: `PubMed ESearch error: ${searchResp.status}`, total: 0, articles: [], source: "pubmed" };
      }

      const searchData = JSON.parse(searchResp.responseText);
      const idList: string[] = searchData.esearchresult?.idlist || [];
      if (idList.length === 0) {
        return { total: 0, returned: 0, source: "pubmed", articles: [] };
      }

      // Step 2: ESummary - get metadata (JSON)
      const pmids = idList.join(",");
      let summaryUrl = `https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&id=${pmids}&retmode=json&tool=leadero`;
      if (apiKey) summaryUrl += `&api_key=${encodeURIComponent(apiKey)}`;

      const summaryResp = await Zotero.HTTP.request("GET", summaryUrl, {
        headers: { Accept: "application/json" },
        timeout: 15000,
      } as any);

      if (summaryResp.status >= 400) {
        return { error: `PubMed ESummary error: ${summaryResp.status}`, total: 0, articles: [], source: "pubmed" };
      }

      const summaryData = JSON.parse(summaryResp.responseText);
      const result = summaryData.result || {};

      const articles = idList.map((pmid) => {
        const item = result[pmid];
        if (!item) return null;

        // Extract DOI from articleids array
        const doiEntry = (item.articleids || []).find((a: any) => a.idtype === "doi");
        const pmcEntry = (item.articleids || []).find((a: any) => a.idtype === "pmc");

        return {
          title: item.title || "",
          authors: (item.authors || []).map((a: any) => a.name).join(", "),
          year: (item.pubdate || "").split(" ")[0] || "",
          abstract: "", // ESummary doesn't provide abstracts; filled by Europe PMC dedup
          doi: doiEntry?.value || "",
          url: `https://pubmed.ncbi.nlm.nih.gov/${pmid}/`,
          pdfUrl: pmcEntry ? `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcEntry.value}/pdf/` : "",
          oaUrl: pmcEntry ? `https://www.ncbi.nlm.nih.gov/pmc/articles/${pmcEntry.value}/` : "",
          citationCount: 0,
          source: "pubmed" as const,
        };
      }).filter(Boolean);

      return {
        total: parseInt(searchData.esearchresult?.count || "0", 10),
        returned: articles.length,
        source: "pubmed",
        articles,
      };
    } catch (e: any) {
      return { error: `PubMed search failed: ${e.message}`, total: 0, articles: [], source: "pubmed" };
    }
  },

  async searchWeb(args: { query: string; provider?: string; maxResults?: number }): Promise<any> {
    // Dynamic import to avoid issues at load time
    const webSearch = (await import("../../search/WebSearchProvider")).default;
    return webSearch.search(args);
  },

  async visitWebpage(args: { url: string; goal?: string; maxLength?: number }): Promise<any> {
    const maxLength = args.maxLength || 8000;

    try {
      const resp = await Zotero.HTTP.request("GET", args.url, {
        timeout: 20000,
      } as any);

      if (resp.status >= 400 || !resp.responseText) {
        return { url: args.url, error: `HTTP ${resp.status}: Failed to fetch page`, title: "", text: "", wordCount: 0, sections: [] };
      }

      const parser = new DOMParser();
      const doc = parser.parseFromString(resp.responseText, "text/html");
      const title = doc.querySelector("title")?.textContent?.trim() || "";

      // Remove boilerplate elements
      const removeSelectors = ["script", "style", "nav", "footer", "header", "aside", "iframe", "noscript", ".ad", ".advertisement", ".sidebar", ".comment", ".comments", "#comments"];
      for (const sel of removeSelectors) {
        doc.querySelectorAll(sel).forEach((el: Element) => el.remove());
      }

      // Extract main content: try semantic elements first, then largest div
      const candidates: Element[] = [];
      const article = doc.querySelector("article");
      const main = doc.querySelector("main");
      if (article) candidates.push(article);
      if (main && main !== article) candidates.push(main);

      if (candidates.length === 0) {
        // Fallback: find the div with most text content
        let maxLen = 0;
        let bestDiv: Element | null = null;
        doc.querySelectorAll("div, section").forEach((el: Element) => {
          const len = (el.textContent || "").length;
          if (len > maxLen) { maxLen = len; bestDiv = el; }
        });
        if (bestDiv) candidates.push(bestDiv);
      }

      // If still nothing, use body
      const source = candidates[0] || doc.body;
      let text = (source.textContent || "").replace(/\s+/g, " ").trim();

      // Extract section headings
      const sections: string[] = [];
      source.querySelectorAll("h1, h2, h3").forEach((h: Element) => {
        const t = (h.textContent || "").trim();
        if (t.length > 0 && t.length < 200) sections.push(t);
      });

      // Truncate
      if (text.length > maxLength) {
        text = text.substring(0, maxLength) + "...";
      }

      return {
        url: args.url,
        title,
        text,
        wordCount: text.split(/\s+/).length,
        sections,
      };
    } catch (e: any) {
      return { url: args.url, error: e.message || "Failed to fetch page", title: "", text: "", wordCount: 0, sections: [] };
    }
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
      case "pubmed": return this.searchPubMed({ query, maxResults: limit, year });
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

    const allSources = ["openalex", "semantic-scholar", "crossref", "arxiv", "biorxiv", "core", "europe-pmc", "dimensions", "pubmed"];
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

  async sortItemsByRelevance(args: { question: string; collectionId?: number; itemIds?: number[]; topK?: number }): Promise<any> {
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

  // === Export Functions ===

  async exportDocx(args: { content: string; filename?: string }): Promise<any> {
    try {
      const { MarkdownToDocConverter } = await import("../../export/MarkdownToDocConverter");
      const { exportBinaryToFile } = await import("../../../utils/filePicker");

      const uint8array = await MarkdownToDocConverter.convert(args.content);
      const filePath = await exportBinaryToFile(
        uint8array,
        `${args.filename || "document"}.docx`,
      );

      if (!filePath) {
        return { success: false, error: "User cancelled save dialog" };
      }
      return { success: true, filePath };
    } catch (e: any) {
      return { success: false, error: e.message || "Failed to generate DOCX" };
    }
  },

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

  // === PDF & Attachment Management ===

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
    const { Semaphore } = await import("../../../utils/Semaphore");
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

  // ============================================================
  // Utility Skills
  // ============================================================

  async clipboardRead(args: { format?: "plain" | "html" }): Promise<any> {
    const clipboard = ClipboardManager.getInstance();

    if (!clipboard?.isReady()) {
      // Lazy initialization if not ready
      try {
        await clipboard.initialize();
      } catch (error) {
        return {
          success: false,
          error: "clipboard-init-failed",
          message: getString("clipboard-error") || "Failed to initialize clipboard access",
        };
      }
    }

    try {
      const text = await clipboard.readText();

      if (!text) {
        return {
          success: false,
          error: "clipboard-empty",
          message: getString("clipboard-empty") || "Clipboard is empty",
        };
      }

      return {
        success: true,
        text: text,
        length: text.length,
        preview: text.substring(0, 100) + (text.length > 100 ? "..." : ""),
      };
    } catch (error: any) {
      if (error.message === "clipboard-permission-denied") {
        return {
          success: false,
          error: "clipboard-permission-denied",
          message:
            getString("clipboard-permission-denied") ||
            "Clipboard access denied. Please grant permission in your browser/Zotero settings.",
        };
      }

      throw error;
    }
  },

  /**
   * Translate text using AI (P0-2)
   * Supports independent model configuration via translate.defaultModel pref
   */
  async translateText(args: {
    text: string;
    targetLanguage: string;
    sourceLanguage?: string;
    model?: string;
  }): Promise<any> {
    const { text, targetLanguage, sourceLanguage, model: requestedModel } = args;

    if (!text || text.trim().length === 0) {
      return {
        success: false,
        error: "empty-text",
        message: getString("translate-error") || "Text to translate is empty",
      };
    }

    // 从 pref 读取配置（支持技能参数覆盖 pref）
    const maxChars = (getPrefDynamic("translate.maxChars") as number) ?? 10000;
    const defaultModel = ConfigManager.getModelForFeature("translation") || "glm-4.5-flash";
    const model = requestedModel || defaultModel;  // 参数优先，否则用 pref

    // 截断过长文本（防止 token 超限）
    let truncated = false;
    let processingText = text;
    if (maxChars > 0 && text.length > maxChars) {
      processingText = text.substring(0, maxChars) + "...[truncated]";
      truncated = true;
    }

    // 构建翻译 prompt
    const sourceLangDesc = sourceLanguage
      ? (getString(`language-${sourceLanguage}` as any) || sourceLanguage)
      : (getString("language-auto") || "auto-detected");

    const targetLangDesc = this.getLanguageName(targetLanguage);

    const systemPrompt = `You are a professional academic translator.
Translate the following text from ${sourceLangDesc} to ${targetLangDesc}.

Guidelines:
1. Preserve academic terminology and proper nouns
2. Maintain the original tone and style
3. Keep mathematical formulas and citations unchanged
4. If the text contains mixed languages, translate only the target portions
5. Output ONLY the translated text, no explanations`;

    try {
      // 获取 AI Provider
      const provider = modelRouter.resolve("translate.text");
      if (!provider) {
        return {
          success: false,
          error: "ai-not-configured",
          message: getString("translate-ai-not-configured") || "AI provider not configured. Please set up your API key in Preferences → AI.",
        };
      }

      // 调用 AI (使用 provider.execute，支持 model 覆盖)
      const result = await provider.execute({
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: processingText },
        ],
        model: model,
        maxTokens: Math.min(processingText.length * 2, 4000),
      });

      return {
        success: true,
        translatedText: result.content,
        truncated,
        originalLength: text.length,
        translatedLength: result.content.length,
        modelUsed: model,
      };
    } catch (error: any) {
      // 特定错误映射
      if (error.message?.includes("quota") || error.message?.includes("rate limit") || error.message?.includes("billing")) {
        return {
          success: false,
          error: "ai-quota-exceeded",
          message: getString("translate-quota-error") || "AI API quota exceeded. Please check your API key or billing.",
        };
      }

      if (error.message?.includes("not configured") || error.message?.includes("api key")) {
        return {
          success: false,
          error: "ai-not-configured",
          message: getString("translate-ai-not-configured") || "AI provider not configured. Please set up your API key in Preferences → AI.",
        };
      }

      if (error.message?.includes("model") || error.message?.includes("invalid") || error.message?.includes("not support")) {
        return {
          success: false,
          error: "invalid-model",
          message:
            getString("translate-invalid-model") ||
            `Model '${model || defaultModel}' is invalid or not supported by the current provider.`,
        };
      }

      throw error;
    }
  },

  // ==================== Image Generation ====================

  /**
   * Generate image from text prompt.
   * Image data is cached in memory (not sent to AI context) to avoid token waste.
   * Returns a lightweight imageId for the chat UI to render.
   */
  async generateImage(args: {
    prompt: string;
    size?: string;
  }): Promise<any> {
    const provider = AIProviderRegistry.getActive();
    if (!provider) {
      return {
        success: false,
        error: "not-configured",
        message: "Image generation model not configured. Set up an image-gen model in Preferences → AI.",
      };
    }

    if (!provider.generateImage) {
      return {
        success: false,
        error: "unsupported",
        message: "Current provider does not support image generation. Use an OpenAI-compatible image-gen model.",
      };
    }

    const allowedSizes = ["1024x1024", "1024x1792", "1792x1024"];
    const size = allowedSizes.includes(args.size || "") ? args.size! : "1024x1024";

    try {
      const result = await provider.generateImage!(args.prompt, { size });

      const hasData = result.url || result.base64;
      if (!hasData) {
        return { success: false, error: "no-image", message: "Image generation returned no data" };
      }

      // Cache image data separately — do NOT return base64 to AI context
      const { generateImageId, cacheImageResult } = await import("./atomic/image-generator");
      const imageId = generateImageId();
      cacheImageResult(imageId, result, args.prompt);

      return {
        success: true,
        imageId,
        hasImage: true,
        message: "Image generated successfully. The image is displayed below this message.",
        revisedPrompt: result.revisedPrompt,
      };
    } catch (e: any) {
      return {
        success: false,
        error: "generation-failed",
        message: e?.message || "Image generation failed",
      };
    }
  },

  // ==================== Code Execution ====================

  async executeCode(args: {
    language: string;
    code: string;
    timeout?: number;
  }): Promise<any> {
    const { executeCodeSkill } = await import("./atomic/code-executor");
    return executeCodeSkill(args);
  },

  async createSkill(args: any): Promise<any> {
    const { createSkill } = await import("./atomic/skill-creator");
    return createSkill(args);
  },

  async getSkill(args: any): Promise<any> {
    const { getSkill } = await import("./atomic/skill-editor");
    return getSkill(args);
  },

  async editSkill(args: any): Promise<any> {
    const { editSkill } = await import("./atomic/skill-editor");
    return editSkill(args);
  },

  async deleteSkill(args: any): Promise<any> {
    const { deleteSkill } = await import("./atomic/skill-editor");
    return deleteSkill(args);
  },

  // ==================== Deep Paper Analysis ====================

  /**
   * Extract all images from a paper's PDF.
   * Returns base64 data URLs ready for vision analysis.
   */
  async extractPaperImages(args: { itemId: number; maxImages?: number }): Promise<any> {
    const maxImages = args.maxImages || 20;
    const result = await (await import("./atomic/pdf-image-extractor")).extractImagesFromPdf(args.itemId, maxImages);

    if (!result.success) {
      return { error: result.error, itemId: args.itemId, images: [] };
    }

    return {
      success: true,
      itemId: args.itemId,
      totalImages: result.totalImages,
      images: result.images.map(img => ({
        dataUrl: img.dataUrl,
        format: img.format,
        pageNumber: img.pageNumber,
        size: img.size,
      })),
    };
  },

  /**
   * Analyze paper figures using vision AI.
   * Extracts images and generates descriptions for each.
   */
  async analyzePaperFigures(args: {
    itemId: number;
    maxImages?: number;
    includeCaptions?: boolean;
    visionModel?: string;
  }): Promise<any> {
    const maxImages = args.maxImages || 10;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId, analyses: [] };
    }

    // Step 1: Extract images
    const imageResult = await (await import("./atomic/pdf-image-extractor")).extractImagesFromPdf(args.itemId, maxImages);
    if (!imageResult.success || imageResult.images.length === 0) {
      return { error: imageResult.error || "No images found in PDF", itemId: args.itemId, analyses: [] };
    }

    // Step 2: Extract captions (optional)
    let captions: Array<{ label: string; caption: string; pageNumber: number }> = [];
    if (args.includeCaptions !== false) {
      try {
        const { extractPdfTextByPage } = await import("./atomic/pdf-text-extractor");
        const textResult = await extractPdfTextByPage(args.itemId);
        if (textResult.success) {
          const { extractAllCaptions, cleanCaption } = await import("./atomic/figure-caption-extractor");
          const pageTexts = textResult.pages.map(p => p.text);
          const rawCaptions = extractAllCaptions(pageTexts);
          captions = rawCaptions.map(c => ({
            label: c.label,
            caption: cleanCaption(c.caption),
            pageNumber: c.pageNumber,
          }));
        }
      } catch {
        // Non-critical: captions are supplementary
      }
    }

    // Step 3: Analyze each image with vision AI
    const provider = modelRouter.resolve("vision.paper-figures");
    if (!provider) {
      return {
        error: "No AI provider configured. Please set up your API key in Preferences → AI.",
        itemId: args.itemId,
        images: imageResult.images.length,
      };
    }

    // Check if provider supports vision (images field in messages)
    // Z.ai Coding does not support vision
    const providerName = (provider as any).name || "";
    const VISION_UNSUPPORTED = ["Z.ai Coding"];
    if (VISION_UNSUPPORTED.some(n => providerName.includes(n))) {
      return {
        error: `Current AI provider (${providerName}) does not support vision/image analysis. Please switch to a vision-capable provider (e.g., OpenAI, Claude, Gemini).`,
        itemId: args.itemId,
        images: imageResult.images.length,
      };
    }

    const analyses: Array<{
      imageIndex: number;
      pageNumber: number;
      format: string;
      caption?: string;
      description: string;
      elements?: string[];
      error?: string;
    }> = [];

    const paperContext = `Paper: ${item.getField("title") || "Untitled"}\nAbstract: ${item.getField("abstractNote") || "N/A"}`;

    for (let i = 0; i < imageResult.images.length; i++) {
      const img = imageResult.images[i];
      const matchingCaption = captions.find(c => c.pageNumber === img.pageNumber);

      try {
        const result = await provider.execute({
          messages: [
            {
              role: "user",
              content: `Analyze this figure from an academic paper. ${paperContext}`,
              images: [{ type: "image_url", dataUrl: img.dataUrl }],
            },
          ],
          model: args.visionModel,
          maxTokens: 500,
        });

        // Parse description from AI response
        const description = result.content.trim();

        // Try to extract key elements (methodology, results, etc.)
        const elements = description
          .toLowerCase()
          .split(/[,\n]/)
          .map(s => s.trim())
          .filter(s => s.length > 0 && s.length < 100)
          .slice(0, 5);

        analyses.push({
          imageIndex: i + 1,
          pageNumber: img.pageNumber,
          format: img.format,
          caption: matchingCaption?.caption,
          description,
          elements,
        });
      } catch (err: any) {
        analyses.push({
          imageIndex: i + 1,
          pageNumber: img.pageNumber,
          format: img.format,
          caption: matchingCaption?.caption,
          description: "Analysis failed",
          error: err.message || "Vision API error",
        });
      }
    }

    return {
      success: true,
      itemId: args.itemId,
      totalImages: imageResult.images.length,
      analyzedCount: analyses.length,
      paperTitle: item.getField("title"),
      analyses,
    };
  },

  /**
   * Extract keywords from a paper using statistical n-gram analysis.
   * Zero-cost - no API calls needed.
   */
  async extractPaperKeywords(args: { itemId: number; maxKeywords?: number; useAI?: boolean }): Promise<any> {
    const maxKeywords = args.maxKeywords || 8;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId, keywords: [] };
    }

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";

    if (args.useAI) {
      // AI-based keyword extraction
      try {
        const provider = modelRouter.resolve("bg.extract-keywords");
        if (!provider) {
          return { error: "AI provider not configured", itemId: args.itemId, keywords: [], method: "fallback-heuristic" };
        }

        const prompt = `Extract ${maxKeywords} most important keywords or keyphrases from this academic paper title and abstract.

Title: ${title}
Abstract: ${abstract.slice(0, 2000)}

Output only a JSON array: ["keyword1", "keyword2", ...]`;

        const result = await provider.execute({
          messages: [{ role: "system", content: prompt }],
          maxTokens: 200,
        });

        const jsonMatch = result.content.match(/\[.*\]/s);
        if (jsonMatch) {
          const keywords = JSON.parse(jsonMatch[0]);
          return {
            success: true,
            itemId: args.itemId,
            keywords: keywords.map((k: string) => ({ keyword: k, score: 1.0, source: "ai" })),
            method: "ai",
          };
        }
      } catch {
        // Fall through to heuristic
      }
    }

    // Heuristic-based extraction (default)
    const { extractPaperKeywords: heuristicExtract } = await import("./atomic/keyword-extractor");
    const keywords = heuristicExtract(title, abstract, undefined, maxKeywords);

    return {
      success: true,
      itemId: args.itemId,
      keywords: keywords.map(k => ({ ...k, source: "heuristic" })),
      method: "heuristic",
    };
  },

  /**
   * Extract bibliography/references from a paper.
   */
  async extractPaperReferences(args: { itemId: number; limit?: number }): Promise<any> {
    const limit = args.limit || 50;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found`, itemId: args.itemId, references: [] };
    }

    // Get full text for reference extraction
    const { extractPdfTextByPage } = await import("./atomic/pdf-text-extractor");
    const textResult = await extractPdfTextByPage(args.itemId);
    if (!textResult.success) {
      return { error: "Failed to extract text. Ensure PDF is full-text indexed.", itemId: args.itemId, references: [] };
    }

    const fullText = textResult.pages.map(p => p.text).join("\n");
    const { extractReferences, countReferences } = await import("./atomic/reference-extractor");

    // Quick count check
    const count = countReferences(fullText);
    if (count === 0) {
      return { success: true, itemId: args.itemId, references: [], total: 0, note: "No references section detected" };
    }

    const references = extractReferences(fullText).slice(0, limit);

    return {
      success: true,
      itemId: args.itemId,
      total: count,
      returned: references.length,
      references: references.map(r => ({
        index: r.index,
        text: r.text,
        doi: r.doi,
        title: r.title,
        authors: r.authors,
        year: r.year,
        source: r.source,
      })),
    };
  },

  /**
   * Score paper quality/impact using heuristics or AI.
   */
  async scorePaper(args: {
    itemId: number;
    dimensions?: string[];
    useAI?: boolean;
    againstQuery?: string;
  }): Promise<any> {
    const itemId = args.itemId;
    const item = await Zotero.Items.getAsync(itemId);
    if (!item) {
      return { error: `Item ${args.itemId} not found` };
    }

    const dimensions = args.dimensions || ["overall", "quality", "impact", "novelty"];

    if (args.useAI) {
      // AI-based scoring
      try {
        const { aiScorePaper } = await import("./atomic/paper-scorer");
        const result = await aiScorePaper(itemId, dimensions as any);
        return {
          ...result,
          title: item.getField("title"),
          method: "ai",
        };
      } catch (err: any) {
        // Fallback to heuristic
        const { heuristicScorePaper } = await import("./atomic/paper-scorer");
        const result = await heuristicScorePaper(itemId);
        return { ...result, method: "heuristic-fallback", fallbackReason: err.message };
      }
    }

    // Heuristic scoring
    const { heuristicScorePaper, scoreRelevance } = await import("./atomic/paper-scorer");
    const result = await heuristicScorePaper(itemId);

    // Add relevance scoring if query provided
    if (args.againstQuery) {
      const relevance = await scoreRelevance(itemId, args.againstQuery);
      result.dimensions = { ...result.dimensions, relevance: relevance.score };
      result.factors.push({
        name: "Relevance to Query",
        score: relevance.score,
        weight: 0.20,
        contribution: relevance.score * 0.20,
        note: `Method: ${relevance.method}`,
      });
      // Recalculate overall including relevance
      result.overall = Math.round(result.factors.reduce((sum, f) => sum + f.contribution, 0));
    }

    return {
      ...result,
      title: item.getField("title"),
      method: "heuristic",
    };
  },

  /**
   * 辅助: 语言代码转名称
   */
  getLanguageName(code: string): string {
    const languages: Record<string, string> = {
      "zh-CN": "Simplified Chinese",
      "zh-TW": "Traditional Chinese",
      "en-US": "English",
      "ja-JP": "Japanese",
      "ko-KR": "Korean",
      "fr-FR": "French",
      "de-DE": "German",
      "es-ES": "Spanish",
      "ru-RU": "Russian",
    };
    return languages[code] || code;
  },

  // ==================== Batch Processing ====================

  async batchNormalizeMetadata(args: {
    itemIds: number[];
    rules?: Array<{ field: string; operation: string; value?: string }>;
  }): Promise<any> {
    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];

    const defaultRules = [
      { field: "DOI", operation: "strip-doi-prefix" },
      { field: "date", operation: "normalize-date" },
      { field: "pages", operation: "normalize-pages" },
      { field: "title", operation: "trim-whitespace" },
      { field: "abstractNote", operation: "trim-whitespace" },
    ];
    const rules = args.rules && args.rules.length > 0 ? args.rules : defaultRules;

    const ruleFns: Record<string, (v: string) => string> = {
      "strip-doi-prefix": (v) => v.replace(/^https?:\/\/doi\.org\//i, ""),
      "normalize-date": (v) => {
        // Extract YYYY, YYYY-MM, or YYYY-MM-DD patterns
        const m = v.match(/(\d{4})(?:-(\d{2}))?(?:-(\d{2}))?/);
        if (!m) return v;
        const parts = [m[1]];
        if (m[2]) parts.push(m[2]);
        if (m[3]) parts.push(m[3]);
        return parts.join("-");
      },
      "normalize-pages": (v) => v.replace(/^pp?\.\s*/i, "").replace(/\s*--\s*/g, "-"),
      "trim-whitespace": (v) => v.trim(),
    };

    const results: any[] = [];
    await Zotero.DB.executeTransaction(async () => {
      for (const itemId of args.itemIds) {
        try {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            results.push({ itemId, success: false, error: "Item not found" });
            continue;
          }
          const changes: string[] = [];
          for (const rule of rules) {
            if (!validFields.includes(rule.field)) continue;
            const fn = ruleFns[rule.operation];
            if (!fn) continue;
            const current = item.getField(rule.field) || "";
            const updated = fn(current);
            if (updated !== current) {
              item.setField(rule.field, updated);
              changes.push(`${rule.field}: ${rule.operation}`);
            }
          }
          if (changes.length > 0) {
            await item.save();
          }
          results.push({ itemId, success: true, changes });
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

  async batchCheckAttachments(args: {
    collectionId?: number;
    maxResults?: number;
  }): Promise<any> {
    const maxResults = args.maxResults || 200;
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
      itemIds = await s.search();
    }

    const issues = { missing: 0, emptyType: 0, pathIssues: 0 };
    const problemItems: any[] = [];

    for (const id of itemIds) {
      if (problemItems.length >= maxResults) break;
      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) continue;

      const attachmentIds = item.getAttachments();
      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (!att || !att.isAttachment()) continue;

        const itemIssues: string[] = [];
        if (!att.attachmentContentType) {
          itemIssues.push("empty content type");
          issues.emptyType++;
        }
        const filePath = await att.getFilePathAsync();
        if (!filePath) {
          itemIssues.push("file missing or inaccessible");
          issues.missing++;
        }
        if (itemIssues.length > 0) {
          problemItems.push({
            parentId: item.id,
            parentTitle: item.getField("title"),
            attachmentId: att.id,
            attachmentTitle: att.getField("title") || att.attachmentFilename || `Attachment ${att.id}`,
            issues: itemIssues,
          });
        }
      }
    }

    return {
      total: itemIds.length,
      scanned: Math.min(itemIds.length, maxResults),
      issues,
      problemItems,
    };
  },

  async batchFormatCreators(args: {
    itemIds: number[];
    format: "last-first" | "first-last" | "initial-last";
    creatorTypes?: string[];
  }): Promise<any> {
    const results: any[] = [];
    const formatFns: Record<string, (firstName: string, lastName: string, fieldMode: number) => { firstName: string; lastName: string; fieldMode: number }> = {
      "last-first": (fn, ln, fm) => {
        if (fm === 1) {
          // Single-field "John Smith" → guess split: last word = last name
          const parts = ln.trim().split(/\s+/);
          if (parts.length >= 2) {
            return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1], fieldMode: 0 };
          }
          return { firstName: "", lastName: ln, fieldMode: 0 };
        }
        // Already two-field: "Smith, John" style → lastName = lastName, firstName = firstName (no change)
        return { firstName: fn, lastName: ln, fieldMode: 0 };
      },
      "first-last": (fn, ln, fm) => {
        if (fm === 1) {
          // Single-field "John Smith" → firstName = "John", lastName = "Smith"
          const parts = ln.trim().split(/\s+/);
          if (parts.length >= 2) {
            return { firstName: parts.slice(0, -1).join(" "), lastName: parts[parts.length - 1], fieldMode: 0 };
          }
          return { firstName: "", lastName: ln, fieldMode: 0 };
        }
        return { firstName: fn, lastName: ln, fieldMode: 0 };
      },
      "initial-last": (fn, ln, fm) => {
        let first = fn;
        let last = ln;
        if (fm === 1) {
          const parts = ln.trim().split(/\s+/);
          if (parts.length >= 2) {
            first = parts.slice(0, -1).join(" ");
            last = parts[parts.length - 1];
          } else {
            return { firstName: "", lastName: ln, fieldMode: 0 };
          }
        }
        // Abbreviate firstName: "John Michael" → "J. M."
        const initials = first.split(/\s+/).map(w => w.charAt(0).toUpperCase() + ".");
        return { firstName: initials.join(" "), lastName: last, fieldMode: 0 };
      },
    };

    const formatFn = formatFns[args.format];
    if (!formatFn) {
      return { total: 0, succeeded: 0, failed: 0, error: `Invalid format: ${args.format}` };
    }

    for (const itemId of args.itemIds) {
      try {
        const item = await Zotero.Items.getAsync(itemId);
        if (!item) {
          results.push({ itemId, success: false, error: "Item not found" });
          continue;
        }

        const creators = item.getCreators();
        let changed = false;
        const changedCreators: string[] = [];

        for (const c of creators) {
          // Filter by creatorType if specified
          if (args.creatorTypes && args.creatorTypes.length > 0) {
            let typeName: string | undefined;
            try {
              typeName = Zotero.CreatorTypes.getName(c.creatorTypeID);
            } catch {
              continue;
            }
            if (!typeName || !args.creatorTypes.includes(typeName)) continue;
          }

          const result = formatFn(c.firstName || "", c.lastName || "", c.fieldMode || 0);
          if (result.firstName !== c.firstName || result.lastName !== c.lastName || result.fieldMode !== c.fieldMode) {
            c.firstName = result.firstName;
            c.lastName = result.lastName;
            c.fieldMode = result.fieldMode as 0 | 1;
            changed = true;
            changedCreators.push(`${c.lastName}, ${c.firstName}`);
          }
        }

        if (changed) {
          await Zotero.DB.executeTransaction(async () => {
            item.setCreators(creators);
            await item.save();
          });
        }
        results.push({ itemId, success: true, changed, changedCreators });
      } catch (e: any) {
        results.push({ itemId, success: false, error: e.message });
      }
    }

    // Purge orphaned creator entries
    try {
      await (Zotero as any).Creators.purge();
    } catch {
      // Non-critical: purge may not be available
    }

    return {
      total: args.itemIds.length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchRenameAttachments(args: {
    itemIds: number[];
    pattern?: string;
  }): Promise<any> {
    const pattern = args.pattern || "{author}_{year}_{title}";
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const item = await Zotero.Items.getAsync(itemId);
        if (!item) {
          results.push({ itemId, success: false, error: "Item not found" });
          continue;
        }

        const attachmentIds = item.getAttachments();
        for (const attId of attachmentIds) {
          const att = Zotero.Items.get(attId);
          if (!att || !att.isAttachment()) continue;
          if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_IMPORTED_FILE &&
              att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_LINKED_FILE) continue;

          // Generate filename from pattern
          const firstCreator = item.getField("firstCreator") || "Unknown";
          const dateStr = item.getField("date") || "";
          const yearMatch = dateStr.match(/\b(19|20)\d{2}\b/);
          const year = yearMatch ? yearMatch[0] : "NoYear";
          const title = (item.getField("title") || "Untitled").substring(0, 60);

          let newName = pattern
            .replace(/\{author\}/g, firstCreator)
            .replace(/\{year\}/g, year)
            .replace(/\{title\}/g, title);

          // Get file extension
          const currentPath = await att.getFilePathAsync();
          if (!currentPath) {
            results.push({ itemId, attachmentId: attId, success: false, error: "File path not found" });
            continue;
          }

          const ext = currentPath.includes(".") ? currentPath.slice(currentPath.lastIndexOf(".")) : "";
          // Clean invalid characters
          newName = (newName + ext).replace(/[\/\\:*?"<>|]/g, "_").replace(/\s+/g, " ").trim();

          const currentName = currentPath.includes("/") ? currentPath.slice(currentPath.lastIndexOf("/") + 1) :
                              currentPath.slice(currentPath.lastIndexOf("\\") + 1);

          if (currentName === newName) {
            results.push({ itemId, attachmentId: attId, success: true, renamed: false, name: newName });
            continue;
          }

          const renameResult = await (att as any).renameAttachmentFile(newName, {
            overwrite: false,
            unique: true,
            updateTitle: true,
            out: {},
          });

          results.push({
            itemId,
            attachmentId: attId,
            success: renameResult === true,
            renamed: renameResult === true,
            oldName: currentName,
            newName,
            error: renameResult !== true ? `Rename failed (code: ${renameResult})` : undefined,
          });
        }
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

  async mergeAllDuplicates(args: {
    libraryID?: number;
    dryRun?: boolean;
  }): Promise<any> {
    const dryRun = args.dryRun !== false;
    const libraryID = args.libraryID || 0;

    const sets = await DuplicateAdapter.findDuplicates(libraryID, 100);
    if (!sets || sets.length === 0) {
      return { total: 0, merged: 0, skipped: 0, sets: [] };
    }

    if (dryRun) {
      return {
        total: sets.length,
        merged: 0,
        skipped: sets.length,
        dryRun: true,
        sets: sets.map(set => ({
          setID: set.setID,
          items: set.items.map(item => ({
            id: item.id,
            title: item.title,
            year: item.year,
            doi: item.doi,
          })),
        })),
      };
    }

    const mergeResults: any[] = [];
    for (const set of sets) {
      if (set.items.length < 2) {
        mergeResults.push({ setID: set.setID, success: false, error: "Only one item in set" });
        continue;
      }
      const primary = set.items[0];
      const secondary = set.items[1];
      try {
        const result = await DuplicateAdapter.mergeItems(primary.id, secondary.id, {
          mergeAttachments: true,
          mergeNotes: true,
          mergeTags: true,
        });
        mergeResults.push({
          setID: set.setID,
          success: result.success,
          primaryItemID: result.primaryItemID,
          error: result.error,
        });
      } catch (e: any) {
        mergeResults.push({ setID: set.setID, success: false, error: e.message });
      }
    }

    return {
      total: sets.length,
      merged: mergeResults.filter((r) => r.success).length,
      skipped: mergeResults.filter((r) => !r.success).length,
      dryRun: false,
      results: mergeResults,
    };
  },

  async batchReplaceField(args: {
    itemIds: number[];
    field: string;
    search: string;
    replace: string;
    caseSensitive?: boolean;
  }): Promise<any> {
    const validFields = [
      "title", "abstractNote", "DOI", "url", "accessDate", "date",
      "publicationTitle", "journalAbbreviation", "volume", "issue",
      "pages", "series", "seriesTitle", "place", "publisher",
    ];

    if (!validFields.includes(args.field)) {
      return { total: 0, succeeded: 0, failed: 0, error: `Invalid field: ${args.field}` };
    }

    const caseSensitive = args.caseSensitive || false;
    const searchStr = caseSensitive ? args.search : args.search.toLowerCase();
    const results: any[] = [];

    await Zotero.DB.executeTransaction(async () => {
      for (const itemId of args.itemIds) {
        try {
          const item = await Zotero.Items.getAsync(itemId);
          if (!item) {
            results.push({ itemId, success: false, error: "Item not found" });
            continue;
          }

          const current = item.getField(args.field) || "";
          const target = caseSensitive ? current : current.toLowerCase();

          if (!target.includes(searchStr)) {
            results.push({ itemId, success: true, changed: false });
            continue;
          }

          let newValue: string;
          if (caseSensitive) {
            newValue = current.split(args.search).join(args.replace);
          } else {
            // Replace all case-insensitive occurrences
            const regex = new RegExp(args.search.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "gi");
            newValue = current.replace(regex, args.replace);
          }

          item.setField(args.field, newValue);
          await item.save();
          results.push({ itemId, success: true, changed: true, oldValue: current, newValue });
        } catch (e: any) {
          results.push({ itemId, success: false, error: e.message });
        }
      }
    });

    return {
      total: args.itemIds.length,
      changed: results.filter((r) => r.changed).length,
      succeeded: results.filter((r) => r.success).length,
      failed: results.filter((r) => !r.success).length,
      results,
    };
  },

  async batchMoveAttachments(args: {
    itemIds: number[];
    mode: "linked-to-embedded" | "embedded-to-linked" | "relink";
    baseDir?: string;
  }): Promise<any> {
    const results: any[] = [];
    const Attachments = (Zotero as any).Attachments;

    for (const itemId of args.itemIds) {
      try {
        const item = await Zotero.Items.getAsync(itemId);
        if (!item) {
          results.push({ itemId, success: false, error: "Item not found" });
          continue;
        }

        const attachmentIds = item.getAttachments();
        for (const attId of attachmentIds) {
          const att = Zotero.Items.get(attId);
          if (!att || !att.isAttachment()) continue;

          if (args.mode === "linked-to-embedded") {
            if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_LINKED_FILE) {
              results.push({ itemId, attachmentId: attId, success: true, skipped: true, reason: "Not a linked file" });
              continue;
            }
            if (Attachments && Attachments.convertLinkedFileToStoredFile) {
              await Attachments.convertLinkedFileToStoredFile(attId);
              results.push({ itemId, attachmentId: attId, success: true, mode: args.mode });
            } else {
              results.push({ itemId, attachmentId: attId, success: false, error: "convertLinkedFileToStoredFile not available" });
            }
          } else if (args.mode === "embedded-to-linked") {
            if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_IMPORTED_FILE) {
              results.push({ itemId, attachmentId: attId, success: true, skipped: true, reason: "Not a stored file" });
              continue;
            }
            const oldPath = await att.getFilePathAsync();
            if (!oldPath) {
              results.push({ itemId, attachmentId: attId, success: false, error: "File path not found" });
              continue;
            }
            const baseDir = args.baseDir || Zotero.Prefs.get("baseAttachmentPath") as string || "";
            if (!baseDir) {
              results.push({ itemId, attachmentId: attId, success: false, error: "No base directory configured. Set baseAttachmentPath preference." });
              continue;
            }
            // Copy file to base directory
            const fileName = oldPath.includes("/") ? oldPath.slice(oldPath.lastIndexOf("/") + 1) :
                             oldPath.slice(oldPath.lastIndexOf("\\") + 1);
            const targetPath = baseDir + (baseDir.endsWith("/") || baseDir.endsWith("\\") ? "" : "/") + fileName;
            const File = (Zotero as any).File;
            if (File && File.copyToUnique) {
              const destPath = await File.copyToUnique(oldPath, targetPath);
              // Create new linked attachment
              const newAtt = await Attachments.linkFromFile({
                file: destPath,
                title: att.getField("title") || fileName,
                parentItemID: item.id,
                contentType: att.attachmentContentType,
              });
              if (newAtt) {
                // Migrate child notes/annotations
                const childIds: number[] = [...att.getNotes(), ...att.getAnnotations().map((a: any) => typeof a === "number" ? a : a.id)];
                for (const childId of childIds) {
                  const child = Zotero.Items.get(childId);
                  if (child) {
                    child.parentID = newAtt.id;
                    await child.saveTx();
                  }
                }
                // Remove old stored attachment
                await att.eraseTx();
                results.push({ itemId, attachmentId: attId, success: true, newAttachmentId: newAtt.id, newPath: destPath });
              } else {
                results.push({ itemId, attachmentId: attId, success: false, error: "Failed to create linked attachment" });
              }
            } else {
              results.push({ itemId, attachmentId: attId, success: false, error: "Zotero.File.copyToUnique not available" });
            }
          } else if (args.mode === "relink") {
            if (att.attachmentLinkMode !== Zotero.Attachments.LINK_MODE_LINKED_FILE) {
              results.push({ itemId, attachmentId: attId, success: true, skipped: true, reason: "Not a linked file" });
              continue;
            }
            const baseDir = args.baseDir || Zotero.Prefs.get("baseAttachmentPath") as string || "";
            if (!baseDir) {
              results.push({ itemId, attachmentId: attId, success: false, error: "No base directory configured" });
              continue;
            }
            const currentPath = att.attachmentPath || "";
            if (!currentPath) {
              results.push({ itemId, attachmentId: attId, success: false, error: "No attachment path" });
              continue;
            }
            // Extract relative part or filename
            let relativePath = currentPath;
            if (currentPath.startsWith("attachments:")) {
              relativePath = currentPath.replace("attachments:", "");
            } else {
              relativePath = currentPath.includes("/") ? currentPath.slice(currentPath.lastIndexOf("/") + 1) :
                             currentPath.slice(currentPath.lastIndexOf("\\") + 1);
            }
            att.attachmentPath = "attachments:" + relativePath;
            await att.saveTx();
            results.push({ itemId, attachmentId: attId, success: true, mode: "relink", newPath: att.attachmentPath });
          }
        }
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

  // ==================== Analysis & Recommendation ====================

  async suggestTags(args: {
    itemId: number;
    maxTags?: number;
    source?: "keyword" | "fulltext" | "similar";
  }): Promise<any> {
    const maxTags = args.maxTags || 10;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const existingTags = new Set(item.getTags().map((t: any) => t.tag.toLowerCase()));
    const suggestions: any[] = [];

    // Source 1: keyword extraction from title + abstract
    if (!args.source || args.source === "keyword" || args.source === "similar") {
      const { extractPaperKeywords } = await import("./atomic/keyword-extractor");
      const keywords = extractPaperKeywords(
        item.getField("title") || "",
        item.getField("abstractNote") || "",
        undefined,
        maxTags * 2,
      );
      for (const kw of keywords) {
        if (!existingTags.has(kw.keyword.toLowerCase())) {
          suggestions.push({ tag: kw.keyword, score: kw.score, source: "keyword" });
        }
      }
    }

    // Source 2: tags from similar items
    if (!args.source || args.source === "similar") {
      const similar = await FulltextSearch.findSimilar(args.itemId, 10);
      const tagCounts: Map<string, number> = new Map();
      for (const s of similar) {
        const simItem = Zotero.Items.get(s.itemID);
        if (!simItem) continue;
        for (const t of simItem.getTags()) {
          const tag = (t as any).tag || t;
          if (!existingTags.has(tag.toLowerCase())) {
            tagCounts.set(tag, (tagCounts.get(tag) || 0) + 1);
          }
        }
      }
      for (const [tag, count] of tagCounts) {
        suggestions.push({ tag, score: count / 10, source: "similar" });
      }
    }

    // Deduplicate and sort
    const seen = new Set<string>();
    const unique: any[] = [];
    for (const s of suggestions.sort((a, b) => b.score - a.score)) {
      if (!seen.has(s.tag.toLowerCase())) {
        seen.add(s.tag.toLowerCase());
        unique.push(s);
        if (unique.length >= maxTags) break;
      }
    }

    return { itemId: args.itemId, suggestions: unique };
  },

  async findBacklinks(args: {
    itemId: number;
    includeTransitive?: boolean;
  }): Promise<any> {
    const item = Zotero.Items.get(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const itemURI = Zotero.URI.getItemURI(item);

    // Direct: find items whose relations point to us
    const sql = `SELECT itemID FROM itemRelations WHERE object = ?`;
    const rows = await Zotero.DB.queryAsync(sql, [itemURI]) as any[];

    const backlinks: any[] = [];
    for (const row of rows) {
      const sourceItem = Zotero.Items.get(row.itemID);
      if (!sourceItem || sourceItem.isNote() || sourceItem.isAttachment()) continue;

      // Find which predicate links to us
      const rels = sourceItem.getRelations();
      let relationType = "dc:relation";
      for (const [pred, objs] of Object.entries(rels)) {
        if ((objs as string[]).includes(itemURI)) {
          relationType = pred;
          break;
        }
      }

      backlinks.push({
        itemId: sourceItem.id,
        title: sourceItem.getField("title"),
        firstCreator: sourceItem.getField("firstCreator"),
        relationType,
        date: sourceItem.getField("date"),
      });
    }

    // Transitive: BFS depth 2
    if (args.includeTransitive) {
      const visited = new Set<number>([args.itemId]);
      const queue = [...backlinks.map(b => b.itemId)];
      while (queue.length > 0) {
        const currentId = queue.shift()!;
        if (visited.has(currentId)) continue;
        visited.add(currentId);
        const currentItem = Zotero.Items.get(currentId);
        if (!currentItem) continue;
        const currentURI = Zotero.URI.getItemURI(currentItem);
        const tRows = await Zotero.DB.queryAsync(sql, [currentURI]) as any[];
        for (const tRow of tRows) {
          if (visited.has(tRow.itemID)) continue;
          const tItem = Zotero.Items.get(tRow.itemID);
          if (!tItem || tItem.isNote() || tItem.isAttachment()) continue;
          if (!backlinks.find(b => b.itemId === tItem.id)) {
            backlinks.push({
              itemId: tItem.id,
              title: tItem.getField("title"),
              firstCreator: tItem.getField("firstCreator"),
              relationType: "transitive",
              date: tItem.getField("date"),
            });
          }
          queue.push(tItem.id);
        }
        if (visited.size > 100) break; // Safety limit
      }
    }

    return { itemId: args.itemId, total: backlinks.length, backlinks };
  },

  async researchTrends(args: {
    collectionId?: number;
    dimensions?: string[];
  }): Promise<any> {
    const dims = args.dimensions || ["year", "publicationType", "creator", "tag"];
    const result: any = {};

    // Collect items via Zotero API (Zotero 8 compatible)
    let items: any[];
    if (args.collectionId) {
      const col = (Zotero as any).Collections.get(args.collectionId);
      if (!col) throw new Error(`Collection ${args.collectionId} not found`);
      items = col.getChildItems();
    } else {
      items = (Zotero as any).Items.getAll().filter((i: any) => i.isRegularItem());
    }

    result.totalItems = items.length;

    // Year distribution
    if (dims.includes("year")) {
      const yearMap = new Map<string, number>();
      for (const item of items) {
        const date = (item.getField("date") || "").slice(0, 4);
        if (/^\d{4}$/.test(date)) {
          yearMap.set(date, (yearMap.get(date) || 0) + 1);
        }
      }
      result.yearDistribution = Array.from(yearMap.entries())
        .map(([year, count]) => ({ year, count }))
        .sort((a, b) => a.year.localeCompare(b.year));
    }

    // Publication type distribution
    if (dims.includes("publicationType")) {
      const typeMap = new Map<string, number>();
      for (const item of items) {
        const typeName = item.getItemType(true) || "other";
        typeMap.set(typeName, (typeMap.get(typeName) || 0) + 1);
      }
      result.typeDistribution = Array.from(typeMap.entries())
        .map(([type, count]) => ({ type, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
    }

    // Top authors
    if (dims.includes("creator")) {
      const authorMap = new Map<string, number>();
      for (const item of items) {
        const creators = item.getCreators?.() || [];
        for (const c of creators) {
          if (c.creatorTypeID === (Zotero as any).CreatorTypes.getID("author")) {
            const name = [c.lastName, c.firstName].filter(Boolean).join(", ");
            if (name) authorMap.set(name, (authorMap.get(name) || 0) + 1);
          }
        }
      }
      result.topAuthors = Array.from(authorMap.entries())
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 20);
    }

    // Top tags
    if (dims.includes("tag")) {
      const tagMap = new Map<string, number>();
      for (const item of items) {
        const tags = item.getTags?.() || [];
        for (const t of tags) {
          tagMap.set(t.tag, (tagMap.get(t.tag) || 0) + 1);
        }
      }
      result.topTags = Array.from(tagMap.entries())
        .map(([tag, count]) => ({ tag, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 30);
    }

    return result;
  },

  async recommendPapers(args: {
    itemId: number;
    strategy?: "keyword" | "fulltext" | "citation" | "hybrid";
    maxResults?: number;
  }): Promise<any> {
    const strategy = args.strategy || "hybrid";
    const maxResults = args.maxResults || 10;
    const item = Zotero.Items.get(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const scoreMap = new Map<number, { score: number; strategy: string }>();
    const seedId = args.itemId;

    // Strategy: fulltext similarity
    if (strategy === "fulltext" || strategy === "hybrid") {
      try {
        const similar = await FulltextSearch.findSimilar(seedId, maxResults * 2);
        for (const s of similar) {
          if (s.itemID === seedId) continue;
          const existing = scoreMap.get(s.itemID);
          const newScore = existing ? existing.score + s.similarity * 0.4 : s.similarity * 0.4;
          scoreMap.set(s.itemID, { score: newScore, strategy: "fulltext" });
        }
      } catch {
        // FulltextSearch may fail if no index
      }
    }

    // Strategy: keyword matching
    if (strategy === "keyword" || strategy === "hybrid") {
      const { extractPaperKeywords } = await import("./atomic/keyword-extractor");
      const keywords = extractPaperKeywords(
        item.getField("title") || "",
        item.getField("abstractNote") || "",
        undefined,
        10,
      );
      const searchTerms = keywords.map(k => k.keyword).join(" ");
      const s = new Zotero.Search();
      s.addCondition("quicksearch-titleCreatorYear", "contains", searchTerms);
      s.addCondition("itemType", "isNot", "attachment");
      s.addCondition("itemType", "isNot", "note");
      const ids = await s.search();
      for (const id of ids) {
        if (id === seedId) continue;
        const existing = scoreMap.get(id);
        const newScore = existing ? existing.score + 0.3 : 0.3;
        scoreMap.set(id, { score: newScore, strategy: "keyword" });
      }
    }

    // Strategy: citation network
    if (strategy === "citation" || strategy === "hybrid") {
      try {
        const { default: CitationNetwork } = await import("../../research/CitationNetwork");
        const influential = await CitationNetwork.getInfluentialPapers([seedId], maxResults);
        for (const paper of influential) {
          if (paper.itemId === seedId) continue;
          const existing = scoreMap.get(paper.itemId);
          const newScore = existing ? existing.score + 0.3 : 0.3;
          scoreMap.set(paper.itemId, { score: newScore, strategy: "citation" });
        }
      } catch {
        // CitationNetwork may not be available
      }
    }

    // Sort and return
    const sorted = [...scoreMap.entries()]
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, maxResults);

    return {
      itemId: seedId,
      strategy,
      recommendations: sorted.map(([itemId, data]) => {
        const recItem = Zotero.Items.get(itemId);
        return {
          itemId,
          title: recItem ? recItem.getField("title") : "Unknown",
          firstCreator: recItem ? recItem.getField("firstCreator") : "",
          score: Math.round(data.score * 100) / 100,
          matchedBy: data.strategy,
        };
      }),
    };
  },

  async summarizePaper(args: {
    itemId: number;
    mode?: "extractive" | "abstractive";
    maxLength?: number;
  }): Promise<any> {
    const mode = args.mode || "extractive";
    const maxLength = args.maxLength || 500;
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) throw new Error(`Item ${args.itemId} not found`);

    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const firstCreator = item.getField("firstCreator") || "";
    const date = item.getField("date") || "";

    if (mode === "extractive") {
      // Extract key sentences from abstract based on keyword scoring
      const sentences = abstract.split(/(?<=[.!?])\s+/).filter(s => s.length > 20);
      if (sentences.length === 0) {
        return { itemId: args.itemId, mode, summary: abstract.substring(0, maxLength) || "No abstract available" };
      }

      const { extractKeywords } = await import("./atomic/keyword-extractor");
      const keywords = extractKeywords(title + " " + abstract, 15, 0.05);
      const kwSet = new Set(keywords.map(k => k.keyword.toLowerCase()));

      // Score each sentence by keyword density
      const scored = sentences.map(sentence => {
        const lower = sentence.toLowerCase();
        let hits = 0;
        for (const kw of kwSet) {
          if (lower.includes(kw)) hits++;
        }
        return { sentence, score: hits / Math.max(sentence.length / 50, 1) };
      });

      scored.sort((a, b) => b.score - a.score);
      const topSentences = scored.slice(0, 5);
      // Re-order by original position
      const selected = topSentences.map(s => s.sentence);
      let summary = selected.join(" ");
      if (summary.length > maxLength) {
        summary = summary.substring(0, maxLength).replace(/\s+\S*$/, "...");
      }

      return {
        itemId: args.itemId,
        mode: "extractive",
        title,
        firstCreator,
        date,
        sentencesUsed: selected.length,
        totalSentences: sentences.length,
        summary,
      };
    } else {
      // Abstractive: return metadata for AI to generate summary
      return {
        itemId: args.itemId,
        mode: "abstractive",
        title,
        firstCreator,
        date,
        DOI: item.getField("DOI"),
        abstract,
        abstractLength: abstract.length,
        instruction: "Generate a concise summary of this paper based on the provided metadata and abstract.",
      };
    }
  },

  async buildRelationshipGraph(args: {
    seedItemIds?: number[];
    depth?: number;
    types?: string[];
    maxNodes?: number;
  }): Promise<any> {
    const maxNodes = args.maxNodes || 50;
    const depth = args.depth || 1;
    const types = args.types || ["relation", "author-cooccurrence", "tag-cooccurrence", "publication", "publisher"];
    const seeds = args.seedItemIds || [];

    const nodes = new Map<string, { id: string; title: string; type: string }>();
    const edges: Array<{ source: string; target: string; type: string; weight: number }> = [];
    const visitedItems = new Set<number>(seeds);

    function addNode(id: string, title: string, type: string) {
      if (!nodes.has(id) && nodes.size < maxNodes) {
        nodes.set(id, { id, title, type });
      }
    }
    function addEdge(source: string, target: string, type: string, weight: number = 1) {
      if (nodes.has(source) && nodes.has(target)) {
        edges.push({ source, target, type, weight });
      }
    }

    // Add seed nodes
    for (const id of seeds) {
      const item = Zotero.Items.get(id);
      if (item) {
        addNode(`item-${id}`, item.getField("title") || `Item ${id}`, "item");
      }
    }

    // BFS
    let frontier = [...seeds];
    for (let d = 0; d < depth && frontier.length > 0 && nodes.size < maxNodes; d++) {
      const nextFrontier: number[] = [];

      for (const itemId of frontier) {
        const item = Zotero.Items.get(itemId);
        if (!item) continue;

        // 1. Zotero relations
        if (types.includes("relation")) {
          try {
            const rels = item.getRelations();
            for (const [pred, objs] of Object.entries(rels)) {
              for (const obj of objs as string[]) {
                const match = obj.match(/items\/([A-Z0-9]+)/);
                if (match) {
                  const relatedItem = await Zotero.Items.getByLibraryAndKeyAsync(
                    Zotero.Libraries.userLibraryID, match[1]
                  );
                  if (relatedItem && !visitedItems.has(relatedItem.id)) {
                    visitedItems.add(relatedItem.id);
                    nextFrontier.push(relatedItem.id);
                    addNode(`item-${relatedItem.id}`, relatedItem.getField("title") || `Item ${relatedItem.id}`, "item");
                    addEdge(`item-${itemId}`, `item-${relatedItem.id}`, "relation");
                  }
                }
              }
            }
          } catch {
            // Relations may fail
          }
        }

        // 2. Author co-occurrence
        if (types.includes("author-cooccurrence")) {
          const creators = item.getCreators();
          for (const c of creators) {
            const authorName = [c.lastName, c.firstName].filter(Boolean).join(", ");
            if (!authorName) continue;
            const authorKey = `author-${authorName}`;
            addNode(authorKey, authorName, "author");
            addEdge(`item-${itemId}`, authorKey, "authored-by");

            // Find other items by this author
            try {
              const creatorID = await (Zotero as any).Creators.getIDFromData(
                { firstName: c.firstName || "", lastName: c.lastName || "", fieldMode: c.fieldMode || 0 },
                false,
              );
              if (creatorID) {
                const coItems = await (Zotero as any).Creators.getItemsWithCreator(creatorID);
                for (const coId of coItems as number[]) {
                  if (coId !== itemId && !visitedItems.has(coId) && nodes.size < maxNodes) {
                    visitedItems.add(coId);
                    nextFrontier.push(coId);
                    const coItem = Zotero.Items.get(coId);
                    if (coItem) {
                      addNode(`item-${coId}`, coItem.getField("title") || `Item ${coId}`, "item");
                      addEdge(`item-${coId}`, authorKey, "authored-by");
                    }
                  }
                }
              }
            } catch {
              // Creator lookup may fail
            }
          }
        }

        // 3. Tag co-occurrence
        if (types.includes("tag-cooccurrence")) {
          for (const t of item.getTags()) {
            const tagName = (t as any).tag || t;
            addNode(`tag-${tagName}`, tagName, "tag");
            addEdge(`item-${itemId}`, `tag-${tagName}`, "has-tag");
          }
        }

        // 4. Publication / Journal
        if (types.includes("publication")) {
          const pub = item.getField("publicationTitle");
          if (pub) {
            addNode(`journal-${pub}`, pub, "journal");
            addEdge(`item-${itemId}`, `journal-${pub}`, "published-in");
          }
        }

        // 5. Publisher
        if (types.includes("publisher")) {
          const publisher = item.getField("publisher");
          if (publisher) {
            addNode(`publisher-${publisher}`, publisher, "publisher");
            addEdge(`item-${itemId}`, `publisher-${publisher}`, "published-by");
          }
        }
      }

      frontier = nextFrontier;
    }

    return {
      totalNodes: nodes.size,
      totalEdges: edges.length,
      nodes: [...nodes.values()],
      edges,
    };
  },

  async fulltextQA(args: {
    question: string;
    itemId?: number;
    collectionId?: number;
    maxPassages?: number;
  }): Promise<any> {
    const maxPassages = args.maxPassages || 5;

    // Determine search scope
    let attachmentIds: number[] = [];
    if (args.itemId) {
      const item = Zotero.Items.get(args.itemId);
      if (!item) throw new Error(`Item ${args.itemId} not found`);
      attachmentIds = item.getAttachments().filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });
    } else {
      // Search all items (optionally scoped by collection)
      const s = new Zotero.Search();
      s.addCondition("itemType", "is", "attachment");
      s.addCondition("contentType", "is", "application/pdf");
      if (args.collectionId) {
        s.addCondition("collectionID", "is", String(args.collectionId));
      }
      attachmentIds = await s.search();
      attachmentIds = attachmentIds.slice(0, 200); // Limit scope
    }

    // Full-text search
    const Fulltext = (Zotero as any).Fulltext;
    const passages: any[] = [];

    if (Fulltext && Fulltext.findTextInItems && attachmentIds.length > 0) {
      const items = attachmentIds.map((id: number) => Zotero.Items.get(id)).filter(Boolean);
      try {
        const matches = await Fulltext.findTextInItems(items, args.question, "phrase");
        for (const m of matches as any[]) {
          const att = Zotero.Items.get(m.id);
          if (!att) continue;
          const parent = att.parentItem;
          const snippet = (m.match || "").trim();
          if (snippet.length > 0) {
            passages.push({
              itemId: parent ? parent.id : att.id,
              title: parent ? parent.getField("title") : att.getField("title"),
              snippet,
              source: "fulltext",
              page: m.page || null,
            });
          }
        }
      } catch {
        // Fulltext search may fail
      }
    }

    // Sort by relevance (snippet length and question keyword overlap)
    const questionTerms = new Set(args.question.toLowerCase().split(/\s+/).filter(w => w.length > 2));
    passages.sort((a, b) => {
      const aScore = questionTerms.size > 0
        ? [...questionTerms].filter(t => a.snippet.toLowerCase().includes(t)).length
        : a.snippet.length;
      const bScore = questionTerms.size > 0
        ? [...questionTerms].filter(t => b.snippet.toLowerCase().includes(t)).length
        : b.snippet.length;
      return bScore - aScore;
    });

    const topPassages = passages.slice(0, maxPassages);

    return {
      question: args.question,
      totalMatches: passages.length,
      returnedPassages: topPassages.length,
      passages: topPassages,
      instruction: topPassages.length > 0
        ? `Based on the ${topPassages.length} passages above, answer the question: "${args.question}". Cite the source title for each claim.`
        : "No relevant passages found in the full-text index. Try rephrasing the question or checking if the PDFs are indexed.",
    };
  },

  // ==================== Annotation Management ====================

  async syncAnnotationTagsToParent(args: {
    itemIds: number[];
    mode?: "add" | "sync" | "remove";
    filterTypes?: string[];
  }): Promise<any> {
    const mode = args.mode || "add";
    const typeMap: Record<number, string> = { 1: "highlight", 2: "note", 3: "image", 4: "ink", 5: "underline", 6: "text" };
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const item = Zotero.Items.get(itemId);
        if (!item) { results.push({ itemId, error: "Not found" }); continue; }

        const parentTags = new Set(item.getTags().map((t: any) => t.tag));
        const annotationTags = new Set<string>();
        const allAnnotationTags = new Set<string>();

        const attachmentIds = item.getAttachments().filter((id: number) => {
          const att = Zotero.Items.get(id);
          return att && att.isPDFAttachment();
        });

        for (const attId of attachmentIds) {
          const att = Zotero.Items.get(attId);
          if (!att) continue;
          const annIds = att.getAnnotations();
          for (const annId of annIds) {
            const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
            if (!ann) continue;
            if (args.filterTypes && args.filterTypes.length > 0) {
              const annType = typeMap[ann.annotationType as unknown as number] || "unknown";
              if (!args.filterTypes.includes(annType)) continue;
            }
            for (const t of ann.getTags()) {
              allAnnotationTags.add(typeof t === "string" ? t : (t as any).tag || t);
            }
          }
        }

        let newTags: string[] = [];

        if (mode === "add") {
          for (const tag of allAnnotationTags) {
            if (!parentTags.has(tag)) {
              item.addTag(tag);
              newTags.push(tag);
              parentTags.add(tag);
            }
          }
          if (newTags.length > 0) await item.saveTx();
        } else if (mode === "sync") {
          for (const tag of allAnnotationTags) {
            if (!parentTags.has(tag)) {
              item.addTag(tag);
              newTags.push(tag);
            }
          }
          // Remove parent tags not in annotation tags
          const toRemove: string[] = [];
          for (const tag of parentTags) {
            if (!allAnnotationTags.has(tag)) {
              item.removeTag(tag);
              toRemove.push(tag);
            }
          }
          if (newTags.length > 0 || toRemove.length > 0) await item.saveTx();
          results.push({ itemId, added: newTags, removed: toRemove });
          continue;
        } else if (mode === "remove") {
          const toRemove: string[] = [];
          for (const tag of parentTags) {
            if (!allAnnotationTags.has(tag)) {
              item.removeTag(tag);
              toRemove.push(tag);
            }
          }
          if (toRemove.length > 0) await item.saveTx();
          results.push({ itemId, removed: toRemove });
          continue;
        }

        results.push({ itemId, newTags });
      } catch (e: any) {
        results.push({ itemId, error: e.message });
      }
    }

    return { total: args.itemIds.length, results };
  },

  async exportAnnotationsPlain(args: {
    itemIds: number[];
    includeMetadata?: boolean;
    separator?: string;
    format?: "markdown" | "txt" | "json";
  }): Promise<any> {
    const separator = args.separator || "\n---\n";
    const includeMetadata = args.includeMetadata || false;
    const format = args.format || "markdown";
    const typeMap: Record<number, string> = { 1: "highlight", 2: "note", 3: "image", 4: "ink", 5: "underline", 6: "text" };
    const sections: string[] = [];

    for (const itemId of args.itemIds) {
      const item = Zotero.Items.get(itemId);
      if (!item) continue;
      const title = item.getField("title") || `Item ${itemId}`;

      const attachmentIds = item.getAttachments().filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });

      const annotations: any[] = [];
      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (!att) continue;
        for (const annId of att.getAnnotations()) {
          const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
          if (!ann) continue;
          const annType = ann.annotationType as unknown as number;
          // Skip image/ink annotations for plain text export
          if (annType === 3 || annType === 4) continue;
          const text = (ann.annotationText || "").trim();
          const comment = (ann.annotationComment || "").trim();
          if (!text && !comment) continue;
          annotations.push({
            type: typeMap[annType] || "unknown",
            color: ann.annotationColor || "#ffd400",
            pageLabel: ann.annotationPageLabel || "",
            text,
            comment,
          });
        }
      }

      if (annotations.length === 0) continue;

      if (format === "json") {
        sections.push(JSON.stringify({ title, itemId, annotations }));
      } else {
        let section = "";
        if (includeMetadata) {
          section += `## ${title}\n\n`;
        }
        for (const ann of annotations) {
          if (ann.text) section += `> ${ann.text}\n`;
          if (ann.comment) section += `\n${ann.comment}\n`;
          section += "\n";
        }
        sections.push(section);
      }
    }

    const content = format === "json" ? "[\n" + sections.join(",\n") + "\n]" : sections.join(separator);
    return { format, totalItems: args.itemIds.length, content };
  },

  async exportAnnotationsGrouped(args: {
    itemIds: number[];
    groupBy?: "color" | "tag" | "type" | "page";
    format?: "markdown" | "json" | "csv";
    filterTypes?: string[];
  }): Promise<any> {
    const groupBy = args.groupBy || "color";
    const format = args.format || "markdown";
    const typeMap: Record<number, string> = { 1: "highlight", 2: "note", 3: "image", 4: "ink", 5: "underline", 6: "text" };
    const allAnnotations: any[] = [];

    for (const itemId of args.itemIds) {
      const item = Zotero.Items.get(itemId);
      if (!item) continue;
      const attachmentIds = item.getAttachments().filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });
      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (!att) continue;
        for (const annId of att.getAnnotations()) {
          const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
          if (!ann) continue;
          const annType = typeMap[ann.annotationType as unknown as number] || "unknown";
          if (args.filterTypes && !args.filterTypes.includes(annType)) continue;
          allAnnotations.push({
            itemId,
            itemTitle: item.getField("title") || "",
            type: annType,
            color: ann.annotationColor || "#ffd400",
            pageLabel: ann.annotationPageLabel || "",
            text: (ann.annotationText || "").trim(),
            comment: (ann.annotationComment || "").trim(),
            tags: ann.getTags().map((t: any) => t.tag || t),
          });
        }
      }
    }

    // Group
    const groups: Map<string, any[]> = new Map();
    for (const ann of allAnnotations) {
      let key: string;
      if (groupBy === "color") key = ann.color || "no-color";
      else if (groupBy === "type") key = ann.type;
      else if (groupBy === "page") key = ann.pageLabel || "no-page";
      else if (groupBy === "tag") key = ann.tags.length > 0 ? ann.tags[0] : "untagged";
      else key = "other";
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(ann);
    }

    if (format === "json") {
      return { total: allAnnotations.length, groups: Object.fromEntries(groups) };
    }

    if (format === "csv") {
      const header = "Item,Title,Type,Color,Page,Text,Comment,Tags";
      const rows = [header];
      for (const [key, anns] of groups) {
        for (const ann of anns) {
          const text = `"${(ann.text || "").replace(/"/g, '""')}"`;
          const comment = `"${(ann.comment || "").replace(/"/g, '""')}"`;
          const tags = `"${ann.tags.join("; ")}"`;
          rows.push(`${ann.itemId},"${ann.itemTitle}","${ann.type}","${ann.color}","${ann.pageLabel}",${text},${comment},${tags}`);
        }
      }
      return { total: allAnnotations.length, content: rows.join("\n") };
    }

    // Markdown
    const colorEmoji: Record<string, string> = {
      "#ffd400": "Yellow", "#ff6666": "Red", "#5fb236": "Green", "#2ea8e5": "Blue",
      "#a28ae5": "Purple", "#ff8c00": "Orange", "#ffffff": "White",
    };
    const mdLines: string[] = [`# Grouped Annotations (by ${groupBy})\n`];
    for (const [key, anns] of groups) {
      const label = groupBy === "color" ? (colorEmoji[key] || key) : key;
      mdLines.push(`## ${label} (${anns.length})\n`);
      for (const ann of anns) {
        mdLines.push(`- **${ann.itemTitle}** (p.${ann.pageLabel})`);
        if (ann.text) mdLines.push(`  > ${ann.text}`);
        if (ann.comment) mdLines.push(`  ${ann.comment}`);
      }
      mdLines.push("");
    }
    return { total: allAnnotations.length, content: mdLines.join("\n") };
  },

  async exportAnnotationsStructured(args: {
    itemIds: number[];
    format: "markdown" | "csv" | "json" | "tsv";
    columns?: string[];
    includeImageAnnotations?: boolean;
  }): Promise<any> {
    const format = args.format || "csv";
    const typeMap: Record<number, string> = { 1: "highlight", 2: "note", 3: "image", 4: "ink", 5: "underline", 6: "text" };
    const allColumns = ["itemTitle", "firstCreator", "date", "annotationType", "color", "pageLabel", "text", "comment", "tags"];
    const columns = args.columns || allColumns;
    const rows: any[] = [];

    for (const itemId of args.itemIds) {
      const item = Zotero.Items.get(itemId);
      if (!item) continue;
      const attachmentIds = item.getAttachments().filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });
      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (!att) continue;
        for (const annId of att.getAnnotations()) {
          const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
          if (!ann) continue;
          const annType = ann.annotationType as unknown as number;
          if (annType === 3 && !args.includeImageAnnotations) continue;
          const row: any = {};
          for (const col of columns) {
            if (col === "itemTitle") row[col] = item.getField("title") || "";
            else if (col === "firstCreator") row[col] = item.getField("firstCreator") || "";
            else if (col === "date") row[col] = item.getField("date") || "";
            else if (col === "annotationType") row[col] = typeMap[annType] || "unknown";
            else if (col === "color") row[col] = ann.annotationColor || "";
            else if (col === "pageLabel") row[col] = ann.annotationPageLabel || "";
            else if (col === "text") row[col] = (ann.annotationText || "").trim();
            else if (col === "comment") row[col] = (ann.annotationComment || "").trim();
            else if (col === "tags") row[col] = ann.getTags().map((t: any) => t.tag || t).join("; ");
            else row[col] = "";
          }
          rows.push(row);
        }
      }
    }

    if (format === "json") {
      return { total: rows.length, data: rows };
    }

    if (format === "markdown") {
      const header = "| " + columns.join(" | ") + " |";
      const separator = "| " + columns.map(() => "---").join(" | ") + " |";
      const mdRows = rows.map(r => "| " + columns.map(c => {
        const val = String(r[c] || "").replace(/"/g, '""').replace(/\|/g, "\\|");
        return val;
      }).join(" | ") + " |");
      return { total: rows.length, content: [header, separator, ...mdRows].join("\n") };
    }

    const sep = format === "tsv" ? "\t" : ",";
    const header = columns.join(sep);
    const dataRows = rows.map(r => columns.map(c => {
      const val = String(r[c] || "").replace(/"/g, '""');
      return `"${val}"`;
    }).join(sep));
    const bom = "\uFEFF";
    return { total: rows.length, content: bom + header + "\n" + dataRows.join("\n") };
  },

  async exportImageAnnotations(args: {
    itemIds: number[];
    noteTitle?: string;
  }): Promise<any> {
    const Annotations = (Zotero as any).Annotations;
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const item = Zotero.Items.get(itemId);
        if (!item) { results.push({ itemId, error: "Not found" }); continue; }

        const attachmentIds = item.getAttachments().filter((id: number) => {
          const att = Zotero.Items.get(id);
          return att && att.isPDFAttachment();
        });

        let exported = 0;
        for (const attId of attachmentIds) {
          const att = Zotero.Items.get(attId);
          if (!att) continue;

          for (const annId of att.getAnnotations()) {
            const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
            if (!ann || (ann.annotationType as unknown as number) !== 3) continue; // Only image annotations

            const hasImage = Annotations ? Annotations.hasCacheImage(ann) : false;
            if (!hasImage) { continue; }

            const imgPath = Annotations ? Annotations.getCacheImagePath(ann) : null;
            if (!imgPath) { continue; }

            // Read image as base64
            const imgData = (Zotero as any).File.getBinaryContents(imgPath);
            if (!imgData) { continue; }

            // Convert Uint8Array to base64
            let base64 = "";
            const bytes = new Uint8Array(imgData);
            for (let i = 0; i < bytes.length; i++) {
              base64 += String.fromCharCode(bytes[i]);
            }
            base64 = btoa(base64);

            // Create child note
            const note = new Zotero.Item("note");
            note.parentID = itemId;
            const title = args.noteTitle || `Image Annotations - ${(item.getField("title") || "").substring(0, 50)}`;
            const pageLabel = ann.annotationPageLabel || "?";
            const comment = (ann.annotationComment || "").trim();
            note.setNote(
              `<h1>${title}</h1>` +
              `<p>Page ${pageLabel}</p>` +
              `<img src="data:image/png;base64,${base64}" />` +
              (comment ? `<p>${comment}</p>` : "")
            );
            await note.saveTx();
            exported++;
          }
        }
        results.push({ itemId, exported });
      } catch (e: any) {
        results.push({ itemId, error: e.message });
      }
    }

    return { total: args.itemIds.length, results };
  },

  async detectExternalAnnotations(args: {
    itemIds?: number[];
  }): Promise<any> {
    let itemIds = args.itemIds;

    if (!itemIds || itemIds.length === 0) {
      // Get recently modified items
      const s = new Zotero.Search();
      s.addCondition("itemType", "isNot", "attachment");
      s.addCondition("itemType", "isNot", "note");
      s.addCondition("sort", "dateModified", "descending");
      const ids = await s.search();
      itemIds = ids.slice(0, 50);
    }

    const items: any[] = [];

    for (const itemId of itemIds) {
      const item = Zotero.Items.get(itemId);
      if (!item) continue;

      const attachmentIds = item.getAttachments().filter((id: number) => {
        const att = Zotero.Items.get(id);
        return att && att.isPDFAttachment();
      });

      for (const attId of attachmentIds) {
        const att = Zotero.Items.get(attId);
        if (!att) continue;
        for (const annId of att.getAnnotations()) {
          const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
          if (!ann) continue;
          if (ann.annotationIsExternal !== 1 as any) continue;

          const authorName = ann.annotationAuthorName || "Unknown";
          const existing = items.find(i => i.itemId === itemId);
          if (existing) {
            existing.externalCount++;
          } else {
            items.push({
              itemId,
              title: item.getField("title") || `Item ${itemId}`,
              externalCount: 1,
              authorName,
            });
          }
        }
      }
    }

    return { total: items.length, items };
  },

  async updateUserProfile(args: {
    dimension: string;
    observation: string;
  }): Promise<{ success: boolean }> {
    const validDimensions = ["preferences", "interests", "emotions", "comprehension", "ideas"];
    if (!validDimensions.includes(args.dimension)) {
      return { success: false };
    }
    try {
      const { addObservation } = await import("./atomic/profile-observer");
      await addObservation(
        args.dimension as import("../../../types/memory").ProfileDimension,
        args.observation,
      );
      return { success: true };
    } catch {
      return { success: false };
    }
  },

  async rememberUserFact(args: {
    key: string;
    content: string;
  }): Promise<{ success: boolean; id?: string }> {
    if (!args.key || !args.content) return { success: false };
    try {
      const { rememberFact } = await import("./atomic/memory-observer");
      const result = await rememberFact(args.key, args.content);
      return { success: true, id: result.id };
    } catch {
      return { success: false };
    }
  },

  async getUserMemory(args?: Record<string, never>): Promise<{
    facts: Array<{ id: string; key: string; content: string }>;
    profile: Record<string, string[]>;
  }> {
    try {
      const { getFacts, getProfileSummary } = await import("./atomic/memory-observer");
      const [facts, profile] = await Promise.all([getFacts(), getProfileSummary()]);
      return { facts, profile };
    } catch {
      return { facts: [], profile: {} };
    }
  },

  async searchUserMemory(args: {
    query: string;
    limit?: number;
    dimension?: string;
  }): Promise<{ results: Array<{ source: string; dimension?: string; id?: string; key?: string; content: string; score: number }> }> {
    if (!args.query) return { results: [] };
    try {
      const { searchMemory } = await import("./atomic/memory-observer");
      const results = await searchMemory(args.query, {
        limit: args.limit,
        dimension: args.dimension,
      });
      return { results };
    } catch {
      return { results: [] };
    }
  },

  async forgetUserFact(args: {
    factId: string;
  }): Promise<{ success: boolean }> {
    if (!args.factId) return { success: false };
    try {
      const { forgetFact } = await import("./atomic/memory-observer");
      return { success: await forgetFact(args.factId) };
    } catch {
      return { success: false };
    }
  },

  async formatCitation(args: { itemId: number; style?: string }): Promise<{ success: boolean; citation?: string }> {
    try {
      const CiteManager = (await import("../../cite/CiteManager")).default;
      const citation = await CiteManager.makeCitation(args.itemId, args.style || "apa");
      return { success: !!citation, citation };
    } catch {
      return { success: false };
    }
  },

  async generateBibliography(args: { itemIds: string; style?: string }): Promise<{ success: boolean; bibliography?: string }> {
    try {
      const CiteManager = (await import("../../cite/CiteManager")).default;
      const ids = args.itemIds.split(",").map(s => parseInt(s.trim())).filter(n => !isNaN(n));
      if (ids.length === 0) return { success: false };
      const bibliography = await CiteManager.makeBibliography(ids, args.style || "apa");
      return { success: !!bibliography, bibliography };
    } catch {
      return { success: false };
    }
  },

  // === Undo Support ===
  // Pre-state snapshots captured BEFORE write operations execute.
  // capturePreState() runs before the handler, captureUndo() runs after.
  // captureUndo receives the pre-state to build correct revert closures.

  async capturePreState(toolName: string, args: any): Promise<any> {
    try {
      switch (toolName) {
        case "update-tags": {
          const itemIds: number[] = args.itemIds || [];
          const states: Array<{ id: number; tags: string[] }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              states.push({ id, tags: item.getTags().map((t: any) => t.tag) });
            }
          }
          return states;
        }
        case "update-item-field": {
          const itemIds: number[] = args.itemIds || [];
          const field: string = args.field || "";
          const states: Array<{ id: number; value: string }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              states.push({ id, value: item.getField(field) });
            }
          }
          return states;
        }
        case "update-note":
        case "append-to-note": {
          const note = await Zotero.Items.getAsync(args.noteId);
          return note ? note.getNote() : null;
        }
        case "move-to-collection": {
          const itemIds: number[] = args.itemIds || [];
          const collections: Array<{ itemId: number; collectionIds: number[] }> = [];
          for (const id of itemIds) {
            const item = await Zotero.Items.getAsync(id);
            if (item) {
              collections.push({ itemId: id, collectionIds: item.getCollections() });
            }
          }
          return collections;
        }
        default:
          // delete-*, create-*, import-* don't need pre-state
          return null;
      }
    } catch {
      return null;
    }
  },

  async captureUndo(toolName: string, args: any, result: any, preState: any): Promise<{ description: string; revert: () => Promise<void> } | null> {
    try {
      switch (toolName) {
        case "update-tags": {
          const states: Array<{ id: number; tags: string[] }> = preState || [];
          return {
            description: `Update tags on ${(args.itemIds || []).length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const state of states) {
                  const item = await Zotero.Items.getAsync(state.id);
                  if (!item) continue;
                  const currentTags = item.getTags();
                  for (const t of currentTags) item.removeTag(t.tag);
                  for (const tag of state.tags) item.addTag(tag);
                  await item.save();
                }
              });
            },
          };
        }
        case "update-item-field": {
          const states: Array<{ id: number; value: string }> = preState || [];
          const field: string = args.field || "";
          return {
            description: `Update ${field} on ${(args.itemIds || []).length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const state of states) {
                  const item = await Zotero.Items.getAsync(state.id);
                  if (!item) continue;
                  item.setField(field, state.value);
                  await item.save();
                }
              });
            },
          };
        }
        case "update-note": {
          const originalContent: string = preState;
          if (originalContent === null) return null;
          return {
            description: "Update note",
            revert: async () => {
              const n = await Zotero.Items.getAsync(args.noteId);
              if (n) { n.setNote(originalContent); await n.saveTx(); }
            },
          };
        }
        case "append-to-note": {
          const originalContent: string = preState || "";
          return {
            description: "Append to note",
            revert: async () => {
              const n = await Zotero.Items.getAsync(args.noteId);
              if (n) { n.setNote(originalContent); await n.saveTx(); }
            },
          };
        }
        case "delete-item": {
          const deletedIds: number[] = (result?.results || [])
            .filter((r: any) => r.success)
            .map((r: any) => r.itemId);
          return {
            description: `Delete ${deletedIds.length} item(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const id of deletedIds) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = false; await item.save(); }
                }
              });
            },
          };
        }
        case "delete-note": {
          const noteId: number = args.noteId;
          return {
            description: "Delete note",
            revert: async () => {
              const note = await Zotero.Items.getAsync(noteId);
              if (note) { note.deleted = false; await note.saveTx(); }
            },
          };
        }
        case "create-collection": {
          const collectionId: number = result?.id;
          if (!collectionId) return null;
          return {
            description: `Create collection "${result?.name || ""}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(collectionId);
              if (c) { c.deleted = true; await c.saveTx(); }
            },
          };
        }
        case "delete-collection": {
          const collectionId: number = args.collectionId;
          return {
            description: `Delete collection "${result?.name || args.collectionId || ""}"`,
            revert: async () => {
              const c = await Zotero.Collections.getAsync(collectionId);
              if (c) { c.deleted = false; await c.saveTx(); }
            },
          };
        }
        case "move-to-collection": {
          const itemIds: number[] = args.itemIds || [];
          const toCollectionId: number = args.toCollectionId;
          const preCollections: Array<{ itemId: number; collectionIds: number[] }> = preState || [];
          return {
            description: `Move ${itemIds.length} item(s) to collection`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                const target = await Zotero.Collections.getAsync(toCollectionId);
                if (target) await target.removeItems(itemIds);
                // Restore original collection memberships
                for (const pre of preCollections) {
                  const item = await Zotero.Items.getAsync(pre.itemId);
                  if (!item) continue;
                  // Remove from any new collections not in original set
                  const currentCols = new Set(item.getCollections());
                  const originalCols = new Set(pre.collectionIds);
                  for (const colId of currentCols) {
                    if (!originalCols.has(colId)) {
                      const col = await Zotero.Collections.getAsync(colId);
                      if (col) await col.removeItem(item.id);
                    }
                  }
                  // Add back to any original collections no longer present
                  for (const colId of originalCols) {
                    if (!currentCols.has(colId)) {
                      const col = await Zotero.Collections.getAsync(colId);
                      if (col) await col.addItem(item.id);
                    }
                  }
                }
              });
            },
          };
        }
        case "import-article": {
          const importedIds: number[] = (result?.results || [])
            .filter((r: any) => r.success)
            .map((r: any) => r.itemId);
          return {
            description: `Import ${importedIds.length} article(s)`,
            revert: async () => {
              await Zotero.DB.executeTransaction(async () => {
                for (const id of importedIds) {
                  const item = await Zotero.Items.getAsync(id);
                  if (item) { item.deleted = true; await item.save(); }
                }
              });
            },
          };
        }
        case "create-note": {
          const noteId: number = result?.id;
          if (!noteId) return null;
          return {
            description: "Create note",
            revert: async () => {
              const note = await Zotero.Items.getAsync(noteId);
              if (note) { note.deleted = true; await note.saveTx(); }
            },
          };
        }
        default:
          return null;
      }
    } catch {
      return null;
    }
  },
};
