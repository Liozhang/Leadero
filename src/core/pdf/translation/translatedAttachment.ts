/**
 * translatedAttachment — Save translated PDF bytes as a Zotero attachment.
 *
 * Zotero.Attachments has no "import from bytes" API — only importFromFile (which
 * takes an nsIFile). So we write the bytes to a temp file, import it, then delete
 * the temp. This mirrors FileManager.saveToAttachments (FileManager.ts:106-139).
 *
 * The attachment is attached to the ORIGINAL's parent item, so the split-view's
 * sibling-PDF lookup (splitViewFactory.handleSplitFromReader) finds it as the
 * right pane, and the manual "Split View" menu works too.
 *
 * @module core/pdf/translation/translatedAttachment
 */

/**
 * Save `bytes` as a Zotero PDF attachment under `parentItemID`.
 *
 * @param bytes Translated PDF bytes (already merged across pages).
 * @param parentItemID The original attachment's parentItemID (the journal article
 *   etc.), so the translated PDF sits next to the source under the same item.
 * @param title Display title for the new attachment (e.g. "Translated (zh-CN)").
 * @returns The created Zotero.Item (attachment).
 */
export async function importTranslatedBytes(
  bytes: Uint8Array,
  parentItemID: number,
  title: string,
): Promise<any> {
  const tmpDir = (Zotero as any).getTempDirectory();
  const tmpFile = tmpDir.clone();
  tmpFile.append(`leadero-translated-${Date.now()}.pdf`);

  try {
    const IOUtils = (globalThis as any).IOUtils;
    if (!IOUtils || typeof IOUtils.write !== "function") {
      throw new Error("IOUtils.write unavailable — cannot write temp PDF");
    }
    await IOUtils.write(tmpFile.path, bytes);

    const attachment = await (Zotero as any).Attachments.importFromFile({
      file: tmpFile,
      parentItemID,
    });

    // Give it a recognizable title so it's distinguishable from the source PDF
    // and so future re-translations could detect an existing translation.
    try {
      attachment.setField("title", title);
      await attachment.saveTx();
    } catch (e) {
      Zotero.debug("[Leadero] translatedAttachment: " + e);
      /* best-effort — title is cosmetic */
    }

    return attachment;
  } finally {
    try {
      if (tmpFile.exists()) tmpFile.remove(false);
    } catch (e) {
      Zotero.debug("[Leadero] translatedAttachment: " + e);
      /* best-effort cleanup */
    }
  }
}
