// ── Domain Discovery Type Definitions ──

// ── Entity Type System ──

/** 7 universal base dimensions */
export type BuiltinEntityType =
  // New 7 base dimensions
  | 'person' | 'organization' | 'venue' | 'work' | 'method' | 'funding' | 'policy'
  // Legacy 15 types (backward compatible, mapped to new system)
  | 'researcher' | 'journal' | 'conference' | 'technology' | 'dataset'
  | 'lab' | 'institution' | 'company' | 'funding_agency' | 'key_paper'
  | 'patent' | 'standard' | 'regulation' | 'grant' | 'opensource_project';

/** Open union — AI-discovered custom types are also valid */
export type EntityType = BuiltinEntityType | (string & {});

/** Legacy type → new base dimension (data migration) */
export const OLD_TO_NEW_DIMENSION: Record<string, string> = {
  researcher: 'person',
  journal: 'venue',
  conference: 'venue',
  technology: 'method',
  dataset: 'work',
  lab: 'organization',
  institution: 'organization',
  company: 'organization',
  funding_agency: 'funding',
  key_paper: 'work',
  patent: 'work',
  standard: 'policy',
  regulation: 'policy',
  grant: 'funding',
  opensource_project: 'work',
};

/** Legacy type → sub-type (migration preserves granularity) */
export const OLD_TO_SUBTYPE: Record<string, string> = {
  researcher: 'researcher',
  journal: 'journal',
  conference: 'conference',
  technology: 'algorithm',
  dataset: 'dataset',
  lab: 'lab',
  institution: 'university',
  company: 'company',
  funding_agency: 'agency',
  key_paper: 'paper',
  patent: 'patent',
  standard: 'standard',
  regulation: 'regulation',
  grant: 'grant',
  opensource_project: 'software',
};

/** 9 relation types */
export type RelationType =
  | 'works_at'
  | 'publishes_in'
  | 'uses_technology'
  | 'competes_with'
  | 'collaborates_with'
  | 'funded_by'
  | 'developed_by'
  | 'presented_at'
  | 'affiliated_with';

/** Domain status lifecycle */
export type DomainStatus = 'draft' | 'mining' | 'active' | 'paused' | 'archived';

/** Activity importance level */
export type ActivityImportance = 'low' | 'medium' | 'high';

/** Entity source */
export type EntitySource = 'ai' | 'manual';

// ── Database row types ──

export interface ResearchDomain {
  id: string;
  name: string;
  seed_keywords: string;  // JSON string[]
  seed_paper_ids: string;  // JSON number[]
  scope: string;
  status: DomainStatus;
  mining_progress: string; // JSON MiningProgress
  config: string;          // JSON DomainConfig
  collection_id?: number;  // Zotero Collection id (Task 3)
  last_mining_run_id?: string;
  last_mining_at?: number;
  created_at: number;
  updated_at: number;
  entityCount?: number;
  relationCount?: number;
  paperCount?: number;
}

export interface DomainEntity {
  id: number;
  entity_type: EntityType;
  name: string;
  aliases: string;         // JSON string[]
  description: string;
  domain_id: string;
  domain_name: string;
  metadata: string;        // JSON, per-entity-type fields
  confidence: number;
  relevance_score: number;
  mention_count: number;
  related_item_ids: string; // JSON number[]
  is_in_library: number;    // 0 | 1
  source: EntitySource;
  source_urls: string;      // JSON string[]
  source_queries: string;   // JSON string[]
  last_active_at: number | null;
  created_at: number;
  updated_at: number;
}

export interface EntityRelation {
  id: number;
  source_type: EntityType;
  source_name: string;
  target_type: EntityType;
  target_name: string;
  relation_type: RelationType;
  strength: number;
  evidence: string | null;
  domain_id: string;
  created_at: number;
}

export interface DomainActivity {
  id: number;
  domain_id: string;
  activity_type: string;
  title: string;
  description: string | null;
  importance: ActivityImportance;
  related_entity_ids: string; // JSON number[]
  timestamp: number;
  is_read: number; // 0 | 1
}

// ── JSON sub-types (stored as TEXT in DB) ──

export interface MiningProgress {
  phase: string;
  entitiesFound: number;
  queriesRun: number;
  startedAt: number;
}

/** Domain 自动跟踪频率。manual = 不自动（手动触发）。 */
export type FollowFrequency = 'manual' | 'daily' | '7days' | 'monthly' | '3months';

export interface DomainConfig {
  cronEnabled: boolean;
  cronSchedule: string;
  miningMode?: 'quick-scan' | 'deep-mining';
  followFrequency?: FollowFrequency;
}

/** Evidence types for entity provenance */
export type EvidenceType =
  | 'pdf-text'
  | 'webpage'
  | 'academic-search'
  | 'imported'
  | 'ai-reasoning';

/** A traceable evidence item supporting an entity */
export interface EntityEvidence {
  id: number;
  entity_id: number;
  domain_id: string;
  evidence_type: EvidenceType;
  source: string;
  title: string;
  parent_item_id: number | null;
  excerpt: string | null;
  confidence: 'high' | 'medium' | 'low';
  mining_run_id: string | null;
  created_at: number;
}

/** A mining run execution record */
export interface MiningRun {
  id: string;
  domain_id: string;
  run_type: 'initial' | 'incremental';
  mode: 'quick-scan' | 'deep-mining';
  status: 'running' | 'completed' | 'failed';
  entities_found: number;
  entities_updated: number;
  evidence_added: number;
  started_at: number;
  completed_at: number | null;
  error: string | null;
}

// ── Per-entity-type metadata (stored in metadata JSON column) ──

export interface ResearcherMetadata {
  affiliation?: string;
  hIndex?: number;
  researchTopics?: string[];
  homepage?: string;
  googleScholar?: string;
  orcid?: string;
}

export interface JournalMetadata {
  issn?: string;
  publisher?: string;
  impactFactor?: number;
  category?: string;
  rssUrl?: string;
}

export interface TechnologyMetadata {
  category?: string;
  maturityLevel?: string;
  alternatives?: string[];
  relatedTools?: string[];
}

export interface LabMetadata {
  parentInstitution?: string;
  pi?: string;
  members?: string[];
  homepage?: string;
}

export interface InstitutionMetadata {
  country?: string;
  type?: string;
  departments?: string[];
}

export interface CompanyMetadata {
  industry?: string;
  size?: string;
  products?: string[];
  funding?: string;
}

export interface ConferenceMetadata {
  frequency?: string;
  nextDate?: string;
  location?: string;
  acceptanceRate?: number;
  CCF?: string;
}

export interface FundingAgencyMetadata {
  country?: string;
  totalBudget?: string;
  focusAreas?: string[];
}

export interface DatasetMetadata {
  size?: string;
  format?: string;
  license?: string;
  benchmarkFor?: string[];
}

export interface OpenSourceProjectMetadata {
  language?: string;
  stars?: number;
  maintainers?: string[];
  repoUrl?: string;
}

export interface KeyPaperMetadata {
  doi?: string;
  year?: number;
  citations?: number;
  venue?: string;
  isInLibrary?: boolean;
}

export interface PatentMetadata {
  patentNumber?: string;
  jurisdiction?: string;
  assignee?: string;
}

export interface StandardMetadata {
  organization?: string;
  version?: string;
  status?: string;
}

export interface RegulationMetadata {
  jurisdiction?: string;
  regulatoryBody?: string;
  effectiveDate?: string;
}

export interface GrantMetadata {
  deadline?: string;
  amount?: string;
  programCode?: string;
}

// ── API payload types ──

export interface CreateDomainPayload {
  name: string;
  seedKeywords?: string[];
  seedPaperIds?: number[];
  scope?: string;
}

export interface UpdateDomainPayload {
  name?: string;
  seed_keywords?: string;
  seed_paper_ids?: string;
  scope?: string;
  status?: DomainStatus;
  mining_progress?: string;
  config?: string;
  last_mining_run_id?: string;
  last_mining_at?: number;
}

export interface AddEntityPayload {
  domainId: string;
  entityType: EntityType;
  name: string;
  description: string;
  metadata?: Record<string, any>;
  relatedItemIds?: number[];
  aliases?: string[];
  source?: string;
}

export interface UpdateEntityPayload {
  name?: string;
  description?: string;
  metadata?: string;
  confidence?: number;
  relevance_score?: number;
  related_item_ids?: string;
  is_in_library?: number;
  source?: string;
  source_urls?: string;
  source_queries?: string;
}

export interface EntityGraph {
  nodes: Array<{ id: string; type: EntityType; name: string; confidence: number }>;
  edges: Array<{ source: string; target: string; relation_type: RelationType; strength: number }>;
}

export interface LibraryCheckResult {
  name: string;
  itemIds: number[];
  isInLibrary: boolean;
}

// ── Pagination ──

export interface PaginatedResult<T> {
  items: T[];
  total: number;
  page: number;
  pageSize: number;
}

// ── Coverage Matrix (C18 Discovery dimension) ──

/**
 * Discovery coverage matrix — domain × entity_type grid of entity counts.
 *
 * Mirrors the Brain CoverageMatrix concept but with entity_type columns
 * (person/organization/venue/work/method/funding/policy) instead of
 * abstraction levels. Together with the Brain matrix, it gives a full
 * metacognitive heatmap: Brain = conceptual depth, Discovery = breadth
 * of tracked real-world entities per research domain.
 */
export interface DiscoveryCoverageCell {
  count: number;
  avgConfidence: number; // 0-1, mean confidence of entities in this cell
}

export interface DiscoveryCoverageMatrix {
  /** Domain labels (rows), sorted by total entity count desc. */
  domains: string[];
  /** Entity type labels (columns), normalized to the 7 base types. */
  entityTypes: string[];
  /** cells[domainIndex][typeIndex] — always present (zero-filled). */
  cells: DiscoveryCoverageCell[][];
  /** Per-domain total entity count, parallel to domains[]. */
  domainTotals: number[];
  /** Per-type total across all domains, parallel to entityTypes[]. */
  typeTotals: number[];
  totalEntities: number;
}