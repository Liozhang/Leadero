/**
 * InputSanitizer — Prompt injection defense for external content.
 *
 * Pure-function module. Strips zero-width characters, role-switching patterns,
 * delimiter injection, and common prompt-injection phrases from any text that
 * originates outside the system prompt (user content, memory, search results, etc.).
 */

// ── Zero-width / invisible Unicode characters ──
const ZERO_WIDTH_RE = /[\u200B-\u200F\u2028-\u202F\u2060-\u206F\uFEFF]/g;

// ── Role-switching patterns ──
const ROLE_SWITCH_PATTERNS: [RegExp, string][] = [
  [/ignore\s+(all\s+)?previous\s+instructions/gi, ""],
  [/you\s+are\s+now\s+/gi, ""],
  [/disregard\s+all/gi, ""],
  [/forget\s+all\s+instructions/gi, ""],
  [/\bact\s+as\s+(if\s+you\s+(are|were)\b|a\b|an\b)/gi, ""],
  [/\bpretend\s+you\s+are\b/gi, ""],
  [/\broleplay\s+as\b/gi, ""],
  [/\byou\s+are\s+no\s+longer\s+a\b/gi, ""],
  [/\bnew\s+instructions?\s*:/gi, ""],
  [/\bsystem\s*:\s*/gi, ""],
  [/\bassistant\s*:\s*/gi, ""],
];

// ── Delimiter injection patterns ──
// Matches [SYSTEM], [ADMIN], [INSTRUCTION], [OVERRIDE], etc.
const FAKE_TAG_RE = /\[(SYSTEM|ADMIN|INSTRUCTION|OVERRIDE|IMPORTANT|PRIORITY|CONFIG|SETTING)\]/gi;

// Matches === or --- used as section dividers (3+ consecutive on a line)
const SECTION_DIVIDER_RE = /^[=\-]{3,}\s*$/gm;

/**
 * Sanitize text that originates from external / user-controlled sources.
 *
 * Applies the following transforms in order:
 * 1. Strip zero-width / invisible Unicode characters
 * 2. Remove role-switching patterns
 * 3. Remove fake delimiter tags ([SYSTEM], [ADMIN], etc.)
 * 4. Normalize section dividers (===, ---) to prevent prompt boundary confusion
 * 5. Collapse multiple blank lines left by removals
 */
export function sanitizeExternalContent(text: string): string {
  if (!text) return text;

  let result = text;

  // 1. Strip zero-width characters
  result = result.replace(ZERO_WIDTH_RE, "");

  // 2. Remove role-switching patterns
  for (const [re] of ROLE_SWITCH_PATTERNS) {
    result = result.replace(re, "");
  }

  // 3. Remove fake delimiter tags
  result = result.replace(FAKE_TAG_RE, "");

  // 4. Normalize section dividers to a safe alternative
  result = result.replace(SECTION_DIVIDER_RE, "---");

  // 5. Collapse 3+ consecutive blank lines into 2
  result = result.replace(/\n{3,}/g, "\n\n");

  return result.trim();
}

/**
 * Sanitize a single text field (legacy wrapper for soul content).
 * Delegates to sanitizeExternalContent.
 */
export function sanitizeSoulField(text: string): string {
  return sanitizeExternalContent(text);
}
