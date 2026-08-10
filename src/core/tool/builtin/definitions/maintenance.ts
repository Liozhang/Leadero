import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "find-duplicates",
        name: "Find Duplicate Items",
        description:
          "Detect potential duplicate items in the library based on DOI, ISBN, title similarity, and author matches. Returns groups of duplicate candidates for review (read-only, no modifications). Use this as the first step in a duplicate cleanup workflow — review the results, then merge selected pairs with merge-duplicates or merge-duplicate-sets. DOI and ISBN matches are high-confidence; title/author matches may include false positives. Adjust the limit parameter for large libraries.",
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
        id: "merge-duplicates",
        name: "Merge Duplicate Items",
        description:
          "Merge a PAIR of duplicate items: the primary item is kept; attachments, notes, tags, and collections from the secondary item are migrated. The secondary item is permanently deleted. Use this for precise, one-at-a-time merging when you need full control over which item survives. For merging many duplicates at once, use merge-duplicate-sets instead. Choose the primary item carefully — it should be the most complete entry. Toggle mergeAttachments, mergeNotes, and mergeTags independently if you want selective migration.",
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
        id: "merge-duplicate-sets",
        name: "Merge Duplicate Set",
        description:
          "Merge ONE primary item with MULTIPLE secondary items at once. Keeps the primaryItemID, migrates all attachments/notes/tags/collections from other items in the set, then deletes them. Use this when find-duplicates returns a group of three or more duplicates — it is faster and more atomic than calling merge-duplicates repeatedly. The primary item should be the most complete entry. All secondaries are permanently deleted after migration. Cannot be undone.",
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
        id: "check-item-retraction",
        name: "Check Item Retraction",
        description:
          "Check if a specific item has been retracted by querying the Retraction Watch Database. Returns retraction status, reason, and source if applicable. Use this before citing a paper in your own work to ensure you are not building on retracted research. Requires the item to have a DOI — items without a DOI cannot be checked. For checking many items at once, use scan-library-retractions instead.",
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
        id: "scan-library-retractions",
        name: "Scan Library for Retractions",
        description:
          "Scan the entire library (or a specific collection) for retracted papers. Reports all items that appear in the Retraction Watch Database. This is a long-running operation on large libraries. Use this periodically as a library health check, especially after bulk imports. Optionally scope to a single collection to reduce runtime. Only items with DOIs can be checked. For checking a single item quickly, use check-item-retraction instead.",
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
        id: "analyze-tags",
        name: "Analyze Library Tags",
        description:
          "Analyze all tags in the library and return a comprehensive report: tag list with item counts, similar tag groups (tags differing only in case, separators, or spelling), singleton tags (used on only 1 item), and noisy patterns (color codes, URLs, excessively long tags). Use this as the first step in a tag cleanup workflow — review the findings, then use merge-tags to consolidate similar tags. Read-only — safe to run at any time.",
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
            name: "includeOrphans",
            type: "boolean",
            description: "Include orphan tags (not attached to any non-deleted item)",
            required: false,
            default: true,
          },
        ],
        handler: "tagsAnalyze",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "merge-tags",
        name: "Merge Tags",
        description:
          "Merge one or more source tags into a target tag across the entire library. All items tagged with any source tag will be retagged with the target tag instead. By default runs in dry-run mode (preview only, no changes). Set dryRun to false to execute the merge. Uses Zotero's native tag rename API for atomic operations. The merge is case-insensitive — merging 'ML' into 'Machine Learning' will not create a duplicate if 'machine learning' already exists.",
        category: "maintenance",
        parameters: [
          {
            name: "sourceTags",
            type: "array",
            description: "Tag names to merge into the target",
            items: { type: "string" },
            required: true,
          },
          {
            name: "targetTag",
            type: "string",
            description: "The canonical tag name to merge into",
            required: true,
          },
          {
            name: "dryRun",
            type: "boolean",
            description: "If true, preview changes without executing (default: true)",
            required: false,
            default: true,
          },
        ],
        handler: "tagsMerge",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-library-stats",
        name: "Get Library Statistics",
        description:
          "Return comprehensive library statistics: total items, items by type, year distribution (last 10 years), metadata coverage (DOI, abstract, PDF counts), collection coverage, tag and collection counts, top 10 authors, and top 10 journals. Intended for library organization workflows, health assessments, and when the user asks about their library composition.",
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
        handler: "libraryGetStats",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "library-health-report",
        name: "Library Health Report",
        description:
          "Aggregate diagnostics into a health report with scores across four dimensions: Completeness (metadata coverage: DOI, abstract, PDF), Consistency (tag hygiene: similar/duplicate tags, singletons), Organization (collection coverage), and Integrity (duplicates, broken attachments). Returns an overall score (weighted average), detailed stats, duplicate summary, tag analysis summary, and the top 3 improvement suggestions with estimated impact. Use this as the starting point for any library maintenance session.",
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
            name: "skipRetraction",
            type: "boolean",
            description: "Skip retraction scanning (faster, default: true)",
            required: false,
            default: true,
          },
        ],
        handler: "libraryHealthReport",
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
