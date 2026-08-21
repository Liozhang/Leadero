/**
 * PipelinePhaseRunner — phase loop and single-phase execution for PipelineEngine
 *
 * Extracted from PipelineEngine.runPhases / runPhase* / makeOnIteration.
 * Owns the phase-level loop, resume optimization, truncation handling,
 * and the agent.execute call for a single phase.
 */

import promptTemplateManager from "../prompt/PromptTemplateManager";
import { getString } from "../../utils/locale";
import { toErrorMessage } from "../../utils/error";
import { truncate } from "../../utils/truncate";
import {
  createProgressQueue,
  updateProgress,
  completeQueue,
  failQueue,
} from "../../utils/progressQueue";
import {
  savePhaseState,
  saveSession,
  saveToolCallSnapshot,
} from "./PipelinePersistence";
import { AgentInterruptManager } from "../agent/AgentInterruptManager";
import MemoryStore from "../memory/MemoryStore";
import type {
  PipelinePreset,
  PipelineResult,
  RunState,
  PhaseDefinition,
  PhaseHooks,
  PhaseContext,
  SubTaskDef,
} from "./types";
import type PipelineEngine from "./PipelineEngine";
import { PipelineSubTaskRunner } from "./PipelineSubTaskRunner";

// ── Re-export helpers that subclasses need ──

/** Build onIteration callback for agent.execute. */
export function makeOnIteration(
  hooks: PhaseHooks,
  state: RunState,
  reportIterations: boolean = true,
  touchHeartbeat?: () => void,
): (iteration: number, info: { status: string; tools?: any[] }) => void {
  // Dedup state: onIteration fires once per tool completion (each carrying a
  // FULL snapshot of all tools so far) PLUS a final round-end snapshot. Without
  // dedup, onToolResult + actionLog.push would be invoked 2-4× per tool,
  // inflating GraphTracker counts, actionLog (re-counted again on resume), and
  // QueryCollector. We key by (name + result-prefix) within the current
  // iteration and clear when the iteration counter advances.
  let lastIteration = -1;
  const processed = new Set<string>();

  return (iteration: number, info: { status: string; tools?: any[] }) => {
    // R1: refresh heartbeat on every iteration so sub-task execution
    // (reportIterations=false) isn't wrongly evicted by the 5-min stale TTL.
    touchHeartbeat?.();

    if (reportIterations) {
      state.report(`iter-${iteration}-${info.status}`, iteration, {
        toolCallCount: iteration,
      });
    }

    if (iteration !== lastIteration) {
      processed.clear();
      lastIteration = iteration;
    }

    const tools = info.tools || [];
    for (const t of tools) {
      // Skip tools that haven't completed yet — intermediate snapshots include
      // pending tools (result undefined) which must not trigger side-effects.
      if (t.result === undefined) continue;
      const resultKey = typeof t.result === "string" ? t.result : JSON.stringify(t.result);
      // P3: include arguments in the dedup key so two distinct same-name calls
      // with similar result prefixes (e.g. two search-items calls returning
      // similar JSON headers) are not silently dropped as duplicates.
      const argsKey = typeof t.arguments === "string"
        ? t.arguments
        : JSON.stringify(t.arguments);
      const dedupKey = `${t.name}|${argsKey.slice(0, 120)}|${resultKey.slice(0, 200)}`;
      if (processed.has(dedupKey)) continue;
      processed.add(dedupKey);

      hooks.onToolResult?.(t.name, t.arguments, t.result, t.success, state);

      if (t.name) {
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
        } as any);
      }
    }

    if (state.actionLog.length > 500) {
      state.actionLog = state.actionLog.slice(-200);
    }

    // ── Tool-call-level checkpoint (Layer 3 whitebox) ──
    // Snapshot every 5 tool completions so a crash mid-phase can resume from
    // the latest tool-call state instead of losing the entire phase's work.
    // Uses a separate MemoryStore key so it never collides with phase-state.
    const snapshotKey = `pipeline-${state.sessionId}-toolcall-snapshot`;
    const lastSnapshotCount = parseInt(
      state.mutable._lastToolCallSnapshotCount ?? "0",
      10,
    );
    const newToolCount =
      state.actionLog.length - (state.mutable._lastActionLogLength ?? 0);
    if (
      newToolCount >= 5 ||
      (state.mutable._lastActionLogLength != null &&
        newToolCount > 0 &&
        state.actionLog.length - lastSnapshotCount >= 10)
    ) {
      state.mutable._lastToolCallSnapshotCount = state.actionLog.length;
      state.mutable._lastActionLogLength = state.actionLog.length;
      void saveToolCallSnapshot(snapshotKey, state).catch(() => {
        // Non-blocking: tool-call snapshots are best-effort
      });
    } else if (state.mutable._lastActionLogLength == null) {
      state.mutable._lastActionLogLength = state.actionLog.length;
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
          } catch (e) {
            Zotero.debug("[Leadero] PipelinePhaseRunner: " + e);
            /* semantic progress is best-effort — never block pipeline */
          }
        })
        .catch(() => {
          /* module load failure — ignore */
        });
    }
  };
}

/** Emit a phase-start progress event. */
export function emitPhase(
  engine: PipelineEngine,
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
      name: phase.label || phase.id,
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

// ── Phase execution ──

export class PipelinePhaseRunner {
  constructor(
    private engine: PipelineEngine,
    private subTaskRunner: PipelineSubTaskRunner,
  ) {}

  /**
   * Run phases from startPhase/startSub.
   */
  async runPhases(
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

      // H4: track the real running phase index so the error-path checkpoint in
      // PipelineEngine doesn't fall back to Object.keys(phaseOutputs).length,
      // which overcounts for hasSubTasks phases (their main-execute output lands
      // in phaseOutputs before sub-tasks finish → resume would skip the phase's
      // remaining sub-tasks).
      state.mutable._currentPhaseIndex = i;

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
      // phase is active. Skip for pauseBefore phases on FIRST execution (the
      // pause block below saves its own checkpoint). On resume into a
      // pauseBefore phase (i === startPhase) the pause is skipped (E1 fix:
      // resume = user confirmation), so we must save the entry checkpoint here.
      if (!phase.pauseBefore || i === startPhase) {
        await savePhaseState(state.sessionId, state, i, 0);
      }

      emitPhase(this.engine, state, phase, i, definition.phases.length);
      state.report(
        `Phase ${i + 1}/${definition.phases.length}: ${phase.label}`,
      );

      try {
        // ── Pause before if requested ──
        // E1: skip pause on resume (i === startPhase) — resuming into a
        // pauseBefore phase means the user confirmed and wants to proceed.
        // Without this, the phase re-pauses infinitely on every resume.
        if (phase.pauseBefore && i !== startPhase) {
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
              name: phase.label || phase.id,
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

          // R2: truncation death-loop guard. When a phase truncates it pauses;
          // on resume it re-executes and may truncate again → an unbounded
          // pause/resume cycle when the phase's work genuinely exceeds the
          // context budget. _resumeReExecCount only governs the reuse
          // optimization, not the fresh-execution path, so it can't break this.
          // After MAX cycles, accept the partial output and proceed (degraded
          // but resumable) instead of looping forever until the user gives up.
          const MAX_TRUNCATION_CYCLES = 3;
          const truncKey = `_truncCount_${phase.id}`;
          const truncCount =
            ((state.mutable as any)[truncKey] ?? 0) + 1;
          (state.mutable as any)[truncKey] = truncCount;

          if (truncCount > MAX_TRUNCATION_CYCLES) {
            // Budget exhausted — break the loop.
            if (!state.mutable._stagnationWarnings)
              state.mutable._stagnationWarnings = [];
            state.mutable._stagnationWarnings.push(
              `[${phase.label}] truncated ${truncCount}× across resumes — accepting partial output to break the pause/resume loop. The phase's work may exceed the model's context window; consider narrowing scope or using a larger-context model.`,
            );
            state.onProgress?.({
              pipelineType: definition.type,
              stage: "executing",
              type: "detail",
              detail: `Phase ${phase.label}: truncation loop broken after ${truncCount} cycles — continuing with partial output`,
              sessionId: state.sessionId,
            });
            // Reset so a fresh run starts clean, then fall through to normal
            // phase completion (subTasks undefined → subtask block skipped).
            delete (state.mutable as any)[truncKey];
          } else {
            // Normal truncation pause — give the user a chance to resume.
            // ROOT CAUSE FIX: truncation pause previously returned without calling
            // buildResult, guaranteeing empty report on any truncation. Now attempt
            // buildResult with whatever phases completed — section drafts from
            // section-writing can still produce a usable partial report even if
            // review didn't finish. buildResult has its own 3-tier fallback.
            let partialReport: any = undefined;
            try {
              // M-P5-2: partial=true skips durable side effects (note creation,
              // keyword archive, theme-cursor advance) — the completion path's
              // buildResult runs them once. Avoids duplicate notes / double
              // cursor-advance on truncation→resume.
              const partialResult = await preset.buildResult(state, { partial: true });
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
        }

        state.phaseOutputs[phase.id] = phaseResult.output;

        // ── Phase-level loop (e.g. outline self-review) ──
        if (phase.loop && phase.loop.level === "phase") {
          // onPhasePreLoop runs BEFORE shouldContinue so hooks can populate
          // state.mutable (e.g. review sets _revisionContext) that the loop
          // gate reads. Without this, the verdict computed by cross-soul
          // review would land in onPhaseComplete (after the loop) and the
          // loop would never iterate — a dead-code bug.
          if (phaseHooks.onPhasePreLoop) {
            await phaseHooks.onPhasePreLoop(phaseResult.output, state);
          }
          const loopConfig = phase.loop;
          let loopIter = state.mutable._phaseLoopIteration ?? 0;
          let currentOutput = phaseResult.output;

          while (loopIter < loopConfig.maxIterations) {
            try {
              if (!loopConfig.shouldContinue(currentOutput, state.mutable))
                break;
            } catch (e) {
              Zotero.debug("[Leadero] PipelinePhaseRunner: " + e);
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
                  name: phase.label || phase.id,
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
              // M-1: keep currentOutput in sync so the unconditional assignment
              // after the loop doesn't clobber the fresh truncated partial with
              // the previous iteration's stale output (breaking the "preserve
              // partial for resume" intent).
              currentOutput = loopResult.output;
              break;
            }

            currentOutput = loopResult.output;
            state.phaseOutputs[phase.id] = currentOutput;

            // Re-run pre-loop hook so the next shouldContinue check sees the
            // verdict from the revised output (re-evaluates the retried draft).
            if (phaseHooks.onPhasePreLoop) {
              await phaseHooks.onPhasePreLoop(currentOutput, state);
            }

            await savePhaseState(state.sessionId, state, i, 0);
            this.engine.checkCancel(state.sessionId);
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

          // startSub > 0 means we're resuming mid-subtask (only relevant when i === startPhase).
          // E4: only honor startSub when the partial output was actually reused. If the phase
          // was fully re-executed (parseOutput failed / budget exhausted), old subtask outputs
          // are stale and must be discarded — resume from sub 0 with a clean slate.
          const reused = !!phaseResult.reused;
          const resumeFromSub = i === startPhase && startSub > 0 && reused ? startSub : 0;
          if (i === startPhase && startSub > 0 && !reused) {
            delete state.subTaskOutputs[phase.id];
          }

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
                const s = summaries[idx]; // R4: was idx+1 (off-by-one — 0-based write, 1-based read)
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
                name: phase.label || phase.id,
                label: phase.label,
                index: i + 1,
                total: definition.phases.length,
              },
              sessionId: state.sessionId,
            });
          }

          await this.subTaskRunner.runSubTasks(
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
              name: phase.label || phase.id,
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
              const gateWarnings = phase.qualityGate(state) || [];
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
                    name: phase.label || phase.id,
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
              name: phase.label || phase.id,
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
        // E2: save i+1 (next phase), not i (just-completed phase). Saving i
        // means a hard crash before the next iteration's entry-checkpoint
        // write would cause resume to re-run this phase's subtasks (duplicate
        // notes, wasted tokens). Mirrors pauseAfter's L590 which saves i+1.
        await savePhaseState(state.sessionId, state, i + 1, 0);

        this.engine.checkCancel(state.sessionId);

        // A-B1: Phase completed normally (not truncated) — reset resume
        // re-execution counter. Without this, the counter persists across
        // checkpoints and accumulates across sessions, causing future resumes
        // to skip the optimization prematurely.
        state.mutable._resumeReExecCount = {};
      } catch (error) {
        // L-12: both branches previously re-threw identically, making this
        // catch a no-op. Kept the try/catch shape so a future need to
        // differentiate cancellation here has an obvious place to land.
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
   * Execute a phase with resume optimization.
   */
  async runPhaseWithResumeReuse(
    agent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    state: RunState,
    phaseIndex: number,
    preset: PipelinePreset,
    startPhase: number,
  ): Promise<{ output: any; subTasks?: SubTaskDef[]; truncated?: boolean; reused?: boolean }> {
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
            return { output: partialOutput, subTasks: parsed.subTasks, reused: true };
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
  async runPhase(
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
  async runPhaseOnce(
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

    // ── Whitebox interrupt policy (Layer 4 configurable HITL) ──
    // Set per-phase overrides for the duration of agent.execute(), then
    // clear them so chat-mode executions (which share the singleton) are
    // not affected.
    const interruptPolicy = phase.interruptTools;
    if (interruptPolicy) {
      AgentInterruptManager.getInstance().setPolicy(state.sessionId, {
        require: interruptPolicy.require,
        allow: interruptPolicy.allow,
      });
    }

    let result: any;
    try {
      result = await agent.execute({
      message: messageOverride,
      mode: "agent",
      // L-14: soulId intentionally omitted — state.sessionId is NOT a soul id;
        // passing it forced a fallback to the default soul, overriding the
        // user's active soul. undefined lets the engine use getActiveSoul().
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
      allowedTools: phase.allowedTools,
      onToolApproval: (
        _skillId: string,
        _argsSummary: string,
        approvalId: string,
      ) => {
        agent.resolveApproval(approvalId, "allow_session");
      },
      onIteration: makeOnIteration(hooks, state, true, () =>
        this.engine.touchHeartbeat(state.sessionId),
      ),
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
    // M-Agent-3: terminal error returns (retries/auth/errors exhausted) carry an
    // `error` field. Without detection, the "Error: …" content was parsed as
    // valid phase output, producing garbage dimensions/sections downstream and
    // letting the pipeline continue as if the phase succeeded.
    const isErrorReturn = !!(result as any).error;
    if (result.needsMore || isErrorReturn) {
      const diagReason = isErrorReturn
        ? `error: ${(result as any).error}`
        : result.cancelled
          ? "idle_timeout"
          : "iteration_limit";
      state.onProgress?.({
        pipelineType: state.definition.type,
        stage: "executing",
        type: "detail",
        detail: `[diagnostic] Phase ${phaseIndex + 1} (${phase.id}) truncated: ${diagReason}, iterations=${result.iterations ?? "?"}`,
        iteration: result.iterations,
        sessionId: state.sessionId,
      });
    }

    this.engine.checkCancel(state.sessionId);

    // M-Agent-3: empty content for error returns so the pause path stores
    // nothing reusable (resume re-runs the phase cleanly instead of reusing
    // the error string).
    const content = isErrorReturn ? "" : (result.content || "");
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
    const truncated = !!(result as any).truncated || result.needsMore || isErrorReturn;

    if (truncated) {
      preset.onTruncated?.(state, phaseIndex, 0);
      await savePhaseState(state.sessionId, state, phaseIndex, 0);
      return { output: content, truncated: true };
    }

    const parsed = hooks.parseOutput(content, ctx);
    return parsed;
    } finally {
      // Clear per-phase interrupt policy so chat-mode executions (which share
      // the AgentInterruptManager singleton) are not affected by a phase's
      // whitebox HITL overrides.
      AgentInterruptManager.getInstance().clearPolicy(state.sessionId);
    }
  }
}
