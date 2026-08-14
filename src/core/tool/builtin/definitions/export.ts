import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "export-notes",
        name: "Export Notes",
        description:
          "Note/document export in one tool (absorbs export-docx / export-formatted-docx). Actions: 'notes' (default) — export notes attached to items as markdown / plain text / JSON (itemId optional; omit for the 50 most recent notes across the library; WARNING: 'markdown' wraps raw HTML, does not convert it — prefer JSON for structured use; annotations are NOT included); 'docx' — convert markdown content to a Word file via a save dialog (content + optional filename); 'formatted' — markdown → academically formatted DOCX with formatSpec preset (ieee | apa | springer | elsevier | gb-t-7714).",
        category: "export",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Export kind: notes | docx | formatted",
            required: false,
            enum: ["notes", "docx", "formatted"],
            default: "notes",
          },
          {
            name: "itemId",
            type: "number",
            description: "notes: export only this item's notes (omit for all notes)",
            required: false,
          },
          {
            name: "format",
            type: "string",
            description: "notes: markdown | json | plain text (default)",
            required: false,
            enum: ["markdown", "json"],
          },
          {
            name: "content",
            type: "string",
            description: "docx/formatted: the markdown content to convert",
            required: false,
          },
          {
            name: "filename",
            type: "string",
            description: "docx/formatted: suggested file name (without extension)",
            required: false,
          },
          {
            name: "formatSpec",
            type: "string",
            description: "formatted: academic style preset",
            required: false,
            enum: ["ieee", "apa", "springer", "elsevier", "gb-t-7714"],
          },
        ],
        handler: "exportNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
