import type { SkillConfig } from "../../../../types/skill";

const definitions: SkillConfig[] = [
      {
        id: "update-tags",
        name: "Update Tags",
        description:
          "Add, remove, or replace tags on one or more items. Supports batch operation. 'add' appends tags, 'remove' deletes specified tags, 'set' replaces all existing tags.",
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
        description: "Create a new collection in the library.",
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
        description: "Add one or more items to a collection. Supports batch operation to avoid multiple calls.",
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
        id: "get-collections",
        name: "Get Collections",
        description: "List all collections in the library.",
        category: "collections",
        parameters: [
          {
            name: "includeItemCount",
            type: "boolean",
            description: "Whether to include item count for each collection",
            required: false,
            default: false,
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
        description: "Remove one or more items from a collection. The items themselves are NOT deleted from the library. Supports batch operation. IMPORTANT: You MUST confirm with the user before executing this action.",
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
        id: "move-to-collection",
        name: "Move to Collection",
        description: "Move items to a target collection. Optionally remove them from a source collection. Items are NOT deleted.",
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
        description: "Delete a collection from the library. Items inside the collection are preserved — only the collection container is removed. IMPORTANT: You MUST confirm with the user before deleting — tell them the collection name and how many items it contains, then ask 'Are you sure?'",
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
