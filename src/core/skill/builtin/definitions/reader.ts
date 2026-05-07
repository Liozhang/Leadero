import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "explain-text",
        name: "Explain Text in Context",
        description:
          "Explain selected text in the context of its parent paper. Returns paper metadata and nearby annotations for contextual grounding. Use this when a user asks 'what does this mean?' about a passage from a paper — the explanation is informed by the paper's topic and surrounding annotations. Requires both the text excerpt and the Zotero itemId of the source paper. Providing the pageLabel improves context retrieval. For summarizing an entire section, use summarize-section instead.",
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
          "Summarize a specific section of a paper by extracting text from a page range, then using AI to generate a concise summary. Use this when you need an overview of a particular chapter, method, or results section without reading the entire paper. Requires a startPage and optionally an endPage — if endPage is omitted, only the single startPage is summarized. For a whole-paper summary, use summarize-paper instead. Relies on the PDF attachment being present and readable.",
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
        description: "Read text from the system clipboard. Use this when a user says 'paste this' or references content they have copied. Supports plain text and HTML formats — HTML preserves basic formatting like bold and lists. Returns the clipboard content as a string. On some platforms, clipboard access may require a focused window. For translating clipboard content, pair with translate-text rather than reading and pasting separately.",
        category: "utility",
        parameters: [
          {
            name: "format",
            type: "string",
            description: "Clipboard format (plain or html)",
            required: false,
            enum: ["plain", "html"],
          },
        ],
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
            description: "Target language code (e.g., zh-CN, en-US, ja-JP). Default: zh-CN",
            required: false,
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
          "Execute code in JavaScript, Python, Node.js, Rscript, PowerShell, or Bash. User confirmation is required unless the command is whitelisted in preferences. Use for calculations, data processing, file operations, or any task requiring code execution.",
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
            description: "Timeout in milliseconds (default: 300000 = 5min, configurable in preferences)",
            required: false,
          },
        ],
        handler: "executeCode",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
