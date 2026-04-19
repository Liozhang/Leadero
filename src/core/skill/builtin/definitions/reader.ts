import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "explain-text",
        name: "Explain Text in Context",
        description:
          "Explain selected text in the context of its parent paper. Returns paper metadata and nearby annotations.",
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
          "Summarize a specific section of a paper by extracting text from a PAGE RANGE, then using AI to generate a summary. For whole-paper summary, use summarize-paper.",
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
        id: "clipboard-read",
        name: "Read Clipboard",
        description: "Read text from the system clipboard.",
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
        description: "Translate text to a target language using AI. Supports independent model configuration.",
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
          "Execute code in JavaScript, Python, Node.js, PowerShell, or Bash. User confirmation is required unless the command is whitelisted in preferences. Use for calculations, data processing, file operations, or any task requiring code execution.",
        category: "utility",
        parameters: [
          {
            name: "language",
            type: "string",
            description: "Programming language to execute",
            required: true,
            enum: ["javascript", "python", "node", "powershell", "bash"],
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
