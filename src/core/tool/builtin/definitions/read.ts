import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "get-item",
        name: "Get Item Details",
        description:
          "Get detailed metadata (title, authors, abstract, DOI, tags, collections) for a Zotero item. Use this to retrieve item metadata for citations, summaries, or cross-referencing. For full-text content, use get-pdf-text instead. For annotations or notes, use their dedicated tools.",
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
        id: "get-item-notes",
        name: "Get Item Notes",
        description:
          "Get all notes linked to an item, or list all library notes if no itemId. Returns note IDs, content, and parent item info. Use this to review existing notes or find note IDs for updates. For creating new notes, see write tools.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID (optional, omit for all notes)",
            required: false,
          },
        ],
        handler: "getItemNotes",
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
        id: "get-pdf-text",
        name: "Get PDF Text",
        description:
          "Extract raw text from a paper's PDF attachment. Use ONLY when read-section is NOT available or when the user explicitly asks to read the full paper content (not a specific section). When a section index is available in context, prefer read-section to access specific sections instantly. For structured extraction preserving tables and figures, use parse-pdf-to-markdown. For metadata only (title, authors, abstract), use get-item. Respects maxPages to control token usage.",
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
            minimum: 1,
            maximum: 50,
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
        id: "read-section",
        name: "Read Paper Section",
        description:
          "Read the full text of a specific section from the current paper's parsed structure. The section index (with available heading names) is provided in the system context. Returns complete section text without truncation. Instant lookup from cached paper structure — no PDF extraction needed. Returns error if paper has not been parsed yet (use parse-paper-structure first).",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "sectionHeading",
            type: "string",
            description: "Exact or partial heading text from the section index (case-insensitive)",
            required: true,
          },
        ],
        handler: "readSection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "parse-pdf-to-markdown",
        name: "Parse PDF to Markdown",
        description:
          "Convert PDF to structured Markdown preserving headings, lists, and basic table structure. Uses built-in converter by default (no external service). If OpenDataLoader PDF is configured and enabled, it will be used for higher quality output (better table/formula detection). For plain text extraction, use get-pdf-text.",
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
            description: "Start page (1-indexed)",
            required: false,
          },
          {
            name: "endPage",
            type: "number",
            description: "End page (1-indexed)",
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
          "Extract the heading-based section structure of a note. Returns each section's title, heading level, HTML content, and character count. Optionally filter by heading title (fuzzy match) or heading level. Use this to understand note structure before using insert-at-heading or replace-in-note.",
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
      {
        id: "set-reading-status",
        name: "Set Reading Status",
        description: "Set the reading status or progress of a paper. Use when the user says 'mark as read' or 'I'm on page 15'.",
        category: "write",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID", required: true },
          { name: "status", type: "string", description: "New reading status", required: false, enum: ["unread", "reading", "read", "skimmed"] },
          { name: "currentPage", type: "number", description: "Current page number", required: false },
          { name: "priority", type: "number", description: "Reading priority (0-5)", required: false, minimum: 0, maximum: 5 },
        ],
        handler: "setReadingStatus",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
