/**
 * Unit tests for parseResearchWarning — recognition of the pipeline's
 * machine-format warning templates and verbatim passthrough for everything
 * else (already-localized warnings, unknown formats, old reports).
 */
import { describe, it, expect } from "vitest";
import {
  parseResearchWarning,
  reportConfidenceTier,
} from "../../../../src/react/components/Research/warningDisplay";

describe("parseResearchWarning", () => {
  it("parses CrossSoul severity summaries", () => {
    expect(parseResearchWarning("[CrossSoul:major] 3 major issue(s) found")).toEqual({
      kind: "crosssoul-summary",
      severity: "major",
      count: 3,
    });
    expect(
      parseResearchWarning("[CrossSoul:critical] 1 critical issue(s) found"),
    ).toEqual({ kind: "crosssoul-summary", severity: "critical", count: 1 });
  });

  it("parses per-finding lines (→ [type] location: description)", () => {
    const w = parseResearchWarning(
      "  → [claim_unsupported] Section 3: Methodology: accuracy jumps from 12.3% to 51.5% between training and validation",
    );
    expect(w).toEqual({
      kind: "crosssoul-finding",
      type: "claim_unsupported",
      location: "Section 3",
      detail: "Methodology: accuracy jumps from 12.3% to 51.5% between training and validation",
    });
  });

  it("parses the CrossSoul rejection recommendation", () => {
    expect(
      parseResearchWarning(
        "[CrossSoul] Reviewer recommends rejection — fundamental problems detected",
      ).kind,
    ).toBe("crosssoul-reject");
  });

  it("parses retracted-citation notices", () => {
    expect(
      parseResearchWarning(
        "[Retracted] 2 citation(s) to retracted papers were stripped from the report (detected via Retraction Watch Database)",
      ),
    ).toEqual({ kind: "retracted", count: 2 });
  });

  it("parses dimension coverage notices", () => {
    expect(
      parseResearchWarning(
        "[Coverage] Citations cover only 3/5 discovered dimensions (60%, threshold 50%) — sections may be ignoring major aspects of the question",
      ),
    ).toEqual({
      kind: "coverage",
      covered: 3,
      total: 5,
      ratio: 60,
      threshold: 50,
    });
  });

  it("parses epistemic-risk blocks with claim lines", () => {
    const w = parseResearchWarning(
      "[Epistemic Risk] 2 claim(s) carry high uncertainty:\n" +
        "  - [c-abc123] uncertainty 85% (3 signals)\n" +
        "  - [c-def456] uncertainty 78% (5 signals)",
    );
    expect(w).toEqual({
      kind: "epistemic",
      count: 2,
      claims: [
        { claimId: "c-abc123", score: 85, signals: 3 },
        { claimId: "c-def456", score: 78, signals: 5 },
      ],
    });
  });

  it("parses the revision-instructions block (revise)", () => {
    const raw = [
      "## Revision Instructions (from Cross-Soul Review)",
      "Assessment: revise",
      "3 revision(s) needed: 1 critical, 1 major, 1 minor.",
      "",
      "- [critical] Section 2: missing citations",
      "  Action: add_evidence — Cite [[itemId:3]] for the 51.5% claim",
      "- [major] Section 3: vague wording",
      "  Action: clarify",
      "",
      "Address these issues in the final merged report.",
    ].join("\n");
    const w = parseResearchWarning(raw);
    expect(w).toEqual({
      kind: "revision",
      assessment: "revise",
      counts: { total: 3, critical: 1, major: 1, minor: 1 },
      instructions: [
        {
          severity: "critical",
          location: "Section 2",
          finding: "missing citations",
          action: "add_evidence",
          detail: "Cite [[itemId:3]] for the 51.5% claim",
        },
        {
          severity: "major",
          location: "Section 3",
          finding: "vague wording",
          action: "clarify",
          detail: undefined,
        },
      ],
    });
  });

  it("parses the reject (REWRITE REQUIRED) revision variant", () => {
    const w = parseResearchWarning(
      "## REWRITE REQUIRED (Cross-Soul Review: REJECT)\nAssessment: reject\n0 revision(s) needed: 0 critical, 0 major, 0 minor.",
    );
    expect(w).toMatchObject({ kind: "revision", assessment: "reject" });
  });

  it("passes already-localized / unknown warnings through verbatim", () => {
    const human = "元数据校验：AI 声称的年份与 Zotero 记录不符";
    expect(parseResearchWarning(human)).toEqual({ kind: "raw", text: human });
  });

  it("passes unknown multi-line text through as raw (no data loss)", () => {
    const blob = "Belief conflict detected:\n  A vs B";
    expect(parseResearchWarning(blob)).toEqual({ kind: "raw", text: blob });
  });

  it("never throws on non-string input", () => {
    expect(parseResearchWarning(undefined as any)).toEqual({
      kind: "raw",
      text: "",
    });
  });
});

describe("reportConfidenceTier", () => {
  it("thresholds at 0.7 / 0.5", () => {
    expect(reportConfidenceTier(0.9)).toBe("high");
    expect(reportConfidenceTier(0.7)).toBe("high");
    expect(reportConfidenceTier(0.69)).toBe("medium");
    expect(reportConfidenceTier(0.5)).toBe("medium");
    expect(reportConfidenceTier(0.28)).toBe("low");
    expect(reportConfidenceTier(0)).toBe("low");
  });
});
