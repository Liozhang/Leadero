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

    for (let i = resumeFromSub; i < subTasks.length; i++) {
      state.subIndexTracker.value = i;

      emitPhase(
        this.engine,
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
        onIteration: makeOnIteration(hooks, state, false),
        context: {
          collectionId: state.config.collectionId,
          researchCollectionId: state.outputCollectionId,
          selectedItems: state.config.selectedItems,
        },
      });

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
            onIteration: makeOnIteration(hooks, state, false),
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

          await savePhaseState(state.sessionId, state, phaseIndex, i + 1);
          this.engine.checkCancel(state.sessionId);
        }
        // Clean up loop tracking state
        delete state.mutable[loopKey];
      }

      await savePhaseState(state.sessionId, state, phaseIndex, i + 1);
      this.engine.checkCancel(state.sessionId);
    }
  }
}
