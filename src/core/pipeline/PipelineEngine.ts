/**
 * PipelineEngine — Generic multi-phase research workflow executor
 *
 * Extracted from ResearchOrchestrator patterns. Runs any PipelinePreset
 * with checkpoint/resume, evidence persistence, tool restrictions,
 * and user intervention points.
 *
 * Execution model:
 *   startPipeline → beforePipeline → runPhases (loop) → buildResult
 *   resumePipeline → restore state → onResume → runPhases (from checkpoint)
 *
 * Key constraints:
 *   - Singleton: one pipeline at a time globally
 *   - Sequential sub-tasks: single AgentEngine instance, context isolation per execute()
 *   - Auto-approve all tools: user confirmation via pauseBefore/pauseAfter at phase level
 *   - Explicit phase index tracking: loop counter, no heuristic inference
 */

import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from "../../utils/progressQueue";
import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import MemoryStore from "../memory/MemoryStore";
import ConfigManager from "../../utils/config/ConfigManager";
import {
  buildRunState,
  buildRunStateFromCheckpoint,
} from "./PipelineStateBuilder";
import type { BeforePipelineResult } from "./PipelineStateBuilder";
import {
  saveSession,
  savePhaseState,
  loadPhaseState,
  deletePhaseState,
  getSession,
  deleteSession,
  listSessions,
  loadToolCallSnapshot,
} from "./PipelinePersistence";

/** Map backend phase IDs to frontend display names (matches PHASE_ORDER in SubtaskList.tsx) */
const PHASE_DISPLAY_NAMES: Record<string, string> = {
  exploration: "exploration",
  investigation: "deep-dive",
  outline: "outline",
  "section-writing": "writing",
  review: "review",
};

import type {
  PipelinePreset,
  PipelineConfig,
  PipelineResult,
  PipelineProgressEvent,
  RunState,
  PhaseDefinition,
  PipelineStatus,
} from "./types";

// ── Sub-runners (extracted to keep this file focused on lifecycle) ──

import { PipelinePhaseRunner, emitPhase } from "./PipelinePhaseRunner";
import { PipelineSubTaskRunner } from "./PipelineSubTaskRunner";

// ── Singleton ──

class PipelineEngine {
  private static instance: PipelineEngine;
  /** Per-session cancel tokens */
  private cancelTokens = new Map<string, { aborted: boolean }>();
  /** Per-session running guard with heartbeat (2026-08 audit: TTL prevents
   *  permanent lockout when a pipeline hangs without cleanup). */
  private runningSessions = new Map<string, { startedAt: number; lastBeat: number }>();
  /** Max idle time before a session is considered stale (5 min). If no
   *  progress heartbeat arrives within this window, the session is evicted
   *  so a new pipeline can start. */
  private static readonly STALE_SESSION_TTL_MS = 5 * 60 * 1000;
  /** Per-session AgentEngine instances (for cancel).
   *  (2026-08 audit fix): previously a single shared field, so under eviction-
   *  triggered overlap two sessions would clobber each other's agent reference,
   *  making cancel() a no-op. Now keyed by sessionId. */
  private activeAgents = new Map<string, any>();

  /** Sub-runners instantiated once per engine (stateless, reused across sessions) */
  private readonly subTaskRunner: PipelineSubTaskRunner;
  private readonly phaseRunner: PipelinePhaseRunner;

  private constructor() {
    this.subTaskRunner = new PipelineSubTaskRunner(this);
    this.phaseRunner = new PipelinePhaseRunner(this, this.subTaskRunner);
  }

  static getInstance(): PipelineEngine {
    if (!PipelineEngine.instance) {
      PipelineEngine.instance = new PipelineEngine();
    }
    return PipelineEngine.instance;
  }

  /** Evict sessions whose last heartbeat exceeds the TTL.
   *  Called before any size-based gate check so a hung session doesn't
   *  permanently block new pipelines. (2026-08 audit fix for "already_running"
   *  lockout when HubWindow is closed without cancel.)
   *
   *  IMPORTANT (2026-08 audit fix #2): the prior version deleted the cancel
   *  token without aborting it, making the evicted-but-still-running session
   *  uncancellable (checkCancel found no token and never threw). Now we abort
   *  the token first so the in-flight execution stops cleanly. */
  private evictStaleSessions(): void {
    const cutoff = Date.now() - PipelineEngine.STALE_SESSION_TTL_MS;
    for (const [sid, info] of this.runningSessions) {
      if (info.lastBeat < cutoff) {
        Zotero.debug(`[Leadero] PipelineEngine: evicting stale session ${sid} (last beat ${Math.round((Date.now() - info.lastBeat) / 1000)}s ago)`);
        // Abort the cancel token BEFORE deleting it, so the still-running
        // pipeline's checkCancel() sees aborted=true and exits cleanly.
        const token = this.cancelTokens.get(sid);
        if (token) token.aborted = true;
        this.runningSessions.delete(sid);
        this.cancelTokens.delete(sid);
        // Also cancel the session's agent if it's the active one.
        const agent = this.activeAgents.get(sid);
        if (agent) {
          try { agent.cancelExecution(); } catch (e) {             Zotero.debug("[Leadero] PipelineEngine: " + e);  /* best-effort */ }
          this.activeAgents.delete(sid);
        }
      }
    }
  }

  /** Refresh the heartbeat for a running session. Call from progress emission. */
  private touchSession(sessionId: string): void {
    const info = this.runningSessions.get(sessionId);
    if (info) info.lastBeat = Date.now();
  }

  /**
   * Public heartbeat refresh (R1). Sub-task execution passes
   * reportIterations=false to makeOnIteration, which skips state.report() —
   * the only path that refreshed the heartbeat. Without this method, a long
   * investigation phase (>5 min) could be wrongly evicted by the stale-session
   * TTL if the user starts another research. makeOnIteration calls this on
   * every iteration regardless of reportIterations.
   */
  touchHeartbeat(sessionId: string): void {
    this.touchSession(sessionId);
  }

  /**
   * X3 runtime linkage: associate a pipeline session with the most recently
   * active TaskContext. If no active context exists, this is a no-op —
   * users aren't forced to create one. Non-blocking by design.
   */
  private async linkSessionToActiveContext(sessionId: string): Promise<void> {
    try {
      const { default: taskContextStore } = await import("../task/TaskContextStore");
      await taskContextStore.init();
      const active = await taskContextStore.list("active");
      if (active.length === 0) return;
      // Most recently updated = the context the user is currently working in.
      const target = active[0];
      await taskContextStore.addLink({
        contextId: target.id,
        kind: "session",
        entityId: sessionId,
        role: "research",
      });
    } catch (e) {
      Zotero.debug("[Leadero] PipelineEngine: " + e);
      // Non-blocking: TaskContext issues must never break a pipeline run.
    }
  }

  // ────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────

  /** Check if a pipeline is currently running. */
  isRunning(sessionId?: string): boolean {
    this.evictStaleSessions();
    if (sessionId) return this.runningSessions.has(sessionId);
    return this.runningSessions.size > 0;
  }

  /** Generate a unique session ID for a pipeline type. */
  generateSessionId(pipelineType: string): string {
    return `${pipelineType}-${Date.now()}`;
  }

  /**
   * Start a new pipeline execution.
   * Returns immediately on error; runs phases asynchronously until completion or pause.
   */
  async startPipeline(
    preset: PipelinePreset,
    config: PipelineConfig,
    onProgress?: (event: PipelineProgressEvent) => void,
    preassignedSessionId?: string,
  ): Promise<PipelineResult> {
    this.evictStaleSessions();
    if (this.runningSessions.size > 0) {
      return {
        sessionId: "",
        pipelineType: preset.definition.type,
        rejected: true,
        data: { error: "already_running" },
        completedAt: Date.now(),
      };
    }

    const sessionId =
      preassignedSessionId || this.generateSessionId(preset.definition.type);
    this.cancelTokens.set(sessionId, { aborted: false });
    const now = Date.now();
    this.runningSessions.set(sessionId, { startedAt: now, lastBeat: now });

    // X3 runtime linkage: auto-associate this pipeline session with the most
    // recently active TaskContext (if any). Non-blocking — failure is swallowed
    // so TaskContext issues never break a research run. Users can still manually
    // create/close contexts via the TaskContextPanel.
    void this.linkSessionToActiveContext(sessionId).catch(() => { /* non-blocking */ });

    let state: RunState | null = null;
    let queueId: string = "";

    // running is set above via runningSessions.set()

    try {
      // ── Snapshot AI model used for this session ──
      // Captured once at start so the UI can show "this research used model X"
      // even after the user later changes the configured model. 'agent' is the
      // same feature key AgentEngine uses (see AgentEngine.execute ~:228).
      const modelId = ConfigManager.getModelForFeature("agent");
      const configWithModel = modelId ? { ...config, modelId } : config;

      // ── Pre-pipeline setup (preset-specific) ──
      const setupResult: BeforePipelineResult = await (preset.beforePipeline?.(
        configWithModel,
        sessionId,
      ) ?? Promise.resolve({}));

      // ── Save initial session ──
      await saveSession(sessionId, {
        sessionId,
        pipelineType: preset.definition.type,
        question: configWithModel.question,
        status: "executing",
        createdAt: Date.now(),
        updatedAt: Date.now(),
        config: configWithModel,
        outputCollectionId: setupResult.outputCollectionId,
        subCollectionId: setupResult.subCollectionId,
      });

      // ── Progress queue ──
      queueId = createProgressQueue(
        `${preset.definition.label}: ${config.question.slice(0, 30)}...`,
        1,
        "chrome://zotero/skin/16/universal/process.svg",
      );

      const report = this.createReportFn(
        queueId,
        onProgress,
        preset.definition.type,
        sessionId,
      );
      // Wrap report so every progress emission refreshes the session heartbeat
      // (keeps the TTL eviction from reaping an active pipeline).
      // Forward ALL arguments — createReportFn's signature is
      // (detail: string, iteration?: number, extra?: Record<string, any>).
      // A fixed-arity wrapper would drop `extra`, silently killing the
      // per-iteration progress events the Hub research UI depends on.
      const origReport = report;
      const reportWithHeartbeat = (...args: Parameters<typeof origReport>) => {
        this.touchSession(sessionId);
        return origReport(...args);
      };

      // ── Create EvidenceStore ──
      const { EvidenceStore } = await import("../research/EvidenceStore");
      const evidenceStore = new EvidenceStore(
        sessionId,
        setupResult.outputCollectionId,
        setupResult.subCollectionId,
      );

      // ── Create AgentEngine (isolated from chat singleton) ──
      const { AgentEngine: AgentEngineClass } =
        await import("../agent/AgentEngine");
      const agent = new AgentEngineClass();
      this.activeAgents.set(sessionId, agent);

      // ── Build RunState ──
      // Use the heartbeat-wrapped report so long-running phases keep the
      // session alive against TTL eviction.
      state = buildRunState(
        preset,
        configWithModel,
        sessionId,
        evidenceStore,
        reportWithHeartbeat,
        onProgress,
        agent,
        queueId,
        setupResult,
      );

      // ── Post-init hook (preset-specific, needs evidenceStore) ──
      // Runs after RunState/EvidenceStore exist, before initial checkpoint.
      // Presets own error handling (must be non-blocking).
      if (preset.afterInit) {
        try {
          await preset.afterInit(state);
        } catch (e) {
          Zotero.debug(
            `[Leadero] Pipeline afterInit failed (non-blocking): ${e}`,
          );
        }
      }

      // ── Save initial checkpoint (crash-safe) ──
      await savePhaseState(sessionId, state, 0, 0);

      this.checkCancel(sessionId);
      // report() emits an onProgress event with sessionId attached, which the
      // bridge captures to route subsequent events. The previous extra empty
      // detail event below overwrote this text with '', leaving the UI showing
      // a bare spinner until the next phase event arrived.
      reportWithHeartbeat("Starting pipeline...");

      // ── Run all phases ──
      const result = await this.phaseRunner.runPhases(
        agent,
        preset,
        state,
        0,
        0,
      );

      return result;
    } catch (error) {
      const errorMsg = toErrorMessage(error);

      if (state) {
        try {
          await state.evidenceStore.flush();
          // H4: prefer the tracked running phase index over the keys-length
          // heuristic. Object.keys(phaseOutputs).length overcounts mid-sub-task
          // for hasSubTasks phases (main-execute output is stored before sub-tasks
          // finish), so resume would skip the phase's remaining sub-tasks.
          const currentIdx =
            state.mutable._currentPhaseIndex ??
            Object.keys(state.phaseOutputs).length;
          await savePhaseState(
            sessionId,
            state,
            currentIdx,
            state.subIndexTracker.value,
          );
        } catch (e) {
          Zotero.debug("[Leadero] PipelineEngine: " + e);
          // Best effort — don't let flush failure mask original error
        }
      }

      const isCancelled = errorMsg === "cancelled";
      const status: PipelineStatus = isCancelled ? "paused" : "failed";

      // I8: wrap saveSession in try/catch — don't let persistence failure mask the original error
      try {
        await saveSession(sessionId, {
          status,
          error: !isCancelled ? errorMsg : undefined,
          updatedAt: Date.now(),
        });
      } catch (sessionErr) {
        Zotero.debug(
          `[Leadero] PipelineEngine: saveSession failed during error handling: ${toErrorMessage(sessionErr)}`,
        );
      }

      if (queueId) {
        failQueue(
          queueId,
          status === "paused" ? "Paused — resumable" : "Failed",
        );
      }

      // C2: signal status so bridge can route the correct notification
      onProgress?.({
        pipelineType: preset.definition.type,
        stage: isCancelled ? "paused" : "error",
        type: "detail",
        detail: isCancelled ? "Paused — can resume" : `Error: ${errorMsg}`,
        sessionId,
      });

      // C2: signal status so bridge can route the correct notification
      return {
        sessionId,
        pipelineType: preset.definition.type,
        rejected: !isCancelled,
        paused: isCancelled,
        data: isCancelled ? {} : { error: errorMsg, status: "failed" },
        completedAt: Date.now(),
      };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.runningSessions.delete(sessionId);
      this.activeAgents.delete(sessionId);
    }
  }

  /**
   * Resume a paused pipeline session.
   */
  async resumePipeline(
    sessionId: string,
    onProgress?: (event: PipelineProgressEvent) => void,
  ): Promise<PipelineResult> {
    this.evictStaleSessions();
    if (this.runningSessions.size > 0) {
      return {
        sessionId,
        pipelineType: "",
        rejected: true,
        data: {},
        completedAt: Date.now(),
      };
    }

    const now = Date.now();
    this.runningSessions.set(sessionId, { startedAt: now, lastBeat: now });
    this.cancelTokens.set(sessionId, { aborted: false });

    let queueId = "";
    let pipelineType = "";
    // L-6: hoisted so the catch block can flush + checkpoint on error.
    let state: RunState | null = null;

    try {
      const session = await getSession(sessionId);
      if (
        !session ||
        (session.status !== "paused" &&
          session.status !== "executing" &&
          session.status !== "failed")
      ) {
        throw new Error(`Session ${sessionId} not found or not resumable`);
      }

      const phaseState = await loadPhaseState(sessionId);
      if (!phaseState) {
        await deleteSession(sessionId);
        return {
          sessionId,
          pipelineType: session.pipelineType,
          data: {},
          completedAt: Date.now(),
        };
      }

      const config = session.config!;
      pipelineType = session.pipelineType;

      // ── Get preset ──
      const { getPreset } = await import("./presets");
      const preset = getPreset(pipelineType);
      if (!preset) {
        throw new Error(
          `No preset registered for pipeline type: ${pipelineType}`,
        );
      }

      // ── Restore EvidenceStore ──
      const { EvidenceStore } = await import("../research/EvidenceStore");
      const evidenceStore = new EvidenceStore(
        sessionId,
        session.outputCollectionId,
        session.subCollectionId,
      );
      if (phaseState.evidenceSerialized) {
        evidenceStore.deserialize(phaseState.evidenceSerialized);
      }

      // ── Create AgentEngine ──
      const { AgentEngine: AgentEngineClass } =
        await import("../agent/AgentEngine");
      const agent = new AgentEngineClass();
      this.activeAgents.set(sessionId, agent);

      // ── Progress queue ──
      queueId = createProgressQueue(
        `Resuming: ${config.question.slice(0, 30)}...`,
        1,
        "chrome://zotero/skin/16/universal/process.svg",
      );

      const report = this.createReportFn(
        queueId,
        onProgress,
        pipelineType,
        sessionId,
      );
      // Wrap report so every progress emission refreshes the session heartbeat.
      // Forward ALL arguments (see startPipeline for the fixed-arity bug rationale).
      const origReport = report;
      const reportWithHeartbeat = (...args: Parameters<typeof origReport>) => {
        this.touchSession(sessionId);
        return origReport(...args);
      };

      // ── Build RunState from checkpoint ──
      // Use the heartbeat-wrapped report so long-running resumed phases keep
      // the session alive against TTL eviction.
      state = buildRunStateFromCheckpoint(
        preset,
        config,
        sessionId,
        evidenceStore,
        reportWithHeartbeat,
        onProgress,
        agent,
        queueId,
        session,
        phaseState,
      );

      // Whitebox L3: restore tool-call snapshot on resume so the progress
      // timeline reflects work done since the last checkpoint (not just
      // phase-level state). The snapshot is best-effort — a missing or corrupt
      // entry is ignored and the run proceeds with the phase-level state only.
      const snapshot = await loadToolCallSnapshot(
        `pipeline-${sessionId}-toolcall-snapshot`,
      );
      if (snapshot) {
        state.actionLog = snapshot.actionLog;
        Object.assign(state.mutable, snapshot.mutable);
      }

      // ── Resume-specific state rebuild (preset hook) ──
      await preset.onResume?.(state);

      // ── Update session status ──
      await saveSession(sessionId, {
        status: "executing",
        error: undefined,
        updatedAt: Date.now(),
      });

      // report() carries sessionId so the bridge can route subsequent events;
      // using a real label here (instead of an empty detail that overwrites
      // prior progress text) keeps the UI informative on resume.
      report("Resuming pipeline...");

      // ── Replay phase events for already-completed phases ──
      // The UI derives phase completion from the phaseEvents history
      // (ActiveResearchView: last = active, earlier ones with smaller
      // index = completed). On resume, both entry points reset that
      // history — the Research Dashboard on session switch / retry
      // (research/useResearchHub.ts handleTaskClick / ResearchTaskList.tsx handleRetry), and the
      // Sidebar hook on execution_end (useProgressEvents.ts). Since
      // runPhases below starts from currentPhaseIndex, phases [0..i-1]
      // would never emit again, leaving them as neither completed nor
      // active. emitPhase is a pure onProgress emission (no state
      // mutation), so replay is safe.
      const phasesToReplay = preset.definition.phases;
      for (
        let i = 0;
        i < phaseState.currentPhaseIndex && i < phasesToReplay.length;
        i++
      ) {
        emitPhase(this, state, phasesToReplay[i], i, phasesToReplay.length);
      }

      // ── Continue from checkpoint ──
      const result = await this.phaseRunner.runPhases(
        agent,
        preset,
        state,
        phaseState.currentPhaseIndex,
        phaseState.currentSubIndex,
      );

      return result;
    } catch (error) {
      const errorMsg = toErrorMessage(error);
      const isCancelled = errorMsg === "cancelled";

      // L-6: mirror startPipeline's error handling FOR REAL — the old comment
      // claimed to, but the flush + phase checkpoint block was missing, so a
      // resumed pipeline that failed mid-phase lost all progress since the
      // last checkpoint.
      if (state) {
        try {
          await state.evidenceStore.flush();
          const currentIdx =
            state.mutable._currentPhaseIndex ??
            Object.keys(state.phaseOutputs).length;
          await savePhaseState(
            sessionId,
            state,
            currentIdx,
            state.subIndexTracker.value,
          );
        } catch (e) {
          Zotero.debug("[Leadero] PipelineEngine: " + e);
          // Best effort — don't let flush failure mask original error
        }
      }

      // E5: mirror startPipeline's error handling —
      // 1. I8: wrap saveSession in try/catch (don't let persistence failure mask original error)
      try {
        await saveSession(sessionId, {
          status: isCancelled ? "paused" : "failed",
          error: isCancelled ? undefined : errorMsg,
          updatedAt: Date.now(),
        });
      } catch (sessionErr) {
        Zotero.debug(
          `[Leadero] PipelineEngine: saveSession failed during resume error handling: ${toErrorMessage(sessionErr)}`,
        );
      }

      if (queueId)
        failQueue(
          queueId,
          isCancelled ? "Paused — resumable" : "Resumed pipeline failed",
        );

      // 2. C2: signal status so bridge can route the correct notification
      onProgress?.({
        pipelineType,
        stage: isCancelled ? "paused" : "error",
        type: "detail",
        detail: isCancelled ? "Paused — can resume" : `Error: ${errorMsg}`,
        sessionId,
      });

      // 3. Return real pipelineType (was hardcoded "")
      return {
        sessionId,
        pipelineType,
        rejected: !isCancelled,
        paused: isCancelled,
        data: isCancelled ? {} : { error: errorMsg, status: "failed" },
        completedAt: Date.now(),
      };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.runningSessions.delete(sessionId);
      this.activeAgents.delete(sessionId);
    }
  }

  /** Cancel a running or ghost pipeline session. */
  async cancel(sessionId?: string): Promise<void> {
    if (sessionId) {
      const token = this.cancelTokens.get(sessionId);
      if (token) {
        // Running session: signal via token + this session's agent.
        token.aborted = true;
        const agent = this.activeAgents.get(sessionId);
        if (
          agent &&
          typeof agent.cancelExecution === "function"
        ) {
          agent.cancelExecution();
        }
      } else {
        // Ghost session: no active token — mark as cancelled directly.
        await saveSession(sessionId, {
          status: "cancelled" as PipelineStatus,
          updatedAt: Date.now(),
        });
        await deletePhaseState(sessionId);
      }
    } else {
      // No sessionId: cancel ALL running sessions.
      for (const token of this.cancelTokens.values()) {
        token.aborted = true;
      }
      for (const agent of this.activeAgents.values()) {
        if (agent && typeof agent.cancelExecution === "function") {
          agent.cancelExecution();
        }
      }
    }
  }

  async initialize(): Promise<void> {
    try {
      const sessions = await listSessions();
      const ghosts = sessions.filter((s) => s.status === "executing");
      for (const session of ghosts) {
        await saveSession(session.sessionId, {
          status: "paused",
          updatedAt: Date.now(),
        });
      }
      if (ghosts.length > 0) {
        Zotero.debug(
          `[Leadero] Pipeline: recovered ${ghosts.length} ghost session(s)`,
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] Pipeline: ghost recovery failed: ${e}`);
    }
  }

  // ────────────────────────────────────────────
  // Helpers (used by extracted runners)
  // ────────────────────────────────────────────

  checkCancel(sessionId: string): void {
    const token = this.cancelTokens.get(sessionId);
    if (token?.aborted) {
      throw new Error("cancelled");
    }
  }

  /**
   * Non-throwing cancel check. Used by parallel subtask runners to detect
   * user-initiated cancellation and abort child engines without throwing
   * inside iteration callbacks (where a throw would propagate as an error).
   */
  isCancelled(sessionId: string): boolean {
    return this.cancelTokens.get(sessionId)?.aborted ?? false;
  }

  private createReportFn(
    queueId: string,
    onProgress: ((event: PipelineProgressEvent) => void) | undefined,
    pipelineType: string,
    sessionId: string,
  ): (detail: string, iteration?: number, extra?: Record<string, any>) => void {
    return (
      detail: string,
      iteration?: number,
      extra?: Record<string, any>,
    ) => {
      updateProgress(queueId, 1, detail);
      if (!detail.startsWith("iter-")) {
        onProgress?.({
          pipelineType,
          stage: "executing",
          type: "detail",
          detail,
          iteration,
          ...extra,
          sessionId,
        });
      } else if (extra) {
        onProgress?.({
          pipelineType,
          stage: "executing",
          type: "detail",
          detail: "",
          ...extra,
          sessionId,
        });
      }
    };
  }
}

export default PipelineEngine;
