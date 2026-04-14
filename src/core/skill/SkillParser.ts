import type { ParsedSkill, SkillFrontmatter, SkillConfig, Skill, SkillArgument } from "../../types/skill";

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

  // Parse allowed-tools: can be [a, b, c] or "a, b, c"
  let allowedTools: string[] = [];
  if (frontmatter["allowed-tools"]) {
    const raw = frontmatter["allowed-tools"];
    if (raw.startsWith("[") && raw.endsWith("]")) {
      allowedTools = raw
        .slice(1, -1)
        .split(",")
        .map((s) => s.trim().replace(/['"]/g, ""))
        .filter(Boolean);
    } else {
      allowedTools = raw.split(",").map((s) => s.trim()).filter(Boolean);
    }
  }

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
