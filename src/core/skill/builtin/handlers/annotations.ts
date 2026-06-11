/** annotations skill handlers. */

/**
 * Generate a random 8-char hex key (fallback when Zotero.DataObjectUtilities is unavailable).
 */
function generateAnnotationKey(): string {
  if ((Zotero as any).DataObjectUtilities?.generateKey) {
    return (Zotero as any).DataObjectUtilities.generateKey();
  }
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let key = "";
  for (let i = 0; i < 8; i++) {
    key += chars[Math.floor(Math.random() * chars.length)];
  }
  return key;
}

/**
 * Build sortIndex for an annotation.
 * Format: pageIndex(5-digit zero-padded)|yPos(6-digit zero-padded)|xPos(5-digit zero-padded)
 */
function buildSortIndex(pageIndex: number, rects: number[][]): string {
  const page = String(pageIndex).padStart(5, "0");
  // Use top-left corner of first rect for position
  const y = rects.length > 0 ? Math.round(rects[0][3] || 0) : 0; // y2 (top edge in PDF coords)
  const x = rects.length > 0 ? Math.round(rects[0][0] || 0) : 0; // x1
  return `${page}|${String(y).padStart(6, "0")}|${String(x).padStart(5, "0")}`;
}

const handlers = {
  // ==================== Annotation CUD ====================

  async createAnnotation(args: {
    attachmentId: number;
    type: "highlight" | "note" | "underline" | "text";
    pageIndex: number;
    rects: number[][];
    text?: string;
    comment?: string;
    color?: string;
    tags?: string[];
  }): Promise<any> {
    const att = await Zotero.Items.getAsync(args.attachmentId);
    if (!att) {
      return { success: false, error: `Attachment ${args.attachmentId} not found` };
    }
    if (!att.isPDFAttachment()) {
      return { success: false, error: `Item ${args.attachmentId} is not a PDF attachment` };
    }

    if (!(Zotero as any).Annotations?.saveFromJSON) {
      return { success: false, error: "Zotero.Annotations.saveFromJSON is not available (requires Zotero 6+)" };
    }

    const key = generateAnnotationKey();
    const sortIndex = buildSortIndex(args.pageIndex, args.rects);

    const json: any = {
      key,
      type: args.type,
      pageLabel: String(args.pageIndex + 1), // 1-based page label
      position: {
        pageIndex: args.pageIndex,
        rects: args.rects,
      },
      sortIndex,
      color: args.color || "#ffd400",
    };

    if (args.text) {
      json.text = args.text;
    }
    if (args.comment) {
      json.comment = args.comment;
    }
    if (args.tags && args.tags.length > 0) {
      json.tags = args.tags.map((tag) => ({ name: tag }));
    }

    try {
      await (Zotero as any).Annotations.saveFromJSON(att, json);

      // Retrieve the created annotation to get its item ID
      const annIds = att.getAnnotations();
      let created = null;
      for (const annId of annIds) {
        const ann = Zotero.Items.get(typeof annId === "number" ? annId : annId.id);
        if (ann && ann.key === key) {
          created = ann;
          break;
        }
      }

      return {
        success: true,
        key,
        itemId: created ? created.id : null,
        attachmentId: args.attachmentId,
      };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  },

  async updateAnnotation(args: {
    annotationId: number;
    color?: string;
    comment?: string;
    text?: string;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.annotationId);
    if (!item) {
      return { success: false, error: `Annotation ${args.annotationId} not found` };
    }
    if (!item.isAnnotation()) {
      return { success: false, error: `Item ${args.annotationId} is not an annotation` };
    }

    const updated: string[] = [];

    if (args.color !== undefined) {
      item.annotationColor = args.color;
      updated.push("color");
    }
    if (args.comment !== undefined) {
      item.annotationComment = args.comment;
      updated.push("comment");
    }
    if (args.text !== undefined) {
      item.annotationText = args.text;
      updated.push("text");
    }

    if (updated.length === 0) {
      return { success: true, key: item.key, updated: [], message: "No fields to update" };
    }

    await item.saveTx();

    return {
      success: true,
      key: item.key,
      updated,
    };
  },

  async deleteAnnotation(args: {
    annotationIds: number[];
  }): Promise<any> {
    const ids = args.annotationIds;
    const results: any[] = [];
    let deleted = 0;

    await Zotero.DB.executeTransaction(async () => {
      for (const annId of ids) {
        try {
          const item = await Zotero.Items.getAsync(annId);
          if (!item) {
            results.push({ annotationId: annId, success: false, error: "Not found" });
            continue;
          }
          if (!item.isAnnotation()) {
            results.push({ annotationId: annId, success: false, error: "Not an annotation" });
            continue;
          }
          item.deleted = true;
          await item.saveTx();
          deleted++;
          results.push({ annotationId: annId, success: true });
        } catch (e: any) {
          results.push({ annotationId: annId, success: false, error: e.message });
        }
      }
    });

    return {
      success: true,
      deleted,
      total: ids.length,
      results,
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
      s.addCondition("sort", "dateModified", "desc");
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

  // ==================== Smart Annotation Workflow ====================

  /**
   * Auto-annotate key sentences in specified paper sections.
   */
  async autoAnnotateSections(args: {
    itemId: number;
    sections?: string[];
    strategy?: "key-sentences" | "key-claims" | "definitions" | "all-important";
    color?: string;
    maxAnnotations?: number;
    dryRun?: boolean;
  }): Promise<any> {
    const { findKeySentences, estimateTextRects } = await import("../atomic/section-annotator");
    const { parseStructureFromMarkdown } = await import("../atomic/paper-structure-parser");
    const { getPdfFullText, getFirstPdfAttachment } = await import("../../../pdf/PdfTextProvider");

    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    const attID = getFirstPdfAttachment(args.itemId);
    if (!attID) return { error: "No PDF attachment found" };

    // Get markdown for structure parsing
    let markdown: string | null = null;
    try {
      const { default: AICache, CacheKeys } = await import("../../../cache/AICache");
      const mineruMd = await AICache.get<string>(CacheKeys.mineruMarkdown(args.itemId));
      const nativeMd = await AICache.get<string>(CacheKeys.nativeMarkdown(args.itemId));
      markdown = mineruMd || nativeMd || null;
    } catch {
      // Fall through to plain text
    }

    if (!markdown) {
      try {
        const result = await getPdfFullText(attID);
        markdown = result?.text || null;
      } catch {
        return { error: "Failed to extract text from PDF" };
      }
    }

    if (!markdown) return { error: "No text content available" };

    // Parse structure
    const sections = args.sections || ["abstract", "introduction", "methods", "results", "conclusion"];
    const totalWords = markdown.split(/\s+/).filter(Boolean).length;
    const structure = await parseStructureFromMarkdown(args.itemId, markdown, Math.ceil(totalWords / 3000), sections);

    if (structure.sections.length === 0) {
      return { error: "Could not detect paper sections", itemId: args.itemId };
    }

    const maxPerSection = args.maxAnnotations || 3;
    const proposals: Array<{
      text: string;
      sectionId: string;
      sectionName: string;
      pageIndex: number;
      confidence: number;
    }> = [];

    for (const section of structure.sections) {
      if (!sections.includes(section.id)) continue;
      const keySentences = findKeySentences(section.text, maxPerSection, args.strategy);
      for (const ks of keySentences) {
        proposals.push({
          text: ks.text,
          sectionId: section.id,
          sectionName: section.name,
          pageIndex: Math.max(0, section.startPage - 1), // 0-indexed
          confidence: ks.score,
        });
      }
    }

    if (proposals.length === 0) {
      return { itemId: args.itemId, proposals: 0, message: "No key sentences found" };
    }

    if (args.dryRun) {
      return {
        itemId: args.itemId,
        title: item.getField("title"),
        dryRun: true,
        totalProposals: proposals.length,
        proposals: proposals.map(p => ({
          text: p.text,
          section: p.sectionName,
          page: p.pageIndex + 1,
          confidence: Math.round(p.confidence * 10) / 10,
        })),
      };
    }

    // Create annotations
    const color = args.color || "#ffd400";
    const created: any[] = [];
    const failed: any[] = [];

    for (const proposal of proposals) {
      try {
        const rects = estimateTextRects(markdown, proposal.text, proposal.pageIndex);
        const result = await this.createAnnotation({
          attachmentId: attID,
          type: "highlight",
          pageIndex: proposal.pageIndex,
          rects,
          text: proposal.text,
          color,
          tags: [`auto:${proposal.sectionId}`],
        });

        if (result.success) {
          created.push({
            itemId: result.itemId,
            text: proposal.text,
            section: proposal.sectionName,
            page: proposal.pageIndex + 1,
          });
        } else {
          failed.push({ text: proposal.text, error: result.error });
        }
      } catch (e: any) {
        failed.push({ text: proposal.text, error: e.message });
      }
    }

    return {
      itemId: args.itemId,
      title: item.getField("title"),
      dryRun: false,
      totalProposals: proposals.length,
      created: created.length,
      failed: failed.length,
      annotations: created,
      errors: failed,
    };
  },

  /**
   * Summarize highlights from papers into a structured note.
   */
  async summarizeAnnotations(args: {
    itemIds: number[];
    groupBy?: "section" | "color" | "chronological" | "topic";
    noteTitle?: string;
  }): Promise<any> {
    const groupBy = args.groupBy || "section";
    const allHighlights: Array<{
      itemId: number;
      itemTitle: string;
      text: string;
      comment: string;
      color: string;
      pageLabel: string;
      type: string;
    }> = [];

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
          if (annType !== 1) continue; // Only highlights

          const text = (ann.annotationText || "").trim();
          if (!text || text.length < 10) continue;

          allHighlights.push({
            itemId,
            itemTitle: item.getField("title") || "",
            text,
            comment: (ann.annotationComment || "").trim(),
            color: ann.annotationColor || "#ffd400",
            pageLabel: ann.annotationPageLabel || "",
            type: "highlight",
          });
        }
      }
    }

    if (allHighlights.length === 0) {
      return { error: "No highlights found across the specified items" };
    }

    // Group highlights
    const groups: Map<string, typeof allHighlights> = new Map();

    if (groupBy === "color") {
      for (const h of allHighlights) {
        const key = h.color;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(h);
      }
    } else if (groupBy === "chronological") {
      for (const h of allHighlights) {
        const key = `${h.itemTitle} (p.${h.pageLabel})`;
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(h);
      }
    } else if (groupBy === "topic") {
      // Simple topic grouping by first significant word
      for (const h of allHighlights) {
        const words = h.text.split(/\s+/).slice(0, 3).join(" ");
        const key = words.substring(0, 40);
        if (!groups.has(key)) groups.set(key, []);
        groups.get(key)!.push(h);
      }
    } else {
      // section: group by item
      for (const h of allHighlights) {
        if (!groups.has(h.itemTitle)) groups.set(h.itemTitle, []);
        groups.get(h.itemTitle)!.push(h);
      }
    }

    const grouped = Array.from(groups.entries()).map(([key, highlights]) => ({
      label: key,
      count: highlights.length,
      highlights: highlights.map(h => ({
        text: h.text,
        comment: h.comment,
        page: h.pageLabel,
        paper: h.itemTitle,
      })),
    }));

    const noteTitle = args.noteTitle || "Highlight Summary";

    return {
      totalHighlights: allHighlights.length,
      groupCount: grouped.length,
      groupBy,
      noteTitle,
      sections: grouped,
      instruction: "Use this data to generate a structured HTML note. Group highlights thematically, add connecting analysis, and cite page numbers. Create the note as a child of the first item.",
    };
  },

  /**
   * Batch add AI-generated comments to existing annotations.
   */
  async batchAnnotateComments(args: {
    itemId: number;
    commentStyle?: "explain" | "translate" | "critique" | "question" | "connect";
    filterColor?: string;
    language?: string;
    maxAnnotations?: number;
  }): Promise<any> {
    const modelRouter = (await import("../../../ai/ModelRouter")).default;
    const provider = modelRouter.resolve("bg.annotate-comment") || modelRouter.resolve("chat");

    if (!provider) {
      return { error: "No AI provider configured for comment generation" };
    }

    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    // Collect annotations
    const annotations: Array<{
      id: number;
      text: string;
      color: string;
      pageLabel: string;
    }> = [];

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
        if (annType !== 1) continue; // Only highlights

        const text = (ann.annotationText || "").trim();
        if (!text || text.length < 10) continue;

        const color = ann.annotationColor || "#ffd400";
        if (args.filterColor && color !== args.filterColor) continue;

        annotations.push({
          id: ann.id,
          text,
          color,
          pageLabel: ann.annotationPageLabel || "",
        });
      }
    }

    const maxAnnotations = args.maxAnnotations || 20;
    const targets = annotations.slice(0, maxAnnotations);

    if (targets.length === 0) {
      return { itemId: args.itemId, processed: 0, message: "No matching annotations found" };
    }

    const stylePrompts: Record<string, string> = {
      explain: "Explain this passage in simple terms",
      translate: "Translate this passage to {language}",
      critique: "Provide a brief critical analysis of this claim",
      question: "Generate a thought-provoking question about this passage",
      connect: "Connect this finding to broader research context",
    };

    const style = args.commentStyle || "explain";
    const language = args.language || "English";
    const promptTemplate = stylePrompts[style].replace("{language}", language);
    const paperContext = `Paper: ${item.getField("title") || "Untitled"}\nAbstract: ${(item.getField("abstractNote") || "").substring(0, 500)}`;

    const results: any[] = [];
    let processed = 0;
    let failed = 0;

    for (const target of targets) {
      try {
        const prompt = `${promptTemplate}.\n\nPaper context: ${paperContext}\n\nPassage (page ${target.pageLabel}): ${target.text}`;

        const result = await provider.execute({
          messages: [{ role: "user", content: prompt }],
          maxTokens: 150,
        });

        const comment = result.content.trim();
        if (comment) {
          await this.updateAnnotation({
            annotationId: target.id,
            comment,
          });
          processed++;
          results.push({ annotationId: target.id, page: target.pageLabel, comment });
        }

        // Rate limit: 2s between API calls
        if (processed < targets.length) {
          await new Promise(resolve => setTimeout(resolve, 2000));
        }
      } catch (e: any) {
        failed++;
        results.push({ annotationId: target.id, page: target.pageLabel, error: e.message });
      }
    }

    return {
      itemId: args.itemId,
      style,
      total: targets.length,
      processed,
      failed,
      results,
    };
  },

};

export default handlers;
