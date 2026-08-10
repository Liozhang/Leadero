/**
 * BeliefRevisor — Conflict detection across evidence and Brain concepts.
 *
 * Basic version (P3-#14): only DETECT and FLAG contradictions, do not
 * auto-revise beliefs. Consumes ContradictionRecord[] from EvidenceChain
 * (populated by future pipeline hooks that call chain.linkClaimToEvidence)
 * and emits human-readable warnings that surface in:
 *   - PipelineResult.warnings (consumed by UI / EvidenceMapTab)
 *   - state.mutable._beliefConflicts (structured, for downstream consumers)
 *
 * Why no auto-revision yet:
 *   - Resolving a conflict requires deciding which side wins, which needs
 *     either an additional LLM call or an explicit user prompt. Both are
 *     scope for P4 (BeliefRevisor advanced). The basic version keeps the
 *     belief graph untouched and only annotates the result with conflicts.
 *
 * Field shapes mirror ContradictionRecord in evidenceChainTypes.ts:
 *   - evidenceIdA / evidenceIdB are STRING ids (not numbers)
 *   - type is 'direct' | 'temporal' | 'medium_conflict' (no 'claim_mismatch'
 *     or 'source_conflict' in the source type)
 *
 * @module core/brain/BeliefRevisor
 */

import type { ContradictionRecord } from '../research/evidenceChainTypes';

/** Severity classification for a detected conflict. */
export type ConflictSeverity = 'high' | 'medium' | 'low';

/** Coarse conflict category for downstream filtering / UI grouping. */
export type ConflictType = 'claim_mismatch' | 'source_conflict' | 'temporal';

/** A normalized conflict record surfaced to the pipeline result. */
export interface Conflict {
  /** Human-readable description (mirrors or derived from ContradictionRecord.description) */
  description: string;
  /** Coarse category mapped from EvidenceChain contradiction type */
  type: ConflictType;
  /** Severity derived from EvidenceChain contradiction type */
  severity: ConflictSeverity;
  /** Evidence ids involved (strings, matches EvidenceChain id type) */
  evidenceIds: string[];
  /**
   * Related Brain concept ids, when the conflict can be mapped to one or
   * more stored concepts. Empty for the basic version — populating it
   * requires querying AcademicBrainStore by the claim text, which is a
   * P4 enhancement (auto-revision).
   */
  conceptIds: number[];
}

/**
 * Map EvidenceChain contradiction type to coarse ConflictType.
 *
 * EvidenceChain only emits two kinds today:
 *   - 'direct': same claim has supporting AND contradicting evidence
 *     → strongest signal of a genuine claim mismatch
 *   - 'medium_conflict': same evidence supports AND contradicts different
 *     claims → source is being used on both sides of an argument
 *   - 'temporal': reserved by the type for future time-based detection
 *     (not yet emitted by detectContradictions); treat as temporal drift
 */
function mapConflictType(type: ContradictionRecord['type']): ConflictType {
  switch (type) {
    case 'direct': return 'claim_mismatch';
    case 'medium_conflict': return 'source_conflict';
    case 'temporal': return 'temporal';
    default: return 'source_conflict';
  }
}

/**
 * Map EvidenceChain contradiction type to severity.
 *
 * 'direct' is high: the same claim is both supported and contradicted,
 * so the report's position on that claim is internally inconsistent.
 * 'medium_conflict' is medium: one source is cited on both sides, which
 * weakens the source's value but does not by itself break a claim.
 * 'temporal' is low: time-based drift is expected in long-running
 * research and is rarely actionable without domain context.
 */
function mapSeverity(type: ContradictionRecord['type']): ConflictSeverity {
  switch (type) {
    case 'direct': return 'high';
    case 'medium_conflict': return 'medium';
    case 'temporal': return 'low';
    default: return 'medium';
  }
}

/**
 * Detect conflicts from EvidenceChain contradiction data.
 *
 * Pure transformation: takes ContradictionRecord[] (possibly empty or
 * undefined when no EvidenceChain was populated for this run) and returns
 * normalized Conflict[]. Always returns an array — never throws.
 *
 * Basic version: conceptIds is always empty. Linking conflicts to stored
 * Brain concepts requires matching claim text against concept keywords,
 * which is a P4 enhancement.
 */
export function detectConflicts(
  contradictions: ContradictionRecord[] | null | undefined,
): Conflict[] {
  if (!contradictions || contradictions.length === 0) return [];

  const result: Conflict[] = [];
  for (const c of contradictions) {
    // Defensive: skip malformed entries rather than throwing.
    if (!c || typeof c !== 'object') continue;
    const description = typeof c.description === 'string' && c.description.length > 0
      ? c.description
      : 'Evidence contradiction detected';
    const evidenceIds: string[] = [];
    if (typeof c.evidenceIdA === 'string' && c.evidenceIdA.length > 0) evidenceIds.push(c.evidenceIdA);
    if (typeof c.evidenceIdB === 'string' && c.evidenceIdB.length > 0) evidenceIds.push(c.evidenceIdB);
    result.push({
      description,
      type: mapConflictType(c.type),
      severity: mapSeverity(c.type),
      evidenceIds,
      conceptIds: [],
    });
  }
  return result;
}

/**
 * Format conflict report for inclusion in pipeline result warnings.
 *
 * Emits a header line plus up to 5 conflict descriptions, one per line,
 * prefixed with severity so reviewers can triage. Returns empty string
 * when there are no conflicts — callers can unconditionally push the
 * return value to a warnings array without polluting it.
 *
 * Output is consumed by EvidenceMapTab via the warnings array. The tab
 * already special-cases warnings containing both "supports" and
 * "contradicts" (see looksLikeContradiction in EvidenceMapTab.tsx), so
 * we preserve those words in the header to ensure the contradictions
 * section renders even when individual descriptions are truncated.
 */
export function formatConflictReport(conflicts: Conflict[]): string {
  if (!conflicts || conflicts.length === 0) return '';

  const lines: string[] = [
    `[BeliefRevisor] ${conflicts.length} contradiction(s) detected — evidence both supports and contradicts linked claims:`,
  ];
  for (const c of conflicts.slice(0, 5)) {
    lines.push(`  [${c.severity}] ${c.description}`);
  }
  if (conflicts.length > 5) {
    lines.push(`  ... and ${conflicts.length - 5} more`);
  }
  return lines.join('\n');
}
