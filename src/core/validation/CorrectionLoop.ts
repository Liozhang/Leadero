/**
 * CorrectionLoop — Basic revision plan generator.
 *
 * Consumes CrossSoulValidator's structured `ReviewResult` (stored in
 * `state.mutable._crossSoulReview`) and produces a structured
 * `RevisionPlan` when the reviewer's overallAssessment is 'revise' or
 * 'reject'. The plan is converted to a revision prompt fragment appended
 * to the review phase output so the final merged report naturally
 * incorporates the corrections.
 *
 * Basic version: pure data transformation — no AI call. The review phase
 * agent produces the merged final report; CorrectionLoop only supplies
 * structured guidance appended to that output.
 */

import type { ReviewResult, ReviewFinding } from './types';

/** Action categories mapped from finding description/suggestion text. */
export type RevisionAction =
  | 'strengthen'
  | 'add_evidence'
  | 'restructure'
  | 'clarify'
  | 'remove_claim'
  | 'general';

/** A single structured revision instruction. */
export interface RevisionInstruction {
  /** Reviewer-supplied location string (e.g. "Section 3: Methodology"). */
  location: string;
  /** What the reviewer found (e.g. "missing citations"). */
  finding: string;
  /** Categorized action to take. */
  action: RevisionAction;
  /** Reviewer's suggestion text. */
  detail: string;
  /** Original finding severity. */
  severity: 'critical' | 'major' | 'minor';
}

/** A structured plan to apply to the final report. */
export interface RevisionPlan {
  instructions: RevisionInstruction[];
  /** One-line summary of revisions needed. */
  summary: string;
  /** Echoes the reviewer's overall assessment. */
  reviewAssessment: 'revise' | 'reject';
}

/**
 * Generate a structured RevisionPlan from CrossSoulValidator's ReviewResult.
 *
 * Returns null when:
 *   - reviewResult is null/undefined
 *   - overallAssessment is 'approve'
 *   - findings array is empty
 *
 * @param reviewResult - The structured review result stored in state.mutable._crossSoulReview
 * @returns RevisionPlan or null if no revisions needed
 */
export function generateRevisionPlan(
  reviewResult: ReviewResult | null | undefined,
): RevisionPlan | null {
  if (!reviewResult) return null;
  if (reviewResult.overallAssessment === 'approve') return null;
  if (!reviewResult.findings || reviewResult.findings.length === 0) return null;

  const instructions: RevisionInstruction[] = reviewResult.findings.map(finding => ({
    location: finding.location || '(unspecified location)',
    finding: finding.description || '',
    action: mapFindingToAction(finding),
    detail: finding.suggestion || '',
    severity: finding.severity,
  }));

  const criticalCount = instructions.filter(i => i.severity === 'critical').length;
  const majorCount = instructions.filter(i => i.severity === 'major').length;
  const minorCount = instructions.filter(i => i.severity === 'minor').length;
  const summary = `${instructions.length} revision(s) needed: ${criticalCount} critical, ${majorCount} major, ${minorCount} minor.`;

  return {
    instructions,
    summary,
    reviewAssessment: reviewResult.overallAssessment as 'revise' | 'reject',
  };
}

/**
 * Map a ReviewFinding to a RevisionAction by keyword matching on description+suggestion.
 *
 * Order matters: earlier branches take precedence (e.g. "evidence" wins over "strength").
 */
function mapFindingToAction(finding: ReviewFinding): RevisionAction {
  const text = `${finding.description || ''} ${finding.suggestion || ''}`.toLowerCase();
  if (!text) return 'general';

  if (includesAny(text, ['evidence', 'citation', 'source'])) return 'add_evidence';
  if (includesAny(text, ['restructure', 'reorganize', 'reorder'])) return 'restructure';
  if (includesAny(text, ['clarif', 'unclear', 'vague', 'ambiguous'])) return 'clarify';
  if (includesAny(text, ['remove', 'delete', 'unsupported'])) return 'remove_claim';
  if (includesAny(text, ['strength', 'support', 'weaken', 'weak'])) return 'strengthen';
  // logical gaps → strengthen the argument
  if (includesAny(text, ['logical', 'gap', 'missing link', 'non sequitur'])) return 'strengthen';
  // confirmation bias → strengthen with counter-evidence
  if (includesAny(text, ['bias', 'biased', 'cherry-pick', 'cherry pick'])) return 'strengthen';
  // redundancy → remove duplicated content
  if (includesAny(text, ['redundant', 'redundancy', 'duplication', 'duplicate'])) return 'remove_claim';
  return 'general';
}

function includesAny(text: string, keywords: string[]): boolean {
  return keywords.some(k => text.includes(k));
}

/**
 * Build a revision prompt fragment to append to the review phase output.
 *
 * The fragment is plain markdown that the review phase agent naturally
 * incorporates when producing the final merged report. The format is
 * intentionally human-readable so downstream consumers (logs, debug)
 * also benefit.
 */
export function buildRevisionPrompt(plan: RevisionPlan): string {
  const lines: string[] = [
    '',
    '## Revision Instructions (from Cross-Soul Review)',
    `Assessment: ${plan.reviewAssessment}`,
    plan.summary,
    '',
  ];

  for (const instr of plan.instructions) {
    lines.push(`- [${instr.severity}] ${instr.location}: ${instr.finding}`);
    if (instr.detail) {
      lines.push(`  Action: ${instr.action} — ${instr.detail}`);
    } else {
      lines.push(`  Action: ${instr.action}`);
    }
  }

  lines.push('', 'Address these issues in the final merged report.');

  return lines.join('\n');
}
