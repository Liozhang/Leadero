import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      // === Analysis & Recommendation ===
      {
        id: "suggest-tags",
        name: "Suggest Tags",
        description: "Suggest tags for a Zotero item using keyword extraction from its metadata or by finding tags already used on similar items. Zero-cost (no AI needed). Use before modify-items (addTags op) to preview candidates. Keyword mode extracts terms from title/abstract; similar mode finds tags from related items in the library.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID to suggest tags for", required: true },
          { name: "maxTags", type: "number", description: "Maximum tags to suggest (default: 10)", required: false },
          { name: "source", type: "string", description: "Tag source: keyword (title/abstract extraction) or similar (tags from the 10 most similar items). Omit to combine both sources (default).", required: false, enum: ["keyword", "similar"] },
        ],
        handler: "suggestTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "find-item-backlinks",
        name: "Find Item Backlinks",
        description: "Find items that reference the given item via Zotero's relations. Set includeTransitive=true for indirect references. Use this instead of recommend-papers when you need citation provenance rather than similarity. Only works for items that have been explicitly linked via Zotero relations; it does not scan full-text for mentions.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID to find backlinks for", required: true },
          { name: "includeTransitive", type: "boolean", description: "Include indirect backlinks via BFS (default: false)", required: false },
        ],
        handler: "findItemBacklinks",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "analyze-domain-trends",
        name: "Research Trends Analysis",
        description: "Analyze publication patterns in a collection or library. Deterministic aggregation over Zotero items, no AI needed. Returns year distribution, top authors, item-type breakdown (publicationType = journalArticle/bookChapter/etc., NOT journal names), and top tags. Use this for bibliometric overviews or to understand a collection's composition. Complements find-research-gaps, which finds under-explored topics via tag-frequency analysis (also no AI).",
        category: "analysis",
        parameters: [
          { name: "collectionId", type: "number", description: "Collection ID (omit for entire library)", required: false },
          { name: "dimensions", type: "array", description: "Analysis dimensions: year, publicationType, creator, tag", items: { type: "string" }, required: false },
        ],
        handler: "researchTrends",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "recommend-papers",
        name: "Recommend Papers",
        description: "Find similar papers based on a SINGLE source item. Strategies: keyword (fast, free), fulltext (needs indexed PDFs), citation (reads locally-linked Zotero relations — only finds papers already related via dc:relation, no network calls), hybrid (combines all). No AI required. Use recommend-papers for discovering related work; use find-item-backlinks for known citation links. Each call requires exactly one itemId as the seed.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Source item ID", required: true },
          { name: "strategy", type: "string", description: "Recommendation strategy", required: false, enum: ["keyword", "fulltext", "citation", "hybrid"] },
          { name: "maxResults", type: "number", description: "Maximum recommendations (default: 10)", required: false, minimum: 1, maximum: 20 },
        ],
        handler: "recommendPapers",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "summarize-paper",
        name: "Summarize Paper",
        description: "Generate a summary from a paper's ABSTRACT. Extractive mode (free, no AI) selects key sentences from the abstract via TF-IDF scoring; items without an abstract return an error — use read-document first for full-text access. Abstractive mode asks the AI to rewrite the abstract into a fresh summary. For section-level summaries of the full document, use summarize-section (reader tool). Use qa-paper-fulltext when you need to answer specific questions about a paper rather than getting a general summary.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Item ID to summarize", required: true },
          { name: "mode", type: "string", description: "Summary mode", required: false, enum: ["extractive", "abstractive"] },
          { name: "maxLength", type: "number", description: "Maximum summary length in characters (default: 500)", required: false, minimum: 100, maximum: 2000 },
        ],
        handler: "summarizePaper",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "build-relationship-graph",
        name: "Build Relationship Graph",
        description: "Build a knowledge graph from seed items showing co-authorship, shared tags, venues, and relations. No AI required. Provide seedItemIds to populate the graph. Use this for visualizing research networks; not a replacement for find-item-backlinks which traces directed citation links. Without seedItemIds the graph is empty.",
        category: "analysis",
        parameters: [
          { name: "seedItemIds", type: "array", description: "Seed item IDs to start graph from", items: { type: "number" }, required: false },
          { name: "depth", type: "number", description: "BFS depth (default: 1)", required: false },
          { name: "types", type: "array", description: "Edge types to include", items: { type: "string" }, required: false },
          { name: "maxNodes", type: "number", description: "Maximum nodes (default: 50)", required: false, minimum: 1, maximum: 200 },
        ],
        handler: "buildRelationshipGraph",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "qa-paper-fulltext",
        name: "Full-text Q&A",
        description: "Search within PDF full-text to find passages relevant to a question, then use AI to generate an answer. Retrieval is local (no AI), answer generation uses AI. Use qa-paper-fulltext for targeted questions about paper content; use summarize-paper for a general overview. Requires indexed PDFs — items without full-text index will return no results. If neither itemId nor collectionId is provided, searches all PDF attachments in the library.",
        category: "analysis",
        parameters: [
          { name: "question", type: "string", description: "Question to answer", required: true },
          { name: "itemId", type: "number", description: "Scope to a specific item's PDFs", required: false },
          { name: "collectionId", type: "number", description: "Scope to a collection", required: false },
          { name: "maxPassages", type: "number", description: "Maximum passages to return (default: 5)", required: false, minimum: 1, maximum: 20 },
        ],
        handler: "fulltextQA",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      {
        id: "analyze-image-deep",
        name: "Deep Image Analysis",
        description:
          "Perform six-dimensional deep visual cognition analysis on an image. Uses a specialized cross-disciplinary prompt that does 'coordinate anchoring + semantic decoding' — every visual judgment includes both spatial coordinates (normalized [0,1]) and semantic interpretation. " +
          "Automatically adapts to image type (scientific figures, architecture diagrams, mechanism pathways, biomedical images, photos, etc.) and applies domain-specific knowledge frameworks. " +
          "Returns seven structured sections: (1) global classification & canvas partitioning, (2) entity recognition with bounding boxes, (3) hierarchical nesting tree, (4) relationship network with path coordinates, (5) domain-specific deep interpretation, (6) uncertainty & confidence log, (7) executive summary. " +
          "Requires a vision-capable AI provider configured in Preferences. The image source can be a base64 data URL or extracted from a PDF attachment.",
        category: "analysis",
        parameters: [
          {
            name: "imageSource",
            type: "string",
            description: "Image to analyze: a base64 data URL (data:image/...;base64,...) or a PDF attachment item ID (prefixed with 'pdf:' e.g. 'pdf:12345')",
            required: true,
          },
          {
            name: "focusHint",
            type: "string",
            description: "Optional hint to focus analysis on specific aspects (e.g. 'signal pathway', 'experimental data trends', 'architectural layers')",
            required: false,
          },
        ],
        handler: "analyzeImageDeep",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Deep Paper Analysis ===
      {
        id: "analyze-paper-figures",
        name: "Analyze Paper Figures",
        description:
          "Extract images from a PDF (figures, charts, photos — any embedded image above 50×50px) and analyze them using vision AI. Returns up to maxImages images (default 10) with AI-generated descriptions. Not limited to formal figures; includes all non-decorative embedded images. Requires a vision-capable AI provider. Each image costs a separate API call; use maxImages to control cost.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID of the paper", required: true },
          {
            name: "maxImages",
            type: "number",
            description: "Maximum images to analyze (default: 10, for cost control)",
            required: false,
            default: 10,
          },
          {
            name: "includeCaptions",
            type: "boolean",
            description: "Also extract figure captions from text (default: true)",
            required: false,
            default: true,
          },
          {
            name: "visionModel",
            type: "string",
            description: "Vision model to use (default: configured AI provider)",
            required: false,
          },
        ],
        handler: "analyzePaperFigures",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "score-paper",
        name: "Score Paper Quality",
        description:
          "Evaluate a paper's quality and impact. Heuristic mode uses citation count (Semantic Scholar), journal impact (OpenAlex), recency, and venue type (requires network). AI mode provides qualitative assessment. Use heuristic for quick ranking of many papers; use AI for a single in-depth evaluation. Citation data requires Semantic Scholar lookup and may be unavailable for very recent papers.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "dimensions",
            type: "array",
            description: "Which scoring dimensions to evaluate (default: all)",
            items: { type: "string", enum: ["overall", "quality", "impact", "novelty", "relevance", "evidence"] },
            required: false,
          },
          {
            name: "useAI",
            type: "boolean",
            description: "Use AI for scoring (more accurate but costs API call)",
            required: false,
            default: false,
          },
          {
            name: "againstQuery",
            type: "string",
            description: "Optional: score relevance to a specific research question/topic",
            required: false,
          },
        ],
        handler: "scorePaper",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "recommend-journals",
        name: "Recommend Journals",
        description:
          "Analyze a paper's content and the user's library journal distribution to recommend suitable journals for submission. Returns paper metadata and library context for AI-powered journal selection. Use analyze-journal-fit for evaluating a specific journal.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID of the paper", required: true },
          { name: "field", type: "string", description: "Research field (optional, helps narrow recommendations)", required: false },
          { name: "openAccess", type: "boolean", description: "Prefer open access journals", required: false, default: false },
        ],
        handler: "recommendJournals",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "analyze-journal-fit",
        name: "Analyze Journal Fit",
        description:
          "Analyze how well a specific journal fits a paper, considering the paper's content and the user's existing publications in that journal. Returns structured data for AI evaluation of fit.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID of the paper", required: true },
          { name: "journalName", type: "string", description: "Journal name to evaluate", required: true },
        ],
        handler: "analyzeJournalFit",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "suggest-citations",
        name: "Suggest Citations",
        description: "Analyze text and suggest relevant citations from the Zotero library. Uses semantic search to find candidate papers, then AI ranks them and explains why each should be cited and where. Falls back to keyword search if semantic search is unavailable. Requires text of at least 20 characters.",
        category: "analysis",
        parameters: [
          { name: "text", type: "string", description: "Text passage to find citations for (min 20 chars)", required: true, minimum: 20 },
          { name: "maxSuggestions", type: "number", description: "Maximum citation suggestions (default: 5)", required: false, minimum: 1, maximum: 15 },
        ],
        handler: "suggestCitations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "check-citations",
        name: "Check Citation Completeness",
        description: "Check academic text for citation completeness. Identifies claims that need citations but don't have them, and citations that may be unnecessary. Uses AI to analyze the text against existing citations. Returns a structured assessment with missing topics and over-cited items.",
        category: "analysis",
        parameters: [
          { name: "text", type: "string", description: "Academic text to check (min 50 chars)", required: true, minimum: 50 },
          { name: "existingCitationIds", type: "array", description: "Zotero item IDs of currently cited items", items: { type: "number" }, required: true },
        ],
        handler: "checkCitations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "find-inline-citations",
        name: "Find Inline Citations",
        description: "Find inline numeric citations for a draft document from the user's Zotero library. Splits text into paragraphs, runs semantic search per paragraph, and returns candidate items with stable numeric numbering ([1], [2], ...) plus a CSL-formatted bibliography. Use this when the user pastes a draft and wants citations added. IMPORTANT: Review each candidate and REMOVE those that don't actually support the claim - do not blindly accept all. Append [n] at the END of the corresponding paragraph (not mid-sentence). Output the original text with [n] inline citations, then append a '## References' section. The bibliography field is pre-formatted CSL text - paste it verbatim under '## References', do NOT reformat. Use numbering as-is from citedItemIds; do NOT renumber. Paragraphs with empty citations must remain unchanged. Falls back to keyword search when semantic search is unavailable. Max 50 paragraphs per call — if 'truncated' is true in the result, only the first 50 paragraphs were processed; tell the user and offer to process the rest in a follow-up call.",
        category: "analysis",
        parameters: [
          { name: "text", type: "string", description: "Draft document text to add citations to (min 20 chars). Will be split into paragraphs automatically. Hard cap at 50 paragraphs (roughly 50000 chars); longer drafts are truncated.", required: true, minimum: 20, maximum: 50000 },
          { name: "threshold", type: "number", description: "Semantic similarity threshold (default 0.65). Lower = more candidates, higher = stricter.", required: false, minimum: 0.3, maximum: 0.95 },
          { name: "maxPerParagraph", type: "number", description: "Max candidates per paragraph (default 3).", required: false, minimum: 1, maximum: 10 },
          { name: "collectionId", type: "number", description: "Optional Zotero collection ID to restrict search scope.", required: false },
          { name: "style", type: "string", description: "CSL citation style for bibliography (default 'apa'). Examples: apa, mla, ieee, gb7714-2015, chicago, vancouver.", required: false },
        ],
        handler: "findInlineCitations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "recommend-reading-list",
        name: "Suggest Reading Order",
        description: "Reading recommendations based on current reading progress. Ranks unread and in-progress papers by priority/status (tracked reading lists only); without tracked progress data it returns unranked candidates in progress → unread → untracked order (first-N). Can generate a weekly reading plan instead of a flat list. No AI required.",
        category: "analysis",
        parameters: [
          { name: "count", type: "number", description: "Number of reading suggestions (default: 5)", required: false, minimum: 1, maximum: 20 },
          { name: "plan", type: "string", description: "Generate a weekly plan instead of a flat list", required: false, enum: ["list", "weekly"] },
        ],
        handler: "suggestReadings",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "parse-paper-structure",
        name: "Parse Paper Structure",
        description: "Parse a paper into structured sections (Abstract, Introduction, Methods, Results, Discussion, Conclusion, References) with page ranges and word counts. Uses markdown heading detection over the configured PDF backend (local OpenDataLoader by default, MinerU cloud as fallback). The structured output enables section-level operations: targeted reading, annotation workflows, and cross-paper comparison. Requires a PDF attachment. If both backends fail, the parse errors — there is no plain-text fallback.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          { name: "sections", type: "array", description: "Specific sections to parse (default: all)", items: { type: "string", enum: ["abstract", "introduction", "methods", "results", "discussion", "conclusion", "references"] }, required: false },
        ],
        handler: "parsePaperStructure",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "analyze-pdf-structure",
        name: "Analyze PDF Layout",
        description:
          "Analyze a PDF's layout structure. Detects tables (with cell data), formulas, vector charts/diagrams, dual-column layouts, and filters headers/footers/page numbers. " +
          "Runs on the configured PDF backend — local OpenDataLoader (default) with automatic fallback to the MinerU cloud API on infrastructure errors (or the reverse order if MinerU is set as primary), so cloud processing can occur depending on backend availability. " +
          "Returns a summary of detected elements. Use includeMarkdown=true for the full structured Markdown output. " +
          "For just the body text, use get-pdf-body-text. For plain text extraction, use read-document.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxPages",
            type: "number",
            description: "Maximum pages to analyze (default: all)",
            required: false,
            minimum: 1,
            maximum: 100,
          },
          {
            name: "includeMarkdown",
            type: "boolean",
            description: "Include full structured Markdown output (default: false, summary only)",
            required: false,
            default: false,
          },
        ],
        handler: "analyzePdfStructure",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "extract-pdf-tables",
        name: "Extract PDF Tables",
        description:
          "Extract table structures from a PDF. Returns tables with row/column cell data, captions, and confidence scores. Table detection runs on the configured PDF backend — local OpenDataLoader (default) with automatic fallback to the MinerU cloud API on infrastructure errors (or the reverse if MinerU is primary). " +
          "Works best on born-digital PDFs with regular grid layouts. Accuracy depends on table formatting quality.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "pageNumber",
            type: "number",
            description: "Extract from specific page only (1-indexed, omit for all pages)",
            required: false,
            minimum: 1,
          },
          {
            name: "maxPages",
            type: "number",
            description: "Maximum pages to scan for tables (default: all)",
            required: false,
            minimum: 1,
            maximum: 100,
          },
        ],
        handler: "extractPdfTables",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-pdf-body-text",
        name: "Get PDF Body Text",
        description:
          "Extract clean body text from a PDF with layout analysis. Unlike read-document (plain text from Zotero cache), this runs the structured PDF backend pipeline (local OpenDataLoader by default, MinerU cloud fallback) to correct dual-column reading order and filter out headers, footers, and page numbers. " +
          "Returns structured Markdown preserving tables and formula placeholders. Use this when reading order matters (e.g., two-column papers) or when boilerplate needs removal. Slower than read-document but higher quality for complex layouts.",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          {
            name: "maxPages",
            type: "number",
            description: "Maximum pages to extract (default: all)",
            required: false,
            minimum: 1,
            maximum: 100,
          },
        ],
        handler: "getPdfBodyText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      // ── Format Review ──────────────────────────────────────────────
      {
        id: "format-review",
        name: "Format Review",
        description:
          "Collect paper structure and formatting specification for AI-driven compliance checking. " +
          "Returns paper sections, metadata, and spec text with an instruction string. " +
          "Supports predefined templates (ieee, apa, springer, elsevier, gb-t7714), " +
          "custom spec text (specSource='custom'), or a Zotero attachment as guide (specSource='attachment', supports PDF/LaTeX/DOCX).",
        category: "analysis",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID of the paper to review", required: true },
          {
            name: "specSource", type: "string", required: false,
            description: "Format spec source: predefined template name, 'custom', or 'attachment' (PDF/LaTeX/DOCX)",
            enum: ["ieee", "apa", "springer", "elsevier", "gb-t7714", "custom", "attachment"],
          },
          {
            name: "specText", type: "string", required: false,
            description: "Custom format specification text (specSource='custom')",
          },
          {
            name: "specPdfItemId", type: "number", required: false,
            description: "Zotero item ID of the attachment used as format guide (specSource='attachment', supports PDF/LaTeX/DOCX)",
          },
        ],
        handler: "formatReview",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "list-format-templates",
        name: "List Format Templates",
        description: "List available predefined formatting templates with IDs, names, and descriptions. Use before format-review.",
        category: "analysis",
        parameters: [],
        handler: "listFormatTemplates",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-journal-metrics",
        name: "Get Journal Metrics",
        description:
          "Query comprehensive journal quality metrics from local databases. Returns JCR Impact Factor and quartile, CAS (Chinese Academy of Sciences) quartile and category, and any journal warning records. No network needed — all data is local. " +
          "Use this to evaluate a journal's academic standing before submission or when assessing paper quality.",
        category: "analysis",
        parameters: [
          { name: "journalName", type: "string", description: "Journal name to query (case-insensitive)", required: true },
          { name: "issn", type: "string", description: "ISSN for precise lookup (optional, overrides name lookup if provided)", required: false },
        ],
        handler: "getJournalMetrics",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
