import type { ParsedSkill, SkillFrontmatter, SkillConfig, Skill, SkillArgument } from "../../types/skill";

// ── Shared YAML parsing ──

/**
 * Lightweight YAML frontmatter parser.
 * Handles key: value, booleans, quoted strings, and simple arrays (- item).
 * Does NOT handle nested objects or multi-line strings.
 */
function parseRawYaml(raw: string): Record<string, any> {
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
 * Lightweight frontmatter extraction without validation.
 * Used to detect file type (Leadero skill vs Claude skill) before full parsing.
 */
export function extractFrontmatter(content: string): {
  frontmatter: Record<string, any>;
  body: string;
} | null {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) return null;
  return {
    frontmatter: parseRawYaml(match[1]),
    body: match[2].trim(),
  };
}

// ── Claude Code compatible prompt skill parsing ──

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

/** Extended parsed result for Claude skills with extra metadata. */
export interface ParsedClaudeSkill extends ParsedSkill {
  rawFrontmatter: Record<string, any>;
  shell?: string;
  argumentHint?: string;
  whenToUse?: string;
  allowedTools?: string[];
  model?: string;
  argNames?: string[];
}

/**
 * Parse a Claude Code compatible prompt skill.
 * Does not require id/name — generates skill id from filename.
 * Claude Code skills use directory name as identity; we use filename.
 */
export function parseClaudeSkill(
  content: string,
  fileName: string,
): ParsedClaudeSkill {
  const extracted = extractFrontmatter(content);
  if (!extracted) {
    throw new Error("Invalid Claude skill format: missing frontmatter");
  }

  const { frontmatter, body } = extracted;
  const baseName = fileName.replace(/\.md$/i, "");
  const skillId = `claude-${baseName}`;
  const name = frontmatter.name ? String(frontmatter.name) : baseName;
  const description = frontmatter.description ? String(frontmatter.description) : name;

  // Extract argument names from frontmatter
  const argNames: string[] = [];
  if (Array.isArray(frontmatter.arguments)) {
    argNames.push(...frontmatter.arguments.map(String));
  } else if (typeof frontmatter.arguments === "string") {
    argNames.push(
      ...frontmatter.arguments.split(",").map((s: string) => s.trim()).filter(Boolean),
    );
  }

  return {
    frontmatter: {
      id: skillId,
      name,
      description,
      category: "claude",
    } as SkillFrontmatter,
    body,
    code: undefined,
    rawFrontmatter: frontmatter,
    shell: typeof frontmatter.shell === "string" ? frontmatter.shell : undefined,
    argumentHint: frontmatter["argument-hint"]
      ? String(frontmatter["argument-hint"])
      : undefined,
    whenToUse: frontmatter.when_to_use ? String(frontmatter.when_to_use) : undefined,
    allowedTools: parseAllowedTools(frontmatter["allowed-tools"]),
    model: typeof frontmatter.model === "string" ? frontmatter.model : undefined,
    argNames,
  };
}

// ── Tool-layer parsing (.md without allowed-tools) ──

export function parseSkillMarkdown(content: string): ParsedSkill {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid SKILL.md format: missing frontmatter");
  }

  const frontmatterRaw = match[1];
  const body = match[2].trim();

  const frontmatter = parseSkillFrontmatter(frontmatterRaw);

  if (!frontmatter.id || !frontmatter.name || !frontmatter.description) {
    throw new Error(
      "Invalid SKILL.md frontmatter: id, name, and description are required",
    );
  }

  // Extract code block from body (for code-based custom skills)
  let code: string | undefined;
  const codeBlockMatch = body.match(/```(\w+)\n([\s\S]*?)```/);
  if (codeBlockMatch) {
    code = codeBlockMatch[2].trim();
  }

  return { frontmatter, body, code };
}

function parseSkillFrontmatter(raw: string): SkillFrontmatter {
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

  return result as unknown as SkillFrontmatter;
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

export function skillFromParsed(
  parsed: ParsedSkill,
  isPreset: boolean,
): SkillConfig {
  return {
    id: parsed.frontmatter.id,
    name: parsed.frontmatter.name,
    description: parsed.frontmatter.description,
    category: parsed.frontmatter.category || "general",
    parameters: (parsed.frontmatter.parameters || []).map((p) => ({
      name: p.name,
      type: p.type || "string",
      description: p.description || "",
      required: p.required ?? false,
      enum: p.enum,
      default: p.default,
    })),
    handler: parsed.frontmatter.handler,
    language: parsed.frontmatter.language,
    code: parsed.code,
    isPreset,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

// ── Skill-layer parsing (.md with allowed-tools) ──

interface SkillDocFrontmatter {
  id: string;
  name: string;
  description: string;
  "allowed-tools"?: string;
  when_to_use?: string;
  arguments?: SkillArgument[];
  context?: "inline" | "fork";
  model?: string;
}

function parseSkillDocFrontmatter(raw: string): SkillDocFrontmatter {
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

  return result as unknown as SkillDocFrontmatter;
}

export function parseSkillDoc(content: string, source: "builtin" | "custom"): Skill {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid skill doc format: missing frontmatter");
  }

  const frontmatter = parseSkillDocFrontmatter(match[1]);
  const body = match[2].trim();

  if (!frontmatter.id || !frontmatter.name || !frontmatter.description) {
    throw new Error("Invalid skill doc frontmatter: id, name, and description are required");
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
