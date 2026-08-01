/** Shared types, constants, and helpers for annotation handlers. */

// ─── Types ─────────────────────────────────────────────────────────

export interface AnnotationRow {
  id: number;
  itemId: number;
  itemTitle: string;
  firstCreator: string;
  date: string;
  attachmentId: number;
  type: string;        // mapped: "highlight", "note", etc.
  typeNum: number;     // raw: 1, 2, 3...
  color: string;
  pageLabel: string;
  text: string;
  comment: string;
  tags: string[];
  isExternal: boolean;
  authorName: string;
}

// ─── Constants ──────────────────────────────────────────────────────

export const ANNOTATION_TYPE_MAP: Readonly<Record<number, string>> = {
  1: "highlight",
  2: "note",
  3: "image",
  4: "ink",
  5: "underline",
  6: "text",
} as const;

export const ANNOTATION_COLOR_LABEL: Readonly<Record<string, string>> = {
  "#ffd400": "Yellow",
  "#ff6666": "Red",
  "#5fb236": "Green",
  "#2ea8e5": "Blue",
  "#a28ae5": "Purple",
  "#ff8c00": "Orange",
  "#ffffff": "White",
} as const;

// ─── Helpers ───────────────────────────────────────────────────────

/** Filter a parent item's attachments to only PDF ones. */
export function getPdfAttachmentIds(item: any): number[] {
  return item.getAttachments().filter((id: number) => {
    const att = Zotero.Items.get(id);
    return att && att.isPDFAttachment();
  });
}

/** Normalize Zotero's inconsistent annotation ID type (number | { id: number }). */
export function resolveAnnotationId(annId: number | { id: number }): number {
  return typeof annId === "number" ? annId : annId.id;
}

/** Extract annotationType as a reliable number (Zotero .d.ts is inconsistent). */
export function getAnnotationTypeNumber(ann: any): number {
  return ann.annotationType as unknown as number;
}

/** Extract tag name from Zotero's inconsistent tag type (string | { tag: string }). */
export function extractTagName(t: any): string {
  return typeof t === "string" ? t : t.tag || "";
}

/** Escape a cell value for CSV/TSV (RFC 4180). Handles quotes, separator, and newlines. */
export function escapeCsvCell(value: string, separator: string): string {
  const str = String(value ?? "");
  if (str.includes(separator) || str.includes('"') || str.includes("\n") || str.includes("\r")) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

/** Escape a cell value for markdown table (only pipe needs escaping). */
export function escapeMarkdownCell(value: string): string {
  return String(value ?? "").replace(/\|/g, "\\|");
}

// ─── Core collection ──────────────────────────────────────────────

export interface ListAnnotationsOptions {
  /** Include image annotations (default: false) */
  includeImage?: boolean;
  /** Only annotations matching these mapped type strings */
  filterTypes?: string[];
  /** Only annotations with this color */
  filterColor?: string;
  /** Only highlights (typeNum === 1) */
  onlyHighlights?: boolean;
  /** Minimum text length */
  minLength?: number;
}

/**
 * Collect all annotations for a parent item across all PDF attachments.
 * Returns a flat array of AnnotationRow with consistent field extraction.
 */
export function listAnnotationsByItem(
  itemId: number,
  options?: ListAnnotationsOptions,
): AnnotationRow[] {
  const item = Zotero.Items.get(itemId);
  if (!item) return [];

  const rows: AnnotationRow[] = [];
  const opts = {
    includeImage: false,
    ...options,
  };

  const attIds = getPdfAttachmentIds(item);
  for (const attId of attIds) {
    const att = Zotero.Items.get(attId);
    if (!att) continue;

    for (const rawAnnId of att.getAnnotations()) {
      const ann = Zotero.Items.get(resolveAnnotationId(rawAnnId));
      if (!ann) continue;

      const typeNum = getAnnotationTypeNumber(ann);
      const type = ANNOTATION_TYPE_MAP[typeNum] || "unknown";

      // Filters
      if (!opts.includeImage && (typeNum === 3 || typeNum === 4)) continue;
      if (opts.onlyHighlights && typeNum !== 1) continue;
      if (opts.filterTypes && !opts.filterTypes.includes(type)) continue;

      const text = (ann.annotationText || "").trim();
      const color = ann.annotationColor || "#ffd400";
      if (opts.filterColor && color !== opts.filterColor) continue;
      if (opts.minLength && text.length < opts.minLength) continue;

      rows.push({
        id: ann.id,
        itemId,
        itemTitle: item.getField("title") || "",
        firstCreator: item.getField("firstCreator") || "",
        date: item.getField("date") || "",
        attachmentId: attId,
        type,
        typeNum,
        color,
        pageLabel: ann.annotationPageLabel || "",
        text,
        comment: (ann.annotationComment || "").trim(),
        tags: ann.getTags().map(extractTagName),
        isExternal: Boolean(ann.annotationIsExternal),
        authorName: ann.annotationAuthorName || "",
      });
    }
  }

  return rows;
}
