/**
 * Pipeline Engine — Type Definitions
 *
 * Generic pipeline orchestration for multi-phase autonomous tasks.
 * Extracted from ResearchOrchestrator patterns.
 */

import type { AgentAction } from '../../types/agent';

// ── Status ──

export type PipelineStatus = 'planning' | 'executing' | 'paused' | 'completed' | 'failed' | 'cancelled';

// ── Temporal Mode ──

/** Task = one-shot research report; Project = persistent entity graph */
export type TemporalMode = 'task' | 'project';

// ── Evidence Adapter ──

export interface EvidenceAdapter {
  /** Archive a tool result as evidence */
  archive(toolName: string, args: any, result: any, success: boolean,
           opts?: { entityIds?: number[] }): void;
  /** Flush pending evidence to storage */
  flush(): Promise<void>;
  /** Get human-readable summary of archived evidence */
  getManifestSummary(len?: number): string;
  /** Serialize adapter state for checkpoint persistence */
  serialize(): string;
  /** Restore adapter state from checkpoint */
  deserialize(s: string): void;
  /** Cancel pending operations */
  cancel(): void;
  /** Archive papers from pre-search pipeline, grouped by domain */
  archiveBatchFromPipeline(papers: any[], query?: string): void;
  /** Archive full text for high-scoring papers */
  archiveFullTexts(papers: any[]): void;
  /** Collect a pipeline search query */
  collectPipelineQuery(tool: string, query: string, metadata?: any): void;
  /** Archive a section draft as Zotero note */
  archiveSectionDraft(index: number, title: string, content: string, contentHtml?: string): Promise<number | null>;
  /** Archive all collected search keywords as a final note */
  archiveAllCollectedKeywords(query: string): Promise<number | null>;
  /** Set the current phase label for evidence categorization */
  setPhaseLabel(label: string, dimension?: string): void;
  /** Get all evidence entries */
  getEntries(): any[];
}

// ── Dimension Proposal ──

/** A dimension discovered by AI or defined by user for a research domain */
export interface DimensionProposal {
  /** Stable slug (e.g., "leading-researchers", "clinical-trials") */
  id: string;
  /** Display name */
  label: string;
  /** Maps to one of 7 base types or 'custom' */
  suggestedEntityType: string;
  /** Search query template (use {domain} as placeholder) */
  sampleQuery: string;
  /** Priority: 1 (must investigate) | 2 (recommended) | 3 (optional) */
  priority: 1 | 2 | 3;
  /** Optional sub-types hint (tells AI what entity types to look for within this dimension) */
  subTypes?: string[];
  /** Why this dimension was proposed (recorded from the proposing agent) */
  rationale?: string;
  /** Where this dimension came from */
  origin: 'hardcoded' | 'ai-discovered' | 'user-custom';
  /**
   * Per-domain validation standards (P3-#17).
   *
   * When any dimension in a domain carries these standards, the registry
   * aggregates them (strictest wins) and the research-task qualityGate uses
   * them to parameterize CoverageCheck / CitationBalanceCheck. Domains
   * without validationStandards fall back to defaults — backward compatible.
   */
  validationStandards?: DimensionValidationStandards;
}

/**
 * Per-domain validation standards attached to a DimensionProposal (P3-#17).
 *
 * Different academic domains demand different evidence quality: a clinical
 * trial review needs stronger sourcing than a literature survey. These
 * fields let a domain tune the quality gate's strictness.
 */
export interface DimensionValidationStandards {
  /** Minimum evidence entries required for adequate coverage (default: 3) */
  minEvidenceCount?: number;
  /** Minimum confidence level required (default: 'medium') */
  minConfidence?: 'high' | 'medium' | 'low';
  /** Whether citation balance checks are strict (default: false) */
  strictCitationBalance?: boolean;
  /**
   * Coverage ratio threshold (0-1). Sections whose cited items cover fewer
   * dimensions than this ratio trigger a CoverageCheck warning.
   * Default: 0.5.
   */
  coverageThreshold?: number;
}

/**
 * Resolved validation standards (no optional fields). Returned by
 * DimensionRegistry.getValidationStandards with defaults filled in.
 */
export interface ResolvedValidationStandards {
  minEvidenceCount: number;
  minConfidence: 'high' | 'medium' | 'low';
  strictCitationBalance: boolean;
  coverageThreshold: number;
}

// ── Phase Definition (declarative) ──

export interface PhaseDefinition {
  /** Unique phase ID within pipeline (e.g. "exploration", "extract", "trace") */
  id: string;
  /** Display label for UI */
  label: string;
  /** kebab-case tool IDs whitelisted for this phase (must match AgentEngine filter) */
  allowedTools: string[];
  /** PromptTemplateManager key for system prompt */
  systemPromptKey?: string;
  /** Fallback system prompt when template is not found */
  fallbackPrompt: string;
  /** Disable force synthesis at 95% context limit (research phases want this) */
  disableForceSynthesis?: boolean;
  /** Disable AgentEngine's built-in citation verification (research preset needs its own).
   *
   * Aggregate kill-switch: when true, all three verification layers are skipped.
   * Granular per-layer overrides below take precedence when defined; otherwise
   * fall back to this aggregate. Mirrors AgentInput's semantics.
   *
   * IMPORTANT: In pipeline context, this defaults to `true` (PipelinePhaseRunner
   * line 756, PipelineSubTaskRunner line 114). Verification is performed
   * post-hoc in buildResult via verifyCitations() (3-tier R9/P1/R10), not by
   * AgentEngine's generic verifier. When a phase needs AgentEngine verification
   * (e.g. review phase's MetadataVerifier), keep `disableVerification: true`
   * and set `disableMetadataVerification: false`. */
  disableVerification?: boolean;
  /** Per-layer overrides forwarded to AgentEngine. See AgentInput docs. */
  disableCitationVerification?: boolean;
  disableClaimVerification?: boolean;
  disableMetadataVerification?: boolean;
  /** Idle timeout override in ms (default: 600000 = 10min for pipeline phases) */
  idleTimeoutMs?: number;
  /** Whether this phase has sequential sub-tasks (dimensions, sections, papers) */
  hasSubTasks?: boolean;
  /** Max sub-tasks to prevent unbounded loops */
  maxSubTasks?: number;
  /** Pause for user confirmation before starting this phase */
  pauseBefore?: boolean;
  /** Pause for user confirmation after completing this phase */
  pauseAfter?: boolean;
  /** Token budget for this phase (optional, inherited from pipeline if unset) */
  tokenBudget?: number;
  /**
   * Soft quality gate — runs after phase completion.
   * Returns warning strings (empty array = pass). Does NOT block pipeline.
   */
  qualityGate?: (state: RunState) => string[];
  /**
   * Optional loop config for iterative self-improvement. Two levels:
   *   'phase'   — re-execute entire phase (e.g. outline self-review)
   *   'subtask' — re-execute each sub-task independently (e.g. section self-review)
   */
  loop?:
    | {
        level: 'phase';
        maxIterations: number;
        /** Receives writable mutable for stagnation tracking */
        shouldContinue: (output: any, mutable: Record<string, any>) => boolean;
      }
    | {
        level: 'subtask';
        maxIterations: number;
        /** Receives writable mutable for stagnation tracking */
        shouldContinue: (draftOutput: string, subTask: SubTaskDef, mutable: Record<string, any>) => boolean;
      };
  /**
   * Stagnation detection thresholds for sub-task execution.
   * When a sub-task gains fewer learnings and discovers fewer entities than
   * these minima, the runner records a warning and injects a wrap-up
   * intervention into the next self-review loop iteration.
   */
  stagnationThreshold?: {
    /** Minimum learnings gained to avoid stagnation flag (default: 2) */
    minLearnings?: number;
    /** Minimum entities discovered to avoid stagnation flag (default: 1) */
    minEntities?: number;
  };
  /**
   * Run this phase's sub-tasks concurrently instead of sequentially.
   *
   * When true, PipelineSubTaskRunner creates ONE AgentEngine per sub-task
   * (bypassing the shared engine's executionLock so the sub-tasks actually run
   * in parallel), gives each sub-task an isolated mutable bag, and merges the
   * bags back into the shared state after all settle. The shared evidence store
   * is serialized via an async mutex; the research graph tracker receives an
   * explicit dimensionIndex per sub-task instead of reading a process-global.
   *
   * Only safe for phases whose sub-tasks are mutually independent. Investigation
   * qualifies (each dimension is an independent deep dive). Section-writing does
   * NOT (inter-section continuity via prevDraftEnding + shared _readItemIds).
   *
   * Default false — opt-in per phase. Also gated by the
   * `research.investigationParallel` preference for runtime rollback.
   */
  parallel?: boolean;
  /**
   * Whitebox HITL interrupt policy for this phase.
   *
   * When specified, overrides the default policy (write tools + sub-agent
   * dispatch always interrupt; everything else auto-approves).
   *
   * - `require`: tool names that MUST trigger an interrupt, even if they would
   *   normally auto-approve (e.g. `["search-online", "read-pdf"]`).
   * - `allow`: tool names that should NEVER trigger an interrupt, even if they
   *   would normally require approval (e.g. `["zotero-add-note"]` to auto-approve
   *   a known-safe write).
   *
   * Both arrays are additive: the default policy still applies to tools not
   * listed in either array.
   */
  interruptTools?: {
    require?: string[];
    allow?: string[];
  };
}

// ── Pipeline Definition (declarative) ──

export interface PipelineDefinition {
  /** Pipeline type identifier (e.g. "research", "literature-scan", "citation-trace") */
  type: string;
  /** Display name */
  label: string;
  /** Description for UI */
  description: string;
  /** Ordered phase definitions */
  phases: PhaseDefinition[];
  /** Token budget for the entire pipeline */
  tokenBudget?: number;
}

// ── Sub-task ──

export interface SubTaskDef {
  id: string;
  label: string;
  payload: Record<string, any>;
}

// ── Pipeline Config (runtime input) ──

export interface PipelineConfig {
  question: string;
  scope?: string;
  constraints?: string;
  collectionId?: number;
  selectedItems?: number[];
  maxItems?: number;
  timeoutMinutes?: number;
  /** Research project metadata (flattened from params for direct access) */
  topicName?: string;
  keywords?: string[];
  field?: string;
  parentDomainId?: string;
  parentDomainName?: string;
  addedToDomainId?: string;
  /** Snapshot of AI model used for this session (captured at start) */
  modelId?: string;
  /** Pipeline-specific parameters */
  params?: Record<string, any>;
}

// ── RunState (in-memory during execution) ──

export interface RunState {
  sessionId: string;
  definition: PipelineDefinition;
  config: PipelineConfig;
  /** EvidenceStore instance — presets can call archiveIfNeeded / serialize directly */
  evidenceStore: any; // EvidenceStore — typed as any to avoid circular import
  /** Structured output from each completed phase */
  phaseOutputs: Record<string, any>;
  /** phaseId → subIndex → output content (index assignment, not push, for resume safety) */
  subTaskOutputs: Record<string, Record<number, string>>;
  /** Action log (truncated to 200 entries on checkpoint save) */
  actionLog: AgentAction[];
  /** Progress report function (updates Zotero status bar + frontend) */
  report: (detail: string, iteration?: number, extra?: Record<string, any>) => void;
  /** Progress event callback for frontend UI */
  onProgress?: (event: PipelineProgressEvent) => void;
  /** Zotero progress queue ID */
  queueId: string;
  /** Output collection ID (set by preset.beforePipeline) */
  outputCollectionId?: number;
  /** Sub-collection ID (preset-managed) */
  subCollectionId?: number;
  /** Mutable sub-index tracker (shared between engine and preset) */
  subIndexTracker: { value: number };
  /**
   * Pipeline-specific mutable state — presets read/write freely, engine only
   * serializes/deserializes via JSON for checkpoint persistence.
   *
   * Convention: only store JSON-compatible values.
   * Use Array instead of Set (convert in hooks as needed).
   * Module singletons (e.g. graphTracker) live in preset closures, not here.
   */
  mutable: Record<string, any>;
  /**
   * Runtime-only AgentEngine reference — NOT serialized (excluded from buildPhaseState).
   * Used by quality gates and stagnation detectors.
   */
  runtimeAgent?: any;
}

// ── Phase Context (passed to hooks) ──

export interface PhaseContext {
  config: PipelineConfig;
  phase: PhaseDefinition;
  phaseOutputs: Readonly<Record<string, any>>;
  subTaskOutputs: Readonly<Record<string, Record<number, string>>>;
  evidenceManifest: string;
  /** Read-only view of pipeline-specific mutable state
   *
   * NOTE: The `Readonly` annotation is aspirational. Phase hooks sometimes cast
   * it away to write transient flags (_outlineSections, _stagnationWarnings,
   * _cognitiveResumeInjected, etc.). The type documents the intended access
   * pattern; the casts are a deliberate pragmatic exception for flags that
   * don't need to survive serialization. */
  mutable: Readonly<Record<string, any>>;
}

// ── Phase Hooks (preset-provided per phase) ──

export interface PhaseHooks {
  /** Build the user message for this phase / sub-task execution */
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef) => string | Promise<string>;
  /** Parse AgentEngine output into structured data and optional sub-tasks */
  parseOutput: (content: string, ctx: PhaseContext) => {
    output: any;
    subTasks?: SubTaskDef[];
  };
  /** Called after a phase completes, before checkpoint save */
  onPhaseComplete?: (output: any, state: RunState) => Promise<void>;
  /**
   * Called after a phase's first execution AND after each phase-loop iteration,
   * BEFORE the loop's `shouldContinue` is evaluated.
   *
   * Use this for logic that must populate state.mutable BEFORE the loop decides
   * whether to iterate (e.g. review's cross-soul assessment that sets
   * `_revisionContext`). If omitted, the loop runs exactly as before.
   *
   * Distinct from onPhaseComplete (which runs ONCE after the whole loop ends):
   * onPhasePreLoop runs N+1 times (once per execute) and must be idempotent
   * across re-runs on different outputs.
   */
  onPhasePreLoop?: (output: any, state: RunState) => Promise<void>;
  /** Called before each sub-task within a phase executes */
  onSubTaskStart?: (subIndex: number, subTask: SubTaskDef, state: RunState) => void | Promise<void>;
  /** Called after each sub-task within a phase completes */
  onSubTaskComplete?: (subIndex: number, subTask: SubTaskDef, output: string, state: RunState) => void | Promise<void>;
  /**
   * Called after each tool execution within a phase.
   * Presets encapsulate: graphTracker updates, evidence archiving, learnings
   * extraction, brain triggers, readNoteIds tracking, etc.
   */
  onToolResult?: (
    toolName: string,
    args: any,
    result: string,
    success: boolean,
    state: RunState,
  ) => void;
  /** Build message for phase-level loop re-execution (iteration > 0) */
  buildLoopMessage?: (ctx: PhaseContext, previousOutput: string) => string | Promise<string>;
  /** Build message for subtask-level loop re-execution (iteration > 0) */
  buildSubTaskLoopMessage?: (ctx: PhaseContext, subTask: SubTaskDef, previousDraft: string) => string | Promise<string>;
  /**
   * Called ONCE before a parallel phase's sub-tasks are dispatched (only when
   * `phase.parallel === true`). Runs after sub-tasks are parsed but before any
   * sub-task's engine.execute / buildMessage.
   *
   * Use this to precompute phase-shared values that every parallel sub-task
   * needs identically (e.g. a shared semantic-evidence context that would
   * otherwise be recomputed N times, once per concurrent sub-task, racing on
   * a shared mutable flag). Store results on `state.mutable` — each sub-task's
   * isolation bag snapshots the mutable, so all sub-tasks inherit the cached
   * value without re-running the computation.
   *
   * No-op for serial phases (never called).
   */
  preParallel?: (state: RunState) => Promise<void>;
}

// ── Pipeline Preset ──

export interface PipelinePreset {
  definition: PipelineDefinition;
  /** phaseId → hooks mapping */
  hooks: Record<string, PhaseHooks>;
  /**
   * Pre-pipeline hook (corresponds to ResearchOrchestrator.startResearch setup).
   * Runs before AgentEngine creation. Can create Zotero collections, run pre-search, etc.
   */
  beforePipeline?: (config: PipelineConfig, sessionId: string) => Promise<{
    /** Pre-processing message prefix (prepended to Phase 1's buildMessage result) */
    preMessage?: string;
    /** Initial state for RunState.mutable */
    initialState?: Record<string, any>;
    /** Zotero collection ID for pipeline outputs */
    outputCollectionId?: number;
    /** Sub-collection ID for evidence notes */
    subCollectionId?: number;
  }>;
  /**
   * Post-init hook: runs AFTER RunState and EvidenceStore are created,
   * BEFORE the initial checkpoint save and the phase loop.
   *
   * Use for work that needs RunState.evidenceStore (e.g. research preset's
   * pre-search archiving) but must finish before Phase 1 starts.
   * Failures should be caught by the implementation (non-blocking).
   */
  afterInit?: (state: RunState) => Promise<void>;
  /**
   * Resume-only hook (called after state restoration, before phase loop restart).
   * Used for pipeline-specific state rebuild (e.g. graphTracker from actionLog).
   * NOT called on first start — only on resumePipeline().
   */
  onResume?: (state: RunState) => void | Promise<void>;
  /**
   * Runtime truncation callback (AgentEngine hit iteration limit / context overflow).
   * Called before checkpoint save and pause.
   */
  onTruncated?: (state: RunState, phaseIndex: number, subIndex: number) => void;
  /** Build the final pipeline result from accumulated state.
   *  opts.partial — when true, skip durable side effects (note creation, keyword
   *  archive, theme-cursor advance); used by the truncation path so the
   *  completion path runs them exactly once (M-P5-2). */
  buildResult: (state: RunState, opts?: { partial?: boolean }) => Promise<PipelineResult>;
}

// ── Pipeline Session (persisted to MemoryStore) ──

export interface PipelineSession {
  sessionId: string;
  pipelineType: string;
  question: string;
  status: PipelineStatus;
  createdAt: number;
  updatedAt: number;
  completedAt?: number;
  config?: PipelineConfig;
  error?: string;
  currentPhaseIndex?: number;
  currentSubIndex?: number;
  /** Zotero collection ID for this pipeline's outputs */
  outputCollectionId?: number;
  /** Sub-collection ID for evidence notes */
  subCollectionId?: number;
  result?: PipelineResult;
}

// ── Pipeline Phase State (checkpoint) ──

export interface PipelinePhaseState {
  sessionId: string;
  pipelineType: string;
  /** Structured output from each completed phase */
  phaseOutputs: Record<string, any>;
  /** phaseId → subIndex → output content */
  subTaskOutputs: Record<string, Record<number, string>>;
  /** Current phase index (0-based) for resume */
  currentPhaseIndex: number;
  /** Current sub-task index within the active phase */
  currentSubIndex: number;
  /** Serialized EvidenceStore state */
  evidenceSerialized?: string;
  /** Truncated action log for graph rebuild on resume */
  actionLog: AgentAction[];
  /** Pipeline-specific mutable state snapshot (JSON-serialized) */
  metadata: Record<string, any>;
  /**
   * Runtime-only mutable state that cannot be JSON-serialized (class instances,
   * Promises, Maps, Sets, circular refs). Preserved in-memory across checkpoints
   * but never written to MemoryStore. Merged back into state.mutable by
   * buildRunStateFromCheckpoint after resume.
   */
  runtimeMetadata?: Record<string, any>;
}

// ── Progress Event ──

export interface PipelineProgressEvent {
  sessionId?: string;
  pipelineType: string;
  stage: 'executing' | 'done' | 'error' | 'waiting_user' | 'paused';
  type: 'detail' | 'phase' | 'phase-complete' | 'subtask' | 'iteration';
  detail: string;
  /** i18n status code for UI layer */
  statusCode?: string;
  phase?: {
    id: string;
    name?: string;
    label: string;
    index: number;
    total: number;
    subIndex?: number;
    subTotal?: number;
    /** Wall-clock start time (ms since epoch) when this phase began running.
     *  Present on 'phase' events so the UI can show "running for X". */
    phaseStartTime?: number;
    /** Phase wall-clock duration (ms). Present on 'phase-complete' events. */
    duration?: number;
  };
  subTasks?: string[];
  iteration?: number;
  toolCallCount?: number;
  /** Quality gate warnings — surfaced to UI as soft notifications */
  warnings?: string[];
  /** Dimension/section labels for frontend subtask list display */
  dimensions?: string[];
  sections?: string[];
  /** Per-subtask durations (ms) — derived from _iterationSummaries; undefined if not yet completed */
  dimensionsDurations?: (number | undefined)[];
  sectionsDurations?: (number | undefined)[];
  /**
   * Semantic progress snapshot — emitted on iteration/subtask events.
   * Computed by PipelineProgressManager from RunState (pure read).
   * Optional: only present when pipeline emits semantic updates.
   */
  semanticProgress?: {
    evidenceCount: number;
    dimensionsDiscovered: number;
    dimensionsInvestigated: number;
    learningsCount: number;
    warningsCount: number;
    sectionsCompleted: number;
    sectionsTotal: number;
  };
  /**
   * Directional hint — high-level indicator of research health.
   * One of: on_track | exploring | narrowing | stuck | pivoting.
   */
  directionHint?: 'on_track' | 'exploring' | 'narrowing' | 'stuck' | 'pivoting';
  /** Human-readable explanation of directionHint (English; UI handles i18n). */
  directionDescription?: string;
  /**
   * Token usage snapshot for this event (phase/subtask/iteration level).
   * Populated by PipelinePhaseRunner / PipelineSubTaskRunner from agent.execute() result.usage.
   */
  usage?: {
    promptTokens: number;
    completionTokens: number;
    reasoningTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
  };
}

// ── Pipeline Result ──

export interface PipelineResult {
  sessionId: string;
  pipelineType: string;
  /** Structured output data from all phases */
  data: Record<string, any>;
  /** Human-readable report content (markdown) */
  reportContent?: string;
  /** Generated Zotero note IDs */
  noteIds?: number[];
  /** Confidence score (0-1) */
  confidence?: number;
  /** Quality gate warnings collected across all phases */
  warnings?: string[];
  /** True when pipeline was rejected at start (e.g. another session already running) */
  rejected?: boolean;
  /** True when pipeline was paused (user cancel or context truncation) */
  paused?: boolean;
  completedAt: number;
}
