import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      {
        id: "modify-tags",
        name: "Update Tags",
        description:
          "Modify tags on items. Three modes: 'add' appends, 'remove' deletes specified tags, 'set' replaces ALL tags. Use 'set' with caution as it removes existing tags. Prefer 'add' or 'remove' for incremental changes. Supports batch mode — pass multiple itemIds. Use suggest-tags first to preview candidates before committing changes.",
        category: "tags",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item ID(s) to update tags on (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "action",
            type: "string",
            description: "Tag operation: 'add' appends, 'remove' deletes, 'set' replaces all",
            required: true,
            enum: ["add", "remove", "set"],
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings",
            required: true,
          },
        ],
        handler: "updateTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Collection Management ===
      {
        id: "create-collection",
        name: "Create Collection",
        description: "Create a new collection folder. Optionally nest under a parent collection. Use list-collections first to check if a collection with the same name already exists. Collection names are case-sensitive and must be unique among siblings.",
        category: "collections",
        parameters: [
          {
            name: "name",
            type: "string",
            description: "Collection name",
            required: true,
          },
          {
            name: "parentCollectionId",
            type: "number",
            description: "Parent collection ID for nested collection (optional)",
            required: false,
          },
        ],
        handler: "createCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "add-to-collection",
        name: "Add to Collection",
        description: "Add items to a collection. Supports batch mode — pass multiple itemIds to avoid multiple calls. Items already in the collection are silently skipped. Does not remove items from other collections — an item can belong to multiple collections simultaneously.",
        category: "collections",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to add (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to add items to",
            required: true,
          },
        ],
        handler: "addToCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "list-collections",
        name: "Get Collections",
        description: "List collections with optional item counts. Use parentCollectionId to filter to subcollections of a specific collection. Use recursive=true to also include all items from descendant collections (up to 500 items).",
        category: "collections",
        parameters: [
          {
            name: "includeItemCount",
            type: "boolean",
            description: "Whether to include item count for each collection",
            required: false,
            default: false,
          },
          {
            name: "parentCollectionId",
            type: "number",
            description: "If provided, return only direct subcollections of this collection",
            required: false,
          },
          {
            name: "recursive",
            type: "boolean",
            description: "When true, include all items from descendant collections in the result (capped at 500 items)",
            required: false,
          },
        ],
        handler: "getCollections",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      {
        id: "remove-from-collection",
        name: "Remove from Collection",
        description: "Remove items from a collection. Items stay in the library. IMPORTANT: Confirm with user first — tell them which items and which collection. Use remove-from-collection for selective removal; use move-items-to-collection when transferring items. Supports batch mode with multiple itemIds.",
        category: "collections",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Item IDs to remove (supports batch)",
            items: { type: "number" },
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to remove items from",
            required: true,
          },
        ],
        handler: "removeFromCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "move-items-to-collection",
        name: "Move Items to Collection",
        description: "Add or move items to a target collection. Items already in the target are silently skipped. Set fromCollectionId to also remove items from a source collection. Items are NOT deleted from the library. Use this instead of separate add-to-collection and remove-from-collection calls when the intent is transfer. If fromCollectionId is omitted, items are only added to the target.",
        category: "collections",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Array of item IDs to move",
            required: true,
          },
          {
            name: "fromCollectionId",
            type: "number",
            description: "Source collection ID to remove items from (optional)",
            required: false,
          },
          {
            name: "toCollectionId",
            type: "number",
            description: "Target collection ID to add items to",
            required: true,
          },
        ],
        handler: "moveToCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-collection",
        name: "Delete Collection",
        description: "Move a collection to the Zotero trash. Items inside are preserved in the library. Nested subcollections are also moved to trash. The collection can be recovered from the trash before emptying. IMPORTANT: Confirm with user — tell them the collection name and item count. Use list-collections with includeItemCount=true to gather information before confirming.",
        category: "collections",
        parameters: [
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to delete",
            required: true,
          },
        ],
        handler: "deleteCollection",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
