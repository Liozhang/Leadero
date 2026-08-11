/**
 * Paper content gathering helper for the Paper Anatomy extractors.
 *
 * This is a lighter version of ConceptExtractor.gatherAllContent that
 * returns a single concatenated text string (metadata + full PDF body),
 * suitable for PMR / Argument extraction where we need the full paper
 * text in one LLM call.
 *
 * @module core/brain/paperContent
 */

/**
 * Gather all available text content for a Zotero item.
 * Returns metadata text + concatenated PDF/notes/annotations text.
 */
export async function gatherPaperText(
  itemId: number,
): Promise<{ text: string; diagnostic: string[] }> {
  const { default: handlers } = await import("../tool/builtin/handlers/items");
  const parts: string[] = [];
  const diagnostic: string[] = [];

  // 1. Metadata (title, abstract, tags, DOI, date)
  try {
    const meta = await handlers.getItem({ itemId });
    const metaParts: string[] = [];
    if (meta.title) {
      metaParts.push(`Title: ${meta.title}`);
      diagnostic.push(`title:${meta.title.length}`);
    }
    if (meta.abstractNote) {
      metaParts.push(`Abstract: ${meta.abstractNote}`);
      diagnostic.push(`abstract:${meta.abstractNote.length}`);
    }
    if (meta.tags?.length) {
      metaParts.push(`Tags: ${meta.tags.join(", ")}`);
    }
    if (meta.DOI) metaParts.push(`DOI: ${meta.DOI}`);
    if (meta.date) metaParts.push(`Date: ${meta.date}`);
    if (meta.itemType) metaParts.push(`Type: ${meta.itemType}`);
    const metadataText = metaParts.join("\n");
    if (metadataText) parts.push(metadataText);
  } catch {
    diagnostic.push("metadata:fail");
  }

  // 2. Notes
  try {
    const notesResult = await handlers.getItemNotes({ itemId });
    if (Array.isArray(notesResult)) {
      const noteTexts: string[] = [];
      for (const note of notesResult) {
        const html = note.note || "";
        const plain = html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
        if (plain.length > 20) {
          noteTexts.push(plain);
        }
      }
      if (noteTexts.length > 0) {
        parts.push(`User Notes:\n${noteTexts.join("\n---\n")}`);
        diagnostic.push(`notes:${noteTexts.length}`);
      }
    }
  } catch {
    diagnostic.push("notes:fail");
  }

  // 3. Annotations
  try {
    const annResult = await handlers.getAnnotations({ itemId });
    if (Array.isArray(annResult)) {
      const annTexts: string[] = [];
      for (const ann of annResult) {
        if (ann.text && ann.text.length > 10) {
          annTexts.push(ann.text);
        }
      }
      if (annTexts.length > 0) {
        parts.push(`Annotations:\n${annTexts.join("\n")}`);
        diagnostic.push(`annotations:${annTexts.length}`);
      }
    }
  } catch {
    diagnostic.push("annotations:fail");
  }

  // 4. PDF full text
  try {
    const pdfResult = await handlers.getPdfText({ itemId, maxPages: 50 });
    if (pdfResult?.text && pdfResult.text.length > 100) {
      parts.push(`PDF Full Text:\n${pdfResult.text}`);
      diagnostic.push(`pdf:${pdfResult.text.length}`);
    }
  } catch {
    diagnostic.push("pdf:fail");
  }

  return { text: parts.join("\n\n---\n\n"), diagnostic };
}
