/**
 * Deep Research - Type Definitions
 *
 * Data structures for the autonomous deep research mode (Tongyi DeepResearch architecture).
 */

import type { AgentAction } from "../../types/agent";

/** Status of a research session */
export type ResearchStatus = 'planning' | 'executing' | 'completed' | 'failed' | 'cancelled' | 'paused';

/** A section in the final report */
export interface ReportSection {
  title: string;
  content: string;
  citations: number[];
}

/** A bibliography entry */
export interface BibliographyEntry {
  itemId?: number;
  noteId?: number;
  /**
   * Layer 1: Zotero-runtime navigation. A markdown link such as
   * `[Title](zotero://select?itemId=N)` — required for in-Zotero reading &
   * jumping to the item. MUST be preserved; do not delete.
   */
  citation: string;
  /** Evidence type for non-citation entries (pdf-text, deep-search, etc.) */
  type?: string;
  /** Brief excerpt for context */
  excerpt?: string;

  // ---- Layer 2: open-format bibliographic metadata (portable, Zotero-independent) ----
  // Populated in buildResult for entries with a resolvable parentItemId. All optional
  // so that old persisted sessions (and non-academic/webpage entries) stay valid.
  /** Authors as a display string, e.g. "Smith, J.; Doe, A." */
  author?: string;
  /** Publication year as a string (preserves original formatting). */
  year?: string;
  /** Raw item title (unlinked, machine-readable). */
  title?: string;
  /** Journal / publication name. */
  journal?: string;
  /** DOI, e.g. "10.1234/example". */
  doi?: string;
  /** Public URL (publisher page, preprint, etc.). */
  url?: string;
  /** Full BibTeX entry string (for LaTeX / long-term archival). */
  bibtex?: string;
  /** CSL-JSON object (for Pandoc / other CSL processors). */
  csljson?: Record<string, any>;
}

/**
 * Per-dimension coverage data — the structured counterpart to the
 * `[Coverage] ...` warning string produced by checkDimensionCoverage.
 * Surfaced via ResearchReport.dimensionCoverage for the frontend radar chart.
 *
 * `covered` = >=1 cited item title matched the dimension;
 * `matchCount` = how many cited items matched (depth signal).
 */
export interface DimensionCoverageEntry {
  dimension: string;
  covered: boolean;
  matchCount: number;
}

/** Aggregated coverage snapshot produced by checkDimensionCoverage. */
export interface DimensionCoverageSnapshot {
  dimensions: DimensionCoverageEntry[];
  coveredCount: number;
  totalCount: number;
  ratio: number;
  threshold: number;
  /** Source-tier breakdown of all cited items (for evidence map UI). Optional. */
  sourceTiers?: { primary: number; secondary: number; tertiary: number };
}

/**
 * Serializable hypothesis node for ResearchReport.hypothesisTree.
 * Mirrors the runtime HypothesisNode (pipeline/HypothesisTree.ts) minus
 * phaseSnapshot (bulky, internal-only) — keeps only what helps the user
 * understand which hypotheses were explored and their evidence/confidence.
 *
 * Type lives here (not in pipeline/) to avoid a research → pipeline cycle.
 */
export interface ReportHypothesisNode {
  id: string;
  parentId: string | null;
  hypothesis: string;
  status: 'active' | 'abandoned' | 'completed';
  evidenceIds: number[];
  confidence: number;
  createdAtPhase: string;
  createdAt: number;
  children: string[];
}

/** Serializable hypothesis tree snapshot (rootId + nodes, no internal counters). */
export interface ReportHypothesisTree {
  rootId: string;
  activeNodeId: string;
  nodes: ReportHypothesisNode[];
}

/** Final research report */
export interface ResearchReport {
  sessionId: string;
  title: string;
  sections: ReportSection[];
  bibliography: BibliographyEntry[];
  summary: string;
  fullContent: string;
  confidence: number;
  generatedAt: number;
  warnings?: string[];
  /**
   * CSL style id used to render this report's in-text citations and
   * bibliography (e.g. "apa", "gb7714-2015-numeric"). Per-document override;
   * falls back to the global `research.citationStyle` pref, then "apa".
   * Optional for backward compatibility with reports predating this field.
   */
  citationStyle?: string;
  /**
   * Per-dimension coverage snapshot — structured counterpart to the
   * `[Coverage]` warning string. Present when the research-task pipeline
   * ran CoverageCheck. Consumed by the frontend to render a coverage radar.
   * Optional for backward compatibility with reports predating this field.
   */
  dimensionCoverage?: DimensionCoverageSnapshot;
  /**
   * Serializable hypothesis tree snapshot — preserves which hypotheses were
   * explored (fork/abandon/complete), their evidence links, and confidence.
   * Present when the research-task pipeline maintained a HypothesisTree with
   * >1 node (forks explored). Without this, hypothesis evolution is lost when
   * the pipeline session ends. Optional for backward compatibility.
   */
  hypothesisTree?: ReportHypothesisTree;
  /**
   * Paper Anatomy: count of Toulmin arguments extracted during the pipeline.
   * Present when the toulmin-args prompt block was processed. Optional.
   */
  toulminArgCount?: number;
  /**
   * Paper Anatomy: count of uncertainty signals detected during the pipeline.
   * Present when the uncertainty-signals prompt block was processed. Optional.
   */
  uncertaintySignalCount?: number;
  /**
   * Paper Anatomy: errors from claim/argument/uncertainty linking.
   * Non-empty when any layer failed to link its data (non-blocking).
   */
  evidenceErrors?: string[];
}

/** Research session stored in MemoryStore */
export interface ResearchSession {
  sessionId: string;
  question: string;
  status: ResearchStatus;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  config?: ResearchConfig;
  error?: string;
  /** Zotero collection ID for this research session */
  researchCollectionId?: number;
  /** Sub-collection ID for evidence notes and report */
  subCollectionId?: number;
  /** Last completed phase (0=not started, 1-5=phase completed) */
  currentPhaseIndex?: number;
  /** Final report (populated when status is 'completed') */
  report?: ResearchReport | null;
}

/** Configuration for starting a research session */
export interface ResearchConfig {
  question: string;
  /** Refined research scope from shallow research phase */
  scope?: string;
  /** User-specified constraints from shallow research phase */
  constraints?: string;
  collectionId?: number;
  selectedItems?: number[];
  maxPapers?: number;
  timeoutMinutes?: number;
  /** Human-readable topic name (optional, shown in UI) */
  topicName?: string;
  /** User-provided keywords for the research topic */
  keywords?: string[];
  /** Academic field / domain label */
  field?: string;
  /** Parent domain ID when launched from Domain Following */
  parentDomainId?: string;
  /** Parent domain name for UI display */
  parentDomainName?: string;
}

/** Result returned by ResearchOrchestrator */
export interface ResearchResult {
  sessionId: string;
  report: ResearchReport | null;
  critique: null;
  cancelled?: boolean;
  paused?: boolean;
  phaseStateLost?: boolean;
  rejected?: string;
}

/** Phase names for multi-stage research */
export type ResearchPhaseName = "exploration" | "deep-dive" | "outline" | "writing" | "review";

/** Phase metadata for progress display */
export interface ResearchPhaseInfo {
  name: ResearchPhaseName;
  index: number;
  total: number;
  /** Sub-task index (dimension for deep-dive, section for writing) */
  subIndex?: number;
  subTotal?: number;
}

/** Progress event from deep research */
export interface ResearchProgressEvent {
  stage: "researching" | "summarizing" | "done" | "error";
  type: "detail" | "iteration" | "stage" | "phase";
  detail: string;
  iteration?: number;
  /** Raw status code (e.g. "executing", "responding") for i18n in UI layer */
  statusCode?: string;
  /** Approximate tool call count for current phase */
  toolCallCount?: number;
  /** Phase info for multi-stage research progress */
  phase?: ResearchPhaseInfo;
  /** Dimension titles (sent when Phase 2 starts) */
  dimensions?: string[];
  /** Section titles (sent when Phase 4 starts) */
  sections?: string[];
  /** Per-subtask durations (ms) — undefined if not yet completed */
  dimensionsDurations?: (number | undefined)[];
  sectionsDurations?: (number | undefined)[];
  /** Research session ID */
  sessionId?: string;
}

/** Evidence confidence level based on source quality */
export type EvidenceConfidence = 'high' | 'medium' | 'low';

/** Evidence entry metadata (shared with EvidenceStore) */
export interface EvidenceEntry {
  noteId: number;
  type: "pdf-text" | "webpage" | "academic-search" | "section-draft" | "deep-search" | "imported" | "evidence-index";
  source: string;
  parentItemId?: number;
  title: string;
  /** Section index (1-based), only for section-draft entries */
  index?: number;
  /** Brief excerpt of content (first 300 chars), for manifest display and citation verification */
  excerpt?: string;
  /** Auto-assigned evidence confidence based on source quality */
  confidence?: EvidenceConfidence;
}

/** Accumulated learnings from search/reading iterations for cross-dimension feedback */
export interface LearningsEntry {
  /** Search query that produced good results */
  query: string;
  /** Tool that found this (search-web, search-online-papers, search-library) */
  source: string;
  /** Brief description of what was found */
  finding: string;
  /** Which dimension produced this (index in dimensions array, -1 for Phase 1) */
  dimensionIndex: number;
}

/** Persisted phase state for session resumption */
export interface ResearchPhaseState {
  sessionId: string;
  phase1Content: string;
  phase2Summaries: string[];
  dimensions: string[];
  outline: string;
  sections: Array<{ title: string; content: string }>;
  sectionDrafts: string[];
  /** Zotero note IDs for section drafts — persisted across sessions */
  sectionDraftNoteIds: number[];
  currentPhaseIndex: number;
  currentSubIndex: number;
  evidenceEntries: EvidenceEntry[];
  /** Serialized EvidenceStore state (entries + archived dedup keys) for fine-grained checkpointing */
  evidenceSerialized?: string;
  allActions: AgentAction[];
  learnings?: LearningsEntry[];
}
