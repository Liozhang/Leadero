import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "duplicates-find",
        name: "Find Duplicate Items",
        description:
          "Detect potential duplicate items in the library based on DOI, ISBN, title similarity, and author matches. Returns groups of duplicate candidates for review (read-only, no modifications). Use this as the first step in a duplicate cleanup workflow — review the results, then merge selected pairs with duplicates-merge or duplicates-merge-set. DOI and ISBN matches are high-confidence; title/author matches may include false positives. Adjust the limit parameter for large libraries.",
        category: "maintenance",
        parameters: [
          {
            name: "libraryID",
            type: "number",
            description: "Library ID (0 = personal library)",
            required: false,
            default: 0,
          },
          {
            name: "limit",
            type: "number",
            description: "Maximum number of duplicate sets to return",
            required: false,
            default: 50,
          },
        ],
        handler: "duplicatesFind",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "duplicates-merge",
        name: "Merge Duplicate Items",
        description:
          "Merge a PAIR of duplicate items: the primary item is kept; attachments, notes, tags, and collections from the secondary item are migrated. The secondary item is permanently deleted. Use this for precise, one-at-a-time merging when you need full control over which item survives. For merging many duplicates at once, use duplicates-merge-set instead. Choose the primary item carefully — it should be the most complete entry. Toggle mergeAttachments, mergeNotes, and mergeTags independently if you want selective migration.",
        category: "maintenance",
        parameters: [
          {
            name: "primaryItemID",
            type: "number",
            description: "Item ID to keep (the primary entry)",
            required: true,
          },
          {
            name: "secondaryItemID",
            type: "number",
            description: "Item ID to merge and delete (the duplicate)",
            required: true,
          },
          {
            name: "mergeAttachments",
            type: "boolean",
            description: "Migrate attachments from secondary to primary",
            required: false,
            default: true,
          },
          {
            name: "mergeNotes",
            type: "boolean",
            description: "Migrate notes from secondary to primary",
            required: false,
            default: true,
          },
          {
            name: "mergeTags",
            type: "boolean",
            description: "Merge tags from secondary to primary (deduplicated)",
            required: false,
            default: true,
          },
        ],
        handler: "duplicatesMerge",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "duplicates-merge-set",
        name: "Merge Duplicate Set",
        description:
          "Merge ONE primary item with MULTIPLE secondary items at once. Keeps the primaryItemID, migrates all attachments/notes/tags/collections from other items in the set, then deletes them. Use this when duplicates-find returns a group of three or more duplicates — it is faster and more atomic than calling duplicates-merge repeatedly. The primary item should be the most complete entry. All secondaries are permanently deleted after migration. Cannot be undone.",
        category: "maintenance",
        parameters: [
          {
            name: "primaryItemID",
            type: "number",
            description: "Item ID to keep (the best/most complete entry)",
            required: true,
          },
          {
            name: "secondaryItemIDs",
            type: "array",
            description: "Item IDs to merge into primary and delete",
            items: { type: "number" },
            required: true,
          },
        ],
        handler: "duplicatesMergeSet",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "retractions-check",
        name: "Check Item for Retraction",
        description:
          "Check if a specific item has been retracted by querying the Retraction Watch Database. Returns retraction status, reason, and source if applicable. Use this before citing a paper in your own work to ensure you are not building on retracted research. Requires the item to have a DOI — items without a DOI cannot be checked. For checking many items at once, use retractions-scan-library instead.",
        category: "maintenance",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID to check",
            required: true,
          },
        ],
        handler: "retractionsCheck",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "retractions-scan-library",
        name: "Scan Library for Retracted Items",
        description:
          "Scan the entire library (or a specific collection) for retracted papers. Reports all items that appear in the Retraction Watch Database. This is a long-running operation on large libraries. Use this periodically as a library health check, especially after bulk imports. Optionally scope to a single collection to reduce runtime. Only items with DOIs can be checked. For checking a single item quickly, use retractions-check instead.",
        category: "maintenance",
        parameters: [
          {
            name: "libraryID",
            type: "number",
            description: "Library ID to scan (0 = personal)",
            required: false,
            default: 0,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Optional: limit scan to a specific collection",
            required: false,
          },
        ],
        handler: "retractionsScanLibrary",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "diagnose-tools",
        name: "Diagnose All Tools",
        description:
          "Run automated smoke tests on all builtin tool handlers. Returns a structured report with pass/fail status, error messages, and timing for each tool. Skips write operations and network downloads to avoid side effects. Use this after installing a new version of Leadero or after modifying tool handlers to verify everything is wired correctly. Read-only — safe to run at any time. Each test calls the handler with minimal stub parameters and checks whether it returns without throwing.",
        category: "maintenance",
        parameters: [],
        handler: "diagnoseTools",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
