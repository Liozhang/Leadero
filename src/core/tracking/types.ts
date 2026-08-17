/**
 * Unified Tracking — Type definitions.
 *
 * Shared across EntityStore / EventStore / ThemeStore / TrackingScheduler.
 * Distinct from `types/discovery.ts` EntityType: tracking's EntityKind includes
 * 'item' (Zotero Item) as a first-class kind, and strategies are a multi-source
 * array on the entity itself (not a single domain-scoped type).
 *
 * @module core/tracking/types
 */

// ── Entity ──

/**
 * Tracked subject kind. 'item' holds a Zotero itemId in metadata.zoteroItemId;
 * other kinds are discovered entities (researcher, institution, dataset, ...).
 * 'custom' covers user-defined tracking targets without a predefined category.
 */
export type EntityKind =
  | 'item'           // a Zotero Item tracked by URL content change
  | 'person'         // researcher / author (tracked via ORCID/OpenAlex)
  | 'organization'   // institution (OpenAlex institution)
  | 'venue'          // publication venue (journal/conference)
  | 'work'           // dataset / software / patent / specific work
  | 'method'         // methodology (typically NOT trackable — no external ID)
  | 'topic'          // saved search query, watched for new matches
  | 'custom';        // user-defined

export type EntityStatus = 'idle' | 'active' | 'error' | 'paused';

export interface TrackedEntity {
  id: number;
  kind: EntityKind;
  name: string;
  aliases?: string[];
  description?: string;
  /** Arbitrary JSON. For kind='item', holds zoteroItemId. */
  metadata?: Record<string, any>;
  /** Multi-source fallback strategies. Empty array = nothing to track. */
  strategies: TrackingStrategy[];
  status: EntityStatus;
  lastActiveAt?: number;
  /** Provenance: 'ai' (discovered), 'manual' (user), 'resolver' (ID-resolved). */
  source: string;
}

// ── Tracking Strategy ──

export type TrackingSource =
  // built-in
  | 'url'                        // any webpage (Translator/Scrape backend)
  | 'github'                     // repo releases
  | 'orcid'                      // researcher publications (ORCID API)
  | 'openalex_author'            // researcher publications (OpenAlex)
  | 'openalex_institution'       // institution publications (OpenAlex)
  | 'openalex_venue'             // journal/conference new articles (OpenAlex works by source)
  | 'arxiv'                      // preprint feed (phase 2)
  | 'semantic_scholar'           // paper search feed (phase 2)
  | 'semantic_scholar_citations' // citation count monitoring (phase 2 E3)
  | 'patent'                     // patent registry (phase 2)
  | 'rss'                        // generic RSS/Atom feed (phase 2)
  | 'pypi'                       // PyPI package releases
  | 'huggingface'                // HuggingFace model/dataset updates
  | 'clinicaltrials'             // ClinicalTrials.gov status changes
  | 'library_watch'              // local-library watchers (retractions / group digest)
  // user-defined
  | 'custom'                     // parameterized (url + selector + detector)
  | 'llm';                       // declarative semantic detection (phase 3)

export type DetectorType =
  | 'content_hash'               // full-text hash diff (built-in, zero cost)
  | 'metadata_diff'              // metadata field diff (built-in)
  | 'incremental'                // cursor-based new items (new publications)
  | 'release_tags'               // GitHub release tags
  | 'llm';                       // declarative semantic judgment (agent sandbox)

export type TrackingFrequency = 'hourly' | 'daily' | 'weekly' | 'monthly';

export interface TrackingStrategy {
  id: string;                    // strategy instance id
  source: TrackingSource;
  /** Stable identifier within the source (URL, ORCID iD, OpenAlex id, ...). */
  identifier: string;
  detector: DetectorType;
  /** detector='llm' semantic prompt; ignored otherwise. */
  detectorPrompt?: string;
  /** source='url'/'custom': CSS selector to scope the watched region. */
  selector?: string;
  schedule: TrackingFrequency;
  /** Fallback order / authority ranking (lower = higher priority). */
  priority: number;
  enabled: boolean;
  /** Incremental cursor (e.g. lastSeenDate). */
  lastSync?: { at: number; cursor: string };
  isCustom?: boolean;
}

// ── Tracking Event ──

export type ChangeType =
  | 'new_publication'            // researcher/institution new paper
  | 'content'                    // webpage content hash changed
  | 'metadata'                   // metadata field changed
  | 'release'                    // GitHub new release
  | 'new_citations'              // new citations to a monitored paper
  | 'retraction'                 // a library paper was retracted
  | 'semantic'                   // llm-detected meaningful change
  | 'custom'                     // user-defined detector
  | 'rate_limited';              // backend hit API rate limit (e.g. S2 429)

export type Importance = 'high' | 'medium' | 'low';

export interface FieldChange {
  field: string;
  from: string;
  to: string;
}

export interface TrackingEvent {
  id: string;
  entityId: number;
  /** Index into entity.strategies that produced this event. */
  strategyIdx: number;
  changeType: ChangeType;
  summary: string;
  /** Structured payload: fieldChanges, releaseTags, paper metadata, ... */
  detail?: {
    fieldChanges?: FieldChange[];
    releaseTags?: string[];
    paper?: {
      title: string;
      doi?: string;
      year?: number;
      journalName?: string;
      citationCount?: number;
      url?: string;
      publicationDate?: string;
    };
    /** Batch payloads (new publications / new citing papers) — UI renders a list. */
    papers?: {
      title: string;
      doi?: string;
      year?: number;
      journalName?: string;
      citationCount?: number;
      url?: string;
      publicationDate?: string;
    }[];
    sources?: string[];          // which sources reported (multi-source dedup)
    conflict?: boolean;          // multi-source disagreement
  };
  detectedAt: number;
  importance: Importance;
  read: boolean;
  /** Consumed by research backflow? (injectIncrementalEvidence anchor) */
  digested: boolean;
}

// ─────────────────────────────────────────────────────────────────────
// @deprecated Legacy Item-Tracker types.
//
// These back the soon-to-be-retired ChangeTracker / TrackingStore, which T5
// (TrackingScheduler) replaces. They are kept here only so the legacy modules
// still compile during the phase-1 transition. New code MUST NOT use them.
//
// TrackingFrequency / ChangeType / FieldChange above are reused by legacy code
// (the new ChangeType is a superset of the legacy 'metadata'|'content'|'release',
// so legacy assignments stay type-safe).
// ─────────────────────────────────────────────────────────────────────

/** @deprecated legacy — replaced by TrackedEntity + TrackingStrategy */
export type MonitoringMode = 'active' | 'passive';

/** @deprecated legacy — replaced by TrackedEntity (kind='item', metadata.zoteroItemId) */
export interface TrackedItem {
  itemId: number;
  schedule: string;
  frequency: TrackingFrequency;
  lastHash: string;
  lastContent: string;
  lastSeenUrl: string;
  lastChecked: number;
  changeCount: number;
  monitoringMode: MonitoringMode;
  createdAt: number;
  updatedAt: number;
}

/** @deprecated legacy — replaced by TrackingEvent */
export interface ItemChangeEvent {
  id: string;
  itemId: number;
  detectedAt: number;
  changeType: ChangeType;
  oldHash: string;
  newHash: string;
  fieldChanges?: FieldChange[];
  releaseTags?: string[];
  read: boolean;
}

/** @deprecated legacy */
export interface TrackItemInput {
  itemId: number;
  mode?: MonitoringMode;
  frequency?: TrackingFrequency;
}

/** @deprecated legacy */
export interface ListTrackedItemsFilter {
  mode?: MonitoringMode;
  itemType?: string;
  hasUnreadChanges?: boolean;
  limit?: number;
}

/** @deprecated legacy */
export interface ListItemChangesFilter {
  itemId?: number;
  changeType?: ChangeType;
  unreadOnly?: boolean;
  limit?: number;
  offset?: number;
  from?: number;
  to?: number;
}
