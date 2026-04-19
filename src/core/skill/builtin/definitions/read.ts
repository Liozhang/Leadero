import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "get-item",
        name: "Get Item Details",
        description:
          "Get detailed information about a specific Zotero item by its ID.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
        ],
        handler: "getItem",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-notes",
        name: "Get Notes",
        description:
          "Get all notes associated with a specific item or the entire library.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID (optional, omit for all notes)",
            required: false,
          },
        ],
        handler: "getNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-annotations",
        name: "Get Annotations",
        description:
          "Get all annotations (highlights, notes) from a SINGLE item's PDF attachments. For cross-paper annotation search, use search-annotations.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
        ],
        handler: "getAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-pdf-text",
        name: "Get PDF Text",
        description:
          "Extract text content from a PDF attachment of a Zotero item.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "maxPages",
            type: "number",
            description: "Maximum pages to extract",
            required: false,
            default: 20,
          },
          {
            name: "goal",
            type: "string",
            description: "Research goal to guide evidence extraction (e.g., 'find methodology', 'compare results')",
            required: false,
          },
        ],
        handler: "getPdfText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "parse-pdf-to-markdown",
        name: "Parse PDF to Markdown (MinerU)",
        description:
          "Convert a PDF to structured Markdown using MinerU, preserving tables, formulas, and images. Requires MinerU server configured in preferences.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "startPage",
            type: "number",
            description: "Start page (0-indexed)",
            required: false,
          },
          {
            name: "endPage",
            type: "number",
            description: "End page (0-indexed)",
            required: false,
          },
        ],
        handler: "parsePdfToMarkdown",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-images",
        name: "Extract Paper Images",
        description:
          "Extract all images from a paper's PDF attachment and return them as base64 data URLs. Use this before analyzing figures or when you need raw image data.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxImages",
            type: "number",
            description: "Maximum images to extract (default: 20)",
            required: false,
            default: 20,
          },
        ],
        handler: "extractPaperImages",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-keywords",
        name: "Extract Paper Keywords",
        description:
          "Extract key terms and phrases from a paper's title, abstract, and text. Uses statistical n-gram analysis (zero-cost) or AI for enhanced extraction.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxKeywords",
            type: "number",
            description: "Maximum keywords to return (default: 8)",
            required: false,
            default: 8,
          },
          {
            name: "useAI",
            type: "boolean",
            description: "Use AI for keyword extraction (higher quality, costs API call)",
            required: false,
            default: false,
          },
        ],
        handler: "extractPaperKeywords",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-references",
        name: "Extract Paper References",
        description:
          "Extract bibliography/references from a paper's reference section. Returns author, title, year, DOI where detectable.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "limit",
            type: "number",
            description: "Maximum references to return (default: 50)",
            required: false,
            default: 50,
          },
        ],
        handler: "extractPaperReferences",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
