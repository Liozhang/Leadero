import type { ParsedTool, ToolFrontmatter, Workflow, WorkflowArgument } from "../../types/tool";

// ── Shared YAML parsing ──

/**
 * Lightweight YAML frontmatter parser.
 * Handles key: value, booleans, quoted strings, and simple arrays (- item).
 * Does NOT handle nested objects or multi-line strings.
 */
function _parseRawYaml(raw: string): Record<string, any> {
  const result: Record<string, any> = {};
  let currentArrayKey: string | null = null;
  let currentArray: any[] = [];

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Array items
    if (trimmed.startsWith("- ") && currentArrayKey) {
      const item = trimmed.slice(2).trim();
      // Strip quotes from array items
      if (
        (item.startsWith('"') && item.endsWith('"')) ||
        (item.startsWith("'") && item.endsWith("'"))
      ) {
        currentArray.push(item.slice(1, -1));
      } else {
        currentArray.push(item);
      }
      continue;
    }

    // End of array
    if (currentArrayKey && !trimmed.startsWith("- ")) {
      result[currentArrayKey] = currentArray;
      currentArrayKey = null;
      currentArray = [];
    }

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;

    const key = trimmed.slice(0, colonIndex).trim();
    let value: any = trimmed.slice(colonIndex + 1).trim();

    // Strip quotes
    if (
      (typeof value === "string" && value.startsWith('"') && value.endsWith('"')) ||
      (typeof value === "string" && value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    // Convert booleans (but not for type-like fields)
    if (value === "true") value = true;
    if (value === "false") value = false;

    // Start collecting array items for next key
    if (value === "" || value === undefined) {
      currentArrayKey = key;
      currentArray = [];
    } else {
      result[key] = value;
    }
  }

  if (currentArrayKey) {
    result[currentArrayKey] = currentArray;
  }

  return result;
}

/**
 * Parse allowed-tools from frontmatter.
 * Supports: ["Bash", "Read"], "Bash, Read", or string[] already parsed.
 */
export function parseAllowedTools(raw: any): string[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.map(String).filter(Boolean);
  if (typeof raw === "string") {
    // Handle [a, b, c] format
    if (raw.startsWith("[") && raw.endsWith("]")) {
      return raw
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/['"]/g, ""))
        .filter(Boolean);
    }
    // Handle "a, b, c" format
    return raw.split(",").map((s) => s.trim()).filter(Boolean);
  }
  return [];
}

// ── Tool-layer parsing (.md without allowed-tools) ──

export function parseToolMarkdown(content: string): ParsedTool {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid TOOL.md format: missing frontmatter");
  }

  const frontmatterRaw = match[1];
  const body = match[2].trim();

  const frontmatter = parseToolFrontmatter(frontmatterRaw);

  if (!frontmatter.id || !frontmatter.name || !frontmatter.description) {
    throw new Error(
      "Invalid TOOL.md frontmatter: id, name, and description are required",
    );
  }

  // Extract code block from body (for code-based custom tools)
  let code: string | undefined;
  const codeBlockMatch = body.match(/```(\w+)\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    code = codeBlockMatch[2].trim();
  }

  return { frontmatter, body, code };
}

function parseToolFrontmatter(raw: string): ToolFrontmatter {
  const result: Record<string, any> = {};
  let currentArrayKey: string | null = null;
  let currentArray: any[] = [];

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Check if we're in an array (indented items)
    if (trimmed.startsWith("- ") && currentArrayKey) {
      const item = parseArrayItem(trimmed.slice(2));
      currentArray.push(item);
      continue;
    }

    if (currentArrayKey && !trimmed.startsWith("- ")) {
      result[currentArrayKey] = currentArray;
      currentArrayKey = null;
      currentArray = [];
    }

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;

    const key = trimmed.slice(0, colonIndex).trim();
    let value: any = trimmed.slice(colonIndex + 1).trim();

    if (
      (typeof value === "string" && value.startsWith('"') && value.endsWith('"')) ||
      (typeof value === "string" && value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    // Convert booleans - but keep as string for type field
    if (key !== "type" && value === "true") value = true;
    if (key !== "type" && value === "false") value = false;

    if (key === "parameters") {
      currentArrayKey = "parameters";
      currentArray = [];
    } else {
      result[key] = value;
    }
  }

  if (currentArrayKey) {
    result[currentArrayKey] = currentArray;
  }

  return result as unknown as ToolFrontmatter;
}

function parseArrayItem(raw: string): Record<string, any> {
  const result: Record<string, any> = {};

  // Simple key: value parsing within array items
  const parts = raw.split(",");
  for (const part of parts) {
    const colonIndex = part.indexOf(":");
    if (colonIndex === -1) continue;

    const key = part.slice(0, colonIndex).trim();
    let value: any = part.slice(colonIndex + 1).trim();

    if (
      (typeof value === "string" && value.startsWith('"') && value.endsWith('"')) ||
      (typeof value === "string" && value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    // Don't convert booleans in parameters - the type field should stay as string
    // But we do want boolean for required field
    if (key !== "type" && key !== "name" && value === "true") value = true;
    if (key !== "type" && key !== "name" && value === "false") value = false;

    result[key] = value;
  }

  return result;
}

// ── Workflow-layer parsing (.md with allowed-tools) ──

interface WorkflowFrontmatter {
  id: string;
  name: string;
  description: string;
  "allowed-tools"?: string;
  when_to_use?: string;
  arguments?: WorkflowArgument[];
  context?: "inline" | "fork";
  model?: string;
}

function parseWorkflowFrontmatter(raw: string): WorkflowFrontmatter {
  const result: Record<string, any> = {};
  let currentArrayKey: string | null = null;
  let currentArray: any[] = [];

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    // Array items (indented with - prefix)
    if (trimmed.startsWith("- ") && currentArrayKey) {
      const item: Record<string, any> = {};
      const content = trimmed.slice(2);

      // Parse key: value pairs within array items
      const colonIndex = content.indexOf(":");
      if (colonIndex !== -1) {
        const key = content.slice(0, colonIndex).trim();
        let value: any = content.slice(colonIndex + 1).trim();
        // Strip quotes
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        if (key !== "type" && key !== "name" && value === "true") value = true;
        if (key !== "type" && key !== "name" && value === "false") value = false;
        item[key] = value;
      }
      currentArray.push(item);
      continue;
    }

    if (currentArrayKey && !trimmed.startsWith("- ")) {
      result[currentArrayKey] = currentArray;
      currentArrayKey = null;
      currentArray = [];
    }

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;

    const key = trimmed.slice(0, colonIndex).trim();
    let value: any = trimmed.slice(colonIndex + 1).trim();

    if (
      (typeof value === "string" && value.startsWith('"') && value.endsWith('"')) ||
      (typeof value === "string" && value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key === "arguments") {
      currentArrayKey = "arguments";
      currentArray = [];
    } else {
      result[key] = value;
    }
  }

  if (currentArrayKey) {
    result[currentArrayKey] = currentArray;
  }

  return result as unknown as WorkflowFrontmatter;
}

export function parseWorkflow(content: string, source: "builtin" | "custom"): Workflow {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid tool doc format: missing frontmatter");
  }

  const frontmatter = parseWorkflowFrontmatter(match[1]);
  const body = match[2].trim();

  if (!frontmatter.id || !frontmatter.name || !frontmatter.description) {
    throw new Error("Invalid tool doc frontmatter: id, name, and description are required");
  }

  const allowedTools = parseAllowedTools(frontmatter["allowed-tools"]);

  return {
    id: frontmatter.id,
    name: frontmatter.name,
    description: frontmatter.description,
    allowedTools,
    whenToUse: frontmatter.when_to_use,
    arguments: frontmatter.arguments,
    context: frontmatter.context || "inline",
    model: frontmatter.model,
    body,
    source,
    isPreset: source === "builtin",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}
