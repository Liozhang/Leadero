import type { ParsedSkill, SkillFrontmatter } from "../../types/skill";

/**
 * Lightweight YAML frontmatter parser for SKILL.md files.
 */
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

  return { frontmatter, body };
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

    // Remove quotes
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

  // Handle trailing array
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

/**
 * Convert a ParsedSkill to a SkillConfig.
 */
export function skillFromParsed(
  parsed: ParsedSkill,
  isPreset: boolean,
): import("../../types/skill").SkillConfig {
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
    isPreset,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}
