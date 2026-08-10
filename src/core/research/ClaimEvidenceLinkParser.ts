/**
 * Parse claim-evidence links from LLM markdown output.
 *
 * LLM is instructed (via FALLBACK_*_PROMPT additions) to append a
 * claim-evidence block at the END of its analysis:
 *
 *   <!-- claim-evidence-links -->
 *   ```json
 *   { "links": [ { "claim": "...", "evidenceItemId": 123, "relation": "supports" } ] }
 *   ```
 *   <!-- /claim-evidence-links -->
 *
 * Parser is robust: returns [] on any parse failure. Never throws.
 * Logs malformed samples via Zotero.debug for prompt iteration.
 *
 * Pattern follows parseReview.ts (3-layer fallback) but specialized
 * for the marker-delimited JSON block format.
 */

import { toErrorMessage } from '../../utils/error';

const START_MARKER = '<!-- claim-evidence-links -->';
const END_MARKER = '<!-- /claim-evidence-links -->';
const VALID_RELATIONS = new Set(['supports', 'contradicts', 'qualifies']);
const MAX_CLAIM_LENGTH = 200;

export interface ParsedLink {
  claim: string;
  evidenceItemId: number;
  relation: 'supports' | 'contradicts' | 'qualifies';
}

/**
 * Extract claim-evidence links from LLM markdown.
 * Returns [] on any failure. Never throws.
 */
export function parseClaimEvidenceLinks(markdown: string): ParsedLink[] {
  if (!markdown || typeof markdown !== 'string') return [];

  const block = extractFirstBlock(markdown);
  if (!block) return [];

  const jsonString = extractJsonFromBlock(block);
  if (!jsonString) return [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(jsonString);
  } catch (e) {
    Zotero.debug(
      `[Leadero] ClaimEvidenceLinkParser: malformed JSON in claim-evidence block: ${toErrorMessage(e)}`,
    );
    return [];
  }

  return normalizeLinks(parsed);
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
  // M-D: tolerate single-line ```json{...}``` (some LLMs collapse whitespace).
  // \s* (not \n) allows optional whitespace including newline OR nothing.
  const fenceMatch = block.match(/```json\s*([\s\S]*?)\s*```/);
  if (fenceMatch) {
    const inner = fenceMatch[1].trim();
    if (inner) return inner;
  }
  // Fallback: try unfenced JSON object
  const objMatch = block.match(/\{[\s\S]*\}/);
  return objMatch ? objMatch[0] : null;
}

/**
 * Normalize parsed JSON into validated ParsedLink[].
 * Filters invalid items, normalizes relation case, truncates claims,
 * deduplicates by (claim+evidenceItemId+relation).
 */
function normalizeLinks(parsed: unknown): ParsedLink[] {
  if (!parsed || typeof parsed !== 'object') return [];
  const linksRaw = (parsed as { links?: unknown }).links;
  if (!Array.isArray(linksRaw)) return [];

  const seen = new Set<string>();
  const result: ParsedLink[] = [];

  for (const item of linksRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;

    // claim: non-empty string, truncated to MAX_CLAIM_LENGTH
    const rawClaim = obj.claim;
    if (typeof rawClaim !== 'string' || rawClaim.trim().length === 0) continue;
    const claim = rawClaim.trim().slice(0, MAX_CLAIM_LENGTH);

    // evidenceItemId: integer (allow numeric string)
    const rawId = obj.evidenceItemId;
    const itemId =
      typeof rawId === 'number'
        ? rawId
        : typeof rawId === 'string'
          ? Number(rawId)
          : NaN;
    if (!Number.isFinite(itemId) || itemId <= 0) continue;

    // relation: lowercase + validate against enum
    const rawRelation = obj.relation;
    if (typeof rawRelation !== 'string') continue;
    const relation = rawRelation.toLowerCase().trim();
    if (!VALID_RELATIONS.has(relation)) continue;

    // dedup
    const dedupKey = `${claim}|${itemId}|${relation}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    result.push({
      claim,
      evidenceItemId: Math.floor(itemId),
      relation: relation as ParsedLink['relation'],
    });
  }

  return result;
}
