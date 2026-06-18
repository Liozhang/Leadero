/**
 * create-skill handler.
 *
 * Writes a .md file to the custom tools directory and reloads
 * the appropriate manager so the new tool is immediately available.
 *
 * Three modes:
 *   - code-based tool: language + code → ToolManager (tool layer)
 *   - workflow skill:  allowedTools + body → workflow ToolManager
 *   - plain tool:      (neither) → ToolManager (tool layer)
 */

import fileManager from "../../../files/FileManager";
import ToolManager from "../../ToolManager";
import { getCustomToolPath, ensureCustomToolDir } from "../../ToolPaths";

// ---------------------------------------------------------------------------
// Tool markdown builders (merged from skill-markdown.ts)
// ---------------------------------------------------------------------------

export interface CreateToolArgs {
  id: string;
  name: string;
  description: string;
  category?: string;
  language?: string;
  code?: string;
  /** Workflow skill: list of tool IDs this skill may call */
  allowedTools?: string[];
  /** Workflow skill: markdown body with step-by-step instructions */
  body?: string;
  parameters?: Array<{
    name: string;
    type: string;
    description: string;
    required?: boolean;
    enum?: string[];
    default?: any;
  }>;
}

function buildToolMarkdown(args: CreateToolArgs): string {
  let fm = `---\nid: ${args.id}\nname: ${args.name}\ndescription: ${args.description}\n`;

  if (args.category) {
    fm += `category: ${args.category}\n`;
  }

  if (args.language) {
    fm += `language: ${args.language}\n`;
  }

  if (args.parameters && args.parameters.length > 0) {
    fm += `parameters:\n`;
    for (const p of args.parameters) {
      fm += `  - name: ${p.name}, type: ${p.type}, description: "${p.description}"`;
      if (p.required) fm += `, required: true`;
      if (p.enum) fm += `, enum: [${p.enum.map((e) => `"${e}"`).join(", ")}]`;
      if (p.default !== undefined) fm += `, default: ${JSON.stringify(p.default)}`;
      fm += `\n`;
    }
  }

  fm += `---\n`;

  // Body: description as context, then code block if code-based
  let body = `## ${args.name}\n\n${args.description}\n`;

  if (args.code) {
    body += `\n\`\`\`${args.language || "text"}\n${args.code}\n\`\`\`\n`;
  }

  return fm + body;
}

function buildWorkflowMarkdown(args: CreateToolArgs): string {
  let fm = `---\nid: ${args.id}\nname: ${args.name}\ndescription: ${args.description}\n`;
  fm += `allowed-tools: [${(args.allowedTools || []).join(", ")}]\n`;

  if (args.body && args.body.includes("when_to_use")) {
    // Extract when_to_use from body if present (rare)
  } else {
    fm += `when_to_use: ${args.description}\n`;
  }

  if (args.parameters && args.parameters.length > 0) {
    fm += `arguments:\n`;
    for (const p of args.parameters) {
      fm += `  - name: ${p.name}, description: "${p.description}"`;
      if (p.required) fm += `, required: true`;
      if (p.type) fm += `, type: ${p.type}`;
      fm += `\n`;
    }
  }

  if (args.category === "fork" || args.body?.includes("context: fork")) {
    fm += `context: fork\n`;
  } else {
    fm += `context: inline\n`;
  }

  fm += `---\n\n${args.body || ""}`;
  return fm;
}

export async function createTool(
  args: CreateToolArgs,
): Promise<{ success: boolean; toolId: string; filePath?: string; error?: string }> {
  // 1. Validate required fields
  if (!args.id || !args.name || !args.description) {
    return {
      success: false,
      toolId: args.id || "",
      error: "id, name, and description are required",
    };
  }

  // 2. Validate ID format (kebab-case)
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(args.id)) {
    return {
      success: false,
      toolId: args.id,
      error: "Skill ID must be kebab-case (e.g., my-analysis-skill)",
    };
  }

  // 3. Ensure custom tools directory exists
  const dirOk = await ensureCustomToolDir();
  if (!dirOk) {
    return {
      success: false,
      toolId: args.id,
      error: "Failed to create tools directory",
    };
  }

  // 4. Determine if this is a workflow skill
  const isWorkflowSkill = !!(args.allowedTools && args.allowedTools.length > 0 && args.body);

  // 5. Build markdown content
  const content = isWorkflowSkill
    ? buildWorkflowMarkdown(args)
    : buildToolMarkdown(args);

  // 6. Write file
  const filePath = getCustomToolPath(args.id);
  try {
    await fileManager.putContentsAsync(filePath, content);
  } catch (e: any) {
    return {
      success: false,
      toolId: args.id,
      error: `Failed to write skill file: ${e.message}`,
    };
  }

  // 7. Reload tool manager (reloads both tools and workflows)
  try {
    await ToolManager.reload();
  } catch {
    // Non-fatal: file exists but may not be loaded yet
  }

  return {
    success: true,
    toolId: args.id,
    filePath,
  };
}
