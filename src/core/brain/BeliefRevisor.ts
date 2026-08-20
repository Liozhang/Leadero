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
   * more stored concepts. Populated by enrichConflictsWithConcepts().
   */
  conceptIds: number[];
  /**
   * Internal: claim IDs extracted from EvidenceChain for concept lookup.
   * Used by enrichConflictsWithConcepts, stripped before serialization.
   */
  _claimIds?: string[];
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
 * Paper Anatomy: conceptIds is populated by enrichConflictsWithConcepts()
 * (async), which callers invoke after detectConflicts(). The sync version
 * leaves conceptIds empty for backward compatibility.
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

    // Extract claimId from the synthetic evidence IDs.
    // EvidenceChain emits evidenceIdA/B as "claimId:evidenceId" for
    // medium_conflict, or as raw evidenceId for direct.
    // For direct, the claimId is embedded in the description.
    const claimIds = extractClaimIds(c, evidenceIds);

    result.push({
      description,
      type: mapConflictType(c.type),
      severity: mapSeverity(c.type),
      evidenceIds,
      conceptIds: [],
      _claimIds: claimIds,
    });
  }
  return result;
}

/**
 * Extract claim IDs from a ContradictionRecord for concept lookup.
 * EvidenceChain formats:
 *   - direct: evidenceIdA = s.evidenceId, evidenceIdB = c.evidenceId
 *     (claim is in description via claimId)
 *   - medium_conflict: evidenceIdA = "sc:eid", evidenceIdB = "cc:eid"
 *     (claim IDs are prefixes before ':')
 */
function extractClaimIds(c: ContradictionRecord, evidenceIds: string[]): string[] {
  const claimIds: string[] = [];
  // For medium_conflict, claim IDs are prefixes in "claimId:evidenceId" format
  for (const eid of evidenceIds) {
    const colonIdx = eid.indexOf(":");
    if (colonIdx > 0) {
      const prefix = eid.slice(0, colonIdx);
      // Claim IDs from hashClaim look like "xxxx-yyyy" (base36)
      if (/^[a-z0-9]+-[a-z0-9]+$/i.test(prefix)) {
        claimIds.push(prefix);
      }
    }
  }
  // For direct contradictions, try extracting claimId from description
  // Description format: Claim "claimId" is both supported by ...
  const claimMatch = c.description.match(/Claim\s+"([^"]+)"/i);
  if (claimMatch && claimMatch[1]) {
    claimIds.push(claimMatch[1]);
  }
  return Array.from(new Set(claimIds));
}

/**
 * Paper Anatomy: Enrich Conflict[] with conceptIds by looking up
 * which Brain concepts match each conflict's claim text.
 *
 * Also auto-downgrades concept modality and flags high-severity concepts
 * when conflicts are detected — implementing the reserved P4 behavior.
 *
 * Async because it queries ArgumentStore + AcademicBrainStore.
 * Never throws; returns the input conflicts array (mutated in place).
 */
export async function enrichConflictsWithConcepts(
  conflicts: Conflict[],
): Promise<Conflict[]> {
  if (!conflicts || conflicts.length === 0) return conflicts;

  try {
    const { default: argumentStore } = await import("./ArgumentStore");
    const { default: academicBrainStore } = await import("./AcademicBrainStore");

    for (const conflict of conflicts) {
      const claimIds = (conflict as Conflict & { _claimIds?: string[] })._claimIds || [];
      const allConceptIds = new Set<number>();

      for (const claimId of claimIds) {
        const conceptIds = await argumentStore.findConceptIdsForClaim(claimId);
        for (const id of conceptIds) allConceptIds.add(id);
      }

      conflict.conceptIds = Array.from(allConceptIds);

      // Evidence-aware arbitration: if high-severity conflict, only downgrade
      // the WEAK-evidence side. A concept backed by strong Toulmin arguments
      // (evidenceStrength ≥ 0.5) may well be correct — downgrading it just
      // because a weaker concept disagrees would punish the wrong side.
      //
      // When all related concepts are strong (both ≥ 0.5), we don't downgrade
      // either — this is a genuine academic disagreement that needs
      // cross-soul review or user judgment, not automatic resolution.
      if (conflict.severity === "high" && conflict.conceptIds.length > 0) {
        // Gather evidenceStrength for each concept
        const conceptStrengths: { id: number; strength: number }[] = [];
        for (const conceptId of conflict.conceptIds) {
          try {
            const concept = await academicBrainStore.getKnowledge(conceptId);
            const strength = concept?.evidenceStrength ?? 0;
            conceptStrengths.push({ id: conceptId, strength });
          } catch (e) {
            Zotero.debug("[Leadero] BeliefRevisor: getKnowledge(" + conceptId + ") failed: " + e);
            conceptStrengths.push({ id: conceptId, strength: 0 });
          }
        }

        const hasStrongSide = conceptStrengths.some((c) => c.strength >= 0.5);
        const maxStrength = Math.max(...conceptStrengths.map((c) => c.strength));

        for (const { id, strength } of conceptStrengths) {
          // Only downgrade if:
          //   (a) this concept is the weak side (strength < 0.5), AND
          //   (b) there IS a strong side to contrast against
          // If all concepts are weak (< 0.5), downgrade all — nothing to defend.
          // If all are strong (≥ 0.5), don't downgrade any — genuine disagreement.
          const shouldDowngrade = hasStrongSide
            ? strength < 0.5
            : true; // no strong side → all are weak → downgrade all

          if (shouldDowngrade) {
            try {
              await academicBrainStore.updateAnatomy(id, {
                modality: "possible",
                uncertaintyScore: 0.7,
              });
            } catch (e) {
              Zotero.debug("[Leadero] BeliefRevisor: updateAnatomy(" + id + ") failed: " + e);
              // non-blocking
            }
          }
        }

        // Tag winning side for downstream consumers (UI / cross-soul review)
        if (hasStrongSide) {
          (conflict as any).winningConceptIds = conceptStrengths
            .filter((c) => c.strength === maxStrength)
            .map((c) => c.id);
        }
      }
    }
  } catch (e) {
    Zotero.debug(`[Leadero] BeliefRevisor.enrichConflictsWithConcepts failed: ${e}`);
  }

  return conflicts;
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
