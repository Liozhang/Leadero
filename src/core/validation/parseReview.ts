/**
 * Cross-Soul Validation — Review Result Parser
 *
 * Three-layer fallback JSON parsing:
 *   Layer 1: Direct JSON.parse on full output
 *   Layer 2: Regex extraction of JSON object from markdown-wrapped output
 *   Layer 3: Raw text fallback — extract findings as plain text warnings
 *
 * Never throws — always returns a usable ReviewResult.
 */

import type { ReviewResult, ReviewFinding, ReviewAssessment } from './types';

/**
 * Parse a peer-reviewer soul's output into a structured ReviewResult.
 * Uses three-layer fallback to handle non-conformant JSON output.
 */
export function parseReviewResult(raw: string, soulId: string = 'peer-reviewer'): ReviewResult {
  if (!raw?.trim()) {
    return emptyResult(soulId);
  }

  // Layer 1: Direct JSON parse
  try {
    const parsed = JSON.parse(raw);
    if (isValidReview(parsed)) {
      return normalizeReview(parsed, soulId);
    }
  } catch (e) {     Zotero.debug("[Leadero] src\core\validation\parseReview: " + e);  /* fall through to Layer 2 */ }

  // Layer 2: Regex extraction — find JSON object in potentially markdown-wrapped output
  try {
    const jsonMatch = raw.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      const parsed = JSON.parse(jsonMatch[0]);
      if (isValidReview(parsed)) {
        return normalizeReview(parsed, soulId);
      }
    }
  } catch (e) {     Zotero.debug("[Leadero] src\core\validation\parseReview: " + e);  /* fall through to Layer 3 */ }

  // Layer 3: Raw text fallback — treat entire output as a single major finding
  // overallAssessment is 'approve' (not 'revise') because the reviewer produced
  // no actionable critique — marking it 'revise' would trigger CorrectionLoop to
  // generate revision instructions from an empty review, which is misleading.
  return {
    soulId,
    findings: [
      {
        type: 'structural_issue',
        severity: 'major',
        location: 'full report',
        description: raw.slice(0, 500),
        suggestion: 'Reviewer produced unstructured output — review the full reviewer response manually.',
      },
    ],
    overallAssessment: 'approve',
  };
}

/** Convert structured review findings into warning strings for pipeline integration. */
export function reviewToWarnings(review: ReviewResult): string[] {
  const warnings: string[] = [];

  if (review.findings.length === 0) return warnings;

  const critical = review.findings.filter(f => f.severity === 'critical');
  const major = review.findings.filter(f => f.severity === 'major');
  const minor = review.findings.filter(f => f.severity === 'minor');

  if (critical.length > 0) {
    warnings.push(`[CrossSoul:critical] ${critical.length} critical issue(s) found`);
  }
  if (major.length > 0) {
    warnings.push(`[CrossSoul:major] ${major.length} major issue(s) found`);
  }
  if (minor.length > 0) {
    warnings.push(`[CrossSoul:minor] ${minor.length} minor issue(s) found`);
  }

  // Include descriptions for critical and major (truncated to prevent oversized warnings)
  for (const f of [...critical, ...major]) {
    warnings.push(`  → [${f.type}] ${f.location}: ${f.description.slice(0, 200)}`);
  }

  if (review.overallAssessment === 'reject') {
    warnings.push('[CrossSoul] Reviewer recommends rejection — fundamental problems detected');
  }

  return warnings;
}

// ── Internal Helpers ──

function emptyResult(soulId: string): ReviewResult {
  return { soulId, findings: [], overallAssessment: 'approve' };
}

/** Allowed severity values on a ReviewFinding. */
const VALID_SEVERITIES: readonly string[] = ['critical', 'major', 'minor'];

/** Minimal validation: check for required fields */
function isValidReview(obj: any): boolean {
  if (!obj || typeof obj !== 'object') return false;
  if (!Array.isArray(obj.findings)) return false;
  if (!['approve', 'revise', 'reject'].includes(obj.overallAssessment)) return false;
  return true;
}

/** Normalize parsed object into a strict ReviewResult */
function normalizeReview(obj: any, soulId: string): ReviewResult {
  const findings: ReviewFinding[] = Array.isArray(obj.findings)
    ? obj.findings
        .filter((f: any) => f && typeof f.description === 'string')
        .map((f: any) => ({
          type: f.type || 'structural_issue',
          // Coerce unknown / non-enum severity to 'minor' so downstream consumers
          // (reviewToWarnings, RevisionInstruction.severity) only see valid values.
          severity: VALID_SEVERITIES.includes(f.severity) ? f.severity : 'minor',
          location: f.location || 'unknown',
          description: String(f.description).slice(0, 500),
          suggestion: String(f.suggestion || '').slice(0, 300),
        }))
    : [];

  let overallAssessment: ReviewAssessment = 'approve';
  if (obj.overallAssessment === 'reject') overallAssessment = 'reject';
  else if (obj.overallAssessment === 'revise') overallAssessment = 'revise';

  return {
    soulId,
    findings,
    overallAssessment,
    claimCritiques: Array.isArray(obj.claimCritiques)
      ? obj.claimCritiques.slice(0, 10)
      : undefined,
  };
}
