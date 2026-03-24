import type { MCPTool } from "../../types/mcp";

/**
 * Zotero data tool definitions for MCP protocol.
 */
export function getMCPTools(): MCPTool[] {
  return [
    {
      name: "search_items",
      description: "Search the Zotero library for items matching a query",
      inputSchema: {
        type: "object",
        properties: {
          query: {
            type: "string",
            description: "Search query string",
          },
          max_results: {
            type: "number",
            description: "Maximum number of results (default: 10)",
          },
        },
        required: ["query"],
      },
    },
    {
      name: "get_item",
      description: "Get detailed information about a specific Zotero item",
      inputSchema: {
        type: "object",
        properties: {
          item_id: {
            type: "number",
            description: "Zotero item ID",
          },
        },
        required: ["item_id"],
      },
    },
    {
      name: "get_notes",
      description: "Get notes associated with an item or the entire library",
      inputSchema: {
        type: "object",
        properties: {
          item_id: {
            type: "number",
            description: "Zotero item ID (optional)",
          },
        },
      },
    },
    {
      name: "get_annotations",
      description: "Get annotations from a specific item's PDF attachments",
      inputSchema: {
        type: "object",
        properties: {
          item_id: {
            type: "number",
            description: "Zotero item ID",
          },
        },
        required: ["item_id"],
      },
    },
    {
      name: "list_collections",
      description: "List all collections in the Zotero library",
      inputSchema: {
        type: "object",
        properties: {},
      },
    },
    {
      name: "ask_claw",
      description: "Send a question to the Claw AI agent and get a response",
      inputSchema: {
        type: "object",
        properties: {
          message: {
            type: "string",
            description: "The question or instruction for Claw",
          },
          soul_id: {
            type: "string",
            description: "Soul ID to use (optional)",
          },
        },
        required: ["message"],
      },
    },
  ];
}
