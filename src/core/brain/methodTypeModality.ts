/**
 * MethodType → Modality cap mapping.
 *
 * Cross-layer constraint: a claim's epistemic modality should not exceed
 * what its study design can support. An RCT can support "definitive" claims;
 * a case report cannot exceed "possible".
 *
 * This is a universal epistemic rule — not domain-specific. It encodes
 * the evidence hierarchy that applies across all empirical research.
 *
 * @module core/brain/methodTypeModality
 */

import type { Modality } from "../../types/paperAnatomy";
import { modalityRank, weakerModality } from "../../types/paperAnatomy";

/**
 * Maximum modality (strongest claim) allowed for each study design type.
 * Types not listed here are unconstrained (null = no cap).
 *
 * Rationale:
 *   - definitive: systematic reviews, meta-analyses, large RCTs, formal proofs
 *   - probable:   cohort, case-control, cross-sectional, well-powered experiments
 *   - possible:   case studies, qualitative, surveys, small samples
 */
const METHOD_TYPE_MODALITY_CAP: Record<string, Modality> = {
  // Definitive-capable designs
  rct: "definitive",
  meta_analysis: "definitive",
  systematic_review: "definitive",
  theoretical: "definitive",

  // Probable-capable designs
  cohort: "probable",
  case_control: "probable",
  cross_sectional: "probable",
  simulation: "probable",
  review: "probable",
  empirical: "probable",
  benchmark: "probable",
  lab_experiment: "probable",
  secondary_analysis: "probable",
  replication: "probable",

  // Possible-capable designs (weak evidence)
  mixed_methods: "possible",
  survey: "possible",
  field_study: "possible",
  qualitative: "possible",
  case_study: "possible",
  case_report: "possible",
  protocol: "possible",
};

/**
 * Get the modality cap for a given method type.
 * Returns null if the method type is unknown or unconstrained.
 */
export function getModalityCap(methodType?: string | null): Modality | null {
  if (!methodType) return null;
  const normalized = methodType.toLowerCase().trim();
  return METHOD_TYPE_MODALITY_CAP[normalized] ?? null;
}

/**
 * Clamp a claim's modality to the maximum allowed by its study design.
 *
 * If the claim's modality is STRONGER than the cap (lower rank number),
 * downgrade it to the cap. If the method type is unknown, return the
 * original modality (no constraint).
 *
 * Example: clampModality('definitive', 'case_study') → 'possible'
 *          clampModality('probable', 'rct')          → 'probable' (no change)
 *          clampModality('speculative', null)         → 'speculative' (unconstrained)
 */
export function clampModality(
  modality: Modality,
  methodType?: string | null,
): Modality {
  const cap = getModalityCap(methodType);
  if (!cap) return modality;

  // If claim modality is stronger than cap → downgrade to cap.
  // weakerModality returns the higher-rank (weaker) of the two.
  return weakerModality(modality, cap);
}
