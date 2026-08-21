/** Analysis handlers — format review and templates. */

import { parsePaperStructureImpl } from "./pdfStructure";

// ==================== Handlers ====================

const handlers = {
  async formatReview(args: {
    itemId: number;
    specSource?: string;
    specText?: string;
    specPdfItemId?: number;
  }): Promise<any> {
    const item = await Zotero.Items.getAsync(args.itemId);
    if (!item) return { error: `Item ${args.itemId} not found` };

    // Check PDF attachment
    const { getFirstPdfAttachment } = await import("../../../../pdf/PdfTextProvider");
    const pdfAtt = await getFirstPdfAttachment(args.itemId);
    if (!pdfAtt) {
      return {
        error: "No PDF attachment found for this item",
        itemId: args.itemId,
        hint: "Make sure this item has an imported PDF file.",
      };
    }

    // Gather paper metadata
    const title = item.getField("title") || "";
    const abstract = item.getField("abstractNote") || "";
    const authors = item.getCreators?.()?.map((c: any) => c.lastName || c.name || "").join(", ") || "";
    const doi = item.getField("DOI") || "";

    // Load format specification
    const specSource = args.specSource || "";
    let specText: string;

    if (specSource === "custom") {
      specText = args.specText || "";
      if (!specText) {
        return {
          error: "Custom specification text is required when specSource is 'custom'",
          itemId: args.itemId,
          hint: "Ask the user to provide their formatting specification as text.",
        };
      }
    } else if (specSource === "attachment" || specSource === "pdf") {
      // Attachment-based spec: PDF, LaTeX (.tex), or DOCX (.docx)
      if (!args.specPdfItemId) {
        return {
          error: "specPdfItemId is required when specSource is 'attachment'",
          itemId: args.itemId,
          hint: "Ask the user which Zotero item contains the format guide document (PDF, LaTeX, or DOCX).",
        };
      }
      const { loadAttachmentSpec } = await import("../../atomic/attachment-text-extractor");
      specText = await loadAttachmentSpec(args.specPdfItemId);
      if (!specText) {
        return {
          error: "Could not extract text from the guide document",
          itemId: args.itemId,
          specPdfItemId: args.specPdfItemId,
          hint: "The file may be empty or in an unsupported format (.doc). Ask the user to provide text directly.",
        };
      }
    } else if (specSource) {
      // Predefined template
      const { loadFormatSpec } = await import("../../atomic/format-spec-loader");
      specText = (await loadFormatSpec(specSource)) || "";
      if (!specText) {
        return {
          error: `Format template '${specSource}' not found`,
          itemId: args.itemId,
          hint: "Available templates: ieee, apa, springer, elsevier, gb-t7714. Call list-format-templates for details.",
        };
      }
    } else {
      return {
        error: "No format specification provided",
        itemId: args.itemId,
        hint: "Ask the user to choose a format template. Call list-format-templates to show options.",
      };
    }

    // Get paper structure via shared helper
    let sections: any[] = [];
    try {
      const structure = await parsePaperStructureImpl({ itemId: args.itemId });
      sections = structure?.sections || [];
    } catch (e) {
      Zotero.debug("[Leadero] src\core\tool\builtin\handlers\analysis\formatReview: " + e);
      // Non-critical — AI can fall back to read-document
    }

    // Determine CSL style ID for citation reformatting
    const { getCslStyleId } = await import("../../atomic/format-spec-loader");
    const cslStyleId = getCslStyleId(specSource);

    return {
      itemId: args.itemId,
      paperTitle: title,
      authors,
      abstract: abstract.slice(0, 800),
      doi,
      sections: sections.map((s: any) => ({
        name: s.name,
        startPage: s.startPage,
        endPage: s.endPage,
        wordCount: s.wordCount,
      })),
      specSource,
      specText,
      cslStyleId,
      instruction:
        `Review this paper against the "${specSource}" formatting specification. ` +
        "Step 1: Check metadata (title case, abstract word count, required sections, section order). " +
        "Step 2: For each body section, call read-document to get text. Check heading numbering style, figure/table captions. " +
        "Step 3: Call extract-paper-references to check citation style and reference format. " +
        "Step 4: Output a Format Violation Report as a markdown table (columns: # | Category | Location | Severity | Issue | Original | Suggested Fix). " +
        "Step 5: If user confirms, generate corrected markdown. " +
        `Step 6: Call export-notes (action=formatted) with formatSpec='${specSource}' to export.` +
        (cslStyleId ? ` For references in Zotero, use export-citations (action=bibliography) with style='${cslStyleId}'.` : "") +
        " CRITICAL: Only change formatting, never change meaning. Mark uncertain changes as [UNCERTAIN].",
    };
  },

  async listFormatTemplates(): Promise<any> {
    const { listTemplates } = await import("../../atomic/format-spec-loader");
    return { templates: listTemplates() };
  },
};

export default handlers;
