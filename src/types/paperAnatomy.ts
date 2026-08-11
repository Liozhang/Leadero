/**
 * Paper Anatomy — Type definitions for the three-layer deep extraction system.
 *
 * Three layers share cross-layer primary keys:
 *   - claimId: hashClaim(claimText) — same claim text → same id across layers
 *   - itemId:  Zotero item ID — PMR is paper-level, Toulmin/Uncertainty trace to it
 *   - conceptId: leadero_academic_knowledge.id — concept-level modality/uncertainty
 *
 * @module types/paperAnatomy
 */

// ─── Toulmin Argument Layer (claim-level) ─────────────────────────────────

export type ArgumentType = 'deductive' | 'inductive' | 'abductive' | 'analogical';

/**
 * Claim strength / epistemic modality. Shared across all three layers:
 * - Toulmin qualifier → modality
 * - Uncertainty signal → modality
 * - Concept aggregation → overall modality
 *
 * Ordered from strongest to weakest. Use modalityRank() for comparison.
 */
export type Modality = 'definitive' | 'probable' | 'possible' | 'speculative';

export const MODALITY_ORDER: Modality[] = ['definitive', 'probable', 'possible', 'speculative'];

/** Returns 0 (definitive) → 3 (speculative). Lower = stronger. */
export function modalityRank(m: Modality): number {
  return MODALITY_ORDER.indexOf(m);
}

/** Weaker of two modalities (higher rank). */
export function weakerModality(a: Modality, b: Modality): Modality {
  return modalityRank(a) >= modalityRank(b) ? a : b;
}

/** The "raw" extraction shape produced by the LLM / parser. */
export interface ExtractedArgument {
  /** MUST match a claim text in claim-evidence-links (for hashClaim alignment). */
  claimText: string;
  datum?: string;
  warrant?: string;
  backing?: string;
  qualifier?: string;
  rebuttal?: string;
  argumentType?: ArgumentType;
  modality: Modality;
  confidence: number;
  section?: string;
  locationHint?: string;
}

/** Stored Toulmin argument row (has id + claimId + sourceItemId). */
export interface ToulminArgument {
  id: number;
  claimId: string;
  claimText: string;
  sourceItemId: number | null;
  datum: string | null;
  warrant: string | null;
  backing: string | null;
  qualifier: string | null;
  rebuttal: string | null;
  argumentType: ArgumentType | null;
  modality: Modality;
  confidence: number;
  section: string | null;
  locationHint: string | null;
  createdAt: number;
  updatedAt: number;
}

// ─── PMR Structure Layer (paper-level singleton) ──────────────────────────

export interface ResultMetric {
  name: string;
  value: string;
  unit?: string;
  ci?: string;
  significance?: string;
}

export interface ReproducibilityInfo {
  codeUrl?: string;
  dataUrl?: string;
  preregistered?: boolean;
  seed?: string;
}

/** Raw extraction shape. */
export interface ExtractedPaperStructure {
  itemId: number;
  problem?: string;
  problemKeywords?: string[];
  method?: string;
  methodKeywords?: string[];
  methodType?: string;
  result?: string;
  resultMetrics?: ResultMetric[];
  limitation?: string;
  designType?: string;
  /** Domain-specific overlay: PICO, hyperparams, experiment conditions, etc. */
  domainOverlay?: Record<string, any>;
  reproducibility?: ReproducibilityInfo;
}

/** Stored PMR row. */
export interface PaperStructure {
  id: number;
  itemId: number;
  problem: string | null;
  problemKeywords: string[] | null;
  method: string | null;
  methodKeywords: string[] | null;
  methodType: string | null;
  result: string | null;
  resultMetrics: ResultMetric[] | null;
  limitation: string | null;
  designType: string | null;
  domainOverlay: Record<string, any> | null;
  reproducibility: ReproducibilityInfo | null;
  extractedAt: number;
}

// ─── Uncertainty Layer (claim/concept/result level) ───────────────────────

export type UncertaintySignalType =
  | 'hedging'
  | 'sample_size'
  | 'conflict'
  | 'bias'
  | 'limitation'
  | 'reproducibility';

export type UncertaintyTargetType = 'claim' | 'concept' | 'result';

/** Signal weight by type — used in aggregation. Higher = more uncertainty. */
export const SIGNAL_WEIGHT: Record<UncertaintySignalType, number> = {
  hedging: 0.15,
  sample_size: 0.25,
  conflict: 0.35,
  bias: 0.2,
  limitation: 0.15,
  reproducibility: 0.2,
};

export interface UncertaintySignal {
  targetType: UncertaintyTargetType;
  targetId: string;
  signalType: UncertaintySignalType;
  modality?: Modality;
  hedgingWords?: string[];
  confidence?: number;
  reason: string;
  sourceItemId?: number;
}

/** Stored uncertainty signal row. */
export interface StoredUncertaintySignal extends UncertaintySignal {
  id: number;
  detectedAt: number;
}

// ─── Aggregation Results ──────────────────────────────────────────────────

export interface ConceptAnatomySummary {
  conceptId: number;
  modality: Modality;
  uncertaintyScore: number;
  evidenceStrength: number;
  signals: StoredUncertaintySignal[];
}

export interface ClaimAnatomySummary {
  claimId: string;
  modality: Modality;
  netConfidence: number;
  signals: StoredUncertaintySignal[];
}

/** Report-level aggregation for result-builder. */
export interface UncertaintySummary {
  /** Modality distribution across all claims. */
  modalityDistribution: Record<Modality, number>;
  /** Claims with high uncertainty (> 0.6 score). */
  highUncertaintyClaims: string[];
  /** Total signal count. */
  totalSignals: number;
}
