/**
 * EvidenceChain — Type Definitions
 *
 * Data structures for claim-evidence bidirectional linking and contradiction detection.
 * EvidenceChain wraps EvidenceStore (flat evidence list) to add semantic relationships
 * between claims in AI output and evidence entries, with confidence scoring.
 */

/** A link between a claim in AI output and an evidence entry */
export interface ClaimEvidenceLink {
  claimId: string;
  evidenceId: string;
  relation: 'supports' | 'contradicts' | 'qualifies';
  strength: number; // 0-1
  source: 'agent' | 'verification'; // AI主动引用 vs 验证器确认
  createdAt: number;
}

/** Confidence assessment for a claim */
export interface ClaimConfidence {
  claimId: string;
  supporting: number;
  contradicting: number;
  qualifying: number;
  netConfidence: number; // -1 to 1
  evidenceCount: number;
}

/** A detected contradiction between evidence items */
export interface ContradictionRecord {
  evidenceIdA: string;
  evidenceIdB: string;
  type: 'direct' | 'temporal' | 'medium_conflict';
  description: string;
  detectedAt: number;
}

/** Linked evidence for a claim */
export interface LinkedEvidence {
  evidenceId: string;
  relation: 'supports' | 'contradicts' | 'qualifies';
  strength: number;
  source: 'agent' | 'verification';
}

/** Linked claim for an evidence entry */
export interface LinkedClaim {
  claimId: string;
  relation: 'supports' | 'contradicts' | 'qualifies';
  strength: number;
  source: 'agent' | 'verification';
}

/** Serializable state for checkpoint persistence */
export interface EvidenceChainState {
  links: ClaimEvidenceLink[];
  claims: string[]; // claimId list (Set serialized as array)
}

/** Summary of EvidenceChain state for frontend whitebox display */
export interface EvidenceSummary {
  totalLinks: number;
  totalClaims: number;
  contradictionCount: number;
  /** Top claims by evidence count (max 10), with confidence snapshot */
  topClaims: Array<{
    claimId: string;
    evidenceCount: number;
    netConfidence: number;
    supporting: number;
    contradicting: number;
  }>;
}
