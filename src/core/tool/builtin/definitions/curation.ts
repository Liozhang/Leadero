import type { ToolConfig } from "../../../../types/tool";

/**
 * Curation cluster — merged action-dispatch tools (batch 2 of the tool
 * consolidation; see handlers/library/modifyItems.ts, handlers/tags/tags.ts,
 * handlers/feedsForwarding/feeds-forwarding.ts).
 *
 *   - modify-items: 10-in-1 curation flagship (fields/tags/collections/status)
 *   - manage-tags:  tag-vocabulary lifecycle (absorbs analyze-tags/merge-tags)
 *   - manage-duplicates: duplicate lifecycle (absorbs the 4 duplicate tools)
 */
const definitions: ToolConfig[] = [
      {
        id: "modify-items",
        name: "Modify Items",
        description:
          "Apply a LIST of operations (ops) to a set of items in ONE call — the curation workhorse. Ops (each an object with an `op` field), applied in order: setField{field,value} — field must be in [title, abstractNote, DOI, url, accessDate, date, publicationTitle, journalAbbreviation, volume, issue, pages, series, seriesTitle, place, publisher]; replaceInField{field,search,replace,caseSensitive?}; addTags{tags:[..]}; removeTags{tags:[..]}; setTags{tags:[..]} — REPLACES all tags; addToCollection{collectionId}; removeFromCollection{collectionId}; moveToCollection{toCollectionId,fromCollectionId?} — does not delete items; setReadingStatus{status: unread|reading|read|skimmed, currentPage?, priority?}; formatCreators{format: last-first|first-last|initial-last, creatorTypes?}; normalizeMetadata{rules?:[{field,operation:strip-doi-prefix|normalize-date|normalize-pages|trim-whitespace}]} — defaults to DOI/date/pages/title/abstract cleanup. All ops are validated before anything executes; an invalid op fails the whole call without side effects. dryRun=true previews current values each op would touch. Example: itemIds:[1,2], ops:[{op:'addTags',tags:['must-read']},{op:'setReadingStatus',status:'reading'}] — combine freely instead of chaining separate calls.",
        category: "write",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to modify (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "ops",
            type: "array",
            description:
              "Ordered list of operations, e.g. [{op:'setField',field:'DOI',value:'10.1/x'},{op:'addTags',tags:['llm']}]. Valid op values: setField, replaceInField, addTags, removeTags, setTags, addToCollection, removeFromCollection, moveToCollection, setReadingStatus, formatCreators, normalizeMetadata — see tool description for each op's required fields.",
            required: true,
          },
          {
            name: "dryRun",
            type: "boolean",
            description: "If true, preview what each op would change without executing",
            required: false,
            default: false,
          },
        ],
        handler: "modifyItems",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "manage-tags",
        name: "Manage Tags",
        description:
          "Tag-vocabulary lifecycle (library-wide) in one tool. Actions: 'analyze' — full report: counts, similar-tag groups, singletons, noisy patterns, orphans (read-only, the first step of a cleanup); 'list' — all tags with usage counts; 'merge' (sourceTags[] + targetTag) — consolidate variants, dryRun=true by default, case-insensitive; 'rename' (tag + newTag) — fix a spelling/casing mistake; 'delete' (tag) — remove the tag from ALL items, dryRun=true by default. Per-item tag edits are NOT here — use modify-items (addTags/removeTags/setTags ops). IMPORTANT: merge/rename/delete always require explicit user confirmation.",
        category: "tags",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Tag operation: analyze | list | merge | rename | delete",
            required: true,
            enum: ["analyze", "list", "merge", "rename", "delete"],
          },
          {
            name: "tag",
            type: "string",
            description: "rename: current tag name; delete: tag to remove from all items",
            required: false,
          },
          {
            name: "newTag",
            type: "string",
            description: "rename: the new tag name",
            required: false,
          },
          {
            name: "sourceTags",
            type: "array",
            description: "merge: tag names to consolidate into targetTag",
            items: { type: "string" },
            required: false,
          },
          {
            name: "targetTag",
            type: "string",
            description: "merge: the canonical tag to merge into",
            required: false,
          },
          {
            name: "dryRun",
            type: "boolean",
            description: "merge/delete: preview without executing (default: true)",
            required: false,
            default: true,
          },
          {
            name: "libraryID",
            type: "number",
            description: "analyze/list: library ID (0 = personal, default 0)",
            required: false,
            default: 0,
          },
          {
            name: "includeOrphans",
            type: "boolean",
            description: "analyze: include orphan tags in the report (default: true)",
            required: false,
            default: true,
          },
        ],
        handler: "manageTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "manage-duplicates",
        name: "Manage Duplicates",
        description:
          "Duplicate-item lifecycle in one tool. Actions: 'find' (libraryID?, limit? default 50) — detect duplicate candidates by DOI/ISBN/title/author, READ-ONLY, always the first step; 'merge' (primaryItemID + secondaryItemID + mergeAttachments/mergeNotes/mergeTags toggles) — merge ONE pair, secondary is PERMANENTLY deleted; 'mergeSet' (primaryItemID + secondaryItemIDs[]) — merge one primary with N secondaries; 'autoMerge' (libraryID?, dryRun default TRUE) — scan and merge the first two items of every duplicate set automatically, review the dryRun plan first. Merges CANNOT be undone — the primary should be the most complete entry. IMPORTANT: always run find first, show the user the sets, and confirm before any merge.",
        category: "maintenance",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Duplicate operation: find | merge | mergeSet | autoMerge",
            required: true,
            enum: ["find", "merge", "mergeSet", "autoMerge"],
          },
          {
            name: "libraryID",
            type: "number",
            description: "find/autoMerge: library ID (0 = personal, default 0)",
            required: false,
            default: 0,
          },
          {
            name: "limit",
            type: "number",
            description: "find: maximum duplicate sets to return (default 50)",
            required: false,
            default: 50,
          },
          {
            name: "primaryItemID",
            type: "number",
            description: "merge/mergeSet: item ID to keep (most complete entry)",
            required: false,
          },
          {
            name: "secondaryItemID",
            type: "number",
            description: "merge: item ID to merge and delete",
            required: false,
          },
          {
            name: "secondaryItemIDs",
            type: "array",
            description: "mergeSet: item IDs to merge into primary and delete",
            items: { type: "number" },
            required: false,
          },
          {
            name: "mergeAttachments",
            type: "boolean",
            description: "merge: migrate attachments from secondary (default: true)",
            required: false,
            default: true,
          },
          {
            name: "mergeNotes",
            type: "boolean",
            description: "merge: migrate notes from secondary (default: true)",
            required: false,
            default: true,
          },
          {
            name: "mergeTags",
            type: "boolean",
            description: "merge: merge tags from secondary (default: true)",
            required: false,
            default: true,
          },
          {
            name: "dryRun",
            type: "boolean",
            description: "autoMerge: preview the merge plan without executing (default: true)",
            required: false,
            default: true,
          },
        ],
        handler: "manageDuplicates",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "manage-attachments",
        name: "Manage Attachments",
        description:
          "Attachment lifecycle in one tool (absorbs the batch attachment tools + download-pdf-from-url + attach-web-snapshot, and wires the previously-unreachable AttachmentConverter). Actions: 'check' (collectionId?, maxResults? default 200) - read-only diagnostic: missing files / empty content types / path issues with per-item detail; 'rename' (itemIds + pattern, default {author}_{year}_{title}) - batch-rename attachment files from parent metadata; 'relink' (itemIds + baseDir) - rewrite LINKED attachment paths to an attachments: base dir; 'deduplicate' (itemIds, dryRun default true) - same-item duplicate PDFs: MD5-identical copies are trashed after annotation migration (recoverable from trash); 'download' (itemId + url + title?) - attach a PDF from a direct URL; 'snapshot' (itemId + url + title?, fullHtml? for raw-HTML capture) - attach a web snapshot; 'convert' (itemIds + direction) - stored/linked conversion: to-linked uses Zotero 8 native conversion with optional createBackup and verification; to-stored converts linked files into stored ones. IMPORTANT: convert always requires user confirmation; deduplicate with dryRun=false too.",
        category: "batch",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Attachment operation: check | rename | relink | deduplicate | download | snapshot | convert",
            required: true,
            enum: ["check", "rename", "relink", "deduplicate", "download", "snapshot", "convert"],
          },
          {
            name: "itemIds",
            type: "array",
            description: "Parent item IDs (rename/relink/deduplicate/convert)",
            items: { type: "number" },
            required: false,
          },
          {
            name: "itemId",
            type: "number",
            description: "Single parent item (download/snapshot)",
            required: false,
          },
          {
            name: "collectionId",
            type: "number",
            description: "check: scope the diagnostic to one collection",
            required: false,
          },
          {
            name: "maxResults",
            type: "number",
            description: "check: cap scanned items (default 200)",
            required: false,
          },
          {
            name: "pattern",
            type: "string",
            description: "rename: filename pattern, default {author}_{year}_{title}",
            required: false,
          },
          {
            name: "baseDir",
            type: "string",
            description: "relink: target base directory path",
            required: false,
          },
          {
            name: "dryRun",
            type: "boolean",
            description: "deduplicate: preview the plan (default true)",
            required: false,
            default: true,
          },
          {
            name: "url",
            type: "string",
            description: "download/snapshot: source URL",
            required: false,
          },
          {
            name: "title",
            type: "string",
            description: "download/snapshot: attachment title",
            required: false,
          },
          {
            name: "fullHtml",
            type: "boolean",
            description: "snapshot: capture raw HTML instead of a Zotero snapshot",
            required: false,
            default: false,
          },
          {
            name: "direction",
            type: "string",
            description: "convert: to-linked (stored to linked, Zotero 8 native) | to-stored (linked to stored)",
            required: false,
            enum: ["to-linked", "to-stored"],
            default: "to-linked",
          },
          {
            name: "createBackup",
            type: "boolean",
            description: "convert to-linked: copy the original file to .bak before converting (default false)",
            required: false,
            default: false,
          },
        ],
        handler: "manageAttachments",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "inspect-library",
        name: "Inspect Library",
        description:
          "Library perception in one tool (absorbs get-library-stats / library-health-report, adds multi-library awareness). Actions: 'overview' (default) - composition stats: items by type, year distribution, metadata coverage (DOI/abstract/PDF), collection coverage, top authors/journals; 'health' - scored report (completeness/consistency/organization/integrity) with duplicate-title groups, tag analysis and suggestions; 'libraries' - ALL libraries the user has (personal + groups) with libraryID/name/type/editability - the entry point for any group-library operation.",
        category: "maintenance",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Inspection kind: overview | health | libraries",
            required: false,
            enum: ["overview", "health", "libraries"],
            default: "overview",
          },
          {
            name: "libraryID",
            type: "number",
            description: "overview/health: library ID (0 = personal, default 0)",
            required: false,
            default: 0,
          },
        ],
        handler: "inspectLibrary",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "manage-saved-searches",
        name: "Manage Saved Searches",
        description:
          "Zotero saved searches (smart collections) CRUD + execution. Actions: 'create' (name + conditions[]) - conditions use the same {condition, operator, value} syntax as search-items keyword mode (AND-joined), e.g. [{condition:'dateAdded',operator:'isInTheLast',value:'30 days'}] or [{condition:'tag',operator:'is',value:'to-read'}]; 'list' - all saved searches with names and condition counts; 'run' (searchId) - execute and return matching item IDs + preview; 'rename' (searchId + newName); 'delete' (searchId). Saved searches auto-update in the Zotero collections pane - ideal for recurring views like 'recent additions' or 'missing PDFs'.",
        category: "collections",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Saved-search operation: create | list | run | rename | delete",
            required: true,
            enum: ["create", "list", "run", "rename", "delete"],
          },
          {
            name: "name",
            type: "string",
            description: "create: search name",
            required: false,
          },
          {
            name: "newName",
            type: "string",
            description: "rename: new name",
            required: false,
          },
          {
            name: "conditions",
            type: "array",
            description: "create: [{condition, operator, value}] entries (same syntax as search-items keyword conditions)",
            required: false,
          },
          {
            name: "searchId",
            type: "number",
            description: "run/rename/delete: saved search ID (from list)",
            required: false,
          },
          {
            name: "libraryID",
            type: "number",
            description: "create/list: library scope (default personal)",
            required: false,
          },
        ],
        handler: "manageSavedSearches",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "relate-items",
        name: "Relate Items",
        description:
          "Generic related-items (dc:relation) management - the manual 'these two papers are related' intent that previously had no tool (relations were only writable via reference resolution). Actions: 'add' (itemId + relatedItemIds[]) - link items bidirectionally (idempotent); 'list' (itemId) - all related items with titles; 'remove' (itemId + relatedItemIds[]) - unlink. Use for methodological similarity, follow-up work, dataset/tool connections - anything the citation graph does not capture.",
        category: "write",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Relation operation: add | list | remove",
            required: true,
            enum: ["add", "list", "remove"],
          },
          {
            name: "itemId",
            type: "number",
            description: "The item to relate from",
            required: true,
          },
          {
            name: "relatedItemIds",
            type: "array",
            description: "add/remove: the items to link/unlink",
            items: { type: "number" },
            required: false,
          },
        ],
        handler: "relateItems",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
