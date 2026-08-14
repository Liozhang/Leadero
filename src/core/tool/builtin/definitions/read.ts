import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "read-document",
        name: "Read Document",
        description:
          "Paper content access in one tool (absorbs get-pdf-text / read-section / parse-pdf-to-markdown). Modes: 'text' (default) — extracted PDF text, maxPages (default 20, max 50); pass goal for an AI-focused extraction+summary when the text is long; 'section' (sectionHeading required) — full text of one section by heading (case-insensitive partial match); the section index comes from the reader sidebar session — if not loaded the error lists available headings; 'markdown' — high-fidelity markdown conversion via OpenDataLoader (startPage/endPage optional, 1-indexed). For scanned PDFs or layout-heavy papers prefer markdown; for quick reading use text.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Parent item ID with the PDF attachment",
            required: true,
          },
          {
            name: "mode",
            type: "string",
            description: "Access mode: text | section | markdown",
            required: false,
            enum: ["text", "section", "markdown"],
            default: "text",
          },
          {
            name: "maxPages",
            type: "number",
            description: "text: max pages to extract (default 20, max 50)",
            required: false,
            default: 20,
          },
          {
            name: "goal",
            type: "string",
            description: "text: research goal — triggers AI-focused extraction for long texts",
            required: false,
          },
          {
            name: "sectionHeading",
            type: "string",
            description: "section: heading to read (case-insensitive partial match)",
            required: false,
          },
          {
            name: "startPage",
            type: "number",
            description: "markdown: first page (1-indexed)",
            required: false,
          },
          {
            name: "endPage",
            type: "number",
            description: "markdown: last page (1-indexed)",
            required: false,
          },
        ],
        handler: "readDocument",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-item",
        name: "Get Item Details",
        description:
          "Get detailed metadata (title, authors, abstract, DOI, tags, collections) for a Zotero item. Use this to retrieve item metadata for citations, summaries, or cross-referencing. For full-text content, use read-document instead. Set includeNotes=true to embed the item notes in the same response.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "includeNotes",
            type: "boolean",
            description: "Also embed the item's notes in the response (absorbs the former get-item-notes call)",
            required: false,
            default: false,
          }
        ],
        handler: "getItem",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-annotations",
        name: "Get Annotations",
        description:
          "Get all highlights and notes from a SINGLE item's PDF. Returns text, color, page, and comment for each annotation. Use this to review a specific paper's highlights. For searching ACROSS papers, use search-annotations instead. Returns only PDF annotations, not standalone notes.",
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
        id: "extract-paper-images",
        name: "Extract Paper Images",
        description:
          "Extract images from a PDF as base64 data URLs. Use before analyze-paper-figures when you need raw image data for visual analysis. Each image is returned with its page number and position. Respect maxImages to limit output size. Large PDFs with many figures can produce significant data.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxImages",
            type: "number",
            description: "Maximum images to extract (default: 20)",
            required: false,
            default: 20,
            minimum: 1,
            maximum: 20,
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
          "Extract key terms from title and abstract. Statistical mode is free and fast; AI mode costs an API call but produces higher-quality, semantically relevant terms. Use this for literature mapping, topic clustering, or building keyword indexes. Statistical mode is recommended for bulk operations.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxKeywords",
            type: "number",
            description: "Maximum keywords to return (default: 8)",
            required: false,
            default: 8,
            minimum: 1,
            maximum: 30,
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
        id: "extract-paper-metrics",
        name: "Extract Paper Metrics",
        description:
          "Extract key quantitative research metrics (sample size, effect size, p-value, accuracy, etc.) from a paper's title and abstract. AI-only — heuristic number-scraping is intentionally omitted because wrong metrics are worse than none. Cross-discipline: works for clinical trials, ML benchmarks, and survey research. Use this to help judge evidence strength at a glance.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "useAI",
            type: "boolean",
            description: "Must be true (or omitted) — metric extraction requires AI. Setting false returns an empty result with a note.",
            required: false,
            default: true,
          },
        ],
        handler: "extractPaperMetrics",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-paper-references",
        name: "Extract Paper References",
        description:
          "Parse the bibliography section of a paper to extract cited works. Returns structured reference data with author, title, year, and DOI where available. Use for building citation networks, finding related papers, or tracing research lineages. Accuracy depends on reference section formatting.",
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
      {
        id: "get-note-sections",
        name: "Get Note Sections",
        description:
          "Extract the heading-based section structure of a note. Returns each section's title, heading level, HTML content, and character count. Optionally filter by heading title (fuzzy match) or heading level. Use this to understand note structure before calling write-note (action=insertAtHeading or replaceIn).",
        category: "read",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to analyze",
            required: true,
          },
          {
            name: "sectionTitle",
            type: "string",
            description: "Filter by heading title (fuzzy match, case-insensitive)",
            required: false,
          },
          {
            name: "headingLevel",
            type: "number",
            description: "Filter by heading level: 1 (h1), 2 (h2), or 3 (h3)",
            required: false,
          },
        ],
        handler: "getNoteSections",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-note-citations",
        name: "Get Note Citations",
        description:
          "Extract all Zotero citations from a note. Returns item IDs, formatted text, locators (page numbers, etc.), and surrounding context for each citation. Use this to audit which sources are cited in a note, find specific citations, or gather cited item IDs for further processing.",
        category: "read",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to analyze",
            required: true,
          },
        ],
        handler: "getNoteCitations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-reading-progress",
        name: "Get Reading Progress",
        description: "Get reading progress and statistics for items in the library. Returns reading status, page progress, and optionally time-based statistics. For a single item, pass itemId. For library-wide stats, omit itemId.",
        category: "read",
        parameters: [
          { name: "itemId", type: "number", description: "Specific item ID (omit for library stats)", required: false },
          { name: "status", type: "string", description: "Filter by reading status", required: false, enum: ["unread", "reading", "read", "skimmed"] },
          { name: "includeTimeStats", type: "boolean", description: "Include time-based statistics", required: false, default: false },
        ],
        handler: "getReadingProgress",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
