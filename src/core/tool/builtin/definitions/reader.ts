import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "explain-text",
        name: "Explain Text in Context",
        description:
          "Explain selected text in the context of its parent paper. Returns paper metadata and nearby annotations for contextual grounding. Use this when a user asks 'what does this mean?' about a passage from a paper — the explanation is informed by the paper's topic and surrounding annotations. Requires both the text excerpt and the Zotero itemId of the source paper. Providing the pageLabel improves context retrieval. For summarizing an entire section, use summarize-section instead. This tool provides contextual data only — the AI generates the explanation using the returned context.",
        category: "reader",
        parameters: [
          { name: "text", type: "string", description: "The text to explain", required: true },
          { name: "itemId", type: "number", description: "Zotero item ID of the paper", required: true },
          { name: "pageLabel", type: "string", description: "Page label where text appears", required: false },
        ],
        handler: "explainText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "summarize-section",
        name: "Summarize Paper Section",
        description:
          "Summarize a specific section of a paper by extracting text from a page range, Returns raw section text for the AI to summarize. Use this when you need an overview of a particular chapter, method, or results section without reading the entire paper. Requires a startPage and optionally an endPage — if endPage is omitted, only the single startPage is summarized. For a whole-paper summary, use summarize-paper instead. Relies on the PDF attachment being present and readable.",
        category: "reader",
        parameters: [
          { name: "itemId", type: "number", description: "Zotero item ID", required: true },
          { name: "startPage", type: "number", description: "Start page number", required: true },
          { name: "endPage", type: "number", description: "End page number (optional)", required: false },
        ],
        handler: "summarizeSection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "read-clipboard",
        name: "Read Clipboard",
        description: "Read text from the system clipboard. Returns plain text content. Use this when a user says 'paste this' or references content they have copied. On some platforms, clipboard access may require a focused window. For translating clipboard content, pair with translate-text rather than reading and pasting separately.",
        category: "utility",
        parameters: [],
        handler: "clipboardRead",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "translate-text",
        name: "Translate Text",
        description: "Translate text to a target language using AI. Supports independent model configuration via the translate.defaultModel preference, so you can use a different model than your main chat model. Use this for translating paper excerpts, annotations, or notes between languages. Auto-detects the source language if omitted. Supports standard language codes (zh-CN, en-US, ja-JP, ko-KR, etc.). For casual or single-sentence translations, the main chat can handle it — use this tool for dedicated, higher-quality translation of longer passages.",
        category: "utility",
        parameters: [
          {
            name: "text",
            type: "string",
            description: "Text to translate",
            required: true,
          },
          {
            name: "targetLanguage",
            type: "string",
            description: "Target language code (e.g., zh-CN, en-US, ja-JP). Default: follows Zotero locale",
            required: false,
            default: "",
          },
          {
            name: "sourceLanguage",
            type: "string",
            description: "Source language code (optional, auto-detect if omitted)",
            required: false,
          },
          {
            name: "model",
            type: "string",
            description: "Translation model name (optional, uses translate.defaultModel pref if not specified)",
            required: false,
          },
        ],
        handler: "translateText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "execute-code",
        name: "Execute Code",
        description:
          "Run code in an isolated sandbox subprocess. Supports JavaScript, Python, Node.js, Rscript, PowerShell, and Bash. JavaScript runs in a memory-isolated sandbox with no file/network/system access; other languages run as a subprocess with FULL operating-system permissions — they CAN read or modify files, including Zotero's database. Use only for self-contained tasks: pure calculations, text/data analysis, format conversion, or one-off scripts. Do NOT use this tool to manipulate Zotero items, annotations, or any data managed by other dedicated tools. User confirmation is required unless the command is whitelisted in preferences or auto-approved for the current session.",
        category: "utility",
        parameters: [
          {
            name: "language",
            type: "string",
            description: "Programming language to execute",
            required: true,
            enum: ["javascript", "python", "node", "rscript", "powershell", "bash"],
          },
          {
            name: "code",
            type: "string",
            description: "Source code to execute",
            required: true,
          },
          {
            name: "timeout",
            type: "number",
            description:
              "Timeout in milliseconds (default: 300000 = 5min; capped at 600000 = 10min)",
            required: false,
            minimum: 1000,
            maximum: 600000,
          },
        ],
        handler: "executeCode",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "navigate-to-pdf",
        name: "Navigate to PDF Location",
        description:
          "Open a PDF in the Zotero Reader and navigate to a specific location. " +
          "Supports navigation by page index (0-based), page label string (e.g. 'iv'), " +
          "or annotation key (8-char Zotero key). " +
          "When citing a paper in your response, prefer using the [[itemId:N:page=P]] citation format instead — " +
          "that creates a clickable link for the user. Use this tool when you need to programmatically open " +
          "a PDF at a specific location, such as after creating an annotation or when the user asks you to open a paper. " +
          "Requires the itemId of the parent library item (not the attachment ID).",
        category: "reader",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Parent Zotero item ID (not attachment ID)",
            required: true,
          },
          {
            name: "pageIndex",
            type: "number",
            description: "0-based page index to navigate to (page 1 = index 0)",
            required: false,
          },
          {
            name: "pageLabel",
            type: "string",
            description: "Page label string (e.g. '5', 'iv') — used if pageIndex is not provided",
            required: false,
          },
          {
            name: "annotationKey",
            type: "string",
            description: "Zotero annotation key (8-char string) to navigate to the annotation's exact position",
            required: false,
          },
        ],
        handler: "navigateToPdf",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
