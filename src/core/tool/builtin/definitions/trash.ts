import type { ToolConfig } from "../../../../types/tool";

/**
 * `trash` — full Zotero trash lifecycle in one action-dispatch tool.
 *
 * Absorbs the former delete-item / delete-note / delete-collection tools and
 * adds the previously-unwired capabilities: listing trash contents, restoring
 * from trash, and permanently emptying the trash.
 *
 * Safety model:
 *   - delete/restore are reversible (undoable + trash round-trip)
 *   - empty requires explicit confirm=true and is NOT undoable
 */
const definitions: ToolConfig[] = [
      {
        id: "trash",
        name: "Manage Trash",
        description:
          "Zotero trash lifecycle in one tool. Actions: 'delete' — move objects to trash (reversible; requires targetType + ids; collections also trash their subcollections, items inside stay in the library); 'list' — see what is in the trash (optional targetType/itemType filter); 'restore' — recover objects by ids (item vs collection is auto-detected from trash membership); 'empty' — permanently erase everything in the trash (requires confirm=true, NOT undoable). IMPORTANT: For delete and empty, ALWAYS confirm with the user first — tell them what will be affected and that empty is irreversible.",
        category: "write",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Trash operation: list | delete | restore | empty",
            required: true,
            enum: ["list", "delete", "restore", "empty"],
          },
          {
            name: "targetType",
            type: "string",
            description: "delete: object type (item | note | collection, default item); list: filter to this type",
            required: false,
            enum: ["item", "note", "collection"],
          },
          {
            name: "ids",
            type: "array",
            description: "delete/restore: object IDs (supports batch)",
            items: { type: "number" },
            required: false,
          },
          {
            name: "itemType",
            type: "string",
            description: "list: filter trashed items by Zotero item type (e.g. journalArticle)",
            required: false,
          },
          {
            name: "libraryID",
            type: "number",
            description: "Library ID for list/empty (0 = personal library, default 0)",
            required: false,
            default: 0,
          },
          {
            name: "confirm",
            type: "boolean",
            description: "empty: must be explicitly true to purge the trash permanently",
            required: false,
            default: false,
          },
        ],
        handler: "manageTrash",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
