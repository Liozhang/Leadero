import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "check-retractions",
        name: "Check Retractions",
        description:
          "Retraction checking in one tool (absorbs check-item-retraction / scan-library-retractions / retractions-lookup). Actions: 'item' (default) - check ONE item by itemId against the Retraction Watch Database (requires a DOI); 'library' - scan the whole library (libraryID, default personal) or one collection (collectionId); long-running on large libraries, use as a periodic health check after bulk imports; 'identifier' - look up retraction status by a bare DOI or PMID without any Zotero item (useful before importing).",
        category: "maintenance",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Check scope: item | library | identifier",
            required: false,
            enum: ["item", "library", "identifier"],
            default: "item",
          },
          {
            name: "itemId",
            type: "number",
            description: "item: the item to check",
            required: false,
          },
          {
            name: "libraryID",
            type: "number",
            description: "library: library to scan (0 = personal, default 0)",
            required: false,
            default: 0,
          },
          {
            name: "collectionId",
            type: "number",
            description: "library: limit the scan to one collection",
            required: false,
          },
          {
            name: "identifier",
            type: "string",
            description: "identifier: a bare DOI or PMID to look up (no item needed)",
            required: false,
          },
        ],
        handler: "checkRetractions",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "smoke-test-tools",
        name: "Smoke Test Builtin Tools",
        description:
          "Run automated smoke tests on all builtin tool handlers. Returns a structured report with pass/fail status, error messages, and timing for each tool. Skips write operations and network downloads to avoid side effects. Use this after installing a new version of Leadero or after modifying tool handlers to verify everything is wired correctly. Read-only — safe to run at any time. Each test calls the handler with minimal stub parameters and checks whether it returns without throwing.",
        category: "maintenance",
        parameters: [],
        handler: "smokeTestTools",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "ai-usage-report",
        name: "AI Usage Report",
        description:
          "Scan the library for notes tagged 'leadero-ai-generated' and produce a structured AI-usage declaration (X2 provenance). Returns the count of AI-generated notes, their parent items, and a ready-to-paste markdown declaration summarizing AI usage — increasingly required by journals and grant applications. Use this to generate transparency/compliance documentation for AI-assisted research work.",
        category: "maintenance",
        parameters: [
          {
            name: "libraryID",
            type: "number",
            description: "Library ID (0 = personal library)",
            required: false,
            default: 0,
          },
        ],
        handler: "aiUsageReport",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
