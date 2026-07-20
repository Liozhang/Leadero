/**
 * parseReview — unit tests for `parseReviewResult` (three-layer JSON fallback)
 * and `reviewToWarnings` (findings → warning strings).
 *
 * The source is a pure synchronous string-in/object-out transform with no
 * external dependencies. No Zotero globals, no LLM, no async.
 *
 * Coverage goals:
 *   - Layer 1: valid full JSON → fully-populated ReviewResult
 *   - Layer 2: markdown-wrapped JSON → regex extraction succeeds
 *   - missing optional fields → graceful defaults (severity 'minor', location
 *     'unknown', type 'structural_issue', etc.)
 *   - Layer 3: garbage text → degraded result with one major structural_issue
 *     and overallAssessment 'approve'
 *   - empty / whitespace input → emptyResult (no findings)
 *   - unknown severity value coerced to 'minor'
 *   - claimCritiques capped at 10 entries
 *   - reviewToWarnings: groups by severity, lists critical/major descriptions,
 *     adds reject banner, returns [] for empty findings
 *   - reviewToWarnings with null/undefined input → throws or handled per impl
 */
import { describe, it, expect } from "vitest";
import {
  parseReviewResult,
  reviewToWarnings,
} from "../../../src/core/validation/parseReview";
import type { ReviewResult, ReviewFinding } from "../../../src/core/validation/types";

/** Build a minimal valid finding JSON object. */
function findingJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    type: "evidence_weak",
    severity: "major",
    location: "Section 2",
    description: "claims need more support",
    suggestion: "add citations",
    ...overrides,
  };
}

/** Build a full valid review JSON object (for JSON.stringify input). */
function reviewJson(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    findings: [findingJson()],
    overallAssessment: "revise",
    ...overrides,
  };
}

describe("parseReviewResult — Layer 1 (direct JSON.parse)", () => {
  it("parses a fully-populated valid JSON into a ReviewResult", () => {
    const raw = JSON.stringify({
      findings: [
        {
          type: "logical_gap",
          severity: "critical",
          location: "Section 3",
          description: "non sequitur between claims",
          suggestion: "add intermediate step",
        },
      ],
      overallAssessment: "reject",
      claimCritiques: [
        { claimText: "X causes Y", assessment: "unsupported", comment: "no data" },
      ],
    });
    const result = parseReviewResult(raw, "reviewer-1");
    expect(result.soulId).toBe("reviewer-1");
    expect(result.overallAssessment).toBe("reject");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0]).toEqual({
      type: "logical_gap",
      severity: "critical",
      location: "Section 3",
      description: "non sequitur between claims",
      suggestion: "add intermediate step",
    });
    expect(result.claimCritiques).toEqual([
      { claimText: "X causes Y", assessment: "unsupported", comment: "no data" },
    ]);
  });

  it("defaults soulId to 'peer-reviewer' when not provided", () => {
    const result = parseReviewResult(JSON.stringify(reviewJson()));
    expect(result.soulId).toBe("peer-reviewer");
  });

  it("accepts all three overallAssessment values", () => {
    for (const assessment of ["approve", "revise", "reject"] as const) {
      const result = parseReviewResult(
        JSON.stringify(reviewJson({ overallAssessment: assessment })),
      );
      expect(result.overallAssessment).toBe(assessment);
    }
  });

  it("accepts an empty findings array", () => {
    const result = parseReviewResult(
      JSON.stringify({ findings: [], overallAssessment: "approve" }),
    );
    expect(result.findings).toEqual([]);
    expect(result.overallAssessment).toBe("approve");
    expect(result.claimCritiques).toBeUndefined();
  });
});

describe("parseReviewResult — graceful defaults for missing optional fields", () => {
  it("defaults missing type to 'structural_issue'", () => {
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: "x" }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings[0].type).toBe("structural_issue");
  });

  it("defaults missing location to 'unknown'", () => {
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: "x" }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings[0].location).toBe("unknown");
  });

  it("defaults missing suggestion to empty string", () => {
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: "x" }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings[0].suggestion).toBe("");
  });

  it("coerces an unknown severity value to 'minor'", () => {
    const raw = JSON.stringify({
      findings: [{ severity: "BLOCKER", description: "x" }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings[0].severity).toBe("minor");
  });

  it("coerces a missing severity to 'minor'", () => {
    const raw = JSON.stringify({
      findings: [{ description: "x" }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings[0].severity).toBe("minor");
  });

  it("filters out findings that lack a string description", () => {
    const raw = JSON.stringify({
      findings: [
        { severity: "major", description: "keep me" },
        { severity: "major" }, // no description → dropped
        { severity: "major", description: 42 }, // non-string → dropped
        null, // null → dropped
      ],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].description).toBe("keep me");
  });

  it("truncates long description (>500) and suggestion (>300)", () => {
    const longDesc = "d".repeat(800);
    const longSugg = "s".repeat(500);
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: longDesc, suggestion: longSugg }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.findings[0].description).toHaveLength(500);
    expect(result.findings[0].suggestion).toHaveLength(300);
  });

  it("leaves claimCritiques undefined when absent", () => {
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: "x" }],
      overallAssessment: "revise",
    });
    const result = parseReviewResult(raw);
    expect(result.claimCritiques).toBeUndefined();
  });

  it("caps claimCritiques to the first 10 entries", () => {
    const critiques = Array.from({ length: 15 }, (_, i) => ({
      claimText: `claim ${i}`,
      assessment: "well_supported",
      comment: "ok",
    }));
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: "x" }],
      overallAssessment: "revise",
      claimCritiques: critiques,
    });
    const result = parseReviewResult(raw);
    expect(result.claimCritiques).toHaveLength(10);
    expect(result.claimCritiques![0].claimText).toBe("claim 0");
    expect(result.claimCritiques![9].claimText).toBe("claim 9");
  });

  it("ignores non-array claimCritiques", () => {
    const raw = JSON.stringify({
      findings: [{ severity: "major", description: "x" }],
      overallAssessment: "revise",
      claimCritiques: "not an array",
    });
    const result = parseReviewResult(raw);
    expect(result.claimCritiques).toBeUndefined();
  });
});

describe("parseReviewResult — Layer 2 (regex extraction)", () => {
  it("extracts JSON from markdown-wrapped ```json fences", () => {
    const raw = [
      "Here is my review:",
      "```json",
      JSON.stringify({
        findings: [{ severity: "major", description: "issue in wrapped block" }],
        overallAssessment: "revise",
      }),
      "```",
      "Let me know if you need more detail.",
    ].join("\n");
    const result = parseReviewResult(raw);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].description).toBe("issue in wrapped block");
    expect(result.overallAssessment).toBe("revise");
  });

  it("extracts JSON embedded in prose without code fences", () => {
    const raw =
      'prelude text\n{"findings":[{"severity":"minor","description":"x"}],"overallAssessment":"approve"}\ntrailer text';
    const result = parseReviewResult(raw);
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].severity).toBe("minor");
    expect(result.overallAssessment).toBe("approve");
  });

  it("falls through to Layer 3 when regex matches but content is not valid JSON", () => {
    // The regex /\{[\s\S]*\}/ matches, but the body is not parseable JSON.
    const raw = "Here { is not valid json } at all";
    const result = parseReviewResult(raw);
    expect(result.overallAssessment).toBe("approve");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].severity).toBe("major");
  });
});

describe("parseReviewResult — Layer 3 (raw text fallback)", () => {
  it("returns a degraded approve result with one major structural_issue for garbage text", () => {
    const raw = "this is not JSON at all, just reviewer rambling";
    const result = parseReviewResult(raw, "reviewer-2");
    expect(result.soulId).toBe("reviewer-2");
    // Fallback is deliberately 'approve' so CorrectionLoop does not act on
    // an unstructured blob.
    expect(result.overallAssessment).toBe("approve");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].type).toBe("structural_issue");
    expect(result.findings[0].severity).toBe("major");
    expect(result.findings[0].location).toBe("full report");
    expect(result.findings[0].description).toBe(raw);
    expect(result.findings[0].suggestion).toContain("manually");
  });

  it("includes the raw text (up to 500 chars) as the finding description", () => {
    const raw = "abcdef".repeat(150); // 900 chars
    const result = parseReviewResult(raw);
    expect(result.findings[0].description).toHaveLength(500);
    expect(result.findings[0].description).toBe(raw.slice(0, 500));
  });

  it("falls back when JSON.parse-able input fails validation (missing findings)", () => {
    // Valid JSON, but missing the required `findings` array → not a valid review.
    const raw = JSON.stringify({ overallAssessment: "revise" });
    const result = parseReviewResult(raw);
    expect(result.overallAssessment).toBe("approve");
    expect(result.findings).toHaveLength(1);
    expect(result.findings[0].severity).toBe("major");
  });

  it("falls back when JSON.parse-able input has invalid overallAssessment", () => {
    const raw = JSON.stringify({ findings: [], overallAssessment: "maybe" });
    const result = parseReviewResult(raw);
    expect(result.overallAssessment).toBe("approve");
    expect(result.findings).toHaveLength(1);
  });
});

describe("parseReviewResult — empty / whitespace input", () => {
  it("returns an empty approve result for empty string", () => {
    const result = parseReviewResult("");
    expect(result.soulId).toBe("peer-reviewer");
    expect(result.findings).toEqual([]);
    expect(result.overallAssessment).toBe("approve");
    expect(result.claimCritiques).toBeUndefined();
  });

  it("returns an empty approve result for whitespace-only string", () => {
    const result = parseReviewResult("   \n\t  \n");
    expect(result.findings).toEqual([]);
    expect(result.overallAssessment).toBe("approve");
  });

  it("preserves the provided soulId on the empty result", () => {
    const result = parseReviewResult("  ", "custom-soul");
    expect(result.soulId).toBe("custom-soul");
  });
});

describe("reviewToWarnings — finding → warning string conversion", () => {
  /** Build a ReviewFinding directly (post-parse shape). */
  function f(overrides: Partial<ReviewFinding> = {}): ReviewFinding {
    return {
      type: "structural_issue",
      severity: "major",
      location: "Section 1",
      description: "an issue",
      suggestion: "fix it",
      ...overrides,
    };
  }

  function review(overrides: Partial<ReviewResult> = {}): ReviewResult {
    return {
      soulId: "peer-reviewer",
      findings: [],
      overallAssessment: "revise",
      ...overrides,
    };
  }

  it("returns an empty array when there are no findings", () => {
    expect(reviewToWarnings(review({ findings: [] }))).toEqual([]);
  });

  it("emits one critical/major/minor count line per present severity", () => {
    const r = review({
      findings: [
        f({ severity: "critical" }),
        f({ severity: "major" }),
        f({ severity: "minor" }),
      ],
    });
    const warnings = reviewToWarnings(r);
    expect(warnings).toContain("[CrossSoul:critical] 1 critical issue(s) found");
    expect(warnings).toContain("[CrossSoul:major] 1 major issue(s) found");
    expect(warnings).toContain("[CrossSoul:minor] 1 minor issue(s) found");
  });

  it("aggregates counts when multiple findings share a severity", () => {
    const r = review({
      findings: [
        f({ severity: "major", description: "a" }),
        f({ severity: "major", description: "b" }),
        f({ severity: "major", description: "c" }),
      ],
    });
    const warnings = reviewToWarnings(r);
    expect(warnings).toContain("[CrossSoul:major] 3 major issue(s) found");
  });

  it("omits the count line for severities with zero findings", () => {
    const r = review({ findings: [f({ severity: "minor" })] });
    const warnings = reviewToWarnings(r);
    expect(warnings.some(w => w.includes("critical"))).toBe(false);
    expect(warnings.some(w => w.includes("major"))).toBe(false);
    expect(warnings).toContain("[CrossSoul:minor] 1 minor issue(s) found");
  });

  it("lists description lines for critical and major findings (not minor)", () => {
    const r = review({
      findings: [
        f({ severity: "critical", type: "logical_gap", location: "L1", description: "critical desc" }),
        f({ severity: "major", type: "evidence_weak", location: "L2", description: "major desc" }),
        f({ severity: "minor", type: "citation_problem", location: "L3", description: "minor desc" }),
      ],
    });
    const warnings = reviewToWarnings(r);
    expect(warnings).toContain("  → [logical_gap] L1: critical desc");
    expect(warnings).toContain("  → [evidence_weak] L2: major desc");
    // minor descriptions are not included as detail lines.
    expect(warnings.some(w => w.includes("minor desc"))).toBe(false);
  });

  it("orders detail lines as critical-first then major", () => {
    const r = review({
      findings: [
        f({ severity: "major", description: "major-desc" }),
        f({ severity: "critical", description: "critical-desc" }),
      ],
    });
    const warnings = reviewToWarnings(r);
    const criticalIdx = warnings.findIndex(w => w.includes("critical-desc"));
    const majorIdx = warnings.findIndex(w => w.includes("major-desc"));
    expect(criticalIdx).toBeGreaterThanOrEqual(0);
    expect(majorIdx).toBeGreaterThan(criticalIdx);
  });

  it("truncates finding descriptions to 200 chars in detail lines", () => {
    const longDesc = "x".repeat(400);
    const r = review({
      findings: [f({ severity: "major", description: longDesc })],
    });
    const warnings = reviewToWarnings(r);
    const detailLine = warnings.find(w => w.startsWith("  →"));
    expect(detailLine).toBeDefined();
    // "...location: " prefix is 5 chars; remaining is the sliced description.
    // Easier assertion: the line ends with the first 200 chars of longDesc.
    expect(detailLine!.endsWith("x".repeat(200))).toBe(true);
    expect(detailLine!.length).toBeLessThan(longDesc.length);
  });

  it("appends the rejection banner when overallAssessment is 'reject'", () => {
    const r = review({
      overallAssessment: "reject",
      findings: [f({ severity: "critical" })],
    });
    const warnings = reviewToWarnings(r);
    expect(warnings).toContain(
      "[CrossSoul] Reviewer recommends rejection — fundamental problems detected",
    );
  });

  it("does NOT append the rejection banner for 'revise' or 'approve'", () => {
    const revise = review({
      overallAssessment: "revise",
      findings: [f({ severity: "critical" })],
    });
    const approve = review({
      overallAssessment: "approve",
      findings: [f({ severity: "critical" })],
    });
    expect(reviewToWarnings(revise).some(w => w.includes("rejection"))).toBe(false);
    expect(reviewToWarnings(approve).some(w => w.includes("rejection"))).toBe(false);
  });

  it("reject banner appears even with no findings (reject is independent)", () => {
    const r = review({ overallAssessment: "reject", findings: [] });
    expect(reviewToWarnings(r)).toEqual([]);
    // NOTE: banner is appended after the findings loop, so with no findings
    // the result is still empty. This documents that the banner only fires
    // alongside findings — re-assert with a finding to confirm banner fires:
    const r2 = review({ overallAssessment: "reject", findings: [f()] });
    expect(reviewToWarnings(r2)).toContain(
      "[CrossSoul] Reviewer recommends rejection — fundamental problems detected",
    );
  });
});

describe("reviewToWarnings — null / undefined input", () => {
  // The function signature is `reviewToWarnings(review: ReviewResult)` — it
  // does not declare null/undefined handling, so calling it with null will
  // throw when accessing `review.findings`. We document that behaviour.
  it("throws on null input (accesses .findings on null)", () => {
    expect(() => reviewToWarnings(null as unknown as ReviewResult)).toThrow();
  });

  it("throws on undefined input (accesses .findings on undefined)", () => {
    expect(() => reviewToWarnings(undefined as unknown as ReviewResult)).toThrow();
  });
});
