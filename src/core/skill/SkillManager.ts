import type {
  SkillConfig,
  SkillExecutionResult,
} from "../../types/skill";
import type { AITool, AIToolCall } from "../../types/ai";
import { parseSkillMarkdown, skillFromParsed } from "./SkillParser";
import { log, logError } from "../../utils/logger";
import { executeSkill } from "./builtin/registry";

class SkillManager {
  private skills: Map<string, SkillConfig> = new Map();
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await this.loadPresetSkills();
    this.initialized = true;
    log(`SkillManager initialized with ${this.skills.size} skills`);
  }

  private async loadPresetSkills(): Promise<void> {
    const presetFiles = [
      "search-items.md",
      "summarize-pdf.md",
      "generate-notes.md",
      "manage-citations.md",
      "analyze-paper.md",
    ];

    for (const filename of presetFiles) {
      try {
        const url = `chrome://zoteroclaw/content/skills/${filename}`;
        const response = await Zotero.HTTP.request("GET", url, {
          responseType: "text",
        });
        const content = response.response as string;
        const parsed = parseSkillMarkdown(content);
        const skill = skillFromParsed(parsed, true);
        this.skills.set(skill.id, skill);
        log(`Loaded preset skill: ${skill.id} (${skill.name})`);
      } catch (e) {
        logError(`Failed to load preset skill ${filename}: ${e}`);
      }
    }

    // Register builtin skills (those with handler functions)
    this.registerBuiltinSkills();
  }

  private registerBuiltinSkills(): void {
    const builtinSkills: SkillConfig[] = [
      // === Search and Retrieval ===
      {
        id: "search-items",
        name: "Search Items",
        description:
          "Search the Zotero library for items matching a query. Returns item titles, authors, and IDs.",
        category: "search",
        parameters: [
          {
            name: "query",
            type: "string",
            description: "Search query string",
            required: true,
          },
          {
            name: "maxResults",
            type: "number",
            description: "Maximum number of results to return",
            required: false,
            default: 10,
          },
        ],
        handler: "searchItems",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-item",
        name: "Get Item Details",
        description:
          "Get detailed information about a specific Zotero item by its ID.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
        ],
        handler: "getItem",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-notes",
        name: "Get Notes",
        description:
          "Get all notes associated with a specific item or the entire library.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID (optional, omit for all notes)",
            required: false,
          },
        ],
        handler: "getNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-annotations",
        name: "Get Annotations",
        description:
          "Get all annotations (highlights, notes) from a specific item's PDF attachments.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
        ],
        handler: "getAnnotations",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "create-note",
        name: "Create Note",
        description: "Create a new note in the Zotero library.",
        category: "write",
        parameters: [
          {
            name: "content",
            type: "string",
            description: "HTML content of the note",
            required: true,
          },
          {
            name: "parentItemId",
            type: "number",
            description:
              "Parent item ID to attach the note to (optional)",
            required: false,
          },
        ],
        handler: "createNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "get-pdf-text",
        name: "Get PDF Text",
        description:
          "Extract text content from a PDF attachment of a Zotero item.",
        category: "read",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Zotero item ID",
            required: true,
          },
          {
            name: "maxPages",
            type: "number",
            description: "Maximum pages to extract",
            required: false,
            default: 20,
          },
        ],
        handler: "getPdfText",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Note Management (CRUD) ===
      {
        id: "update-note",
        name: "Update Note",
        description: "Update the content of an existing note.",
        category: "write",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to update",
            required: true,
          },
          {
            name: "content",
            type: "string",
            description: "New HTML content for the note",
            required: true,
          },
        ],
        handler: "updateNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-note",
        name: "Delete Note",
        description: "Delete a note by its ID.",
        category: "write",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to delete",
            required: true,
          },
        ],
        handler: "deleteNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "append-to-note",
        name: "Append to Note",
        description: "Append content to an existing note.",
        category: "write",
        parameters: [
          {
            name: "noteId",
            type: "number",
            description: "Note ID to append to",
            required: true,
          },
          {
            name: "content",
            type: "string",
            description: "HTML content to append",
            required: true,
          },
        ],
        handler: "appendToNote",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Tag Management ===
      {
        id: "add-tags",
        name: "Add Tags",
        description: "Add one or more tags to an item.",
        category: "tags",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to add tags to",
            required: true,
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to add",
            required: true,
          },
        ],
        handler: "addTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "remove-tags",
        name: "Remove Tags",
        description: "Remove one or more tags from an item.",
        category: "tags",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to remove tags from",
            required: true,
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to remove",
            required: true,
          },
        ],
        handler: "removeTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "set-tags",
        name: "Set Tags",
        description: "Replace all tags on an item with new tags.",
        category: "tags",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to set tags on",
            required: true,
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to set (replaces existing)",
            required: true,
          },
        ],
        handler: "setTags",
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
        description: "Add an item to a collection.",
        category: "collections",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to add",
            required: true,
          },
          {
            name: "collectionId",
            type: "number",
            description: "Collection ID to add item to",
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

      // === Field Modification ===
      {
        id: "update-item-field",
        name: "Update Item Field",
        description: "Update a specific field on an item.",
        category: "write",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to update",
            required: true,
          },
          {
            name: "field",
            type: "string",
            description: "Field name to update (e.g., title, abstractNote, DOI, url, date, publicationTitle, etc.)",
            required: true,
            enum: ["title", "abstractNote", "DOI", "url", "accessDate", "date", "publicationTitle", "journalAbbreviation", "volume", "issue", "pages", "series", "seriesTitle", "place", "publisher"],
          },
          {
            name: "value",
            type: "string",
            description: "New value for the field",
            required: true,
          },
        ],
        handler: "updateItemField",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Batch Operations ===
      {
        id: "batch-update-tags",
        name: "Batch Update Tags",
        description: "Add or remove tags from multiple items at once.",
        category: "batch",
        parameters: [
          {
            name: "itemIds",
            type: "array",
            description: "Array of item IDs to update",
            required: true,
          },
          {
            name: "action",
            type: "string",
            description: "Whether to add or remove tags",
            required: true,
            enum: ["add", "remove"],
          },
          {
            name: "tags",
            type: "array",
            description: "Array of tag strings to add or remove",
            required: true,
          },
        ],
        handler: "batchUpdateTags",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Export Functions ===
      {
        id: "export-notes",
        name: "Export Notes",
        description: "Export notes in various formats.",
        category: "export",
        parameters: [
          {
            name: "itemId",
            type: "number",
            description: "Item ID to export notes from (optional, omit for all notes)",
            required: false,
          },
          {
            name: "format",
            type: "string",
            description: "Export format",
            required: false,
            enum: ["markdown", "json", "text"],
            default: "text",
          },
        ],
        handler: "exportNotes",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ];

    for (const skill of builtinSkills) {
      this.skills.set(skill.id, skill);
    }
  }

  getSkill(id: string): SkillConfig | undefined {
    return this.skills.get(id);
  }

  listSkills(): SkillConfig[] {
    return Array.from(this.skills.values());
  }

  listSkillsByCategory(category: string): SkillConfig[] {
    return Array.from(this.skills.values()).filter(
      (s) => s.category === category,
    );
  }

  /**
   * Convert all skills to AI tool definitions for function calling.
   */
  toAITools(): AITool[] {
    return Array.from(this.skills.values()).map((skill) => ({
      type: "function" as const,
      function: {
        name: skill.id,
        description: skill.description,
        parameters: {
          type: "object" as const,
          properties: Object.fromEntries(
            skill.parameters.map((p) => [
              p.name,
              {
                type: p.type,
                description: p.description,
                ...(p.enum ? { enum: p.enum } : {}),
              },
            ]),
          ),
          required: skill.parameters.filter((p) => p.required).map((p) => p.name),
        },
      },
    }));
  }

  /**
   * Execute a skill by tool call.
   */
  async executeToolCall(
    toolCall: AIToolCall,
  ): Promise<SkillExecutionResult> {
    const skill = this.skills.get(toolCall.function.name);
    if (!skill) {
      return {
        success: false,
        data: null,
        error: `Unknown skill: ${toolCall.function.name}`,
      };
    }

    try {
      const args = JSON.parse(toolCall.function.arguments);
      log(`Executing skill: ${skill.id} with args:`, args);

      // Try builtin handler first
      if (skill.handler && (executeSkill as any)[skill.handler]) {
        const result = await (executeSkill as any)[skill.handler](args);
        return { success: true, data: result };
      }

      return {
        success: false,
        data: null,
        error: `No handler for skill: ${skill.id}`,
      };
    } catch (e: any) {
      logError(`Skill execution failed: ${skill.id}`, e);
      return {
        success: false,
        data: null,
        error: `Execution error: ${e.message || String(e)}`,
      };
    }
  }
}

export default new SkillManager();
