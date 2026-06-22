/**
 * PipelineEngine — Generic multi-phase pipeline executor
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

import MemoryStore from '../memory/MemoryStore';
import promptTemplateManager from '../prompt/PromptTemplateManager';
import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from '../../utils/progressQueue';
import { getString } from '../../utils/locale';
import { truncate } from '../../utils/truncate';

/** Map backend phase IDs to frontend display names (matches PHASE_ORDER in SubtaskList.tsx) */
const PHASE_DISPLAY_NAMES: Record<string, string> = {
  exploration: 'exploration',
  investigation: 'deep-dive',
  outline: 'outline',
  'section-writing': 'writing',
  review: 'review',
};

import type { AgentAction } from '../../types/agent';
import type {
  PipelinePreset,
  PipelineConfig,
  PipelineResult,
  PipelineSession,
  PipelinePhaseState,
  PipelineProgressEvent,
  RunState,
  PhaseDefinition,
  PhaseHooks,
  PhaseContext,
  SubTaskDef,
  PipelineStatus,
} from './types';

/** Return type from beforePipeline */
interface BeforePipelineResult {
  preMessage?: string;
  initialState?: Record<string, any>;
  outputCollectionId?: number;
  subCollectionId?: number;
}

// ── Singleton ──

class PipelineEngine {
  private static instance: PipelineEngine;
  /** Per-session cancel tokens */
  private cancelTokens = new Map<string, { aborted: boolean }>();
  /** Guard against concurrent pipeline execution */
  private running = false;
  /** Currently active AgentEngine instance (for cancel) */
  private activeAgent: any | null = null;

  private constructor() {}

  static getInstance(): PipelineEngine {
    if (!PipelineEngine.instance) {
      PipelineEngine.instance = new PipelineEngine();
    }
    return PipelineEngine.instance;
  }

  // ────────────────────────────────────────────
  // Public API
  // ────────────────────────────────────────────

  /** Check if a pipeline is currently running. */
  isRunning(): boolean {
    return this.running;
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
    if (this.running) {
      return {
        sessionId: '',
        pipelineType: preset.definition.type,
        data: { error: 'already_running' },
        completedAt: Date.now(),
      };
    }

    // Block pipeline start while Zotero sync is in progress
    if ((Zotero as any).Sync?.Runner?.syncInProgress) {
      return {
        sessionId: '',
        pipelineType: preset.definition.type,
        data: { error: 'sync_in_progress' },
        completedAt: Date.now(),
      };
    }

    const sessionId = preassignedSessionId || this.generateSessionId(preset.definition.type);
    this.cancelTokens.set(sessionId, { aborted: false });

    let state: RunState | null = null;
    let queueId: string = '';

    // Set running BEFORE any await to prevent TOCTOU race
    this.running = true;

    try {
      // ── Pre-pipeline setup (preset-specific) ──
      const setupResult: BeforePipelineResult = await (preset.beforePipeline?.(config, sessionId) ?? Promise.resolve({}));

      // ── Save initial session ──
      await this.saveSession(sessionId, {
        sessionId,
        pipelineType: preset.definition.type,
        question: config.question,
        status: 'executing',
        createdAt: Date.now(),
        updatedAt: Date.now(),
        config,
        outputCollectionId: setupResult.outputCollectionId,
        subCollectionId: setupResult.subCollectionId,
      });

      // ── Progress queue ──
      queueId = createProgressQueue(
        `${preset.definition.label}: ${config.question.slice(0, 30)}...`,
        1,
        'chrome://zotero/skin/16/universal/process.svg',
      );

      const report = this.createReportFn(queueId, onProgress, preset.definition.type, sessionId);

      // ── Create EvidenceStore ──
      const { EvidenceStore } = await import('../research/EvidenceStore');
      const evidenceStore = new EvidenceStore(
        sessionId,
        setupResult.outputCollectionId,
        setupResult.subCollectionId,
      );

      // ── Create AgentEngine (isolated from chat singleton) ──
      const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');
      const agent = new AgentEngineClass();
      this.activeAgent = agent;

      // ── Build RunState ──
      state = this.buildRunState(preset, config, sessionId, evidenceStore, report, onProgress, agent, queueId, setupResult);

      // ── Post-init hook (preset-specific, needs evidenceStore) ──
      // Runs after RunState/EvidenceStore exist, before initial checkpoint.
      // Presets own error handling (must be non-blocking).
      if (preset.afterInit) {
        try {
          await preset.afterInit(state);
        } catch (e) {
          Zotero.debug(`[Leadero] Pipeline afterInit failed (non-blocking): ${e}`);
        }
      }

      // ── Save initial checkpoint (crash-safe) ──
      await this.savePhaseState(sessionId, state, 0, 0);

      this.checkCancel(sessionId);
      report('Starting pipeline...');

      // ── Emit sessionId so bridge can capture it ──
      onProgress?.({
        pipelineType: preset.definition.type,
        stage: 'executing',
        type: 'detail',
        detail: '',
        sessionId,
      });

      // ── Run all phases ──
      const result = await this.runPhases(agent, preset, state, 0, 0);

      return result;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);

      if (state) {
        try {
          await state.evidenceStore.flush();
          const currentIdx = Object.keys(state.phaseOutputs).length;
          await this.savePhaseState(sessionId, state, currentIdx, state.subIndexTracker.value);
        } catch {
          // Best effort — don't let flush failure mask original error
        }
      }

      const status: PipelineStatus = errorMsg === 'cancelled' ? 'paused' : 'failed';
      await this.saveSession(sessionId, {
        status,
        error: errorMsg !== 'cancelled' ? errorMsg : undefined,
        updatedAt: Date.now(),
      });

      if (queueId) {
        failQueue(queueId, status === 'paused' ? 'Paused — resumable' : 'Failed');
      }

      onProgress?.({
        pipelineType: preset.definition.type,
        stage: 'error',
        type: 'detail',
        detail: errorMsg === 'cancelled' ? 'Paused — can resume' : `Error: ${errorMsg}`,
        sessionId,
      });

      return {
        sessionId,
        pipelineType: preset.definition.type,
        data: {},
        completedAt: Date.now(),
      };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.running = false;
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
    if (this.running) {
      return {
        sessionId,
        pipelineType: '',
        data: {},
        completedAt: Date.now(),
      };
    }

    // Block pipeline resume while Zotero sync is in progress
    if ((Zotero as any).Sync?.Runner?.syncInProgress) {
      return {
        sessionId,
        pipelineType: '',
        data: { error: 'sync_in_progress' },
        completedAt: Date.now(),
      };
    }
    this.running = true;
    this.cancelTokens.set(sessionId, { aborted: false });

    let queueId = '';

    try {
      const session = await this.getSession(sessionId);
      if (!session || (session.status !== 'paused' && session.status !== 'executing' && session.status !== 'failed')) {
        throw new Error(`Session ${sessionId} not found or not resumable`);
      }

      const phaseState = await this.loadPhaseState(sessionId);
      if (!phaseState) {
        await this.deleteSession(sessionId);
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
      const { getPreset } = await import('./presets');
      const preset = getPreset(pipelineType);
      if (!preset) {
        throw new Error(`No preset registered for pipeline type: ${pipelineType}`);
      }

      // ── Restore EvidenceStore ──
      const { EvidenceStore } = await import('../research/EvidenceStore');
      const evidenceStore = new EvidenceStore(
        sessionId,
        session.outputCollectionId,
        session.subCollectionId,
      );
      if (phaseState.evidenceSerialized) {
        evidenceStore.deserialize(phaseState.evidenceSerialized);
      }

      // ── Create AgentEngine ──
      const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');
      const agent = new AgentEngineClass();
      this.activeAgent = agent;

      // ── Progress queue ──
      queueId = createProgressQueue(
        `Resuming: ${config.question.slice(0, 30)}...`,
        1,
        'chrome://zotero/skin/16/universal/process.svg',
      );

      const report = this.createReportFn(queueId, onProgress, pipelineType, sessionId);

      // ── Build RunState from checkpoint ──
      const state = this.buildRunStateFromCheckpoint(
        preset, config, sessionId, evidenceStore, report, onProgress, agent, queueId,
        session, phaseState,
      );

      // ── Resume-specific state rebuild (preset hook) ──
      await preset.onResume?.(state);

      // ── Update session status ──
      await this.saveSession(sessionId, { status: 'executing', error: undefined, updatedAt: Date.now() });

      onProgress?.({
        pipelineType,
        stage: 'executing',
        type: 'detail',
        detail: '',
        sessionId,
      });

      // ── Continue from checkpoint ──
      const result = await this.runPhases(
        agent, preset, state,
        phaseState.currentPhaseIndex,
        phaseState.currentSubIndex,
      );

      return result;
    } catch (error) {
      const errorMsg = error instanceof Error ? error.message : String(error);
      await this.saveSession(sessionId, { status: 'paused', error: errorMsg, updatedAt: Date.now() });
      if (queueId) failQueue(queueId, 'Resumed pipeline failed');
      return {
        sessionId,
        pipelineType: '',
        data: {},
        completedAt: Date.now(),
      };
    } finally {
      this.cancelTokens.delete(sessionId);
      this.running = false;
      this.activeAgent = null;
    }
  }

  /** Cancel a running or ghost pipeline session. */
  async cancel(sessionId?: string): Promise<void> {
    if (sessionId) {
      const token = this.cancelTokens.get(sessionId);
      if (token) {
        token.aborted = true;
      } else {
        // Ghost session: no active token — mark as cancelled directly
        await this.saveSession(sessionId, { status: 'cancelled' as PipelineStatus, updatedAt: Date.now() });
        await this.deletePhaseState(sessionId);
      }
    } else {
      // No sessionId: cancel the most recent running session
      for (const token of this.cancelTokens.values()) {
        token.aborted = true;
      }
    }
    if (this.activeAgent && typeof this.activeAgent.cancelExecution === 'function') {
      this.activeAgent.cancelExecution();
    }
  }

  /** List pipeline sessions, optionally filtered by type. */
  async listSessions(pipelineType?: string): Promise<PipelineSession[]> {
    const sessions = await this.querySessions();
    if (pipelineType) {
      return sessions.filter(s => s.pipelineType === pipelineType);
    }
    return sessions;
  }

  /** Get a single session by ID. */
  async getSession(sessionId: string): Promise<PipelineSession | null> {
    const sessions = await this.listSessions();
    return sessions.find(s => s.sessionId === sessionId) ?? null;
  }

  /** Delete a session and its phase state. */
  async deleteSession(sessionId: string): Promise<void> {
    await MemoryStore.delete(`pipeline-${sessionId}`);
    await MemoryStore.delete(`pipeline-${sessionId}-state`);
  }

  /** Recover ghost sessions on startup. */
  async initialize(): Promise<void> {
    try {
      const sessions = await this.listSessions();
      const ghosts = sessions.filter(s => s.status === 'executing');
      for (const session of ghosts) {
        await this.saveSession(session.sessionId, { status: 'paused', updatedAt: Date.now() });
      }
      if (ghosts.length > 0) {
        Zotero.debug(`[Leadero] Pipeline: recovered ${ghosts.length} ghost session(s)`);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] Pipeline: ghost recovery failed: ${e}`);
    }
  }

  /** List paused or executing sessions (resumable candidates). */
  async listPausedSessions(): Promise<PipelineSession[]> {
    const sessions = await this.listSessions();
    return sessions.filter(s => s.status === 'paused' || s.status === 'executing');
  }

  /** Delete all sessions; returns the number of sessions removed. */
  async clearAllSessions(): Promise<number> {
    const sessions = await this.listSessions();
    let count = 0;
    for (const session of sessions) {
      await this.deleteSession(session.sessionId);
      count++;
    }
    return count;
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

      if (!phaseHooks) {
        state.report(`Phase ${i + 1}/${definition.phases.length}: ${phase.label} — no hooks defined, skipping`);
        continue;
      }

      this.emitPhase(state, phase, i, definition.phases.length);
      state.report(`Phase ${i + 1}/${definition.phases.length}: ${phase.label}`);

      try {
        // ── Pause before if requested ──
        if (phase.pauseBefore) {
          await this.savePhaseState(state.sessionId, state, i, 0);
          await this.saveSession(state.sessionId, { status: 'paused', updatedAt: Date.now() });
          state.onProgress?.({
            pipelineType: definition.type,
            stage: 'waiting_user',
            type: 'detail',
            detail: `Waiting for confirmation before ${phase.label}`,
            phase: { id: phase.id, name: PHASE_DISPLAY_NAMES[phase.id] || phase.id, label: phase.label, index: i + 1, total: definition.phases.length },
            sessionId: state.sessionId,
          });
          completeQueue(state.queueId, 'Paused — awaiting confirmation');
          return {
            sessionId: state.sessionId,
            pipelineType: definition.type,
            data: state.phaseOutputs,
            completedAt: Date.now(),
          };
        }

        // ── Execute phase ──
        const phaseResult = await this.runPhase(agent, phase, phaseHooks, state, i, preset);

        // ── Handle runtime truncation pause ──
        if (phaseResult.truncated) {
          await this.savePhaseState(state.sessionId, state, i, 0);
          await this.saveSession(state.sessionId, { status: 'paused', updatedAt: Date.now() });
          completeQueue(state.queueId, 'Paused — context limit');
          return {
            sessionId: state.sessionId,
            pipelineType: definition.type,
            data: state.phaseOutputs,
            completedAt: Date.now(),
          };
        }

        state.phaseOutputs[phase.id] = phaseResult.output;

        // ── Phase-level loop (e.g. outline self-review) ──
        if (phase.loop && phase.loop.level === 'phase') {
          const loopConfig = phase.loop;
          let loopIter = state.mutable._phaseLoopIteration ?? 0;
          let currentOutput = phaseResult.output;

          while (loopIter < loopConfig.maxIterations) {
            try {
              if (!loopConfig.shouldContinue(currentOutput, state.mutable)) break;
            } catch { break; }
            loopIter++;
            state.mutable._phaseLoopIteration = loopIter;
            state.report(
              `${phase.label} improvement round ${loopIter}`,
              loopIter,
              { phase: { id: phase.id, name: PHASE_DISPLAY_NAMES[phase.id] || phase.id, label: phase.label, index: i + 1, total: definition.phases.length } },
            );

            const ctx: PhaseContext = {
              config: state.config, phase, phaseOutputs: state.phaseOutputs,
              subTaskOutputs: state.subTaskOutputs,
              evidenceManifest: state.evidenceStore.getManifestSummary(),
              mutable: state.mutable,
            };
            const loopMessage = phaseHooks.buildLoopMessage
              ? await phaseHooks.buildLoopMessage(ctx, currentOutput)
              : await phaseHooks.buildMessage(ctx);

            const loopResult = await this.runPhaseOnce(agent, phase, phaseHooks, state, i, preset, loopMessage);

            if (loopResult.truncated) {
              phaseResult.output = loopResult.output;
              phaseResult.truncated = true;
              state.phaseOutputs[phase.id] = loopResult.output;
              break;
            }

            currentOutput = loopResult.output;
            state.phaseOutputs[phase.id] = currentOutput;

            await this.savePhaseState(state.sessionId, state, i, 0);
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
          const resumeFromSub = (i === startPhase && startSub > 0) ? startSub : 0;

          // Send sub-task labels (dimensions/sections) to frontend for progress display
          const subTaskLabels = subTasks.map(st => st.label);
          const subTaskKey = phase.id === 'investigation' ? 'dimensions'
            : phase.id === 'section-writing' ? 'sections' : null;
          if (subTaskKey && subTaskLabels.length > 0) {
            state.onProgress?.({
              pipelineType: definition.type,
              stage: 'executing',
              type: 'detail',
              detail: '',
              [subTaskKey]: subTaskLabels,
              phase: { id: phase.id, name: PHASE_DISPLAY_NAMES[phase.id] || phase.id, label: phase.label, index: i + 1, total: definition.phases.length },
              sessionId: state.sessionId,
            });
          }

          await this.runSubTasks(agent, phase, phaseHooks, subTasks, state, i, resumeFromSub);
        }

        // ── Phase complete callback ──
        await phaseHooks.onPhaseComplete?.(phaseResult.output, state);

        // P2-A: Quality gate (soft — collect warnings only)
        if (phase.qualityGate) {
          try {
            const gateWarnings = phase.qualityGate(state, i, 0) || [];
            if (gateWarnings.length > 0) {
              if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
              state.mutable._qualityWarnings.push(...gateWarnings);
              state.onProgress?.({
                pipelineType: definition.type,
                stage: 'executing',
                type: 'detail',
                detail: `Quality gate: ${gateWarnings.length} warning(s)`,
                warnings: gateWarnings,
                phase: { id: phase.id, name: PHASE_DISPLAY_NAMES[phase.id] || phase.id, label: phase.label, index: i + 1, total: definition.phases.length },
                sessionId: state.sessionId,
              });
            }
          } catch { /* quality gate must be non-blocking */ }
        }

        // ── Save checkpoint ──
        await this.savePhaseState(state.sessionId, state, i, 0);

        // ── Pause after if requested ──
        if (phase.pauseAfter) {
          await this.saveSession(state.sessionId, { status: 'paused', updatedAt: Date.now() });
          state.onProgress?.({
            pipelineType: definition.type,
            stage: 'waiting_user',
            type: 'detail',
            detail: `Completed ${phase.label} — waiting for confirmation`,
            phase: { id: phase.id, name: PHASE_DISPLAY_NAMES[phase.id] || phase.id, label: phase.label, index: i + 1, total: definition.phases.length },
            sessionId: state.sessionId,
          });
          completeQueue(state.queueId, 'Paused — awaiting confirmation');
          return {
            sessionId: state.sessionId,
            pipelineType: definition.type,
            data: state.phaseOutputs,
            completedAt: Date.now(),
          };
        }

        this.checkCancel(state.sessionId);
      } catch (error) {
        if (error instanceof Error && error.message === 'cancelled') throw error;
        throw error;
      }
    }

    // ── All phases complete — build final result ──
    const result = await buildResult(state);

    await this.saveSession(state.sessionId, {
      status: 'completed',
      completedAt: Date.now(),
      updatedAt: Date.now(),
      result,
    });
    completeQueue(state.queueId, 'Complete');
    state.onProgress?.({
      pipelineType: definition.type,
      stage: 'done',
      type: 'detail',
      detail: 'Pipeline complete',
      sessionId: state.sessionId,
    });

    MemoryStore.delete(`pipeline-${state.sessionId}-state`).catch(() => {});

    return result;
  }

  /**
   * Build onIteration callback for agent.execute.
   * Extracted to avoid duplicating across runPhaseOnce, runSubTasks, and subtask loop.
   */
  private makeOnIteration(
    hooks: PhaseHooks,
    state: RunState,
    reportIterations: boolean = true,
  ): (iteration: number, info: { status: string; tools?: any[] }) => void {
    return (iteration: number, info: { status: string; tools?: any[] }) => {
      if (reportIterations) {
        state.report(`iter-${iteration}-${info.status}`, iteration, { toolCallCount: iteration });
      }

      const tools = info.tools || [];
      for (const t of tools) {
        hooks.onToolResult?.(t.name, t.arguments, t.result, t.success, state);

        if (t.name && t.result !== undefined) {
          const rawResult = typeof t.result === 'string' ? t.result : JSON.stringify(t.result);
          const truncatedResult = truncate(rawResult, 2000, { suffix: '...[truncated]' });
          state.actionLog.push({
            toolName: t.name,
            arguments: typeof t.arguments === 'string' ? t.arguments : JSON.stringify(t.arguments),
            result: truncatedResult,
            success: t.success,
          } as AgentAction);
        }
      }

      if (state.actionLog.length > 500) {
        state.actionLog = state.actionLog.slice(-200);
      }
    };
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

    return this.runPhaseOnce(agent, phase, hooks, state, phaseIndex, preset, fullMessage);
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
    let systemPrompt = template?.content || phase.fallbackPrompt;

    const manifest = state.evidenceStore.getManifestSummary();
    if (manifest) {
      systemPrompt += '\n\n' + manifest;
    }

    const result = await agent.execute({
      message: messageOverride,
      mode: 'agent',
      soulId: state.sessionId,
      customInstructions: systemPrompt,
      disableForceSynthesis: phase.disableForceSynthesis ?? false,
      disableVerification: phase.disableVerification ?? true,
      idleTimeoutMs: phase.idleTimeoutMs ?? 600000,
      preserveCancel: true,
      allowedTools: phase.allowedTools,
      onToolApproval: (_skillId: string, _argsSummary: string, approvalId: string) => {
        agent.resolveApproval(approvalId, 'allow_session');
      },
      onIteration: this.makeOnIteration(hooks, state),
      context: {
        collectionId: state.config.collectionId,
        researchCollectionId: state.outputCollectionId,
        selectedItems: state.config.selectedItems,
      },
    });

    this.checkCancel(state.sessionId);

    const content = result.content || '';
    const truncated = !!(result as any).truncated || result.needsMore;

    if (truncated) {
      preset.onTruncated?.(state, phaseIndex, 0);
      await this.savePhaseState(state.sessionId, state, phaseIndex, 0);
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

      this.emitPhase(state, phase, phaseIndex, phaseIndex + 1, i + 1, subTasks.length);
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
      let systemPrompt = template?.content || phase.fallbackPrompt;
      const manifest = state.evidenceStore.getManifestSummary();
      if (manifest) {
        systemPrompt += '\n\n' + manifest;
      }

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
        mode: 'agent',
        soulId: state.sessionId,
        customInstructions: systemPrompt,
        disableForceSynthesis: phase.disableForceSynthesis ?? false,
        disableVerification: phase.disableVerification ?? true,
        idleTimeoutMs: phase.idleTimeoutMs ?? 600000,
        preserveCancel: true,
        allowedTools: phase.allowedTools,
        onToolApproval: (_skillId: string, _argsSummary: string, approvalId: string) => {
          agent.resolveApproval(approvalId, 'allow_session');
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
      state.subTaskOutputs[phase.id][i] = result.content || '';

      // P0-A: Stagnation detection — compare against baseline
      const baseline = state.mutable._stagnation?.[i];
      if (baseline) {
        const newLearnings = (state.mutable.learnings?.length ?? 0) - baseline.startLearningsCount;
        const miningStats = state.mutable._miningStats;
        const newEntities = miningStats ? miningStats.entitiesFound - baseline.startMiningStats : 0;
        if (newLearnings < 2 && (!miningStats || newEntities < 1)) {
          const entityPart = miningStats ? `, +${newEntities} entities` : '';
          const warning = `[${phase.label} #${i + 1}] stagnant: +${newLearnings} learnings${entityPart}`;
          if (!state.mutable._stagnationWarnings) state.mutable._stagnationWarnings = [];
          state.mutable._stagnationWarnings.push(warning);
          state.report(warning);
        }
      }

      if (hooks.onSubTaskComplete) {
        await hooks.onSubTaskComplete(i, subTasks[i], result.content || '', state);
      }

      // ── Subtask-level loop (e.g. section self-review) ──
      if (phase.loop && phase.loop.level === 'subtask') {
        const subLoopConfig = phase.loop;
        const loopKey = `_subLoop_${i}`;
        let subIter = state.mutable[loopKey] ?? 0;
        let currentDraft = state.subTaskOutputs[phase.id][i] ?? '';

        while (subIter < subLoopConfig.maxIterations) {
          try {
            if (!subLoopConfig.shouldContinue(currentDraft, subTasks[i], state.mutable)) break;
          } catch { break; }
          subIter++;
          state.mutable[loopKey] = subIter;
          state.report(`${phase.label}: ${subTasks[i].label} self-review round ${subIter}`, subIter);

          const loopMsg = hooks.buildSubTaskLoopMessage
            ? await hooks.buildSubTaskLoopMessage(ctx, subTasks[i], currentDraft)
            : await hooks.buildMessage(ctx, subTasks[i]);

          // Rebuild systemPrompt (manifest may have changed from tool calls)
          let loopSystemPrompt = template?.content || phase.fallbackPrompt;
          const loopManifest = state.evidenceStore.getManifestSummary();
          if (loopManifest) loopSystemPrompt += '\n\n' + loopManifest;

          const loopResult = await agent.execute({
            message: loopMsg,
            mode: 'agent',
            soulId: state.sessionId,
            customInstructions: loopSystemPrompt,
            disableForceSynthesis: phase.disableForceSynthesis ?? false,
            disableVerification: phase.disableVerification ?? true,
            idleTimeoutMs: phase.idleTimeoutMs ?? 600000,
            preserveCancel: true,
            allowedTools: phase.allowedTools,
            onToolApproval: (_skillId: string, _argsSummary: string, approvalId: string) => {
              agent.resolveApproval(approvalId, 'allow_session');
            },
            onIteration: this.makeOnIteration(hooks, state, false),
            context: {
              collectionId: state.config.collectionId,
              researchCollectionId: state.outputCollectionId,
              selectedItems: state.config.selectedItems,
            },
          });

          this.checkCancel(state.sessionId);
          currentDraft = loopResult.content || '';

          // Strip self-review tags before storage
          currentDraft = currentDraft.replace(/<!-- self-review: \w+ -->\s*/g, '').trim();

          state.subTaskOutputs[phase.id][i] = currentDraft;

          // Update prevDraftEnding for section-to-section continuity
          const draftParagraphs = currentDraft.split('\n\n').filter(Boolean);
          const draftTail = draftParagraphs.length > 1
            ? draftParagraphs.slice(-2).join('\n\n')
            : (draftParagraphs[0] || '');
          state.mutable.prevDraftEnding = draftTail.slice(0, 1500);

          // Re-call onSubTaskComplete to update Zotero note
          if (hooks.onSubTaskComplete) {
            await hooks.onSubTaskComplete(i, subTasks[i], currentDraft, state);
          }

          await this.savePhaseState(state.sessionId, state, phaseIndex, i + 1);
          this.checkCancel(state.sessionId);
        }
        // Clean up loop tracking state
        delete state.mutable[loopKey];
      }

      await this.savePhaseState(state.sessionId, state, phaseIndex, i + 1);
      this.checkCancel(state.sessionId);
    }
  }

  // ────────────────────────────────────────────
  // State Management
  // ────────────────────────────────────────────

  private buildRunState(
    preset: PipelinePreset,
    config: PipelineConfig,
    sessionId: string,
    evidenceStore: any,
    report: (detail: string, iteration?: number, extra?: Record<string, any>) => void,
    onProgress: ((event: PipelineProgressEvent) => void) | undefined,
    agent: any,
    queueId: string,
    setupResult: BeforePipelineResult,
  ): RunState {
    return {
      sessionId,
      definition: preset.definition,
      config,
      evidenceStore,
      phaseOutputs: {},
      subTaskOutputs: {},
      actionLog: [],
      report,
      onProgress,
      queueId,
      outputCollectionId: setupResult.outputCollectionId,
      subCollectionId: setupResult.subCollectionId,
      subIndexTracker: { value: 0 },
      mutable: {
        ...(setupResult.initialState ?? {}),
        ...(setupResult.preMessage ? { preMessage: setupResult.preMessage } : {}),
      },
      runtimeAgent: agent,
    };
  }

  private buildRunStateFromCheckpoint(
    preset: PipelinePreset,
    config: PipelineConfig,
    sessionId: string,
    evidenceStore: any,
    report: (detail: string, iteration?: number, extra?: Record<string, any>) => void,
    onProgress: ((event: PipelineProgressEvent) => void) | undefined,
    agent: any,
    queueId: string,
    session: PipelineSession,
    phaseState: PipelinePhaseState,
  ): RunState {
    return {
      sessionId,
      definition: preset.definition,
      config,
      evidenceStore,
      phaseOutputs: { ...phaseState.phaseOutputs },
      subTaskOutputs: { ...phaseState.subTaskOutputs },
      actionLog: [...(phaseState.actionLog || [])],
      report,
      onProgress,
      queueId,
      outputCollectionId: session.outputCollectionId,
      subCollectionId: session.subCollectionId,
      subIndexTracker: { value: phaseState.currentSubIndex },
      mutable: { ...(phaseState.metadata || {}), _evidenceSerialized: phaseState.evidenceSerialized },
      runtimeAgent: agent,
    };
  }

  private buildPhaseState(
    state: RunState,
    phaseIndex: number,
    subIndex: number,
  ): PipelinePhaseState {
    return {
      sessionId: state.sessionId,
      pipelineType: state.definition.type,
      phaseOutputs: state.phaseOutputs,
      subTaskOutputs: state.subTaskOutputs,
      currentPhaseIndex: phaseIndex,
      currentSubIndex: subIndex,
      evidenceSerialized: state.evidenceStore.serialize(),
      actionLog: state.actionLog.length > 200 ? state.actionLog.slice(-200) : state.actionLog,
      metadata: state.mutable,
    };
  }

  // ────────────────────────────────────────────
  // Persistence (MemoryStore)
  // ────────────────────────────────────────────

  private async saveSession(sessionId: string, updates: Partial<PipelineSession>): Promise<void> {
    const session = await this.getSession(sessionId);
    // Merge: base defaults → existing session → explicit updates (updates wins)
    const merged: PipelineSession = {
      sessionId,
      pipelineType: session?.pipelineType ?? '',
      question: session?.question ?? '',
      status: session?.status ?? 'executing',
      createdAt: session?.createdAt ?? Date.now(),
      updatedAt: Date.now(),
      ...(session || {}),
      ...updates,
    } as PipelineSession;
    await MemoryStore.create({
      id: `pipeline-${sessionId}`,
      soulId: 'pipeline-sessions',
      tier: 'facts',
      key: 'session',
      content: JSON.stringify(merged),
      timestamp: Date.now(),
    });
  }

  private async savePhaseState(sessionId: string, state: RunState, phaseIndex: number, subIndex: number): Promise<void> {
    const phaseState = this.buildPhaseState(state, phaseIndex, subIndex);
    await MemoryStore.create({
      id: `pipeline-${sessionId}-state`,
      soulId: 'pipeline-sessions',
      tier: 'facts',
      key: 'phase-state',
      content: JSON.stringify(phaseState),
      timestamp: Date.now(),
    });
  }

  private async loadPhaseState(sessionId: string): Promise<PipelinePhaseState | null> {
    const entry = await MemoryStore.get(`pipeline-${sessionId}-state`);
    if (!entry) return null;
    try {
      return JSON.parse(entry.content) as PipelinePhaseState;
    } catch {
      return null;
    }
  }

  private async deletePhaseState(sessionId: string): Promise<void> {
    await MemoryStore.delete(`pipeline-${sessionId}-state`);
  }

  private async querySessions(): Promise<PipelineSession[]> {
    const entries = await MemoryStore.query({ soulId: 'pipeline-sessions' });
    return entries
      .filter((e: any) => e.key === 'session')
      .map((e: any) => {
        try {
          return JSON.parse(e.content) as PipelineSession;
        } catch {
          return null;
        }
      })
      .filter((s: PipelineSession | null): s is PipelineSession => s !== null);
  }

  // ────────────────────────────────────────────
  // Helpers
  // ────────────────────────────────────────────

  private checkCancel(sessionId: string): void {
    const token = this.cancelTokens.get(sessionId);
    if (token?.aborted) {
      throw new Error('cancelled');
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
    const detailStr = getString('research-phase-label', {
      args: { index: index + 1, total: total, name: phase.label || phase.id },
    }) || '';
    state.onProgress?.({
      pipelineType: state.definition.type,
      stage: 'executing',
      type: 'phase',
      detail: detailStr,
      phase: {
        id: phase.id,
        name: PHASE_DISPLAY_NAMES[phase.id] || phase.id,
        label: phase.label,
        index: index + 1,
        total,
        subIndex,
        subTotal,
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
    return (detail: string, iteration?: number, extra?: Record<string, any>) => {
      updateProgress(queueId, 1, detail);
      if (!detail.startsWith('iter-')) {
        onProgress?.({
          pipelineType,
          stage: 'executing',
          type: 'detail',
          detail,
          iteration,
          ...extra,
          sessionId,
        });
      } else if (extra) {
        onProgress?.({
          pipelineType,
          stage: 'executing',
          type: 'detail',
          detail: '',
          ...extra,
          sessionId,
        });
      }
    };
  }
}

export default PipelineEngine;
export type { PipelineEngine };
