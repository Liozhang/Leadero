/**
 * Type definitions for Academic Brain
 * @module types/brain
 */

/** Knowledge abstraction levels (1=instance → 5=meta-paradigm) */
export type BrainLevel = 'L1' | 'L2' | 'L3' | 'L4' | 'L5';

/** Knowledge type categories */
export type BrainKnowledgeType =
  | 'method'
  | 'theory'
  | 'fact'
  | 'metric'
  | 'problem'
  | 'tool'
  | 'argument'
  | 'result';

/**
 * Belief status for a Brain concept (P3-#14 BeliefRevisor).
 * - 'active': default, concept is trusted and may be injected into prompts.
 * - 'deprecated': concept has been contradicted by stronger evidence and
 *   should not be cited without qualification.
 * - 'superseded': concept has been replaced by a newer formulation; kept
 *   for historical context only.
 *
 * The basic BeliefRevisor only populates this column with 'active' (via
 * the schema default). Status transitions are a P4 concern — the column
 * exists now so future revisions can update it without a second migration.
 */
export type BrainConceptStatus = 'active' | 'deprecated' | 'superseded' | 'retracted' | 'disputed';

/** Source type for knowledge extraction */
export type BrainSourceType = 'paper' | 'annotation' | 'note' | 'conversation';

/** Relation types between concepts */
export type BrainRelationType =
  | 'related_to'
  | 'extends'
  | 'contradicts'
  | 'uses'
  | 'alternative_to'
  | 'prerequisite'
  | 'supports_arg'
  | 'attacks'
  | 'warranted_by';

/** Academic knowledge entry */
export interface BrainKnowledge {
  id: number;
  concept: string;
  description: string;
  level: BrainLevel;
  knowledgeType: BrainKnowledgeType | null;
  domain: string | null;
  confidence: number;
  keywords: string[] | null;
  metadata: Record<string, any> | null;
  createdAt: number;
  updatedAt: number;
  lastVerifiedAt?: number;
  isHidden?: boolean;
  /** P3-#14: belief status. Defaults to 'active'; see BrainConceptStatus. */
  status?: BrainConceptStatus;
  /** Paper Anatomy: overall claim strength, aggregated from uncertainty layer. */
  modality?: import('./paperAnatomy').Modality;
  /** Paper Anatomy: Toulmin argument chain strength (0=none, 1=strong multi-source). */
  evidenceStrength?: number;
  /** Paper Anatomy: aggregated uncertainty score (0=certain, 1=highly uncertain). */
  uncertaintyScore?: number;
  /** Zotero item IDs of source papers that contributed to this concept. */
  sourceItemIds?: number[];
}

/** Relation between two knowledge entries */
export interface BrainRelation {
  id: number;
  sourceId: number;
  targetId: number;
  relationType: BrainRelationType;
  strength: number;
  description: string | null;
  createdAt: number;
}

/** Processing log entry */
export interface BrainProcessingLog {
  id: number;
  itemId: number | null;
  sourceType: BrainSourceType;
  conceptsExtracted: number;
  relationsExtracted: number;
  tokensUsed: number;
  status: 'success' | 'partial' | 'failed';
  errorMessage: string | null;
  processedAt: number;
}

/** Aggregate statistics for the Brain Dashboard */
export interface BrainStats {
  totalKnowledge: number;
  totalRelations: number;
  processedItems: number;
  totalLibraryItems: number;
  recentNew: number; // new in last 7 days
  relationsNew?: number; // relations new in last 7 days
  processedThisWeek?: number; // items successfully processed in last 7 days
  byDomain: Record<string, number>;
  byLevel: Record<BrainLevel, number>;
  byKnowledgeType: Record<string, number>;
}

/**
 * Coverage matrix for the metacognitive heatmap (C18).
 *
 * A 2D grid: domains (research areas the user has concepts in) × levels
 * (L1 instance → L5 meta-paradigm). Each cell records how many concepts
 * exist at that intersection and their average confidence — letting the
 * user see at a glance which areas are densely built vs. thin/empty.
 *
 * Sparse/zero cells reveal "I don't know what I don't know" — the
 * metacognitive boundary that brain-find-gaps only describes in prose.
 */
export interface CoverageMatrixCell {
  count: number;
  avgConfidence: number; // 0-1, mean of concepts in this cell
}

export interface CoverageMatrix {
  /** Domain labels (rows), sorted by total concept count desc. */
  domains: string[];
  /** Level labels (columns), L1..L5. */
  levels: BrainLevel[];
  /** cells[domainIndex][levelIndex] — always present (zero-filled). */
  cells: CoverageMatrixCell[][];
  /** Per-domain total (sum across levels), parallel to domains[]. */
  domainTotals: number[];
  /** Per-level total (sum across domains), parallel to levels[]. */
  levelTotals: number[];
  totalConcepts: number;
}

/** Search filters for knowledge queries */
export interface BrainSearchFilters {
  level?: BrainLevel;
  knowledgeType?: BrainKnowledgeType;
  /** v1.53 2026-08-24：Concepts chip 筛选（多选）接入；与单值字段并存，数组优先 */
  levels?: BrainLevel[];
  knowledgeTypes?: BrainKnowledgeType[];
  domain?: string;
  sourceType?: BrainSourceType;
  minConfidence?: number;
  dateFrom?: number;
  dateTo?: number;
  itemId?: number;
  collectionId?: number;
  showHidden?: boolean;
}

/** Paginated search result */
export interface BrainSearchResult {
  items: BrainKnowledge[];
  total: number;
  page: number;
  pageSize: number;
}

/** Network graph data */
export interface BrainNetworkNode {
  id: number;
  label: string;
  level: BrainLevel;
  knowledgeType: BrainKnowledgeType | null;
  domain: string | null;
  confidence: number;
}

export interface BrainNetworkEdge {
  source: number;
  target: number;
  type: BrainRelationType;
  strength: number;
}

export interface BrainNetworkGraph {
  nodes: BrainNetworkNode[];
  edges: BrainNetworkEdge[];
}

/** Knowledge gap detection result */
export interface BrainGap {
  type: 'missing_concept' | 'weak_relation' | 'low_confidence' | 'unprocessed_paper';
  description: string;
  suggestedAction: string;
  relevantItemIds?: number[];
}

/** Extracted concept from AI extraction */
export interface ExtractedConcept {
  concept: string;
  description: string;
  level: BrainLevel;
  type: BrainKnowledgeType;
  domain: string;
  confidence: number;
  keywords: string[];
}

/** Extracted relation from AI extraction */
export interface ExtractedRelation {
  sourceConcept: string;
  targetConcept: string;
  relationType: BrainRelationType;
  strength: number;
  description?: string;
}

/** Result from concept extraction */
export interface ExtractResult {
  concepts: ExtractedConcept[];
  relations: ExtractedRelation[];
  tokensUsed: number;
}

/** Digest types */
export type BrainDigestType = 'weekly' | 'domain_overview' | 'concept_map' | 'reading_guide';
