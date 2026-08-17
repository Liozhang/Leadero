/**
 * User model gatekeeper — pure code that owns what enters the user model.
 *
 * Design contract (user directive): the user model is built from quantifiable
 * data; the agent may propose extractions, but code validates and normalizes
 * every value before it is persisted. All functions here are synchronous and
 * Zotero-free so they are unit-testable in isolation.
 */

import {
  PROFILE_DIMENSIONS,
  USER_MODEL_SCHEMA_VERSION,
} from "../../../types/memory";
import type {
  DimensionData,
  UserModelResult,
  UserModelSource,
} from "../../../types/memory";

const MAX_OBSERVATION_CHARS = 300;
export const MAX_OBSERVATIONS = 5;
const MAX_FACTS = 20;

/** Collapse whitespace, trim, truncate; null when nothing usable remains. */
export function sanitizeObservation(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const s = raw.replace(/\s+/g, " ").trim();
  if (!s) return null;
  return s.length > MAX_OBSERVATION_CHARS ? s.slice(0, MAX_OBSERVATION_CHARS) : s;
}

function clampScore(raw: unknown): number {
  const n = typeof raw === "number" && Number.isFinite(raw) ? Math.round(raw) : 3;
  return Math.min(5, Math.max(1, n));
}

/**
 * Total function: any parsed JSON (v1 legacy, v2, or malformed) becomes a
 * fully-shaped v2 UserModelResult. Never drops data — legacy dimensions and
 * facts pass through with sanitization only.
 */
export function normalizeUserModel(raw: unknown): UserModelResult {
  const obj = (raw && typeof raw === "object" ? raw : {}) as Partial<UserModelResult>;

  const dimensions: Record<string, DimensionData> = {};
  const rawDims = (obj.dimensions && typeof obj.dimensions === "object") ? obj.dimensions : {};
  for (const d of PROFILE_DIMENSIONS) {
    const dim = rawDims[d];
    if (!dim || typeof dim !== "object") {
      dimensions[d] = { score: 3, summary: "", observations: [] };
      continue;
    }
    dimensions[d] = {
      score: clampScore(dim.score),
      summary: sanitizeObservation(dim.summary) ?? "",
      observations: sanitizeObservationList(dim.observations, MAX_OBSERVATIONS),
    };
  }

  const facts: Array<{ key: string; value: string }> = [];
  if (Array.isArray(obj.facts)) {
    for (const f of obj.facts) {
      if (!f || typeof f !== "object") continue;
      const key = sanitizeObservation(f.key);
      const value = sanitizeObservation(f.value);
      if (!key || !value) continue;
      if (facts.some(existing => existing.key === key)) continue;
      facts.push({ key, value });
    }
  }

  const features = (obj.features && typeof obj.features === "object") ? obj.features : undefined;
  const source: UserModelSource =
    obj.source === "code" || obj.source === "agent" || obj.source === "hybrid"
      ? obj.source
      : "agent"; // v1 models were produced by the LLM pipeline

  return {
    dimensions,
    features,
    facts,
    overall_summary: sanitizeObservation(obj.overall_summary) ?? "",
    extractedAt: typeof obj.extractedAt === "number" ? obj.extractedAt : 0,
    sessionCount: typeof obj.sessionCount === "number" ? obj.sessionCount : 0,
    chunkCount: typeof obj.chunkCount === "number" ? obj.chunkCount : 0,
    schemaVersion: USER_MODEL_SCHEMA_VERSION,
    source,
  };
}

/** Sanitize, dedupe (post-normalization), and cap an observation list. */
function sanitizeObservationList(list: unknown, cap: number): string[] {
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of list) {
    const s = sanitizeObservation(item);
    if (!s || seen.has(s)) continue;
    seen.add(s);
    out.push(s);
    if (out.length >= cap) break;
  }
  return out;
}

/**
 * Code gate for agent-extracted models (LLM pipeline output). Clamps scores,
 * strips invalid dimensions, dedupes and caps observations/facts. The caller
 * keeps responsibility for merging `features` and stamping `source`.
 */
export function gateAgentModel(result: UserModelResult): UserModelResult {
  const gated = normalizeUserModel(result);
  gated.facts = gated.facts.slice(0, MAX_FACTS);
  return gated;
}

/** True when any dimension carries agent-produced content. */
export function hasAgentContent(dimensions: Record<string, DimensionData>): boolean {
  return PROFILE_DIMENSIONS.some(d => {
    const dim = dimensions[d];
    return !!dim && (dim.summary.length > 0 || dim.observations.length > 0);
  });
}
