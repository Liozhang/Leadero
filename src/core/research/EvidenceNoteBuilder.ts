/**
 * EvidenceNoteBuilder — builds and saves Zotero notes for the EvidenceStore.
 *
 * Owns HTML construction and Zotero I/O so the archiver and store can both
 * delegate here without duplicating formatting or save logic.
 */

import { escapeHtml } from "../../utils/escapeHtml";
import { toErrorMessage } from "../../utils/error";
import { safeDebug } from "../../utils/logger";

/**
 * Build evidence note HTML.
 * If isHtmlFragment is true, content is already HTML (for academic search).
 */
export function buildNoteHtml(
  title: string,
  source: string,
  type: string,
  content: string,
  isHtmlFragment = false,
  contentHtml?: string,
): string {
  const timestamp = new Date().toISOString().slice(0, 19).replace("T", " ");
  const escapedTitle = escapeHtml(title);
  const escapedSource = escapeHtml(source);
  const escapedType = escapeHtml(type);

  const header = `<h1>${escapedTitle}</h1>` +
    `<p><b>Source:</b> ${escapedSource} | <b>Type:</b> ${escapedType} | <b>Archived:</b> ${timestamp}</p><hr/>`;

  const body = contentHtml ?? (isHtmlFragment ? content : `<div>${escapeHtml(content).replace(/\n/g, "<br/>")}</div>`);
  return header + body;
}

/**
 * Save a Zotero note. Fire-and-forget — never throws.
 * Returns note ID on success, null on failure.
 */
export async function saveNote(
  html: string,
  subCollectionId?: number,
  parentItemId?: number,
): Promise<number | null> {
  try {
    const note = new Zotero.Item("note");
    note.setNote(html);
    if (parentItemId) {
      note.parentID = parentItemId;
    }
    await note.saveTx();
    // Standalone notes → sub-collection; child notes skip (already under parent item)
    if (!parentItemId && subCollectionId) {
      await addToCollection(note.id, subCollectionId);
    }
    return note.id;
  } catch (e) {
    safeDebug(`[Leadero] EvidenceStore: saveNote failed: ${toErrorMessage(e)}`);
    return null;
  }
}

/**
 * Add an existing note/item to a collection.
 */
export async function addToCollection(noteId: number, collectionId: number): Promise<void> {
  try {
    const collection = Zotero.Collections.get(collectionId);
    if (collection) await Zotero.DB.executeTransaction(async () => { collection.addItem(noteId); });
  } catch (e) {
    safeDebug(`[Leadero] EvidenceStore: addToCollection(${noteId}) failed: ${toErrorMessage(e)}`);
  }
}
