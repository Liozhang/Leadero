/**
 * Parse Toulmin arguments from LLM markdown output.
 *
 * LLM is instructed (via prompt additions) to append a toulmin-args block
 * at the END of its analysis, as a sibling to claim-evidence-links:
 *
 *   <!-- toulmin-args -->
 *   ```json
 *   { "arguments": [ { "claim": "...", "datum": "...", "warrant": "...",
 *       "backing": "...", "qualifier": "...", "rebuttal": "...",
 *       "argumentType": "inductive", "modality": "probable",
 *       "confidence": 0.8, "section": "results" } ] }
 *   ```
 *   <!-- /toulmin-args -->
 *
 * The "claim" field MUST match a claim from claim-evidence-links so that
 * hashClaim(claim) produces the same claimId (cross-layer join key).
 *
 * Parser is robust: returns [] on any failure. Never throws.
 * Pattern follows ClaimEvidenceLinkParser.ts.
 */

import type { ExtractedArgument, ArgumentType, Modality } from "../../types/paperAnatomy";
import { MODALITY_ORDER } from "../../types/paperAnatomy";
import { toErrorMessage } from "../../utils/error";

const START_MARKER = "<!-- toulmin-args -->";
const END_MARKER = "<!-- /toulmin-args -->";

const VALID_ARGUMENT_TYPES = new Set<ArgumentType>([
  "deductive",
  "inductive",
  "abductive",
  "analogical",
]);

const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);

const MAX_CLAIM_LENGTH = 300;

/**
 * Extract Toulmin arguments from LLM markdown.
 * Returns [] on any failure. Never throws.
 */
export function parseToulminArgs(markdown: string): ExtractedArgument[] {
  if (!markdown || typeof markdown !== "string") return [];

  const block = extractFirstBlock(markdown);
  if (!block) return [];

  const jsonString = extractJsonFromBlock(block);
  if (!jsonString) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (e) {
    Zotero.debug(
      `[Leadero] ToulminArgParser: malformed JSON in toulmin-args block: ${toErrorMessage(e)}`,
    );
    return [];
  }

  return normalizeArguments(parsed);
}

/**
 * Extract content between the first START_MARKER ... END_MARKER pair.
 */
function extractFirstBlock(markdown: string): string | null {
  const startIdx = markdown.indexOf(START_MARKER);
  if (startIdx < 0) return null;
  const afterStart = startIdx + START_MARKER.length;
  const endIdx = markdown.indexOf(END_MARKER, afterStart);
  if (endIdx < 0) return null;
  return markdown.slice(afterStart, endIdx);
}

/**
 * Extract the first ```json ... ``` fenced block content.
 * Falls back to unfenced {...} object extraction.
 */
function extractJsonFromBlock(block: string): string | null {
  const fenceMatch = block.match(/```json\s*([\s\S]*?)\s*```/);
  if (fenceMatch) {
    const inner = fenceMatch[1].trim();
    if (inner) return inner;
  }
  const objMatch = block.match(/\{[\s\S]*\}/);
  return objMatch ? objMatch[0] : null;
}

/**
 * Normalize parsed JSON into validated ExtractedArgument[].
 * Deduplicates by normalized claim text.
 */
function normalizeArguments(parsed: unknown): ExtractedArgument[] {
  if (!parsed || typeof parsed !== "object") return [];
  const argsRaw = (parsed as { arguments?: unknown }).arguments;
  if (!Array.isArray(argsRaw)) return [];

  const seen = new Set<string>();
  const result: ExtractedArgument[] = [];

  for (const item of argsRaw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    // claimText: non-empty string, truncated
    const rawClaim = obj.claim || obj.claimText;
    if (typeof rawClaim !== "string" || rawClaim.trim().length === 0) continue;
    const claimText = rawClaim.trim().slice(0, MAX_CLAIM_LENGTH);

    // dedup by normalized claim
    const claimKey = claimText.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(claimKey)) continue;
    seen.add(claimKey);

    // modality: validate, default 'probable'
    const rawModality = obj.modality;
    const modality: Modality =
      typeof rawModality === "string" && VALID_MODALITIES.has(rawModality as Modality)
        ? (rawModality as Modality)
        : "probable";

    // argumentType: validate, optional
    const rawType = obj.argumentType;
    const argumentType: ArgumentType | undefined =
      typeof rawType === "string" && VALID_ARGUMENT_TYPES.has(rawType as ArgumentType)
        ? (rawType as ArgumentType)
        : undefined;

    // confidence: 0-1, default 0.5
    const confidence = Math.min(1, Math.max(0, Number(obj.confidence) || 0.5));

    result.push({
      claimText,
      datum: typeof obj.datum === "string" ? obj.datum.slice(0, 1000) : undefined,
      warrant: typeof obj.warrant === "string" ? obj.warrant.slice(0, 1000) : undefined,
      backing: typeof obj.backing === "string" ? obj.backing.slice(0, 1000) : undefined,
      qualifier: typeof obj.qualifier === "string" ? obj.qualifier.slice(0, 200) : undefined,
      rebuttal: typeof obj.rebuttal === "string" ? obj.rebuttal.slice(0, 1000) : undefined,
      argumentType,
      modality,
      confidence,
      section: typeof obj.section === "string" ? obj.section.slice(0, 100) : undefined,
    });
  }

  return result;
}
