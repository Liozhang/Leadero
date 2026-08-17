/**
 * User model gatekeeper — unit tests.
 *
 * Source is pure synchronous code with no Zotero/LLM dependencies, mirroring
 * the parseReview test style. The gatekeeper owns what may enter the user
 * model: agent-proposed values must survive sanitization, clamping, dedup,
 * and shape normalization before persistence.
 */
import { describe, it, expect } from "vitest";
import {
  sanitizeObservation,
  normalizeUserModel,
  gateAgentModel,
  hasAgentContent,
} from "../../../src/core/memory/profile/gatekeeper";
import {
  PROFILE_DIMENSIONS,
  USER_MODEL_SCHEMA_VERSION,
} from "../../../src/types/memory";
import type { UserModelResult } from "../../../src/types/memory";

/** A valid v1 legacy model as persisted by the old LLM pipeline. */
function legacyModel(): Record<string, unknown> {
  return {
    dimensions: {
      research_domain: { score: 4, summary: "Works on NLP", observations: ["Asked about transformers"] },
      reading_style: { score: 9, summary: "  Skims   abstracts  ", observations: ["A B", "A  B", ""] },
      bogus_dimension: { score: 5, summary: "should be dropped", observations: [] },
    },
    facts: [
      { key: "institution", value: "MIT" },
      { key: "institution", value: "Duplicate key" },
      { key: "", value: "empty key dropped" },
    ],
    overall_summary: "A researcher",
    extractedAt: 1720000000000,
    sessionCount: 12,
    chunkCount: 2,
  };
}

describe("sanitizeObservation", () => {
  it("collapses whitespace and trims", () => {
    expect(sanitizeObservation("  A   B\n\tC  ")).toBe("A B C");
  });
  it("returns null for empty/whitespace/non-string", () => {
    expect(sanitizeObservation("")).toBeNull();
    expect(sanitizeObservation("   ")).toBeNull();
    expect(sanitizeObservation(undefined)).toBeNull();
    expect(sanitizeObservation(42)).toBeNull();
  });
  it("truncates to 300 chars", () => {
    expect(sanitizeObservation("x".repeat(400))!.length).toBe(300);
  });
});

describe("normalizeUserModel", () => {
  it("returns a fully-shaped empty v2 model for null input", () => {
    const m = normalizeUserModel(null);
    expect(m.schemaVersion).toBe(USER_MODEL_SCHEMA_VERSION);
    expect(m.source).toBe("agent"); // v1-era default
    expect(Object.keys(m.dimensions).sort()).toEqual([...PROFILE_DIMENSIONS].sort());
    expect(m.facts).toEqual([]);
    expect(m.features).toBeUndefined();
  });

  it("normalizes a legacy v1 model: clamps scores, dedups observations, drops unknown dims", () => {
    const m = normalizeUserModel(legacyModel());
    expect(m.schemaVersion).toBe(USER_MODEL_SCHEMA_VERSION);
    expect(m.dimensions.reading_style.score).toBe(5); // 9 clamped
    expect(m.dimensions.reading_style.summary).toBe("Skims abstracts");
    expect(m.dimensions.reading_style.observations).toEqual(["A B"]); // dedup after normalization
    expect(m.dimensions).not.toHaveProperty("bogus_dimension");
    expect(m.dimensions.research_domain.summary).toBe("Works on NLP");
    expect(m.facts).toEqual([{ key: "institution", value: "MIT" }]);
    expect(m.overall_summary).toBe("A researcher");
    expect(m.extractedAt).toBe(1720000000000);
  });

  it("preserves features and source on v2 input (idempotent)", () => {
    const v2 = normalizeUserModel({
      ...legacyModel(),
      features: { readingBehavior: { sampleSize: 3 } } as any,
      source: "hybrid",
    });
    expect(v2.source).toBe("hybrid");
    expect((v2.features as any).readingBehavior.sampleSize).toBe(3);
    const again = normalizeUserModel(v2);
    expect(again).toEqual(v2);
  });

  it("coerces malformed numeric fields to defaults", () => {
    const m = normalizeUserModel({ dimensions: {}, sessionCount: "x", chunkCount: null });
    expect(m.sessionCount).toBe(0);
    expect(m.chunkCount).toBe(0);
    expect(m.dimensions.research_domain).toEqual({ score: 3, summary: "", observations: [] });
  });
});

describe("gateAgentModel", () => {
  it("gates an agent-proposed model end to end", () => {
    const proposal: UserModelResult = {
      dimensions: {
        research_domain: { score: 99, summary: "ok", observations: Array.from({ length: 8 }, (_, i) => `obs ${i}`) },
      } as any,
      facts: Array.from({ length: 25 }, (_, i) => ({ key: `k${i}`, value: `v${i}` })),
      overall_summary: "",
      extractedAt: Date.now(),
      sessionCount: 1,
      chunkCount: 1,
    };
    const gated = gateAgentModel(proposal);
    expect(gated.dimensions.research_domain.score).toBe(5);
    expect(gated.dimensions.research_domain.observations).toHaveLength(5); // capped
    expect(gated.facts).toHaveLength(20); // capped
    expect(gated.schemaVersion).toBe(USER_MODEL_SCHEMA_VERSION);
  });
});

describe("hasAgentContent", () => {
  it("false for empty dimensions, true once any dim carries content", () => {
    const empty = normalizeUserModel(null);
    expect(hasAgentContent(empty.dimensions)).toBe(false);
    empty.dimensions.language_style.summary = "Prefers Chinese";
    expect(hasAgentContent(empty.dimensions)).toBe(true);
  });
});
