/**
 * CorrectionLoop — unit tests for `generateRevisionPlan` and the internal
 * `mapFindingToAction` keyword-mapping logic.
 *
 * The source is a pure data transformation: it consumes a `ReviewResult` and
 * produces a `RevisionPlan` (or null). No Zotero globals, no LLM, no async.
 *
 * Coverage goals:
 *   - null-guards: null/undefined/approve/empty-findings all return null
 *   - revise + findings → RevisionPlan with correct instructions/summary/assessment
 *   - all six RevisionAction branches triggered by their canonical keywords
 *   - keyword precedence: "evidence" (earlier branch) beats "strength" (later)
 *   - severity counts (critical/major/minor) appear in the summary
 *   - buildRevisionPrompt returns a non-empty string containing the
 *     assessment and the severity line
 */
import { describe, it, expect } from "vitest";
import {
  generateRevisionPlan,
  buildRevisionPrompt,
} from "../../../src/core/validation/CorrectionLoop";
import type { ReviewResult, ReviewFinding } from "../../../src/core/validation/types";

/** Build a minimal ReviewFinding with sensible defaults. */
function finding(overrides: Partial<ReviewFinding> = {}): ReviewFinding {
  return {
    type: "structural_issue",
    severity: "major",
    location: "Section 1",
    description: "some issue",
    suggestion: "fix it",
    ...overrides,
  };
}

/** Build a ReviewResult with the given assessment + findings. */
function review(
  overallAssessment: ReviewResult["overallAssessment"],
  findings: ReviewFinding[],
): ReviewResult {
  return { soulId: "peer-reviewer", findings, overallAssessment };
}

describe("generateRevisionPlan — null guards", () => {
  it("returns null for null input", () => {
    expect(generateRevisionPlan(null)).toBeNull();
  });

  it("returns null for undefined input", () => {
    expect(generateRevisionPlan(undefined)).toBeNull();
  });

  it("returns null when overallAssessment is 'approve' (even with findings)", () => {
    const r = review("approve", [finding()]);
    expect(generateRevisionPlan(r)).toBeNull();
  });

  it("returns null when overallAssessment is 'revise' but findings is empty", () => {
    const r = review("revise", []);
    expect(generateRevisionPlan(r)).toBeNull();
  });

  it("returns null when overallAssessment is 'reject' but findings is empty", () => {
    const r = review("reject", []);
    expect(generateRevisionPlan(r)).toBeNull();
  });

  it("returns null when findings array is missing", () => {
    // Simulate a malformed review object lacking the findings key.
    const r = { soulId: "x", overallAssessment: "revise" } as unknown as ReviewResult;
    expect(generateRevisionPlan(r)).toBeNull();
  });
});

describe("generateRevisionPlan — happy path structure", () => {
  it("returns a RevisionPlan with instructions, summary and reviewAssessment", () => {
    const r = review("revise", [
      finding({ description: "needs evidence", suggestion: "add citation" }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan).not.toBeNull();
    expect(plan!.reviewAssessment).toBe("revise");
    expect(plan!.instructions).toHaveLength(1);
    expect(plan!.summary).toContain("1 revision(s) needed");
  });

  it("echoes 'reject' assessment into reviewAssessment", () => {
    const r = review("reject", [finding()]);
    const plan = generateRevisionPlan(r);
    expect(plan!.reviewAssessment).toBe("reject");
  });

  it("maps each finding field into the instruction (location/finding/detail/severity)", () => {
    const r = review("revise", [
      finding({
        location: "Section 3: Methodology",
        description: "missing citations",
        suggestion: "add DOI citations",
        severity: "critical",
      }),
    ]);
    const plan = generateRevisionPlan(r);
    const instr = plan!.instructions[0];
    expect(instr.location).toBe("Section 3: Methodology");
    expect(instr.finding).toBe("missing citations");
    expect(instr.detail).toBe("add DOI citations");
    expect(instr.severity).toBe("critical");
  });

  it("falls back to '(unspecified location)' when finding.location is empty", () => {
    const r = review("revise", [finding({ location: "" })]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].location).toBe("(unspecified location)");
  });

  it("uses empty string for finding/detail when description/suggestion are absent", () => {
    const r = review("revise", [
      finding({ description: "", suggestion: "" }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].finding).toBe("");
    expect(plan!.instructions[0].detail).toBe("");
  });
});

/**
 * mapFindingToAction is not exported; we exercise it indirectly by feeding
 * findings whose description/suggestion contain the canonical keywords and
 * asserting the resulting instruction.action.
 */
describe("mapFindingToAction — keyword → action mapping", () => {
  const cases: Array<{
    action: ReturnType<typeof generateRevisionPlan> extends null
      ? never
      : NonNullable<ReturnType<typeof generateRevisionPlan>>["instructions"][number]["action"];
    keywords: string[];
  }> = [
    { action: "add_evidence", keywords: ["evidence", "citation", "source"] },
    { action: "restructure", keywords: ["restructure", "reorganize", "reorder"] },
    { action: "clarify", keywords: ["clarif", "unclear", "vague", "ambiguous"] },
    { action: "remove_claim", keywords: ["remove", "delete", "unsupported"] },
    { action: "strengthen", keywords: ["strength", "support", "weaken", "weak"] },
  ];

  for (const { action, keywords } of cases) {
    for (const kw of keywords) {
      it(`maps "${kw}" → ${action} (via description)`, () => {
        const r = review("revise", [
          finding({ description: `the text mentions ${kw} here`, suggestion: "" }),
        ]);
        const plan = generateRevisionPlan(r);
        expect(plan!.instructions[0].action).toBe(action);
      });

      it(`maps "${kw}" → ${action} (via suggestion)`, () => {
        const r = review("revise", [
          finding({ description: "", suggestion: `please address ${kw} issue` }),
        ]);
        const plan = generateRevisionPlan(r);
        expect(plan!.instructions[0].action).toBe(action);
      });
    }
  }

  it("maps 'clarification' (substring 'clarif') → clarify, not general", () => {
    // The keyword is the stem 'clarif' so it should catch 'clarify',
    // 'clarification', 'clarifying', etc.
    const r = review("revise", [
      finding({ description: "needs clarification", suggestion: "" }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].action).toBe("clarify");
  });

  it("falls back to 'general' when no keyword matches", () => {
    const r = review("revise", [
      finding({ description: "the paragraph flows nicely", suggestion: "no changes needed here" }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].action).toBe("general");
  });

  it("falls back to 'general' when both description and suggestion are empty", () => {
    const r = review("revise", [finding({ description: "", suggestion: "" })]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].action).toBe("general");
  });

  it("maps redundancy keywords → remove_claim (extension branch)", () => {
    for (const kw of ["redundant", "redundancy", "duplication", "duplicate"]) {
      const r = review("revise", [
        finding({ description: `this section is ${kw}`, suggestion: "" }),
      ]);
      const plan = generateRevisionPlan(r);
      expect(plan!.instructions[0].action).toBe("remove_claim");
    }
  });

  it("maps logical-gap keywords → strengthen (extension branch)", () => {
    for (const kw of ["logical", "gap", "missing link", "non sequitur"]) {
      const r = review("revise", [
        finding({ description: `there is a ${kw} here`, suggestion: "" }),
      ]);
      const plan = generateRevisionPlan(r);
      expect(plan!.instructions[0].action).toBe("strengthen");
    }
  });

  it("maps bias keywords → strengthen (extension branch)", () => {
    for (const kw of ["bias", "biased", "cherry-pick", "cherry pick"]) {
      const r = review("revise", [
        finding({ description: `text shows ${kw}`, suggestion: "" }),
      ]);
      const plan = generateRevisionPlan(r);
      expect(plan!.instructions[0].action).toBe("strengthen");
    }
  });
});

describe("mapFindingToAction — keyword precedence", () => {
  it("'evidence' beats 'strength' when both appear in the same finding", () => {
    // add_evidence is checked before strengthen in the source.
    const r = review("revise", [
      finding({
        description: "argument is weak and needs more evidence",
        suggestion: "strengthen with sources",
      }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].action).toBe("add_evidence");
  });

  it("'clarify' beats 'strength' (earlier branch wins)", () => {
    // clarify is checked before strengthen.
    const r = review("revise", [
      finding({
        description: "vague argument, weak support",
        suggestion: "make clearer, strengthen claim",
      }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].action).toBe("clarify");
  });

  it("'remove' beats 'strength' (earlier branch wins)", () => {
    // remove_claim is checked before strengthen.
    const r = review("revise", [
      finding({
        description: "remove this weak unsupported claim",
        suggestion: "delete and strengthen rest",
      }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.instructions[0].action).toBe("remove_claim");
  });
});

describe("generateRevisionPlan — severity counts in summary", () => {
  it("counts critical/major/minor correctly in the summary line", () => {
    const r = review("revise", [
      finding({ severity: "critical" }),
      finding({ severity: "critical" }),
      finding({ severity: "major" }),
      finding({ severity: "minor" }),
      finding({ severity: "minor" }),
      finding({ severity: "minor" }),
    ]);
    const plan = generateRevisionPlan(r);
    expect(plan!.summary).toBe(
      "6 revision(s) needed: 2 critical, 1 major, 3 minor.",
    );
  });

  it("formats a single-finding summary", () => {
    const r = review("revise", [finding({ severity: "major" })]);
    const plan = generateRevisionPlan(r);
    expect(plan!.summary).toBe("1 revision(s) needed: 0 critical, 1 major, 0 minor.");
  });

  it("includes zero-counts for absent severities", () => {
    const r = review("revise", [finding({ severity: "minor" })]);
    const plan = generateRevisionPlan(r);
    expect(plan!.summary).toBe("1 revision(s) needed: 0 critical, 0 major, 1 minor.");
  });
});

describe("buildRevisionPrompt", () => {
  it("returns a non-empty string containing the assessment and severity line", () => {
    const r = review("revise", [
      finding({ severity: "critical", description: "missing evidence" }),
    ]);
    const plan = generateRevisionPlan(r)!;
    const prompt = buildRevisionPrompt(plan);
    expect(typeof prompt).toBe("string");
    expect(prompt.length).toBeGreaterThan(0);
    expect(prompt).toContain("revise");
    expect(prompt).toContain("1 revision(s) needed");
    expect(prompt).toContain("1 critical");
  });

  it("renders each instruction as a severity-prefixed bullet with Action line", () => {
    const r = review("revise", [
      finding({
        location: "Section 2",
        description: "needs citation",
        suggestion: "add Smith 2020",
        severity: "major",
      }),
    ]);
    const plan = generateRevisionPlan(r)!;
    const prompt = buildRevisionPrompt(plan);
    expect(prompt).toContain("[major] Section 2: needs citation");
    expect(prompt).toContain("Action: add_evidence — add Smith 2020");
    expect(prompt).toContain("Address these issues in the final merged report.");
  });

  it("omits the ' — <detail>' suffix when an instruction has no detail", () => {
    const r = review("revise", [
      finding({ description: "neutral text", suggestion: "", severity: "minor" }),
    ]);
    const plan = generateRevisionPlan(r)!;
    const prompt = buildRevisionPrompt(plan);
    // General action with empty detail → "Action: general" with no em-dash.
    expect(prompt).toContain("Action: general\n");
    expect(prompt).not.toContain("Action: general —");
  });

  it("starts with a revision-instructions header section", () => {
    const r = review("reject", [finding()]);
    const plan = generateRevisionPlan(r)!;
    const prompt = buildRevisionPrompt(plan);
    expect(prompt).toContain("## Revision Instructions (from Cross-Soul Review)");
    expect(prompt).toContain("Assessment: reject");
  });
});
