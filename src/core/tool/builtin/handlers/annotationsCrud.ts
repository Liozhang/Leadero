/** Annotation CUD handlers: create, update, delete. */

import { resolveAnnotationId } from "./annotationsShared";
import { resolveTextRects } from "../../../pdf/TextRectResolver";
import { getFirstPdfAttachment } from "../../../pdf/PdfTextProvider";

/**
 * Build sortIndex for an annotation.
 * Format: pageIndex(5-digit zero-padded)|yPos(6-digit zero-padded)|xPos(5-digit zero-padded)
 */
function buildSortIndex(pageIndex: number, rects: number[][]): string {
  const page = String(pageIndex).padStart(5, "0");
  const y = rects.length > 0 ? Math.round(rects[0][3] || 0) : 0;
  const x = rects.length > 0 ? Math.round(rects[0][0] || 0) : 0;
  return `${page}|${String(y).padStart(6, "0")}|${String(x).padStart(5, "0")}`;
}

/**
 * Fallback rects when text cannot be resolved (placed at page center).
 */
function fallbackRects(pageIndex: number): { pageIndex: number; rects: number[][] } {
  return {
    pageIndex,
    rects: [[100, 400, 300, 415]],
  };
}

const handlers = {

  async createAnnotation(args: {
    attachmentId: number;
    type: "highlight" | "note" | "underline" | "text";
    text?: string;
    pageIndex?: number;
    comment?: string;
    color?: string;
    tags?: string[];
  }): Promise<any> {
    let attId = args.attachmentId;
    let att = await Zotero.Items.getAsync(attId);

    // Auto-resolve: if the ID is a parent item (not a PDF attachment),
    // find its first PDF attachment — same pattern as autoAnnotateSections.
    if (att && !att.isPDFAttachment()) {
      const resolved = getFirstPdfAttachment(attId);
      if (!resolved) {
        return { success: false, error: `Item ${attId} is not a PDF attachment and has no PDF child attachments` };
      }
      attId = resolved;
      att = await Zotero.Items.getAsync(attId);
    }
    if (!att) {
      return { success: false, error: `Attachment ${attId} not found` };
    }
    if (!att.isPDFAttachment()) {
      return { success: false, error: `Item ${attId} is not a PDF attachment` };
    }

    if (!Zotero.Annotations?.saveFromJSON) {
      return { success: false, error: "Zotero.Annotations.saveFromJSON is not available (requires Zotero 6+)" };
    }

    const key = (Zotero as any).DataObjectUtilities.generateKey();

    // Resolve precise rects from text content
    let resolvedPage = args.pageIndex ?? 0;
    let resolvedRects: number[][];

    if (args.text && (args.type === "highlight" || args.type === "underline")) {
      try {
        const result = await resolveTextRects({
          attachmentId: attId,
          text: args.text,
          pageIndex: args.pageIndex,
        });
        if (result) {
          resolvedPage = result.pageIndex;
          resolvedRects = result.rects;
        } else {
          return { success: false, error: `Text not found in PDF: "${args.text.substring(0, 80)}..."` };
        }
      } catch (e: any) {
        return { success: false, error: `Failed to resolve text position: ${e.message}` };
      }
    } else {
      // note/text types: place at page center or specified page
      resolvedRects = fallbackRects(resolvedPage).rects;
    }

    const sortIndex = buildSortIndex(resolvedPage, resolvedRects);

    const json: any = {
      key,
      type: args.type,
      pageLabel: String(resolvedPage + 1),
      position: { pageIndex: resolvedPage, rects: resolvedRects },
      sortIndex,
      color: args.color || "#ffd400",
    };

    if (args.text) json.text = args.text;
    if (args.comment) json.comment = args.comment;
    if (args.tags && args.tags.length > 0) {
      json.tags = args.tags.map((tag) => ({ name: tag }));
    }

    try {
      await Zotero.Annotations.saveFromJSON(att, json);

      const annIds = att.getAnnotations();
      let created = null;
      for (const annId of annIds) {
        const ann = Zotero.Items.get(resolveAnnotationId(annId));
        if (ann && ann.key === key) {
          created = ann;
          break;
        }
      }

      return { success: true, key, itemId: created ? created.id : null, attachmentId: attId, pageIndex: resolvedPage };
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

    return { success: true, key: item.key, updated };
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
          await item.save(); // use save() inside executeTransaction, not saveTx()
          deleted++;
          results.push({ annotationId: annId, success: true });
        } catch (e: any) {
          results.push({ annotationId: annId, success: false, error: e.message });
        }
      }
    });

    return { success: true, deleted, total: ids.length, results };
  },

};

export default handlers;
