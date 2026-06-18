import type { ToolConfig } from "../../../../types/tool";

const definitions: ToolConfig[] = [
      // === Tool Editing ===
      {
        id: "get-tool",
        name: "Get Tool",
        description:
          "Read the raw markdown content of an existing tool (builtin or custom). Use this before editing a tool to see its current content, or to inspect how a builtin tool is structured. Returns the full markdown source including frontmatter, parameters, and handler code. Custom tools are stored as .md files in the user's tool directory. For creating new tools, use create-tool instead.",
        category: "tools",
        parameters: [
          { name: "toolId", type: "string", description: "Tool ID to read", required: true },
        ],
        handler: "getTool",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Dynamic Tool Creation ===
      {
        id: "create-tool",
        name: "Create Tool",
        description:
          "Create a new custom tool by writing a .md file. Immediately available after creation. Three modes: (1) Code-based tool: provide language + code; (2) Workflow tool: provide allowedTools + body with step-by-step instructions; (3) Plain tool: just id + name + description.",
        category: "utility",
        parameters: [
          { name: "id", type: "string", description: "Unique tool ID in kebab-case (e.g., my-analysis-tool)", required: true },
          { name: "name", type: "string", description: "Human-readable tool name", required: true },
          { name: "description", type: "string", description: "What the tool does — used as the AI tool description", required: true },
          { name: "category", type: "string", description: "Tool category (default: custom)", required: false },
          { name: "language", type: "string", description: "Programming language for code-based tools", required: false, enum: ["javascript", "python", "node", "powershell", "bash"] },
          { name: "code", type: "string", description: "Source code to execute when the tool is invoked", required: false },
          { name: "allowedTools", type: "array", description: "For workflow tools: list of tool IDs this tool may call (e.g., [search-library, get-item, create-note])", required: false, items: { type: "string" } },
          { name: "body", type: "string", description: "For workflow tools: markdown body with step-by-step instructions describing how to orchestrate tools", required: false },
          {
            name: "parameters",
            type: "array",
            description: "Tool parameters definition",
            required: false,
            items: {
              type: "object",
              properties: {
                name: { type: "string" },
                type: { type: "string" },
                description: { type: "string" },
                required: { type: "boolean" },
                enum: { type: "array", items: { type: "string" } },
                default: {},
              },
            },
          },
        ],
        handler: "createTool",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },

      // === Dynamic Tool Mutation ===
      {
        id: "replace-tool-content",
        name: "Replace Tool Content",
        description:
          "Replace the entire markdown content of an existing custom tool. Builtin tools cannot be edited.",
        category: "tools",
        parameters: [
          { name: "toolId", type: "string", description: "Tool ID to edit", required: true },
          { name: "content", type: "string", description: "Complete new tool markdown content (frontmatter + body)", required: true },
        ],
        handler: "editTool",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
      {
        id: "delete-tool",
        name: "Delete Tool",
        description:
          "Delete a custom tool permanently. Builtin tools cannot be deleted.",
        category: "tools",
        parameters: [
          { name: "toolId", type: "string", description: "Tool ID to delete", required: true },
        ],
        handler: "deleteTool",
        isPreset: true,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
];

export default definitions;
