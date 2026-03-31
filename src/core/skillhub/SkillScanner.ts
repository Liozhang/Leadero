/**
 * Skill Scanner - Security validation for downloaded skills
 *
 * Checks skill content before installation:
 * - File size limit
 * - No executable code patterns
 * - Valid YAML frontmatter
 * - Reasonable parameter definitions
 */

import type { SkillScanResult } from "./types";

/** Maximum skill file size (100KB) */
const MAX_SKILL_SIZE = 100 * 1024;

/** Patterns that indicate potentially unsafe content */
const UNSAFE_PATTERNS = [
  /\beval\s*\(/,
  /\bFunction\s*\(/,
  /<script[\s>]/i,
  /\brequire\s*\(/,
  /\bimport\s+/,
  /\bprocess\s*\./,
  /\bchild_process/,
  /\bfs\.\w+/,
  /\bexec\(/,
  /\bspawn\(/,
  /javascript:/i,
  /\bon\w+\s*=/i, // event handlers like onclick=
];

/** Required frontmatter fields for a valid skill */
const REQUIRED_FIELDS = ["id", "name", "description"];

/**
 * Scan skill content for safety
 */
export function scanContent(content: string, filename: string): SkillScanResult {
  const warnings: string[] = [];

  // Check filename
  if (!filename.endsWith(".md")) {
    return { safe: false, warnings: ["Skill file must be a .md file"] };
  }

  // Check size
  if (content.length > MAX_SKILL_SIZE) {
    return {
      safe: false,
      warnings: [`Skill file too large: ${(content.length / 1024).toFixed(1)}KB (max 100KB)`],
    };
  }

  if (content.trim().length === 0) {
    return { safe: false, warnings: ["Skill file is empty"] };
  }

  // Check for unsafe code patterns
  for (const pattern of UNSAFE_PATTERNS) {
    if (pattern.test(content)) {
      return {
        safe: false,
        warnings: [`Unsafe content detected: pattern "${pattern.source}" found`],
      };
    }
  }

  // Validate frontmatter
  const frontmatter = parseFrontmatter(content);
  if (!frontmatter) {
    return { safe: false, warnings: ["Missing or invalid YAML frontmatter (--- delimiters)"] };
  }

  // Check required fields
  for (const field of REQUIRED_FIELDS) {
    if (!frontmatter[field]) {
      warnings.push(`Missing recommended field: ${field}`);
    }
  }

  // Validate field types
  if (frontmatter.id && typeof frontmatter.id !== "string") {
    return { safe: false, warnings: ["Field 'id' must be a string"] };
  }

  if (frontmatter.id && !/^[a-z0-9-]+$/.test(frontmatter.id as string)) {
    warnings.push("Field 'id' should use lowercase letters, numbers, and hyphens only");
  }

  // Check parameter definitions if present
  if (frontmatter.parameters) {
    if (!Array.isArray(frontmatter.parameters)) {
      warnings.push("'parameters' should be an array");
    }
  }

  return {
    safe: warnings.filter((w) => w.includes("Missing")).length === 0,
    warnings,
  };
}

/**
 * Parse YAML frontmatter from markdown content
 */
function parseFrontmatter(content: string): Record<string, any> | null {
  const match = content.match(/^---\s*\n([\s\S]*?)\n---/);
  if (!match) return null;

  const yaml = match[1];
  const result: Record<string, any> = {};

  for (const line of yaml.split("\n")) {
    const colonIndex = line.indexOf(":");
    if (colonIndex === -1) continue;

    const key = line.slice(0, colonIndex).trim();
    let value: any = line.slice(colonIndex + 1).trim();

    // Simple type coercion
    if (value === "true") value = true;
    else if (value === "false") value = false;
    else if (value === "null" || value === "") value = null;
    else if (/^\d+$/.test(value)) value = parseInt(value, 10);
    else if (/^\d+\.\d+$/.test(value)) value = parseFloat(value);
    // Strip quotes
    else if (/^["'].*["']$/.test(value)) value = value.slice(1, -1);

    if (key) result[key] = value;
  }

  return Object.keys(result).length > 0 ? result : null;
}
