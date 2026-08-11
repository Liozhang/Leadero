/**
 * Parse uncertainty signals from LLM markdown output.
 *
 * LLM is instructed to append a sibling block after toulmin-args:
 *
 *   <!-- uncertainty-signals -->
 *   ```json
 *   { "signals": [ { "claim": "...", "modality": "possible",
 *       "signalType": "hedging", "hedgingWords": ["may"],
 *       "confidence": 0.7, "reason": "..." } ] }
 *   ```
 *   <!-- /uncertainty-signals -->
 *
 * Each signal's "claim" MUST match a claim from claim-evidence-links so
 * hashClaim produces the same claimId for cross-layer aggregation.
 *
 * Parser is robust: returns [] on any failure. Never throws.
 * Pattern follows ClaimEvidenceLinkParser.ts.
 */

import type { UncertaintySignal, UncertaintySignalType, Modality } from "../../types/paperAnatomy";
import { MODALITY_ORDER } from "../../types/paperAnatomy";
import { hashClaim } from "./claimIdHash";
import { toErrorMessage } from "../../utils/error";

const START_MARKER = "<!-- uncertainty-signals -->";
const END_MARKER = "<!-- /uncertainty-signals -->";

const VALID_SIGNAL_TYPES = new Set<UncertaintySignalType>([
  "hedging",
  "sample_size",
  "conflict",
  "bias",
  "limitation",
  "reproducibility",
]);

const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);

export interface ParsedUncertaintySignal {
  claimText: string;
  claimId: string;
  signalType: UncertaintySignalType;
  modality?: Modality;
  hedgingWords?: string[];
  confidence?: number;
  reason: string;
}

/**
 * Extract uncertainty signals from LLM markdown.
 * Returns [] on any failure. Never throws.
 */
export function parseUncertaintySignals(markdown: string): ParsedUncertaintySignal[] {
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
      `[Leadero] UncertaintyParser: malformed JSON: ${toErrorMessage(e)}`,
    );
    return [];
  }

  return normalizeSignals(parsed);
}

function extractFirstBlock(markdown: string): string | null {
  const startIdx = markdown.indexOf(START_MARKER);
  if (startIdx < 0) return null;
  const afterStart = startIdx + START_MARKER.length;
  const endIdx = markdown.indexOf(END_MARKER, afterStart);
  if (endIdx < 0) return null;
  return markdown.slice(afterStart, endIdx);
}

function extractJsonFromBlock(block: string): string | null {
  const fenceMatch = block.match(/```json\s*([\s\S]*?)\s*```/);
  if (fenceMatch) {
    const inner = fenceMatch[1].trim();
    if (inner) return inner;
  }
  const objMatch = block.match(/\{[\s\S]*\}/);
  return objMatch ? objMatch[0] : null;
}

function normalizeSignals(parsed: unknown): ParsedUncertaintySignal[] {
  if (!parsed || typeof parsed !== "object") return [];
  const signalsRaw = (parsed as { signals?: unknown }).signals;
  if (!Array.isArray(signalsRaw)) return [];

  const seen = new Set<string>();
  const result: ParsedUncertaintySignal[] = [];

  for (const item of signalsRaw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;

    // claim text: required
    const rawClaim = obj.claim || obj.claimText;
    if (typeof rawClaim !== "string" || rawClaim.trim().length === 0) continue;
    const claimText = rawClaim.trim().slice(0, 300);
    const claimId = hashClaim(claimText);

    // signalType: required, validate
    const rawType = obj.signalType;
    if (typeof rawType !== "string") continue;
    const signalType = rawType.toLowerCase().trim() as UncertaintySignalType;
    if (!VALID_SIGNAL_TYPES.has(signalType)) continue;

    // dedup by (claimId, signalType)
    const dedupKey = `${claimId}|${signalType}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);

    // modality: optional, validate
    const rawModality = obj.modality;
    const modality: Modality | undefined =
      typeof rawModality === "string" && VALID_MODALITIES.has(rawModality as Modality)
        ? (rawModality as Modality)
        : undefined;

    // hedgingWords: optional string array
    const hedgingWords = Array.isArray(obj.hedgingWords)
      ? obj.hedgingWords.filter((w) => typeof w === "string").slice(0, 20).map(String)
      : undefined;

    // confidence: optional 0-1
    const confidence =
      obj.confidence !== undefined
        ? Math.min(1, Math.max(0, Number(obj.confidence) || 0.5))
        : undefined;

    // reason: required
    const reason = typeof obj.reason === "string" ? obj.reason.slice(0, 500) : "";

    result.push({
      claimText,
      claimId,
      signalType,
      modality,
      hedgingWords,
      confidence,
      reason,
    });
  }

  return result;
}
