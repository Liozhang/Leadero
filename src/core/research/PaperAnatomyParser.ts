/**
 * PaperAnatomyParser — parse the combined `<!-- paper-anatomy -->` block.
 *
 * Replaces three separate marker blocks + three separate parsers with
 * one parse pass over one combined JSON block.
 *
 * The block contains three arrays: `links`, `arguments`, `signals`.
 * Each uses the SAME claim text as the cross-layer join key.
 *
 * @module core/research/PaperAnatomyParser
 */

import type { ExtractedArgument, ArgumentType, Modality, UncertaintySignalType } from "../../types/paperAnatomy";
import { MODALITY_ORDER } from "../../types/paperAnatomy";
import { hashClaim } from "./claimIdHash";
import { toErrorMessage } from "../../utils/error";
import { safeDebug } from "../../utils/logger";

// ── Validators ──

const VALID_RELATIONS = new Set(["supports", "contradicts", "qualifies"]);
const VALID_ARGUMENT_TYPES = new Set<ArgumentType>(["deductive", "inductive", "abductive", "analogical"]);
const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);
const VALID_SIGNAL_TYPES = new Set<UncertaintySignalType>([
  "hedging", "sample_size", "conflict", "bias", "limitation", "reproducibility",
]);

// ── Result types (re-exported for consumers) ──

export interface ParsedLink {
  claim: string;
  evidenceItemId: number;
  relation: "supports" | "contradicts" | "qualifies";
}

export interface ParsedUncertaintySignal {
  claimText: string;
  claimId: string;
  signalType: UncertaintySignalType;
  modality?: Modality;
  hedgingWords?: string[];
  confidence?: number;
  reason: string;
}

export interface ParsedAnatomy {
  links: ParsedLink[];
  arguments: ExtractedArgument[];
  signals: ParsedUncertaintySignal[];
}

// ── Normalizers (pure functions, no I/O) ──

function normalizeLinks(raw: unknown): ParsedLink[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: ParsedLink[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawClaim = obj.claim;
    if (typeof rawClaim !== "string" || rawClaim.trim().length === 0) continue;
    const claim = rawClaim.trim().slice(0, 200);
    const rawId = obj.evidenceItemId;
    const itemId = typeof rawId === "number" ? rawId : typeof rawId === "string" ? Number(rawId) : NaN;
    if (!Number.isFinite(itemId) || itemId <= 0) continue;
    const rawRelation = obj.relation;
    if (typeof rawRelation !== "string") continue;
    const relation = rawRelation.toLowerCase().trim();
    if (!VALID_RELATIONS.has(relation)) continue;
    const dedupKey = `${claim}|${itemId}|${relation}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    result.push({ claim, evidenceItemId: Math.floor(itemId), relation: relation as ParsedLink["relation"] });
  }
  return result;
}

function normalizeArguments(raw: unknown): ExtractedArgument[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: ExtractedArgument[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawClaim = obj.claim || obj.claimText;
    if (typeof rawClaim !== "string" || rawClaim.trim().length === 0) continue;
    const claimText = rawClaim.trim().slice(0, 300);
    const claimKey = claimText.toLowerCase().replace(/\s+/g, " ");
    if (seen.has(claimKey)) continue;
    seen.add(claimKey);
    const modality: Modality =
      typeof obj.modality === "string" && VALID_MODALITIES.has(obj.modality as Modality)
        ? (obj.modality as Modality) : "probable";
    const argumentType: ArgumentType | undefined =
      typeof obj.argumentType === "string" && VALID_ARGUMENT_TYPES.has(obj.argumentType as ArgumentType)
        ? (obj.argumentType as ArgumentType) : undefined;
    result.push({
      claimText,
      datum: typeof obj.datum === "string" ? obj.datum.slice(0, 1000) : undefined,
      warrant: typeof obj.warrant === "string" ? obj.warrant.slice(0, 1000) : undefined,
      backing: typeof obj.backing === "string" ? obj.backing.slice(0, 1000) : undefined,
      qualifier: typeof obj.qualifier === "string" ? obj.qualifier.slice(0, 200) : undefined,
      rebuttal: typeof obj.rebuttal === "string" ? obj.rebuttal.slice(0, 1000) : undefined,
      argumentType, modality,
      confidence: Math.min(1, Math.max(0, Number(obj.confidence) || 0.5)),
      section: typeof obj.section === "string" ? obj.section.slice(0, 100) : undefined,
    });
  }
  return result;
}

function normalizeSignals(raw: unknown): ParsedUncertaintySignal[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const result: ParsedUncertaintySignal[] = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const obj = item as Record<string, unknown>;
    const rawClaim = obj.claim || obj.claimText;
    if (typeof rawClaim !== "string" || rawClaim.trim().length === 0) continue;
    const claimText = rawClaim.trim().slice(0, 300);
    const claimId = hashClaim(claimText);
    const rawType = obj.signalType;
    if (typeof rawType !== "string") continue;
    const signalType = rawType.toLowerCase().trim() as UncertaintySignalType;
    if (!VALID_SIGNAL_TYPES.has(signalType)) continue;
    const dedupKey = `${claimId}|${signalType}`;
    if (seen.has(dedupKey)) continue;
    seen.add(dedupKey);
    const modality: Modality | undefined =
      typeof obj.modality === "string" && VALID_MODALITIES.has(obj.modality as Modality)
        ? (obj.modality as Modality) : undefined;
    result.push({
      claimText, claimId, signalType, modality,
      hedgingWords: Array.isArray(obj.hedgingWords)
        ? obj.hedgingWords.filter((w) => typeof w === "string").slice(0, 20).map(String) : undefined,
      confidence: obj.confidence !== undefined ? Math.min(1, Math.max(0, Number(obj.confidence) || 0.5)) : undefined,
      reason: typeof obj.reason === "string" ? obj.reason.slice(0, 500) : "",
    });
  }
  return result;
}

// ── Main parse function ──

const START_MARKER = "<!-- paper-anatomy -->";
const END_MARKER = "<!-- /paper-anatomy -->";

/**
 * Parse the combined paper-anatomy block from LLM output.
 * Returns { links: [], arguments: [], signals: [] } on any failure.
 * Never throws.
 */
export function parsePaperAnatomy(markdown: string): ParsedAnatomy {
  const empty: ParsedAnatomy = { links: [], arguments: [], signals: [] };
  if (!markdown || typeof markdown !== "string") return empty;

  // Extract block between markers
  const startIdx = markdown.indexOf(START_MARKER);
  if (startIdx < 0) return empty;
  const afterStart = startIdx + START_MARKER.length;
  const endIdx = markdown.indexOf(END_MARKER, afterStart);
  if (endIdx < 0) return empty;
  const block = markdown.slice(afterStart, endIdx);

  // Extract JSON
  const fenceMatch = block.match(/```json\s*([\s\S]*?)\s*```/);
  let jsonString = fenceMatch ? fenceMatch[1].trim() : null;
  if (!jsonString) {
    const objMatch = block.match(/\{[\s\S]*\}/);
    jsonString = objMatch ? objMatch[0] : null;
  }
  if (!jsonString) return empty;

  // Parse JSON (shrink-to-valid)
  let parsed: any = null;
  try {
    parsed = JSON.parse(jsonString);
  } catch (e) {
    safeDebug("[Leadero] PaperAnatomyParser: " + e);
    for (let end = jsonString.length; end > 0; end--) {
      if (jsonString[end - 1] !== "}") continue;
      try { parsed = JSON.parse(jsonString.slice(0, end)); break; } catch (e) {         safeDebug("[Leadero] PaperAnatomyParser: " + e);  /* shrink */ }
    }
    if (!parsed) {
      safeDebug(`[Leadero] PaperAnatomyParser: malformed JSON: ${toErrorMessage(new Error("parse failed"))}`);
      return empty;
    }
  }

  // Normalize each array — ONE parse, THREE normalizers
  return {
    links: normalizeLinks(parsed.links),
    arguments: normalizeArguments(parsed.arguments),
    signals: normalizeSignals(parsed.signals),
  };
}
