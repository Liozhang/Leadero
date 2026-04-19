import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "export-notes",
        name: "Export Notes",
        description: "Export notes in various formats.",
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
          "Convert markdown content to a Word document (.docx) and save to file.",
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
        id: "format-citation",
        name: "Format Citation",
        description: "Format a citation for an item in a specific citation style",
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
        description: "Generate a formatted bibliography for multiple items",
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
];

export default definitions;
