import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "duplicates-find",
        name: "Find Duplicate Items",
        description:
          "Detect potential duplicate items in the library based on DOI, ISBN, title similarity, and author matches. Returns groups of duplicate candidates for review (read-only, no modifications).",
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
          "Merge a PAIR of duplicate items: the primary item is kept; attachments, notes, tags, and collections from the secondary item are migrated. The secondary item is permanently deleted. Requires user confirmation.",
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
          "Merge ONE primary item with MULTIPLE secondary items at once. Keeps the primaryItemID, migrates all attachments/notes/tags/collections from other items in the set, then deletes them. More efficient than calling duplicates-merge multiple times.",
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
          "Check if a specific item has been retracted by querying the Retraction Watch Database. Returns retraction status, reason, and source if applicable.",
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
          "Scan the entire library (or a specific collection) for retracted papers. Reports all items that appear in the Retraction Watch Database. This is a long-running operation.",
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
          "Run automated smoke tests on all builtin tool handlers. Returns a structured report with pass/fail status, error messages, and timing for each tool. Skips write operations and network downloads to avoid side effects.",
        category: "maintenance",
        parameters: [],
        handler: "diagnoseTools",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
