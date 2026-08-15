/** Annotation export handlers: plain, grouped, structured, image, external. */

import {
  ANNOTATION_COLOR_LABEL,
  AnnotationRow,
  getPdfAttachmentIds,
  resolveAnnotationId,
  getAnnotationTypeNumber,
  listAnnotationsByItem,
  escapeCsvCell,
  escapeMarkdownCell,
} from "../annotations/annotationsShared";
import { uint8ArrayToBase64 } from "../../../../../utils/encoding";

const handlers = {

  async exportAnnotationsPlain(args: {
    itemIds: number[];
    includeMetadata?: boolean;
    separator?: string;
    format?: "markdown" | "txt" | "json";
  }): Promise<any> {
    const separator = args.separator || "\n---\n";
    const includeMetadata = args.includeMetadata || false;
    const format = args.format || "markdown";
    const sections: string[] = [];

    for (const itemId of args.itemIds) {
      const rows = listAnnotationsByItem(itemId, { includeImage: false });
      // Filter out annotations with no text and no comment
      const annotations = rows.filter(r => r.text || r.comment);
      if (annotations.length === 0) continue;

      const title = annotations[0].itemTitle;
      const mapped = annotations.map((r: AnnotationRow) => ({
        type: r.type,
        color: r.color,
        pageLabel: r.pageLabel,
        text: r.text,
        comment: r.comment,
      }));

      if (format === "json") {
        sections.push(JSON.stringify({ title, itemId, annotations }));
      } else {
        let section = "";
        if (includeMetadata) {
          section += `## ${title}\n\n`;
        }
        for (const ann of mapped) {
          if (ann.text) section += `> ${ann.text}\n`;
          if (ann.comment) section += `\n${ann.comment}\n`;
          // includeMetadata adds a per-annotation line with page, color label,
          // and annotation type (the flag was previously only adding the item
          // title header — see the docs/audit fix batch 2026-08-15).
          if (includeMetadata) {
            const colorLabel = ANNOTATION_COLOR_LABEL[ann.color] || ann.color || "no-color";
            section += `\n(p.${ann.pageLabel || "?"} · ${colorLabel} · ${ann.type})\n`;
          }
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
    const allAnnotations: AnnotationRow[] = [];

    for (const itemId of args.itemIds) {
      allAnnotations.push(...listAnnotationsByItem(itemId, {
        includeImage: true,
        filterTypes: args.filterTypes,
      }));
    }

    // Group
    const groups: Map<string, AnnotationRow[]> = new Map();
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
      for (const [_key, anns] of groups) {
        for (const ann of anns) {
          rows.push([
            String(ann.itemId),
            ann.itemTitle,
            ann.type,
            ann.color,
            ann.pageLabel,
            ann.text,
            ann.comment,
            ann.tags.join("; "),
          ].map(v => escapeCsvCell(v, ",")).join(","));
        }
      }
      return { total: allAnnotations.length, content: rows.join("\n") };
    }

    // Markdown
    const mdLines: string[] = [`# Grouped Annotations (by ${groupBy})\n`];
    for (const [key, anns] of groups) {
      const label = groupBy === "color" ? (ANNOTATION_COLOR_LABEL[key] || key) : key;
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
    const allColumns = ["itemTitle", "firstCreator", "date", "annotationType", "color", "pageLabel", "text", "comment", "tags"];
    const columns = args.columns || allColumns;

    const allRows: AnnotationRow[] = [];
    for (const itemId of args.itemIds) {
      allRows.push(...listAnnotationsByItem(itemId, {
        includeImage: args.includeImageAnnotations || false,
      }));
    }

    // Map columns from AnnotationRow
    const colMapper: Record<string, (r: AnnotationRow) => string> = {
      itemTitle: r => r.itemTitle,
      firstCreator: r => r.firstCreator,
      date: r => r.date,
      annotationType: r => r.type,
      color: r => r.color,
      pageLabel: r => r.pageLabel,
      text: r => r.text,
      comment: r => r.comment,
      tags: r => r.tags.join("; "),
    };

    if (format === "json") {
      const data = allRows.map(r => {
        const row: any = {};
        for (const col of columns) {
          row[col] = (colMapper[col] || (() => ""))(r);
        }
        return row;
      });
      return { total: allRows.length, data };
    }

    if (format === "markdown") {
      const header = "| " + columns.join(" | ") + " |";
      const separator = "| " + columns.map(() => "---").join(" | ") + " |";
      const mdRows = allRows.map(r => {
        return "| " + columns.map(c => {
          return escapeMarkdownCell((colMapper[c] || (() => ""))(r));
        }).join(" | ") + " |";
      });
      return { total: allRows.length, content: [header, separator, ...mdRows].join("\n") };
    }

    // CSV / TSV
    const sep = format === "tsv" ? "\t" : ",";
    const header = columns.join(sep);
    const dataRows = allRows.map(r => columns.map(c => escapeCsvCell((colMapper[c] || (() => ""))(r), sep)).join(sep));
    return { total: allRows.length, content: "\uFEFF" + header + "\n" + dataRows.join("\n") };
  },

  async exportImageAnnotations(args: {
    itemIds: number[];
    noteTitle?: string;
  }): Promise<any> {
    const results: any[] = [];

    for (const itemId of args.itemIds) {
      try {
        const item = Zotero.Items.get(itemId);
        if (!item) { results.push({ itemId, error: "Not found" }); continue; }

        const attIds = getPdfAttachmentIds(item);
        let exported = 0;

        for (const attId of attIds) {
          const att = Zotero.Items.get(attId);
          if (!att) continue;

          for (const annId of att.getAnnotations()) {
            const ann = Zotero.Items.get(resolveAnnotationId(annId));
            if (!ann || getAnnotationTypeNumber(ann) !== 3) continue;

            // hasCacheImage is async (annotations.js:67) — an un-awaited
            // Promise is always truthy and the filter never worked.
            const hasImage = await Zotero.Annotations?.hasCacheImage?.(ann);
            if (!hasImage) continue;

            const imgPath = Zotero.Annotations?.getCacheImagePath?.(ann);
            if (!imgPath) continue;

            // getBinaryContents is sync, deprecated, and requires an nsIFile —
            // a string path throws. getBinaryContentsAsync (file.js:313)
            // accepts a string path and resolves a BINARY STRING (one char per
            // byte); convert via charCodeAt, not `new Uint8Array(str)`.
            const imgData = await (Zotero as any).File.getBinaryContentsAsync(imgPath);
            if (!imgData) continue;

            const bytes = Uint8Array.from(imgData, (ch: string) => ch.charCodeAt(0) & 0xff);
            const base64 = uint8ArrayToBase64(bytes);

            const note = new Zotero.Item("note");
            note.parentID = itemId;
            const title = args.noteTitle || `Image Annotations - ${(item.getField("title") || "").substring(0, 50)}`;
            const pageLabel = ann.annotationPageLabel || "?";
            const comment = (ann.annotationComment || "").trim();
            note.setNote(
              `<h1>${title}</h1>` +
              `<p>Page ${pageLabel}</p>` +
              `<img src="data:image/png;base64,${base64}" />` +
              (comment ? `<p>${comment}</p>` : ""),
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
      const s = new Zotero.Search();
      // User library only — unscoped searches span all group libraries
      (s as any).libraryID = (Zotero as any).Libraries.userLibraryID;
      s.addCondition("itemType", "isNot", "attachment");
      s.addCondition("itemType", "isNot", "note");
      // There is no 'sort' search condition in Zotero (searchConditions.js
      // never registered one — addCondition would throw). Sort the returned
      // IDs by dateModified descending instead, newest 50 first.
      const ids = await s.search();
      const sorted = await Zotero.Items.getAsync(ids) as any[];
      itemIds = sorted
        .filter(Boolean)
        .sort((a, b) => b.dateModified.localeCompare(a.dateModified))
        .map((item) => item.id)
        .slice(0, 50);
    }

    const items: any[] = [];

    for (const itemId of itemIds) {
      const rows = listAnnotationsByItem(itemId, { includeImage: true });
      const externals = rows.filter(r => r.isExternal);

      for (const ext of externals) {
        const existing = items.find(i => i.itemId === itemId);
        if (existing) {
          existing.externalCount++;
        } else {
          items.push({
            itemId,
            title: ext.itemTitle,
            externalCount: 1,
            authorName: ext.authorName || "Unknown",
          });
        }
      }
    }

    return { total: items.length, items };
  },

  /**
   * Save a base64 image as a Zotero child note.
   * Embeds the image as a data URI in note HTML. No dependency on PDF annotation cache.
   */
  async saveImageAsNote(args: {
    parentItemId: number;
    imageDataBase64: string;
    imageType?: string;
    noteTitle?: string;
    comment?: string;
  }): Promise<any> {
    try {
      const parent = Zotero.Items.get(args.parentItemId);
      if (!parent) return { success: false, error: `Parent item ${args.parentItemId} not found` };
      if (parent.isAttachment() || parent.isNote()) {
        return { success: false, error: "Parent must be a regular item, not attachment or note" };
      }

      const title = args.noteTitle
        || `Image Note - ${(parent.getField("title") || "").substring(0, 50)}`;
      const mime = args.imageType || "image/png";

      const note = new Zotero.Item("note");
      note.parentID = args.parentItemId;
      note.setNote(
        `<h1>${title}</h1>` +
        `<img src="data:${mime};base64,${args.imageDataBase64}" />` +
        (args.comment ? `<p>${args.comment}</p>` : ""),
      );
      await note.saveTx();

      return { success: true, noteId: note.id, parentItemId: args.parentItemId };
    } catch (e: any) {
      return { success: false, error: e.message };
    }
  },

};

export default handlers;
