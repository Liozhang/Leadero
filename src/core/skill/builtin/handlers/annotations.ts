/** annotations skill handlers. */

import { getString } from "../../../../utils/locale";
import SoulManager from "../../../soul/SoulManager";

const handlers = {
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
    const validDimensions = ["research_context", "cognitive_profile", "psychological_traits", "behavioral_patterns", "workflow_preferences"];
    if (!validDimensions.includes(args.dimension)) {
      return { success: false };
    }
    try {
      const { addObservation } = await import("../atomic/profile-observer");
      await addObservation(
        args.dimension as import("../../../../types/memory").ProfileDimension,
        args.observation,
      );
      return { success: true };
    } catch {
      return { success: false };
    }
  },

  async extractUserProfile(_args: {}, _context?: any): Promise<string> {
    try {
      const { buildFromAllSessions } = await import("../../../memory/ProfileBuilder");
      const result = await buildFromAllSessions();
      return JSON.stringify(result);
    } catch (e: any) {
      return "Profile extraction failed: " + (e.message || String(e));
    }
  },

  async rememberUserFact(args: {
    key: string;
    content: string;
    ttl?: string;
  }): Promise<{ success: boolean; id?: string; rejected?: string; autoRenamed?: boolean; newKey?: string }> {
    if (!args.key || !args.content) return { success: false };
    try {
      const { rememberFact } = await import("../atomic/memory-observer");
      const result = await rememberFact(args.key, args.content, args.ttl);
      if (result.rejected) {
        return { success: false, rejected: result.rejected };
      }
      return { success: true, id: result.id, autoRenamed: result.autoRenamed, newKey: result.newKey };
    } catch {
      return { success: false };
    }
  },

  async getUserMemory(args?: Record<string, never>): Promise<{
    facts: Array<{ id: string; key: string; content: string }>;
    profile: Record<string, string[]>;
  }> {
    try {
      const { getFacts, getProfileSummary } = await import("../atomic/memory-observer");
      const [facts, profile] = await Promise.all([getFacts(), getProfileSummary()]);
      return { facts, profile };
    } catch {
      return { facts: [], profile: {} };
    }
  },

  async searchUserMemory(args: {
    keywords: string | string[];
    limit?: number;
    dimension?: string;
  }): Promise<{ results: Array<{ source: string; dimension?: string; id?: string; key?: string; content: string; score: number }> }> {
    const keywords = Array.isArray(args.keywords) ? args.keywords : [args.keywords];
    if (!keywords || keywords.length === 0 || keywords.every(k => !k)) return { results: [] };
    try {
      const { searchMemory } = await import("../atomic/memory-observer");
      const results = await searchMemory(keywords, {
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
      const { forgetFact } = await import("../atomic/memory-observer");
      return { success: await forgetFact(args.factId) };
    } catch {
      return { success: false };
    }
  },

  async setUserRule(args: { content: string }): Promise<{ success: boolean; id?: string; warning?: string }> {
    if (!args.content || args.content.trim().length === 0) return { success: false };
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      return await MemoryManager.addRule(args.content.trim());
    } catch {
      return { success: false };
    }
  },

  async removeUserRule(args: { ruleId: string }): Promise<{ success: boolean }> {
    if (!args.ruleId) return { success: false };
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      await MemoryManager.removeRule(args.ruleId);
      return { success: true };
    } catch {
      return { success: false };
    }
  },

  async getRecentSummaries(args?: { limit?: number }): Promise<{ summaries: Array<{ sessionId: string; summary: string; topics: string[] }> }> {
    try {
      const MemoryManager = (await import("../../../memory/MemoryManager")).default;
      const limit = args?.limit || 10;
      const entries = await MemoryManager.getRecentSummaries(limit);
      const summaries = entries.map((e) => {
        try {
          const parsed = JSON.parse(e.content);
          return { sessionId: e.key, summary: parsed.summary || "", topics: parsed.topics || [] };
        } catch {
          return { sessionId: e.key, summary: e.content, topics: [] };
        }
      });
      return { summaries };
    } catch {
      return { summaries: [] };
    }
  },

  async formatCitation(args: { itemId: number; style?: string }): Promise<{ success: boolean; citation?: string }> {
    try {
      const CiteManager = (await import("../../../cite/CiteManager")).default;
      const citation = await CiteManager.makeCitation(args.itemId, args.style || "apa");
      return { success: !!citation, citation };
    } catch {
      return { success: false };
    }
  },

  async generateBibliography(args: { itemIds: string; style?: string }): Promise<{ success: boolean; bibliography?: string }> {
    try {
      const CiteManager = (await import("../../../cite/CiteManager")).default;
      const ids = args.itemIds.split(",").map(s => parseInt(s.trim())).filter(n => !isNaN(n));
      if (ids.length === 0) return { success: false };
      const bibliography = await CiteManager.makeBibliography(ids, args.style || "apa");
      return { success: !!bibliography, bibliography };
    } catch {
      return { success: false };
    }
  },

};

export default handlers;
