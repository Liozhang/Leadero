import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [

      // === Collection Management ===
      {
        id: "manage-collections",
        name: "Manage Collections",
        description:
          "Collection lifecycle in one tool. Actions: 'create' (name + optional parentCollectionId) — check for same-name siblings first; 'rename' (collectionId + new name); 'move' (collectionId + parentCollectionId, or omit/null parentCollectionId to move to top level; rejects cycles); 'list' (optional parentCollectionId filter, includeItemCount, recursive up to 500 items); 'search' (query — case-insensitive name match, returns matching collections). Deleting a collection is NOT here — use trash(action=delete, targetType=collection). IMPORTANT: For rename/move, confirm with the user before executing.",
        category: "collections",
        parameters: [
          {
            name: "action",
            type: "string",
            description: "Collection operation: create | rename | move | list | search",
            required: true,
            enum: ["create", "rename", "move", "list", "search"],
          },
          {
            name: "name",
            type: "string",
            description: "Collection name (required for create; new name for rename)",
            required: false,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Target collection ID (required for rename and move)",
            required: false,
          },
          {
            name: "parentCollectionId",
            type: "number",
            description: "Parent collection ID (create: nest under it; move: new parent; null/omitted on move = top level)",
            required: false,
          },
          {
            name: "query",
            type: "string",
            description: "Name search query (required for search; case-insensitive substring match)",
            required: false,
          },
          {
            name: "includeItemCount",
            type: "boolean",
            description: "list: include item count per collection",
            required: false,
            default: false,
          },
          {
            name: "recursive",
            type: "boolean",
            description: "list: include all items from descendant collections (capped at 500 items)",
            required: false,
            default: false,
          },
        ],
        handler: "manageCollections",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
