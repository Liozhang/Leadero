export type InquiryScopeType = 'single_item' | 'collection' | 'mixed';
export type InquiryStatus = 'pending' | 'running' | 'done' | 'failed' | 'stale';

export interface InquiryScope {
  itemIds?: number[];
  collectionIds?: number[];
  noteIds?: number[];
  externalDocIds?: number[];
}

export interface LensInquiry {
  id: number;
  question: string;
  scopeType: InquiryScopeType;
  scope: InquiryScope;
  status: InquiryStatus;
  createdAt: number;
  lastRunAt: number | null;
}

export type ExternalSourceKind = 'pasted_text' | 'imported_file';

export interface ExternalSource {
  id: number;
  sourceKind: ExternalSourceKind;
  ref: string | null;
  title: string | null;
  rawText: string;
  addedAt: number;
}

export type ContradictionType =
  | 'direct'
  | 'medium'
  | 'latent'
  | 'cross_domain';
export type ContradictionStatus = 'active' | 'resolved' | 'archived';

export interface Contradiction {
  id: number;
  inquiryId: number | null;
  claimId: number | null;
  type: ContradictionType;
  severity: number;
  stanceA: string | null;
  stanceB: string | null;
  evidenceAIds: number[];
  evidenceBIds: number[];
  detectedAt: number;
  resolvedAt: number | null;
  resolution: string | null;
  status: ContradictionStatus;
}

export type AnnotationTargetType = 'claim' | 'concept' | 'relation';
export type ConsensusState = 'consensus' | 'controversial' | 'open';

export interface PropertyAnnotation {
  id: number;
  inquiryId: number;
  targetType: AnnotationTargetType;
  targetId: number;
  importance: number | null;
  importanceReason: string | null;
  necessity: number | null;
  necessityReason: string | null;
  novelty: number | null;
  noveltyReason: string | null;
  consensusState: ConsensusState | null;
  consensusReason: string | null;
  computedAt: number;
}
