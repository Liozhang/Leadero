import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "export-notes",
        name: "Export Notes",
        description: "Export notes attached to Zotero items in markdown, plain text, or JSON format. Omit itemId to export all notes in the library, or specify a single item to export only its notes. Note: Zotero notes are stored as HTML; the 'markdown' format wraps the raw HTML in markdown headers but does not convert HTML to markdown. Use JSON when you need structured data for further processing. Does not export annotations — for annotated highlights and comments, use the annotation export tools instead.",
        category: "export",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to export notes from (optional, omit for all notes)",
            required: false,
          },
          {
            name: "format",
            type: "string",
            description: "Export format",
            required: false,
            enum: ["markdown", "json", "text"],
            default: "text",
          },
        ],
        handler: "exportNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-docx",
        name: "Export to DOCX",
        description:
          "Convert markdown content to a Word document (.docx) and save to file. Use this when you need to share or submit notes and summaries in a format compatible with Microsoft Word or Google Docs. Supports standard markdown syntax including headings, lists, bold, italic, and code blocks. The output file is saved to Zotero's designated export directory. For PDF export, consider using the system print dialog instead.",
        category: "export",
        parameters: [
          {
            name: "content",
            type: "string",
            description: "Markdown content to convert to DOCX",
            required: true,
          },
          {
            name: "filename",
            type: "string",
            description: "Output filename without extension",
            required: false,
          },
        ],
        handler: "exportDocx",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-formatted-docx",
        name: "Export Formatted DOCX",
        description:
          "Convert markdown to a Word document with academic formatting applied. " +
          "Accepts a formatSpec template ID (ieee, apa, springer, elsevier, gb-t7714) to apply " +
          "preset fonts, margins, line spacing, and indentation. " +
          "Use this for format-corrected papers instead of export-docx when a specific style is required.",
        category: "export",
        parameters: [
          {
            name: "content",
            type: "string",
            description: "Markdown content to convert",
            required: true,
          },
          {
            name: "formatSpec",
            type: "string",
            description: "Format preset ID: ieee, apa, springer, elsevier, gb-t7714",
            required: false,
            enum: ["ieee", "apa", "springer", "elsevier", "gb-t7714"],
          },
          {
            name: "filename",
            type: "string",
            description: "Output filename without extension",
            required: false,
          },
        ],
        handler: "exportFormattedDocx",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "format-citation",
        name: "Format Citation",
        description: "Format a citation for a single item in a specific citation style (APA, MLA, Chicago, IEEE, GB/T 7714, etc.). Use this when you need an in-text citation or a standalone reference entry for one paper. The style parameter accepts CSL style IDs — common values include 'apa', 'mla', 'chicago-author-date', 'ieee', and 'gb7714-2015-numeric'. For citing multiple items at once, use generate-bibliography instead.",
        category: "export",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          { name: "style", type: "string", description: "Citation style ID (e.g., apa, gb7714-2015-numeric, ieee)", required: false },
        ],
        handler: "formatCitation",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "generate-bibliography",
        name: "Generate Bibliography",
        description: "Generate a formatted bibliography for multiple items in a specific citation style. Use this when you need a complete reference list for a paper, thesis, or literature review. Provide an array of item IDs and an optional citation style (defaults to APA if omitted). The output is a single block of formatted references suitable for pasting into a document. For single-item citations, use format-citation instead.",
        category: "export",
        parameters: [
          { name: "itemIds", type: "array", description: "Zotero item IDs", items: { type: "number" }, required: true },
          { name: "style", type: "string", description: "Citation style ID", required: false },
        ],
        handler: "generateBibliography",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "export-bibtex",
        name: "Export BibTeX",
        description:
          "Export items in BibTeX format for use in LaTeX documents. Uses Zotero's built-in export translator when available, with manual BibTeX generation as fallback. Returns raw BibTeX entries that can be pasted into a .bib file. For formatted citations in a specific style (APA, IEEE, etc.), use format-citation or generate-bibliography instead.",
        category: "export",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Zotero item IDs to export",
            items: { type: "number" },
            required: true,
          },
        ],
        handler: "exportBibtex",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
