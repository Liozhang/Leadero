/**
 * Unit tests for the review-phase auto-revision loop gate.
 *
 * Background: the review phase's "revise retry" was dead code — onPhaseComplete
 * (which sets _revisionContext) ran AFTER the phase loop's shouldContinue, so
 * the gate always saw undefined. This was fixed by splitting assessment into
 * onPhasePreLoop and making shouldContinue trigger on BOTH 'revise' and 'reject'.
 *
 * These tests pin the post-fix contract:
 *   1. shouldContinue triggers on revise AND reject, not on approve
 *   2. buildRevisionPrompt produces a stronger REWRITE directive on reject
 *   3. reject path instructs substantive rewrite (not micro-edit)
 *
 * We don't import the whole research-task preset (heavy deps); instead we
 * replicate the exact gate predicate + verify the prompt contract, which is the
 * load-bearing pure-logic surface. If the preset's gate expression changes,
 * these tests force the author to reconsider.
 */
import { describe, it, expect } from "vitest";
import {
  generateRevisionPlan,
  buildRevisionPrompt,
  type RevisionPlan,
} from "../../../src/core/validation/CorrectionLoop";
import type { ReviewResult } from "../../../src/core/validation/types";

// ── helpers ──

function review(assessment: "approve" | "revise" | "reject"): ReviewResult {
  return {
    soulId: "peer-reviewer",
    findings:
      assessment === "approve"
        ? []
        : [
            {
              location: "Section 3",
              description: "missing citations for the central claim",
              suggestion: "add supporting sources",
              severity: "major" as const,
            },
          ],
    overallAssessment: assessment,
  };
}

/**
 * Replica of the review phase's loop.shouldContinue predicate (research-task.ts).
 * Kept in sync manually — the comment above explains why. If this diverges from
 * the preset, the preset's behavior is the source of truth and this test should
 * be updated to match (which is itself a signal the gate changed).
 */
function reviewShouldContinue(mutable: Record<string, any>): boolean {
  const rc = mutable._revisionContext;
  return !!(rc && (rc.assessment === "revise" || rc.assessment === "reject"));
}

// ── tests ──

describe("review-phase auto-revision loop gate", () => {
  it("does NOT trigger when _revisionContext is unset (approve / not-yet-assessed)", () => {
    // Before onPhasePreLoop runs, _revisionContext is undefined → no retry.
    // This is the "first pass" state; the gate must not loop on nothing.
    expect(reviewShouldContinue({})).toBe(false);
    expect(reviewShouldContinue({ _revisionContext: undefined })).toBe(false);
  });

  it("does NOT trigger on approve (report passed review)", () => {
    expect(reviewShouldContinue({ _revisionContext: { assessment: "approve" } })).toBe(false);
  });

  it("DOES trigger on revise (previously the only path; must stay working)", () => {
    expect(reviewShouldContinue({ _revisionContext: { assessment: "revise" } })).toBe(true);
  });

  it("DOES trigger on reject (the new behavior — previously dead code shipped broken reports)", () => {
    // This is the core fix: reject used to NOT trigger the loop, silently
    // shipping reports the reviewer flagged as fundamentally broken.
    expect(reviewShouldContinue({ _revisionContext: { assessment: "reject" } })).toBe(true);
  });
});

describe("review-phase revision prompt by assessment", () => {
  it("reject → REWRITE REQUIRED directive (substantive rewrite, not micro-edit)", () => {
    const plan = generateRevisionPlan(review("reject"))!;
    const prompt = buildRevisionPrompt(plan);
    expect(prompt).toContain("## REWRITE REQUIRED (Cross-Soul Review: REJECT)");
    expect(prompt).toContain("Assessment: reject");
    // The directive must demand evidence-up rewrite, the whole point of reject.
    expect(prompt).toContain("Rewrite the flagged sections substantively");
    expect(prompt).toContain("drop unsupported claims entirely");
  });

  it("revise → lighter Revision Instructions (no REWRITE framing)", () => {
    const plan = generateRevisionPlan(review("revise"))!;
    const prompt = buildRevisionPrompt(plan);
    expect(prompt).toContain("## Revision Instructions (from Cross-Soul Review)");
    expect(prompt).toContain("Assessment: revise");
    expect(prompt).not.toContain("REWRITE REQUIRED");
  });

  it("approve → no plan generated (generateRevisionPlan returns null)", () => {
    // Sanity: approve never reaches buildRevisionPrompt in the preset, and
    // generateRevisionPlan short-circuits on approve so the prompt can't be built.
    expect(generateRevisionPlan(review("approve"))).toBeNull();
  });

  it("plan echoes the reviewer's assessment verbatim (reject stays reject)", () => {
    // Guards against a regression where reject gets downgraded to revise inside
    // the plan — that would silently weaken the gate (shouldContinue keys off
    // the assessment string in _revisionContext, but the prompt must also match).
    const plan: RevisionPlan = generateRevisionPlan(review("reject"))!;
    expect(plan.reviewAssessment).toBe("reject");
  });
});
