/**
 * Cross-Soul Validation — Type Definitions
 *
 * Structured types for peer-reviewer soul output parsing.
 * Used by CrossSoulValidator to produce machine-readable review results.
 */

/** Overall assessment from a reviewer soul */
export type ReviewAssessment = 'approve' | 'revise' | 'reject';

/** Finding severity levels */
export type FindingSeverity = 'critical' | 'major' | 'minor';

/** Finding type categories */
export type FindingType =
  | 'logical_gap'
  | 'evidence_weak'
  | 'claim_unsupported'
  | 'confirmation_bias'
  | 'structural_issue'
  | 'citation_problem';

/** A single review finding from a reviewer */
export interface ReviewFinding {
  type: FindingType;
  severity: FindingSeverity;
  location: string;
  description: string;
  suggestion: string;
}

/** Claim-level critique (optional, for deep review) */
export interface ClaimCritique {
  claimText: string;
  assessment: 'well_supported' | 'partially_supported' | 'unsupported' | 'contradicted';
  comment: string;
}

/** Structured review result from a reviewer soul */
export interface ReviewResult {
  soulId: string;
  findings: ReviewFinding[];
  overallAssessment: ReviewAssessment;
  claimCritiques?: ClaimCritique[];
}
