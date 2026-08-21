/**
 * PipelineSubTaskRunner — sub-task loop execution for PipelineEngine
 *
 * Extracted from PipelineEngine.runSubTasks.
 * Owns the sub-task loop within a single phase, including:
 * - stagnation detection
 * - sub-task-level self-review loops
 * - prevDraftEnding continuity tracking
 * - agent.execute call per sub-task
 */

import promptTemplateManager from "../prompt/PromptTemplateManager";
import { toErrorMessage } from "../../utils/error";
import {
  savePhaseState,
} from "./PipelinePersistence";
import type {
  PipelinePreset,
  RunState,
  PhaseDefinition,
  PhaseHooks,
  PhaseContext,
  SubTaskDef,
} from "./types";
import type PipelineEngine from "./PipelineEngine";
import { emitPhase, makeOnIteration } from "./PipelinePhaseRunner";
import { AgentEngineFactory } from "../agent/AgentEngineFactory";
import { AgentInterruptManager } from "../agent/AgentInterruptManager";
import { getSubAgentMaxConcurrent, getInvestigationParallel } from "../agent/constants";
import { createIsolatedBag, mergeBag } from "./ParallelMutableBag";

export class PipelineSubTaskRunner {
  constructor(private engine: PipelineEngine) {}

  /**
   * Run sub-tasks sequentially (single AgentEngine, context isolation per execute()).
   */
  async runSubTasks(
    agent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    subTasks: SubTaskDef[],
    state: RunState,
    phaseIndex: number,
    resumeFromSub: number = 0,
  ): Promise<void> {
    state.subTaskOutputs[phase.id] = state.subTaskOutputs[phase.id] || {};

    // Parallel path: opt-in via phase.parallel AND runtime pref. Only safe
    // when starting fresh (resumeFromSub === 0) and when there's real
    // parallelism to gain (>1 sub-task). Falls back to serial otherwise.
    // See PhaseDefinition.parallel docs + ParallelMutableBag for the safety
    // argument (isolated mutable per sub-task, serialized evidence, explicit
    // tracker dimensionIndex).
    if (
      phase.parallel &&
      getInvestigationParallel() &&
      resumeFromSub === 0 &&
      subTasks.length > 1
    ) {
      await this.runSubTasksParallel(agent, phase, hooks, subTasks, state, phaseIndex);
      return;
    }

    for (let i = resumeFromSub; i < subTasks.length; i++) {
      state.subIndexTracker.value = i;

      emitPhase(
        this.engine,
        state,
        phase,
        phaseIndex,
        state.definition.phases.length, // P2: was phaseIndex+1 (wrong — that's 1-based index, not phase count)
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
      // I-C: manifest injection removed (same rationale as runPhaseOnce)

      if (hooks.onSubTaskStart) {
        await hooks.onSubTaskStart(i, subTasks[i], state);
      }

      // P0-A: Stagnation detection — record baseline before agent.execute
      if (!state.mutable._stagnation) state.mutable._stagnation = {};
      state.mutable._stagnation[i] = {
        startLearningsCount: state.mutable.learnings?.length ?? 0,
        startMiningStats: state.mutable._miningStats?.entitiesFound ?? 0,
      };

      // Whitebox interrupt policy (Layer 4 configurable HITL) — mirrors
      // PipelinePhaseRunner.runPhaseOnce so sub-task execution respects
      // per-phase interruptTools overrides.
      const interruptPolicy = phase.interruptTools;
      if (interruptPolicy) {
        AgentInterruptManager.getInstance().setPolicy(state.sessionId, {
          require: interruptPolicy.require ?? [],
          allow: interruptPolicy.allow ?? [],
        });
      }

      let result: any;
      try {
        result = await agent.execute({
          message: userMessage,
          mode: "agent",
          // L-14: soulId intentionally omitted — state.sessionId is NOT a soul id;
          // passing it forced a fallback to the default soul, overriding the
          // user's active soul. undefined lets the engine use getActiveSoul().
          customInstructions: systemPrompt,
          disableForceSynthesis: phase.disableForceSynthesis ?? false,
          disableVerification: phase.disableVerification ?? true,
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
          onIteration: makeOnIteration(hooks, state, false, () =>
            this.engine.touchHeartbeat(state.sessionId),
          ),
          context: {
            collectionId: state.config.collectionId,
            researchCollectionId: state.outputCollectionId,
            selectedItems: state.config.selectedItems,
          },
        });
      } finally {
        AgentInterruptManager.getInstance().clearPolicy(state.sessionId);
      }

      // Phase 3: capture per-subtask token usage (runtime-only, not checkpointed).
      if (result.usage) {
        if (!state.mutable._subTaskUsage) {
          state.mutable._subTaskUsage = {};
        }
        if (!state.mutable._subTaskUsage[phase.id]) {
          state.mutable._subTaskUsage[phase.id] = {};
        }
        state.mutable._subTaskUsage[phase.id][i] = {
          promptTokens: result.usage.promptTokens ?? 0,
          completionTokens: result.usage.completionTokens ?? 0,
          reasoningTokens: result.usage.reasoningTokens ?? 0,
          cacheReadTokens: result.usage.cacheReadTokens ?? 0,
          cacheWriteTokens: result.usage.cacheWriteTokens ?? 0,
        };
      }

      this.engine.checkCancel(state.sessionId);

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
        // FIX (#4): use phase-level stagnationThreshold when provided so callers
        // can tune sensitivity per phase (e.g. exploration tolerates less
        // progress than section-writing).
        const threshold = phase.stagnationThreshold ?? {
          minLearnings: 2,
          minEntities: 1,
        };
        const effectiveMinLearnings = threshold.minLearnings ?? 2;
        const effectiveMinEntities = threshold.minEntities ?? 1;
        if (
          newLearnings < effectiveMinLearnings &&
          (!miningStats || newEntities < effectiveMinEntities)
        ) {
          const entityPart = miningStats ? `, +${newEntities} entities` : "";
          const warning = `[${phase.label} #${i + 1}] stagnant: +${newLearnings} learnings${entityPart}`;
          if (!state.mutable._stagnationWarnings)
            state.mutable._stagnationWarnings = [];
          state.mutable._stagnationWarnings.push(warning);
          state.report(warning);
          // FIX (#4): When a sub-task self-review loop is active, flag this
          // sub-task for intervention so buildSubTaskLoopMessage can inject
          // a wrap-up directive. Without this, the loop self-terminates via
          // shouldContinue but never tells the agent WHY or HOW to recover.
          if (
            phase.loop?.level === 'subtask' &&
            !(state.mutable as any)?.[`_subLoop_${i}`]
          ) {
            if (!state.mutable._stagnationIntervention)
              state.mutable._stagnationIntervention = {};
            state.mutable._stagnationIntervention[i] = {
              newLearnings,
              newEntities,
              threshold,
            };
          }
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

        // Whitebox interrupt policy for self-review loop iterations —
        // re-arm here because the main execute's finally cleared it.
        const loopInterruptPolicy = phase.interruptTools;
        if (loopInterruptPolicy) {
          AgentInterruptManager.getInstance().setPolicy(state.sessionId, {
            require: loopInterruptPolicy.require ?? [],
            allow: loopInterruptPolicy.allow ?? [],
          });
        }

        try {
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
          } catch (e) {
            Zotero.debug("[Leadero] PipelineSubTaskRunner: " + e);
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
            // L-14: soulId intentionally omitted — state.sessionId is NOT a soul id;
        // passing it forced a fallback to the default soul, overriding the
        // user's active soul. undefined lets the engine use getActiveSoul().
            customInstructions: loopSystemPrompt,
            disableForceSynthesis: phase.disableForceSynthesis ?? false,
            disableVerification: phase.disableVerification ?? true,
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
            onIteration: makeOnIteration(hooks, state, false, () =>
          this.engine.touchHeartbeat(state.sessionId),
        ),
            context: {
              collectionId: state.config.collectionId,
              researchCollectionId: state.outputCollectionId,
              selectedItems: state.config.selectedItems,
            },
          });

          this.engine.checkCancel(state.sessionId);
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

          // M-Orch3: checkpoint at i (NOT i+1) during the self-review loop.
          // Saving i+1 here meant a crash/resume would skip sub-task i entirely,
          // abandoning its loop with whatever draft the last iteration produced
          // (which may not have passed shouldContinue). Saving i lets resume
          // re-run sub-task i — the main execute re-runs, which is safer than
          // shipping an unconverged draft.
          await savePhaseState(state.sessionId, state, phaseIndex, i);
          this.engine.checkCancel(state.sessionId);
        }
        } finally {
          AgentInterruptManager.getInstance().clearPolicy(state.sessionId);
        }
        // Clean up loop tracking state
        delete state.mutable[loopKey];
      }

      await savePhaseState(state.sessionId, state, phaseIndex, i + 1);
      this.engine.checkCancel(state.sessionId);
    }
  }

  /**
   * Run a phase's sub-tasks concurrently (one AgentEngine per sub-task).
   *
   * Used when `phase.parallel === true` and the runtime pref is on. Each
   * sub-task gets:
   *   - its own AgentEngine (via AgentEngineFactory.create) so the shared
   *     engine's executionLock doesn't serialize them,
   *   - an isolated mutable bag (ParallelMutableBag) so learnings / actionLog /
   *     evidenceErrors don't race, with the shared evidence adapter wrapped in
   *     a serialized archiveSerialized() and the tracker called with an explicit
   *     dimensionIndex.
   *
   * After all sub-tasks settle (allSettled — partial failures tolerated), bags
   * are merged back into the shared state IN INDEX ORDER. No subtask-level
   * self-review loop in this path (investigation has none); phases that need
   * per-subtask loops must use the serial path.
   *
   * Concurrency is capped by getSubAgentMaxConcurrent() to avoid flooding the
   * provider. Sub-tasks beyond the cap queue via a simple semaphore.
   */
  private async runSubTasksParallel(
    _sharedAgent: any,
    phase: PhaseDefinition,
    hooks: PhaseHooks,
    subTasks: SubTaskDef[],
    state: RunState,
    phaseIndex: number,
  ): Promise<void> {
    const template = phase.systemPromptKey
      ? promptTemplateManager.getTemplate(phase.systemPromptKey)
      : null;
    const systemPrompt = template?.content || phase.fallbackPrompt;

    // Simple semaphore bounded by the global sub-agent concurrency cap.
    const maxConcurrent = Math.max(1, getSubAgentMaxConcurrent());
    let active = 0;
    const waitQueue: Array<() => void> = [];
    const acquire = (): Promise<void> => {
      if (active < maxConcurrent) {
        active++;
        return Promise.resolve();
      }
      return new Promise<void>((resolve) => waitQueue.push(resolve));
    };
    const release = (): void => {
      if (waitQueue.length > 0) {
        const next = waitQueue.shift()!;
        next(); // resolves the waiting acquire(), hands off the slot
      } else {
        active--;
      }
    };

    // Pre-create all bags so buildMessage for sub-task N can (optionally) see
    // a consistent view. Each bag's proxyState.mutable starts as a snapshot of
    // the parent's mutable (including the phase-pre learnings seed — see
    // ParallelMutableBag — so cross-dimension feedback from exploration stays
    // visible). Cross-sub-task learning feedback during execution is NOT shared
    // (it would reintroduce the race); the merge phase reconciles afterwards.
    const bags = subTasks.map((_, i) => createIsolatedBag(state, i));

    // Phase-shared precomputation (e.g. semantic-evidence context that every
    // sub-task needs identically). Runs once, on the PARENT mutable, before any
    // sub-task's buildMessage — so each sub-task's bag inherits the cached
    // result instead of recomputing it N times concurrently and racing on a
    // shared flag. Best-effort: a throw here is logged and skipped so the phase
    // still runs (sub-tasks fall back to no shared context).
    if (hooks.preParallel) {
      try {
        await hooks.preParallel(state);
      } catch (e: unknown) {
        Zotero.debug(`[Leadero] parallel preParallel hook failed (non-blocking): ${toErrorMessage(e)}`);
      }
    }

    const dispatchOne = async (i: number): Promise<void> => {
      const subTask = subTasks[i];
      const bag = bags[i];
      const childSessionId = `${state.sessionId}-inv-${i}`;

      await acquire();
      try {
        // Cancel check at dispatch time (per-sub-task mid-flight cancel is the
        // caller's job via engine.cancelExecution on the shared engine; here we
        // only gate dispatch of not-yet-started sub-tasks).
        this.engine.checkCancel(state.sessionId);

        emitPhase(
          this.engine,
          state,
          phase,
          phaseIndex,
          state.definition.phases.length, // P2: was phaseIndex+1
          i + 1,
          subTasks.length,
        );
        state.report(`${phase.label}: ${subTask.label} (${i + 1}/${subTasks.length}, parallel)`);

        // PhaseContext with THIS sub-task's isolated mutable, so buildMessage
        // and the agent see the per-dimension scratch state.
        const ctx: PhaseContext = {
          config: state.config,
          phase,
          phaseOutputs: state.phaseOutputs,
          subTaskOutputs: state.subTaskOutputs,
          evidenceManifest: state.evidenceStore.getManifestSummary(),
          mutable: bag.proxyState.mutable,
        };

        if (hooks.onSubTaskStart) {
          await hooks.onSubTaskStart(i, subTask, bag.proxyState);
        }

        const userMessage = await hooks.buildMessage(ctx, subTask);

        // Stagnation baseline (mirrors the serial path). startLearningsCount
        // captures the bag's seeded length (phase-pre learnings) so the delta
        // computed after execute reflects only THIS sub-task's new findings.
        if (!bag.proxyState.mutable._stagnation) bag.proxyState.mutable._stagnation = {};
        bag.proxyState.mutable._stagnation[i] = {
          startLearningsCount: bag.localLearningsStart,
          startMiningStats: (bag.proxyState.mutable._miningStats?.entitiesFound ?? 0),
        };

        // Per-sub-task engine — bypasses the shared engine's executionLock.
        const engine = AgentEngineFactory.create(childSessionId);

        // P4: propagate user cancel to child engines. The shared engine's
        // cancelExecution() (called by PipelineEngine.cancel) doesn't reach
        // these independently-created child engines. Polling isCancelled in
        // the heartbeat callback lets us abort mid-flight instead of waiting
        // for natural completion (wasting tokens on cancelled work).
        const childEngineRef = { engine };
        const onIteration = makeOnIteration(hooks, bag.proxyState, false, () => {
          this.engine.touchHeartbeat(state.sessionId);
          if (this.engine.isCancelled(state.sessionId)) {
            try { childEngineRef.engine.cancelExecution(); } catch (e) {               Zotero.debug("[Leadero] PipelineSubTaskRunner: " + e);  /* best-effort */ }
          }
        });

        let resultContent = "";
        let iterations = 0;
        let failed = false;
        let failMsg = "";
        try {
          const result = await engine.execute({
            message: userMessage,
            mode: "agent",
            // L-14: soulId intentionally omitted — state.sessionId is NOT a soul id;
        // passing it forced a fallback to the default soul, overriding the
        // user's active soul. undefined lets the engine use getActiveSoul().
            customInstructions: systemPrompt,
            disableForceSynthesis: phase.disableForceSynthesis ?? false,
            disableVerification: phase.disableVerification ?? true,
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
              engine.resolveApproval(approvalId, "allow_session");
            },
            onIteration,
            context: {
              collectionId: state.config.collectionId,
              researchCollectionId: state.outputCollectionId,
              selectedItems: state.config.selectedItems,
            },
          });
          resultContent = result.content || "";
          iterations = result.iterations ?? 0;

          if (result.needsMore) {
            const reason = result.cancelled ? "idle_timeout" : "iteration_limit";
            if (!state.mutable._stagnationWarnings) state.mutable._stagnationWarnings = [];
            state.mutable._stagnationWarnings.push(
              `Subtask #${i + 1} (${phase.id}) truncated (${reason}, iterations=${iterations}) — output may be incomplete`,
            );
          }
        } catch (e: unknown) {
          failed = true;
          failMsg = toErrorMessage(e);
          Zotero.debug(`[Leadero] parallel sub-task #${i + 1} failed: ${failMsg}`);
        } finally {
          // Always destroy the per-sub-task engine to free resources. The
          // shared parent engine is untouched.
          try { AgentEngineFactory.destroy(childSessionId); } catch (e) {             Zotero.debug("[Leadero] PipelineSubTaskRunner: " + e);  /* already gone */ }
        }

        // Record output (empty on failure — partial failure tolerated).
        state.subTaskOutputs[phase.id][i] = resultContent;

        // Stagnation detection: count only NEW learnings this sub-task added
        // (total minus the phase-pre seed). The seed is shared across all
        // parallel sub-tasks and must not be credited to any one of them.
        const baseline = bag.proxyState.mutable._stagnation?.[i];
        if (baseline) {
          const newLearnings = bag.learnings.length - bag.localLearningsStart;
          const threshold = phase.stagnationThreshold ?? { minLearnings: 2, minEntities: 1 };
          if (newLearnings < (threshold.minLearnings ?? 2)) {
            if (!state.mutable._stagnationWarnings) state.mutable._stagnationWarnings = [];
            state.mutable._stagnationWarnings.push(
              `[${phase.label} #${i + 1}] stagnant: +${newLearnings} learnings`,
            );
            state.report(`[${phase.label} #${i + 1}] stagnant: +${newLearnings} learnings`);
          }
        }

        if (failed) {
          if (!state.mutable._stagnationWarnings) state.mutable._stagnationWarnings = [];
          state.mutable._stagnationWarnings.push(
            `Subtask #${i + 1} (${phase.id}) failed: ${failMsg} — output empty`,
          );
        } else if (hooks.onSubTaskComplete) {
          // onSubTaskComplete typically writes a Zotero section note. Called on
          // the proxy state so any mutable writes land in the bag and merge
          // correctly. Zotero writes themselves are serialized by the evidence
          // adapter mutex.
          await hooks.onSubTaskComplete(i, subTask, resultContent, bag.proxyState);
        }
      } finally {
        release();
      }
    };

    // Fan out. allSettled so one sub-task's failure doesn't cancel the others.
    await Promise.allSettled(subTasks.map((_, i) => dispatchOne(i)));

    // Sequential merge — no concurrency here, index order preserved.
    for (let i = 0; i < bags.length; i++) {
      mergeBag(state, bags[i], i);
      // L-13: checkpoint per merged sub-task (the serial path saves after every
      // sub-task) — a crash mid-merge previously lost the whole parallel
      // phase's progress back to the pre-phase checkpoint.
      await savePhaseState(state.sessionId, state, phaseIndex, i + 1);
    }

    // Flush the shared evidence store once after all parallel archives have
    // been serialized through it — ensures durable note saves settle before the
    // phase is marked complete and checkpointed.
    try {
      await state.evidenceStore?.flush?.();
    } catch (e) {       Zotero.debug("[Leadero] PipelineSubTaskRunner: " + e);  /* non-blocking */ }

    await savePhaseState(state.sessionId, state, phaseIndex, subTasks.length);
    this.engine.checkCancel(state.sessionId);
  }
}
