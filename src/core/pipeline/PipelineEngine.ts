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

import promptTemplateManager from "../prompt/PromptTemplateManager";
import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from "../../utils/progressQueue";
import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { truncate } from "../../utils/truncate";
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
} from "./PipelinePersistence";

/** Map backend phase IDs to frontend display names (matches PHASE_ORDER in SubtaskList.tsx) */
const PHASE_DISPLAY_NAMES: Record<string, string> = {
  exploration: "exploration",
  investigation: "deep-dive",
  outline: "outline",
  "section-writing": "writing",
  review: "review",
};

import type { AgentAction } from "../../types/agent";
import type {
  PipelinePreset,
  PipelineConfig,
  PipelineResult,
  PipelineProgressEvent,
  RunState,
  PhaseDefinition,
  PhaseHooks,
  PhaseContext,
  SubTaskDef,
  PipelineStatus,
} from "./types";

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
  /** Currently active AgentEngine instance (for cancel) */
  private activeAgent: any | null = null;

  private constructor() {}

  static getInstance(): PipelineEngine {
    if (!PipelineEngine.instance) {
      PipelineEngine.instance = new PipelineEngine();
    }
    return PipelineEngine.instance;
  }

  /** Evict sessions whose last heartbeat exceeds the TTL.
   *  Called before any size-based gate check so a hung session doesn't
   *  permanently block new pipelines. (2026-08 audit fix for "already_running"
   *  lockout when HubWindow is closed without cancel.) */
  private evictStaleSessions(): void {
    const cutoff = Date.now() - PipelineEngine.STALE_SESSION_TTL_MS;
    for (const [sid, info] of this.runningSessions) {
      if (info.lastBeat < cutoff) {
        Zotero.debug(`[Leadero] PipelineEngine: evicting stale session ${sid} (last beat ${Math.round((Date.now() - info.lastBeat) / 1000)}s ago)`);
        this.runningSessions.delete(sid);
        this.cancelTokens.delete(sid);
      }
    }
  }

  /** Refresh the heartbeat for a running session. Call from progress emission. */
  private touchSession(sessionId: string): void {
    const info = this.runningSessions.get(sessionId);
    if (info) info.lastBeat = Date.now();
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
      const origReport = report;
      const reportWithHeartbeat = (msg: string, detail?: any) => {
        this.touchSession(sessionId);
        return origReport(msg, detail);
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
      this.activeAgent = agent;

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
      const result = await this.runPhases(agent, preset, state, 0, 0);

      return result;
    } catch (error) {
      const errorMsg = toErrorMessage(error);

      if (state) {
        try {
          await state.evidenceStore.flush();
          const currentIdx = Object.keys(state.phaseOutputs).length;
          await savePhaseState(
            sessionId,
            state,
            currentIdx,
            state.subIndexTracker.value,
          );
        } catch {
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

      // I3: cancelled → stage 'paused'; real errors → stage 'error'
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
      this.activeAgent = null;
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
      const pipelineType = session.pipelineType;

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
      this.activeAgent = agent;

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
      const origReport = report;
      const reportWithHeartbeat = (msg: string, detail?: any) => {
        this.touchSession(sessionId);
        return origReport(msg, detail);
      };

      // ── Build RunState from checkpoint ──
      // Use the heartbeat-wrapped report so long-running resumed phases keep
      // the session alive against TTL eviction.
      const state = buildRunStateFromCheckpoint(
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
        this.emitPhase(state, phasesToReplay[i], i, phasesToReplay.length);
      }

      // ── Continue from checkpoint ──
      const result = await this.runPhases(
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
      await saveSession(sessionId, {
        status: isCancelled ? "paused" : "failed",
        error: isCancelled ? undefined : errorMsg,
        updatedAt: Date.now(),
      });
      if (queueId)
        failQueue(
          queueId,
          isCancelled ? "Paused — resumable" : "Resumed pipeline failed",
        );
      return {
        sessionId,
        pipelineType: "",
        rejected: !isCancelled,
        paused: isCancelled,
        data: isCancelled ? {} : { error: errorMsg, status: "failed" },
        completedAt: Date.now(),
      };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.runningSessions.delete(sessionId);
      this.activeAgent = null;
    }
  }

  /** Cancel a running or ghost pipeline session. */
  async cancel(sessionId?: string): Promise<void> {
    if (sessionId) {
      const token = this.cancelTokens.get(sessionId);
      if (token) {
        // Running session: signal via token + active agent.
        token.aborted = true;
        if (
          this.activeAgent &&
          typeof this.activeAgent.cancelExecution === "function"
        ) {
          this.activeAgent.cancelExecution();
        }
      } else {
        // Ghost session: no active token — mark as cancelled directly.
        // Do NOT touch activeAgent here: it belongs to whatever session is
        // currently running (possibly a different one). See H2.
        await saveSession(sessionId, {
          status: "cancelled" as PipelineStatus,
          updatedAt: Date.now(),
        });
        await deletePhaseState(sessionId);
      }
    } else {
      // No sessionId: cancel the most recent running session
      for (const token of this.cancelTokens.values()) {
        token.aborted = true;
      }
      if (
        this.activeAgent &&
        typeof this.activeAgent.cancelExecution === "function"
      ) {
        this.activeAgent.cancelExecution();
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
  // Phase Execution
  // ────────────────────────────────────────────

  /**
   * Run phases from startPhase/startSub.
   */
  private async runPhases(
    agent: any,
    preset: PipelinePreset,
    state: RunState,
    startPhase: number,
    startSub: number,
  ): Promise<PipelineResult> {
    const { definition, hooks, buildResult } = preset;

    for (let i = startPhase; i < definition.phases.length; i++) {
      const phase = definition.phases[i];
      const phaseHooks = hooks[phase.id];

      // Clear per-phase stagnation warnings — each phase starts with a clean
      // slate. Without this, warnings from earlier phases (e.g. investigation)
      // accumulate and cause PipelineProgressManager to report 'stuck' in later
      // phases (e.g. review) that don't even have stagnation detection.
      state.mutable._stagnationWarnings = [];

      if (!phaseHooks) {
        state.report(
          `Phase ${i + 1}/${definition.phases.length}: ${phase.label} — no hooks defined, skipping`,
        );
        continue;
      }

      // Record per-phase start time (mirrors _iterationSummaries for subtasks).
      // Used to compute phase duration on 'phase-complete' emission below.
      (state.mutable as any)._phaseStartTimes ??= {};
      (state.mutable as any)._phaseStartTimes[phase.id] = Date.now();

      // Persist currentPhaseIndex so listSessions/DetailPanel can show which
      // phase is active. Single write per phase entry (merged into pauseBefore's
      // existing saveSession below when that path is taken, avoiding a double
      // write in the pause case).
      if (!phase.pauseBefore) {
        await saveSession(state.sessionId, {
          currentPhaseIndex: i,
          updatedAt: Date.now(),
        });
      }

      this.emitPhase(state, phase, i, definition.phases.length);
      state.report(
        `Phase ${i + 1}/${definition.phases.length}: ${phase.label}`,
      );

      try {
        // ── Pause before if requested ──
        if (phase.pauseBefore) {
          await savePhaseState(state.sessionId, state, i, 0);
          await saveSession(state.sessionId, {
            status: "paused",
            currentPhaseIndex: i,
            updatedAt: Date.now(),
          });
          state.onProgress?.({
            pipelineType: definition.type,
            stage: "waiting_user",
            type: "detail",
            detail: `Waiting for confirmation before ${phase.label}`,
            phase: {
              id: phase.id,
              name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
              label: phase.label,
              index: i + 1,
              total: definition.phases.length,
            },
            sessionId: state.sessionId,
          });
          completeQueue(state.queueId, "Paused — awaiting confirmation");
          return {
            sessionId: state.sessionId,
            pipelineType: definition.type,
            data: state.phaseOutputs,
            completedAt: Date.now(),
          };
        }

        // ── Execute phase ──
        // (with resume optimization — see runPhaseWithResumeReuse)
        const phaseResult = await this.runPhaseWithResumeReuse(
          agent,
          phase,
          phaseHooks,
          state,
          i,
          preset,
          startPhase,
        );

        // ── Handle runtime truncation pause ──
        if (phaseResult.truncated) {
          // Preserve partial output so resume can attempt to reuse it
          // (see resume optimization above) instead of blindly re-running
          // the entire phase.
          state.phaseOutputs[phase.id] = phaseResult.output;

          // ROOT CAUSE FIX: truncation pause previously returned without calling
          // buildResult, guaranteeing empty report on any truncation. Now attempt
          // buildResult with whatever phases completed — section drafts from
          // section-writing can still produce a usable partial report even if
          // review didn't finish. buildResult has its own 3-tier fallback.
          let partialReport: any = undefined;
          try {
            const partialResult = await preset.buildResult(state);
            partialReport = partialResult?.data?.report;
          } catch (e) {
            Zotero.debug(
              `[Leadero] truncation pause: buildResult failed (non-blocking): ${e}`,
            );
          }

          await savePhaseState(state.sessionId, state, i, 0);
          await saveSession(state.sessionId, {
            status: "paused",
            currentPhaseIndex: i,
            updatedAt: Date.now(),
            result: partialReport
              ? {
                  sessionId: state.sessionId,
                  pipelineType: definition.type,
                  data: { report: partialReport },
                  completedAt: Date.now(),
                }
              : undefined,
          });
          completeQueue(
            state.queueId,
            partialReport
              ? "Paused — partial report available"
              : "Paused — context limit",
          );
          return {
            sessionId: state.sessionId,
            pipelineType: definition.type,
            data: partialReport
              ? { ...state.phaseOutputs, report: partialReport }
              : state.phaseOutputs,
            completedAt: Date.now(),
          };
        }

        state.phaseOutputs[phase.id] = phaseResult.output;

        // ── Phase-level loop (e.g. outline self-review) ──
        if (phase.loop && phase.loop.level === "phase") {
          const loopConfig = phase.loop;
          let loopIter = state.mutable._phaseLoopIteration ?? 0;
          let currentOutput = phaseResult.output;

          while (loopIter < loopConfig.maxIterations) {
            try {
              if (!loopConfig.shouldContinue(currentOutput, state.mutable))
                break;
            } catch {
              break;
            }
            loopIter++;
            state.mutable._phaseLoopIteration = loopIter;
            state.report(
              `${phase.label} improvement round ${loopIter}`,
              loopIter,
              {
                phase: {
                  id: phase.id,
                  name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
                  label: phase.label,
                  index: i + 1,
                  total: definition.phases.length,
                },
              },
            );

            const ctx: PhaseContext = {
              config: state.config,
              phase,
              phaseOutputs: state.phaseOutputs,
              subTaskOutputs: state.subTaskOutputs,
              evidenceManifest: state.evidenceStore.getManifestSummary(),
              mutable: state.mutable,
            };
            const loopMessage = phaseHooks.buildLoopMessage
              ? await phaseHooks.buildLoopMessage(ctx, currentOutput)
              : await phaseHooks.buildMessage(ctx);

            const loopResult = await this.runPhaseOnce(
              agent,
              phase,
              phaseHooks,
              state,
              i,
              preset,
              loopMessage,
            );

            if (loopResult.truncated) {
              phaseResult.output = loopResult.output;
              phaseResult.truncated = true;
              state.phaseOutputs[phase.id] = loopResult.output;
              break;
            }

            currentOutput = loopResult.output;
            state.phaseOutputs[phase.id] = currentOutput;

            await savePhaseState(state.sessionId, state, i, 0);
            this.checkCancel(state.sessionId);
          }
          // Clean up loop tracking state
          phaseResult.output = currentOutput;
          delete state.mutable._phaseLoopIteration;
          delete state.mutable._outlinePrevHash;
        }

        // ── Handle sub-tasks if any ──
        if (phaseResult.subTasks && phaseResult.subTasks.length > 0) {
          const maxSub = phase.maxSubTasks ?? phaseResult.subTasks.length;
          const subTasks = phaseResult.subTasks.slice(0, maxSub);
          // startSub > 0 means we're resuming mid-subtask (only relevant when i === startPhase)
          const resumeFromSub = i === startPhase && startSub > 0 ? startSub : 0;

          // Send sub-task labels (dimensions/sections) to frontend for progress display
          const subTaskLabels = subTasks.map((st) => st.label);
          const subTaskKey =
            phase.id === "investigation"
              ? "dimensions"
              : phase.id === "section-writing"
                ? "sections"
                : null;
          if (subTaskKey && subTaskLabels.length > 0) {
            // Derive per-subtask durations from _iterationSummaries (startTime/endTime 已记录)
            const summaries = (state.mutable as any)?._iterationSummaries ?? {};
            const subTaskDurations: (number | undefined)[] = subTasks.map(
              (_, idx) => {
                const s = summaries[idx + 1];
                return s?.startTime && s?.endTime
                  ? s.endTime - s.startTime
                  : undefined;
              },
            );
            state.onProgress?.({
              pipelineType: definition.type,
              stage: "executing",
              type: "detail",
              detail: "",
              [subTaskKey]: subTaskLabels,
              [`${subTaskKey}Durations`]: subTaskDurations,
              phase: {
                id: phase.id,
                name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
                label: phase.label,
                index: i + 1,
                total: definition.phases.length,
              },
              sessionId: state.sessionId,
            });
          }

          await this.runSubTasks(
            agent,
            phase,
            phaseHooks,
            subTasks,
            state,
            i,
            resumeFromSub,
          );
        }

        // ── Phase complete callback ──
        await phaseHooks.onPhaseComplete?.(phaseResult.output, state);

        // ── Emit per-phase duration (mirrors dimensionsDurations pattern) ──
        // _phaseStartTimes[phase.id] is set just before the main emitPhase
        // call at phase start. On resume it's reset at the same point, so the
        // duration reflects only this run's wall-clock time for the phase.
        const phaseStart = (state.mutable as any)?._phaseStartTimes?.[phase.id];
        if (phaseStart != null) {
          state.onProgress?.({
            pipelineType: definition.type,
            stage: "executing",
            type: "phase-complete",
            detail: "",
            phase: {
              id: phase.id,
              name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
              label: phase.label,
              index: i + 1,
              total: definition.phases.length,
              duration: Date.now() - phaseStart,
            },
            sessionId: state.sessionId,
          });
        }

        // P2-A: Quality gate (soft — collect warnings only)
        if (phase.qualityGate) {
          try {
            // ── Dedup across resume (H7) ──
            // On resume, phases re-run from the checkpoint. Without this
            // guard, qualityGate warnings for already-evaluated phases get
            // pushed into _qualityWarnings a second time, inflating the
            // final report and double-counting soft warnings.
            // _qualityGateLoggedPhases tracks which phase indices have
            // already contributed their warnings. Array (not Set) because
            // state.mutable must be JSON-serializable for checkpoints.
            if (!Array.isArray(state.mutable._qualityGateLoggedPhases)) {
              state.mutable._qualityGateLoggedPhases = [];
            }
            const alreadyLogged =
              state.mutable._qualityGateLoggedPhases.includes(i);

            if (!alreadyLogged) {
              state.mutable._qualityGateLoggedPhases.push(i);
              const gateWarnings = phase.qualityGate(state, i, 0) || [];
              if (gateWarnings.length > 0) {
                if (!Array.isArray(state.mutable._qualityWarnings)) {
                  state.mutable._qualityWarnings = [];
                }
                state.mutable._qualityWarnings.push(...gateWarnings);
                state.onProgress?.({
                  pipelineType: definition.type,
                  stage: "executing",
                  type: "detail",
                  detail: `Quality gate: ${gateWarnings.length} warning(s)`,
                  warnings: gateWarnings,
                  phase: {
                    id: phase.id,
                    name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
                    label: phase.label,
                    index: i + 1,
                    total: definition.phases.length,
                  },
                  sessionId: state.sessionId,
                });
              }
            }
          } catch (e) {
            const errMsg = toErrorMessage(e);
            if (!state.mutable._qualityWarnings)
              state.mutable._qualityWarnings = [];
            state.mutable._qualityWarnings.push(
              getString("pipeline-warning-quality-gate-failed", {
                args: { detail: errMsg },
              }),
            );
          }
        }

        // ── Pause after if requested ──
        if (phase.pauseAfter) {
          // Checkpoint must point to the NEXT phase (i+1). This phase is
          // fully complete (including subtasks); saving i would cause
          // resume to re-run the entire phase in an infinite loop.
          await savePhaseState(state.sessionId, state, i + 1, 0);
          await saveSession(state.sessionId, {
            status: "paused",
            // Reflect the upcoming phase so the UI doesn't show the just-completed
            // one as "current" while paused awaiting confirmation. Clamp to the
            // last valid index: if pauseAfter is on the final phase, i+1 would
            // equal phases.length (out of range) — DetailPanel guards against
            // this but persisting an invalid index is still wrong.
            currentPhaseIndex: Math.min(i + 1, definition.phases.length - 1),
            updatedAt: Date.now(),
          });
          state.onProgress?.({
            pipelineType: definition.type,
            stage: "waiting_user",
            type: "detail",
            detail: `Completed ${phase.label} — waiting for confirmation`,
            phase: {
              id: phase.id,
              name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
              label: phase.label,
              index: i + 1,
              total: definition.phases.length,
            },
            sessionId: state.sessionId,
          });
          completeQueue(state.queueId, "Paused — awaiting confirmation");

          // A-B1: Phase completed — reset resume re-execution counter
          // before returning (user will resume to next phase).
          state.mutable._resumeReExecCount = {};

          return {
            sessionId: state.sessionId,
            pipelineType: definition.type,
            data: state.phaseOutputs,
            completedAt: Date.now(),
          };
        }

        // ── Save checkpoint ──
        await savePhaseState(state.sessionId, state, i, 0);

        this.checkCancel(state.sessionId);

        // A-B1: Phase completed normally (not truncated) — reset resume
        // re-execution counter. Without this, the counter persists across
        // checkpoints and accumulates across sessions, causing future resumes
        // to skip the optimization prematurely.
        state.mutable._resumeReExecCount = {};
      } catch (error) {
        if (error instanceof Error && error.message === "cancelled")
          throw error;
        throw error;
      }
    }

    // ── All phases complete — build final result ──
    const result = await buildResult(state);

    await saveSession(state.sessionId, {
      status: "completed",
      completedAt: Date.now(),
      updatedAt: Date.now(),
      result,
    });
    completeQueue(state.queueId, "Complete");
    state.onProgress?.({
      pipelineType: definition.type,
      stage: "done",
      type: "detail",
      detail: "Pipeline complete",
      sessionId: state.sessionId,
    });

    MemoryStore.delete(`pipeline-${state.sessionId}-state`).catch((e) => {
      Zotero.debug(
        "[Leadero] failed to clean up phase-state after completion: " + e,
      );
    });

    return result;
  }

  /**
   * Build onIteration callback for agent.execute.
   * Extracted to avoid duplicating across runPhaseOnce, runSubTasks, and subtask loop.
   *
   * After tool results are processed, emits a semantic progress snapshot so the
   * frontend can show evidence/dimension coverage and a directional hint.
   * Failures here are non-blocking — pipeline must continue regardless.
   */
  private makeOnIteration(
    hooks: PhaseHooks,
    state: RunState,
    reportIterations: boolean = true,
  ): (iteration: number, info: { status: string; tools?: any[] }) => void {
    return (iteration: number, info: { status: string; tools?: any[] }) => {
      if (reportIterations) {
        state.report(`iter-${iteration}-${info.status}`, iteration, {
          toolCallCount: iteration,
        });
      }

      const tools = info.tools || [];
      for (const t of tools) {
        hooks.onToolResult?.(t.name, t.arguments, t.result, t.success, state);

        if (t.name && t.result !== undefined) {
          const rawResult =
            typeof t.result === "string" ? t.result : JSON.stringify(t.result);
          const truncatedResult = truncate(rawResult, 2000, {
            suffix: "...[truncated]",
          });
          state.actionLog.push({
            toolName: t.name,
            arguments:
              typeof t.arguments === "string"
                ? t.arguments
                : JSON.stringify(t.arguments),
            result: truncatedResult,
            success: t.success,
          } as AgentAction);
        }
      }

      if (state.actionLog.length > 500) {
        state.actionLog = state.actionLog.slice(-200);
      }

      // ── Semantic progress snapshot (P2-11) ──
      // Pure read of RunState; never blocks. Dynamic import avoids any circular dep risk.
      // Throttled at the bridge layer (200ms for non-phase events), so this is cheap.
      if (state.onProgress) {
        import("./PipelineProgressManager")
          .then(({ getProgressReport }) => {
            try {
              const report = getProgressReport(state);
              state.onProgress?.({
                pipelineType: state.definition.type,
                stage: "executing",
                type: "detail",
                detail: "",
                iteration,
                semanticProgress: report.semantic,
                directionHint: report.directionHint,
                directionDescription: report.directionDescription,
                sessionId: state.sessionId,
              });
            } catch {
              /* semantic progress is best-effort — never block pipeline */
            }
          })
          .catch(() => {
            /* module load failure — ignore */
          });
      }
    };
  }

  /**
   * Execute a phase with resume optimization.
   *
   * When re-entering a phase that already has partial output from a prior
   * truncated pause, try to parseOutput it directly. If subTasks can be
   * extracted, skip the expensive agent.execute (which would otherwise
   * re-collect everything and re-truncate, causing an infinite
   * stop→resume→stop loop). If parsing yields no subTasks, fall back to
   * full re-execution via runPhase.
   */
  private async runPhaseWithResumeReuse(
    agent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    state: RunState,
    phaseIndex: number,
    preset: PipelinePreset,
    startPhase: number,
  ): Promise<{ output: any; subTasks?: SubTaskDef[]; truncated?: boolean }> {
    const partialOutput =
      phaseIndex === startPhase && phase.hasSubTasks
        ? state.phaseOutputs[phase.id]
        : null;

    if (partialOutput) {
      // A-B1: Track resume re-execution count per phase to prevent infinite
      // loops. When truncated output fails subTask extraction (→ re-execution),
      // the next resume will hit the same truncation. After MAX_RE_EXECUTIONS,
      // skip the resume optimization and do a full re-execution with a warning.
      if (!state.mutable._resumeReExecCount) {
        state.mutable._resumeReExecCount = {};
      }
      const reExecKey = `phase-${phaseIndex}`;
      const prevCount = state.mutable._resumeReExecCount[reExecKey] || 0;

      if (prevCount >= 3) {
        // Exhausted retry budget — skip resume optimization, do fresh execution
        state.report(
          `Phase ${phaseIndex + 1}: resume optimization skipped (${prevCount} re-executions) — running fresh`,
        );
        if (!state.mutable._stagnationWarnings)
          state.mutable._stagnationWarnings = [];
        state.mutable._stagnationWarnings.push(
          `Phase "${phase.label}" resume optimization skipped after ${prevCount} attempts — running fresh execution`,
        );
      } else {
        try {
          const ctx: PhaseContext = {
            config: state.config,
            phase,
            phaseOutputs: state.phaseOutputs,
            subTaskOutputs: state.subTaskOutputs,
            evidenceManifest: state.evidenceStore.getManifestSummary(),
            mutable: state.mutable,
          };
          const parsed = hooks.parseOutput(partialOutput, ctx);
          if (parsed.subTasks && parsed.subTasks.length > 0) {
            // Successful extraction — reset re-execution counter
            state.mutable._resumeReExecCount[reExecKey] = 0;
            state.report(
              `Phase ${phaseIndex + 1}: resumed from partial output (${parsed.subTasks.length} subtasks extracted)`,
            );
            return { output: partialOutput, subTasks: parsed.subTasks };
          }
          // Extraction yielded no subTasks — count as re-execution attempt
          state.mutable._resumeReExecCount[reExecKey] = prevCount + 1;
        } catch (e) {
          // parseOutput threw — increment counter and fall through
          state.mutable._resumeReExecCount[reExecKey] = prevCount + 1;
          Zotero.debug(
            "[Leadero] runPhaseWithResumeReuse: parseOutput failed, falling back to full re-execution: " +
              e,
          );
        }
      }
    }

    return this.runPhase(agent, phase, hooks, state, phaseIndex, preset);
  }

  /**
   * Execute a single phase via AgentEngine.
   * Thin wrapper that handles preMessage injection, then delegates to runPhaseOnce.
   */
  private async runPhase(
    agent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    state: RunState,
    phaseIndex: number,
    preset: PipelinePreset,
  ): Promise<{ output: any; subTasks?: SubTaskDef[]; truncated?: boolean }> {
    const ctx: PhaseContext = {
      config: state.config,
      phase,
      phaseOutputs: state.phaseOutputs,
      subTaskOutputs: state.subTaskOutputs,
      evidenceManifest: state.evidenceStore.getManifestSummary(),
      mutable: state.mutable,
    };

    const userMessage = await hooks.buildMessage(ctx);

    // Pre-message (from beforePipeline) is injected only in the first phase,
    // then marked as consumed to avoid double-injection in subsequent phases.
    let fullMessage = userMessage;
    if (state.mutable.preMessage && !state.mutable._preMessageConsumed) {
      fullMessage = `${state.mutable.preMessage}\n\n${userMessage}`;
      state.mutable._preMessageConsumed = true;
    }

    return this.runPhaseOnce(
      agent,
      phase,
      hooks,
      state,
      phaseIndex,
      preset,
      fullMessage,
    );
  }

  /**
   * Core phase execution — builds systemPrompt, calls agent.execute,
   * handles onToolResult/onIteration, truncated detection, and parseOutput.
   * Reusable by both runPhase (normal) and phase-level loop (with messageOverride).
   */
  private async runPhaseOnce(
    agent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    state: RunState,
    phaseIndex: number,
    preset: PipelinePreset,
    messageOverride: string,
  ): Promise<{ output: any; subTasks?: SubTaskDef[]; truncated?: boolean }> {
    const ctx: PhaseContext = {
      config: state.config,
      phase,
      phaseOutputs: state.phaseOutputs,
      subTaskOutputs: state.subTaskOutputs,
      evidenceManifest: state.evidenceStore.getManifestSummary(),
      mutable: state.mutable,
    };

    const template = phase.systemPromptKey
      ? promptTemplateManager.getTemplate(phase.systemPromptKey)
      : null;
    const systemPrompt = template?.content || phase.fallbackPrompt;

    // I-C: manifest injection removed from systemPrompt — buildMessage receives
    // evidenceManifest via PhaseContext and injects it into the user message when
    // appropriate. Previous duplicate injection here wasted 6-15k tokens per phase
    // (manifest appeared 2-3 times in LLM input).

    const result = await agent.execute({
      message: messageOverride,
      mode: "agent",
      soulId: state.sessionId,
      customInstructions: systemPrompt,
      disableForceSynthesis: phase.disableForceSynthesis ?? false,
      disableVerification: phase.disableVerification ?? true,
      // Forward per-layer verification overrides (undefined → falls back to
      // disableVerification inside AgentEngine). Lets a phase keep one layer
      // on while disabling the others (e.g. deep research review phase keeps
      // metadata verification on for fabrication detection).
      disableCitationVerification: phase.disableCitationVerification,
      disableClaimVerification: phase.disableClaimVerification,
      disableMetadataVerification: phase.disableMetadataVerification,
      idleTimeoutMs: phase.idleTimeoutMs ?? 600000,
      preserveCancel: true,
      allowedTools: phase.allowedTools,
      onToolApproval: (
        _skillId: string,
        _argsSummary: string,
        approvalId: string,
      ) => {
        agent.resolveApproval(approvalId, "allow_session");
      },
      onIteration: this.makeOnIteration(hooks, state),
      context: {
        collectionId: state.config.collectionId,
        researchCollectionId: state.outputCollectionId,
        selectedItems: state.config.selectedItems,
      },
    });

    // Monitoring: track truncation reasons (iteration_limit / idle_timeout).
    // Emit BEFORE checkCancel — idle timeout makes checkCancel throw
    // 'cancelled', which would bypass this signal and fall into the catch
    // block (PipelineEngine.ts:199). Surfacing here captures both paths.
    //   - needsMore && !cancelled → iteration_limit (actionLog trimmed at 500 entries, keeps last 200)
    //   - needsMore &&  cancelled → idle_timeout
    if (result.needsMore) {
      const diagReason = result.cancelled ? "idle_timeout" : "iteration_limit";
      state.onProgress?.({
        pipelineType: state.definition.type,
        stage: "executing",
        type: "detail",
        detail: `[diagnostic] Phase ${phaseIndex + 1} (${phase.id}) truncated: ${diagReason}, iterations=${result.iterations ?? "?"}`,
        iteration: result.iterations,
        sessionId: state.sessionId,
      });
    }

    this.checkCancel(state.sessionId);

    const content = result.content || "";
    // Capture metadata mismatches (fabricated titles/years detected by
    // MetadataVerifier when metadata verification is enabled for this phase).
    // Accumulated on mutable so buildResult can surface them as warnings.
    //
    // Resume dedup (mirrors _qualityGateLoggedPhases at :830): on resume, a
    // phase re-executes and MetadataVerifier re-emits the same mismatches for
    // the same content. Without this guard, every pause→resume during the
    // review phase would double the metadata warnings in the final report.
    // Track logged phase indices (array, not Set — mutable must be JSON-
    // serializable for checkpoints) and only push when this phase hasn't
    // already contributed its mismatches.
    if (result.metadataMismatches && result.metadataMismatches.length > 0) {
      if (!Array.isArray(state.mutable._metadataMismatchLoggedPhases)) {
        state.mutable._metadataMismatchLoggedPhases = [];
      }
      if (!state.mutable._metadataMismatchLoggedPhases.includes(phaseIndex)) {
        state.mutable._metadataMismatchLoggedPhases.push(phaseIndex);
        if (!Array.isArray(state.mutable._metadataMismatches)) {
          state.mutable._metadataMismatches = [];
        }
        (state.mutable._metadataMismatches as any[]).push(
          ...result.metadataMismatches,
        );
      }
    }
    const truncated = !!(result as any).truncated || result.needsMore;

    if (truncated) {
      preset.onTruncated?.(state, phaseIndex, 0);
      await savePhaseState(state.sessionId, state, phaseIndex, 0);
      return { output: content, truncated: true };
    }

    const parsed = hooks.parseOutput(content, ctx);
    return parsed;
  }

  /**
   * Run sub-tasks sequentially (single AgentEngine, context isolation per execute()).
   */
  private async runSubTasks(
    agent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    subTasks: SubTaskDef[],
    state: RunState,
    phaseIndex: number,
    resumeFromSub: number = 0,
  ): Promise<void> {
    state.subTaskOutputs[phase.id] = state.subTaskOutputs[phase.id] || {};

    for (let i = resumeFromSub; i < subTasks.length; i++) {
      state.subIndexTracker.value = i;

      this.emitPhase(
        state,
        phase,
        phaseIndex,
        phaseIndex + 1,
        i + 1,
        subTasks.length,
      );
      state.report(
        `${phase.label}: ${subTasks[i].label} (${i + 1}/${subTasks.length})`,
      );

      const ctx: PhaseContext = {
        config: state.config,
        phase,
        phaseOutputs: state.phaseOutputs,
        subTaskOutputs: state.subTaskOutputs,
        evidenceManifest: state.evidenceStore.getManifestSummary(),
        mutable: state.mutable,
      };

      const userMessage = await hooks.buildMessage(ctx, subTasks[i]);

      const template = phase.systemPromptKey
        ? promptTemplateManager.getTemplate(phase.systemPromptKey)
        : null;
      const systemPrompt = template?.content || phase.fallbackPrompt;
      // I-C: manifest injection removed (see runPhaseOnce comment above)

      if (hooks.onSubTaskStart) {
        await hooks.onSubTaskStart(i, subTasks[i], state);
      }

      // P0-A: Stagnation detection — record baseline before agent.execute
      if (!state.mutable._stagnation) state.mutable._stagnation = {};
      state.mutable._stagnation[i] = {
        startLearningsCount: state.mutable.learnings?.length ?? 0,
        startMiningStats: state.mutable._miningStats?.entitiesFound ?? 0,
      };

      const result = await agent.execute({
        message: userMessage,
        mode: "agent",
        soulId: state.sessionId,
        customInstructions: systemPrompt,
        disableForceSynthesis: phase.disableForceSynthesis ?? false,
        disableVerification: phase.disableVerification ?? true,
        disableCitationVerification: phase.disableCitationVerification,
        disableClaimVerification: phase.disableClaimVerification,
        disableMetadataVerification: phase.disableMetadataVerification,
        idleTimeoutMs: phase.idleTimeoutMs ?? 600000,
        preserveCancel: true,
        allowedTools: phase.allowedTools,
        onToolApproval: (
          _skillId: string,
          _argsSummary: string,
          approvalId: string,
        ) => {
          agent.resolveApproval(approvalId, "allow_session");
        },
        onIteration: this.makeOnIteration(hooks, state, false),
        context: {
          collectionId: state.config.collectionId,
          researchCollectionId: state.outputCollectionId,
          selectedItems: state.config.selectedItems,
        },
      });

      this.checkCancel(state.sessionId);

      // Index assignment (not push) — avoids duplicate accumulation on resume
      state.subTaskOutputs[phase.id][i] = result.content || "";

      // C3: Sub-task truncation (needsMore) — surface as a warning so the user
      // can see when a section/dimension was truncated by iteration_limit or
      // idle_timeout. Full pause-and-resume would be ideal but requires sub-task
      // checkpoint work; minimum fix is making the truncation visible.
      if (result.needsMore) {
        const subDiagReason = result.cancelled
          ? "idle_timeout"
          : "iteration_limit";
        const truncationWarning = `Subtask #${i + 1} (${phase.id}) truncated (${subDiagReason}, iterations=${result.iterations ?? "?"}) — output may be incomplete`;
        if (!state.mutable._stagnationWarnings)
          state.mutable._stagnationWarnings = [];
        state.mutable._stagnationWarnings.push(truncationWarning);
        state.onProgress?.({
          pipelineType: state.definition.type,
          stage: "executing",
          type: "detail",
          detail: `[warning] ${truncationWarning}`,
          iteration: result.iterations,
          sessionId: state.sessionId,
        });
      }

      // P0-A: Stagnation detection — compare against baseline
      const baseline = state.mutable._stagnation?.[i];
      if (baseline) {
        const newLearnings =
          (state.mutable.learnings?.length ?? 0) - baseline.startLearningsCount;
        const miningStats = state.mutable._miningStats;
        const newEntities = miningStats
          ? miningStats.entitiesFound - baseline.startMiningStats
          : 0;
        if (newLearnings < 2 && (!miningStats || newEntities < 1)) {
          const entityPart = miningStats ? `, +${newEntities} entities` : "";
          const warning = `[${phase.label} #${i + 1}] stagnant: +${newLearnings} learnings${entityPart}`;
          if (!state.mutable._stagnationWarnings)
            state.mutable._stagnationWarnings = [];
          state.mutable._stagnationWarnings.push(warning);
          state.report(warning);
        }
      }

      // C-C: Update prevDraftEnding for section-to-section continuity.
      // Previously only updated inside the subtask self-review loop, missing
      // the first-write path (when draft already clears length+citation gates
      // and loop doesn't iterate). Without this, section N+1 sees section N-1's
      // ending (or undefined), degrading writing continuity.
      // I-1: strip self-review tags + claim-evidence JSON block before computing
      // prevDraftEnding — otherwise the next section's LLM sees internal markers.
      const cleanDraftForContinuity = (result.content || "")
        .replace(
          /<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g,
          "",
        )
        .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, "");
      const draftParagraphs = cleanDraftForContinuity
        .split("\n\n")
        .filter(Boolean);
      const draftTail =
        draftParagraphs.length > 1
          ? draftParagraphs.slice(-2).join("\n\n")
          : draftParagraphs[0] || "";
      state.mutable.prevDraftEnding = draftTail.slice(0, 1500);

      if (hooks.onSubTaskComplete) {
        await hooks.onSubTaskComplete(
          i,
          subTasks[i],
          result.content || "",
          state,
        );
      }

      // ── Subtask-level loop (e.g. section self-review) ──
      if (phase.loop && phase.loop.level === "subtask") {
        const subLoopConfig = phase.loop;
        const loopKey = `_subLoop_${i}`;
        let subIter = state.mutable[loopKey] ?? 0;
        let currentDraft = state.subTaskOutputs[phase.id][i] ?? "";

        while (subIter < subLoopConfig.maxIterations) {
          try {
            if (
              !subLoopConfig.shouldContinue(
                currentDraft,
                subTasks[i],
                state.mutable,
              )
            )
              break;
          } catch {
            break;
          }
          subIter++;
          state.mutable[loopKey] = subIter;
          state.report(
            `${phase.label}: ${subTasks[i].label} self-review round ${subIter}`,
            subIter,
          );

          const loopMsg = hooks.buildSubTaskLoopMessage
            ? await hooks.buildSubTaskLoopMessage(
                ctx,
                subTasks[i],
                currentDraft,
              )
            : await hooks.buildMessage(ctx, subTasks[i]);

          // Rebuild systemPrompt (manifest handled by buildMessage via ctx)
          const loopSystemPrompt = template?.content || phase.fallbackPrompt;
          // I-C: loop manifest injection removed (same rationale as runPhaseOnce)

          const loopResult = await agent.execute({
            message: loopMsg,
            mode: "agent",
            soulId: state.sessionId,
            customInstructions: loopSystemPrompt,
            disableForceSynthesis: phase.disableForceSynthesis ?? false,
            disableVerification: phase.disableVerification ?? true,
            disableCitationVerification: phase.disableCitationVerification,
            disableClaimVerification: phase.disableClaimVerification,
            disableMetadataVerification: phase.disableMetadataVerification,
            idleTimeoutMs: phase.idleTimeoutMs ?? 600000,
            preserveCancel: true,
            allowedTools: phase.allowedTools,
            onToolApproval: (
              _skillId: string,
              _argsSummary: string,
              approvalId: string,
            ) => {
              agent.resolveApproval(approvalId, "allow_session");
            },
            onIteration: this.makeOnIteration(hooks, state, false),
            context: {
              collectionId: state.config.collectionId,
              researchCollectionId: state.outputCollectionId,
              selectedItems: state.config.selectedItems,
            },
          });

          this.checkCancel(state.sessionId);
          currentDraft = loopResult.content || "";

          // Strip self-review tags before storage
          currentDraft = currentDraft
            .replace(/<!-- self-review: \w+ -->\s*/g, "")
            .trim();

          state.subTaskOutputs[phase.id][i] = currentDraft;

          // Update prevDraftEnding for section-to-section continuity
          const draftParagraphs = currentDraft.split("\n\n").filter(Boolean);
          const draftTail =
            draftParagraphs.length > 1
              ? draftParagraphs.slice(-2).join("\n\n")
              : draftParagraphs[0] || "";
          state.mutable.prevDraftEnding = draftTail.slice(0, 1500);

          // Re-call onSubTaskComplete to update Zotero note
          if (hooks.onSubTaskComplete) {
            await hooks.onSubTaskComplete(i, subTasks[i], currentDraft, state);
          }

          await savePhaseState(state.sessionId, state, phaseIndex, i + 1);
          this.checkCancel(state.sessionId);
        }
        // Clean up loop tracking state
        delete state.mutable[loopKey];
      }

      await savePhaseState(state.sessionId, state, phaseIndex, i + 1);
      this.checkCancel(state.sessionId);
    }
  }

  // ────────────────────────────────────────────
  // State Management — see PipelineStateBuilder.ts and PipelinePersistence.ts
  // ────────────────────────────────────────────

  // ────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────

  private checkCancel(sessionId: string): void {
    const token = this.cancelTokens.get(sessionId);
    if (token?.aborted) {
      throw new Error("cancelled");
    }
  }

  private emitPhase(
    state: RunState,
    phase: PhaseDefinition,
    index: number,
    total: number,
    subIndex?: number,
    subTotal?: number,
  ): void {
    const detailStr =
      getString("research-phase-label", {
        args: { index: index + 1, total: total, name: phase.label || phase.id },
      }) || "";
    state.onProgress?.({
      pipelineType: state.definition.type,
      stage: "executing",
      type: "phase",
      detail: detailStr,
      phase: {
        id: phase.id,
        name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
        label: phase.label,
        index: index + 1,
        total,
        subIndex,
        subTotal,
        phaseStartTime:
          (state.mutable as any)?._phaseStartTimes?.[phase.id] ?? Date.now(),
      },
      sessionId: state.sessionId,
    });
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
