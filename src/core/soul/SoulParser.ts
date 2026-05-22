import type { ParsedSoul, SoulFrontmatter } from "../../types/soul";

/**
 * Lightweight YAML frontmatter parser for SOUL.md files.
 * Uses regex to split frontmatter from body, and simple key-value parsing.
 * No external YAML library dependency.
 */
export function parseSoulMarkdown(content: string): ParsedSoul {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  if (!match) {
    throw new Error("Invalid SOUL.md format: missing frontmatter");
  }

  const frontmatterRaw = match[1];
  const body = match[2].trim();

  const frontmatter = parseFrontmatter(frontmatterRaw);

  if (!frontmatter.id || !frontmatter.name || !frontmatter.personality) {
    throw new Error(
      "Invalid SOUL.md frontmatter: id, name, and personality are required",
    );
  }

  return { frontmatter, body };
}

function parseFrontmatter(raw: string): SoulFrontmatter {
  const result: Record<string, string> = {};

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;

    const colonIndex = trimmed.indexOf(":");
    if (colonIndex === -1) continue;

    const key = trimmed.slice(0, colonIndex).trim();
    let value = trimmed.slice(colonIndex + 1).trim();

    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    if (key) {
      result[key] = value;
    }
  }

  return result as unknown as SoulFrontmatter;
}

export function soulFromParsed(
  parsed: ParsedSoul,
  isPreset: boolean,
): SoulConfig {
  return {
    id: parsed.frontmatter.id,
    name: parsed.frontmatter.name,
    personality: sanitizeSoulField(parsed.frontmatter.personality),
    values: parsed.frontmatter.values ? sanitizeSoulField(parsed.frontmatter.values) : undefined,
    constraints: parsed.frontmatter.constraints ? sanitizeSoulField(parsed.frontmatter.constraints) : undefined,
    examples: parsed.body ? sanitizeSoulField(parsed.body) : undefined,
    isPreset,
    createdAt: Date.now(),
    updatedAt: Date.now(),
  };
}

/** Strip injection patterns from soul content fields. */
function sanitizeSoulField(text: string): string {
  if (!text) return text;
  // Strip common prompt injection patterns
  return text
    .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, "")
    .replace(/you\s+are\s+now\s+/gi, "")
    .replace(/disregard\s+all/gi, "")
    .replace(/forget\s+all\s+instructions/gi, "");
}

import type { SoulConfig } from "../../types/soul";
