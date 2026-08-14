/**
 * Research Task Preset — 5-phase deep research for one-shot reports.
 *
 * Migrated from ResearchOrchestrator.ts. Uses PipelineEngine as executor.
 * Phases: exploration → investigation(dim×N) → outline → writing(sec×N) → review
 *
 * Hook implementations are split across sibling files in this directory:
 *   shared-helpers.ts      — pure helpers (findBestDimensionMatch, buildCitationUniverse, etc.)
 *   writing-hooks.ts       — section-writing phase hooks (buildMessage, onToolResult, etc.)
 *   review-hooks.ts        — review phase hooks (buildMessage, parseOutput, onToolResult)
 *   citation-verification.ts — verifyCitations + quality gates (CoverageCheck, CitationBalance)
 *
 * Key differences from Orchestrator:
 *   - Declarative preset format (PhaseHooks instead of monolithic class)
 *   - EvidenceAdapter abstraction (TaskEvidenceAdapter wraps EvidenceStore)
 *   - shared-hooks.ts for Phase 1-2 common logic
 *   - Citation verification in buildResult (same 3-tier system)
 */

import {
  FALLBACK_EXPLORATION_PROMPT,
  FALLBACK_DEEP_DIVE_PROMPT,
  FALLBACK_OUTLINE_PROMPT,
  FALLBACK_SECTION_WRITING_PROMPT,
  FALLBACK_REVIEW_PROMPT,
} from '../../research/prompts';
import researchGraphTracker from '../../research/ResearchGraphTracker';
import { EvidenceChain } from '../../research/EvidenceChain';
import { toolsForPhase } from '../ToolRegistry';
import { TaskEvidenceAdapter } from '../EvidenceAdapter';
import { DEFAULT_AI_WEIGHT } from '../../../utils/constants';
import {
  createExplorationHooks,
  createInvestigationHooks,
  createOutlineHooks,
  buildLandscapeSummary,
  loadContexts,
  parseSections,
  MAX_SECTIONS,
} from '../shared-hooks';
import { parseDimensions } from '../dimensions';
import { build as buildCognitiveResume } from '../CognitiveResumeBuilder';
import DimensionRegistry from '../DimensionRegistry';
import { default as SemanticMemoryRetriever } from '../../memory/SemanticMemoryRetriever';
import { review as crossSoulReview } from '../../validation/CrossSoulValidator';
import { generateRevisionPlan, buildRevisionPrompt } from '../../validation/CorrectionLoop';
import type { PipelinePreset, PipelineResult, RunState, SubTaskDef, PhaseContext } from '../types';
import { noteMarkdownToHtml } from '../../../utils/markdown';
import { getString } from '../../../utils/locale';
import { toErrorMessage } from '../../../utils/error';
import { escapeHtml } from '../../../utils/escapeHtml';
import { truncate } from '../../../utils/truncate';

// Sub-file imports
import { writingHooks } from './research-task/writing-hooks';
import { reviewHooks } from './research-task/review-hooks';
import {
  linkAllPaperAnatomyLayers,
  MAX_DIMENSIONS,
} from './research-task/shared-helpers';
import {
  verifyCitations,
  calculateConfidence,
  getEvidenceEntries,
  checkDimensionCoverage,
  checkCitationBalance,
} from './research-task/citation-verification';
import { buildResult } from './research-task/result-builder';

// ── Preset Definition ──

export const researchTaskPreset: PipelinePreset = {
  definition: {
    type: 'research-task',
    label: 'Deep Research',
    description: 'Multi-phase comprehensive literature review with automatic search, analysis, and synthesis.',
    phases: [
      {
        id: 'exploration',
        label: 'Exploration',
        allowedTools: toolsForPhase('exploration'),
        // D-B: systemPromptKey resolves via PromptTemplateManager. The .md file
        // for this key does NOT exist in addon/content/prompts/, so getTemplate
        // returns undefined → fallbackPrompt (FALLBACK_EXPLORATION_PROMPT) is used.
        // The fallback contains the P1.5 claim-evidence-links JSON instruction.
        // WARNING: if you add research-exploration.md to BUILTIN_FILES, you MUST
        // include the same JSON instruction or EvidenceChain wiring breaks.
        systemPromptKey: 'research-exploration',
        fallbackPrompt: FALLBACK_EXPLORATION_PROMPT,
        disableForceSynthesis: false,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_DIMENSIONS,
      },
      {
        id: 'investigation',
        label: 'Investigation',
        allowedTools: toolsForPhase('investigation'),
        // D-B: see exploration note — fallbackPrompt contains P1.5 JSON instruction
        systemPromptKey: 'research-deep-dive',
        fallbackPrompt: FALLBACK_DEEP_DIVE_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_DIMENSIONS,
        // Each dimension is an independent deep dive — safe to run concurrently.
        // PipelineSubTaskRunner creates one AgentEngine per sub-task (bypassing
        // the shared engine's executionLock) with isolated mutable bags merged
        // back after all settle. Runtime-gated by `research.investigationParallel`
        // preference so it can be disabled without a code change if a regression
        // appears.
        parallel: true,
        qualityGate: (state: RunState) => {
          const warnings: string[] = [];
          const summaries = state.mutable._iterationSummaries as Record<number, { outputLength?: number }> | undefined;
          if (summaries) {
            for (const [idx, s] of Object.entries(summaries)) {
              if (s.outputLength != null && s.outputLength < 200) {
                warnings.push(
                  `[Investigation #${Number(idx) + 1}] shallow output (${s.outputLength} chars) — may lack depth`,
                );
              }
            }
          }
          return warnings;
        },
      },
      {
        id: 'outline',
        label: 'Outline',
        allowedTools: toolsForPhase('outline'),
        systemPromptKey: 'research-outline',
        fallbackPrompt: FALLBACK_OUTLINE_PROMPT,
        disableForceSynthesis: false,
        disableVerification: true,
        hasSubTasks: false,
        maxSubTasks: MAX_SECTIONS,
        qualityGate: (state: RunState) => {
          const output = state.phaseOutputs['outline'] || '';
          const sections = parseSections(output);
          if (sections.length < 3 && output.length > 100) {
            return [`Outline has only ${sections.length} sections (expected >= 3) — report may be too thin`];
          }
          return [];
        },
        loop: {
          level: 'phase' as const,
          maxIterations: 2,
          shouldContinue: (output: any, mutable: Record<string, any>) => {
            const sections = parseSections(typeof output === 'string' ? output : '');
            if (sections.length >= 3 && typeof output === 'string' && output.length > 300) {
              return false;
            }
            const hash = JSON.stringify(sections.map(s => s.title));
            if (mutable._outlinePrevHash === hash) {
              return false;
            }
            mutable._outlinePrevHash = hash;
            return true;
          },
        },
      },
      {
        id: 'section-writing',
        label: 'Writing',
        allowedTools: toolsForPhase('section-writing'),
        // D-B: see exploration note — fallbackPrompt contains P1.5 JSON instruction
        systemPromptKey: 'research-section-writing',
        fallbackPrompt: FALLBACK_SECTION_WRITING_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_SECTIONS,
        qualityGate: (state: RunState) => {
          const warnings: string[] = [];
          const writingOutputs = state.subTaskOutputs['section-writing'] || {};
          const sections = Object.entries(writingOutputs);

          for (const [idx, content] of sections) {
            const text = typeof content === 'string' ? content : '';
            if (!text) continue;
            const citations = (text.match(/\[\[itemId:\d+\]\]/g) || []).length;

            if (citations === 0) {
              warnings.push(`[Writing] Section ${parseInt(idx) + 1}: no citations`);
            }
            if (text.length < 800) {
              warnings.push(`[Writing] Section ${parseInt(idx) + 1}: too short (${text.length} chars, minimum 800)`);
            }
          }

          // Aggregate checks (only when corpus is large enough to be meaningful).
          // Threshold: 50+ total citations across all sections.
          const allCitationsCount = sections.reduce((sum, [, content]) => {
            const text = typeof content === 'string' ? content : '';
            return sum + (text.match(/\[\[itemId:\d+\]\]/g) || []).length;
          }, 0);
          if (allCitationsCount >= 50) {
            // Per-domain standards resolved in afterInit via
            // DimensionRegistry.getValidationStandards (P3-#17). Falling back
            // to defaults preserves backward compatibility when the registry
            // is unavailable or the domain has no custom standards.
            const standards = (state.mutable._validationStandards || {}) as {
              coverageThreshold?: number;
              strictCitationBalance?: boolean;
            };
            // FIX (#8): Dynamic CoverageCheck threshold.
            // When the outline has more sections than the exploration phase
            // discovered dimensions, a fixed 0.5 threshold is unfair — some
            // sections will inherently lack dimension-specific citations
            // because there aren't enough dimensions to distribute.
            // Scale the threshold down proportionally, clamped to [0.25, 0.8]
            // so we still catch genuinely thin coverage without false alarms.
            const discoveredDims = (state.mutable._discoveredDimensions as
              | string[]
              | undefined)?.length ?? 0;
            const baseThreshold = standards.coverageThreshold ?? 0.5;
            const dynamicCoverageThreshold =
              sections.length > discoveredDims && discoveredDims > 0
                ? Math.max(0.25, baseThreshold * (discoveredDims / sections.length))
                : baseThreshold;
            warnings.push(
              ...checkDimensionCoverage(
                state, sections, dynamicCoverageThreshold,
              ),
            );
            warnings.push(
              ...checkCitationBalance(
                state, sections, standards.strictCitationBalance === true,
              ),
            );
          }

          return warnings;
        },
        loop: {
          level: 'subtask' as const,
          maxIterations: 1,
          shouldContinue: (draftOutput: string, _subTask: SubTaskDef, _mutable: Record<string, any>) => {
            if (draftOutput.length < 300) return true;
            if (!draftOutput.match(/\[\[itemId:\d+\]\]/)) return true;
            return false;
          },
        },
      },
      {
        id: 'review',
        label: 'Review',
        // Cross-soul auto-revision closed loop.
        //
        // When the peer-reviewer assesses 'revise' OR 'reject', the loop re-runs
        // the review phase with revision instructions injected (see
        // review-hooks.buildMessage → _revisionContext). Reject previously did
        // NOT trigger the loop (commented as "needs human intervention"), but
        // that left serious problems silently shipped. Now reject also retries,
        // with a stronger rewrite-oriented prompt (buildRevisionPrompt reject
        // branch). maxIterations=2 gives reject one extra attempt.
        //
        // CRITICAL: shouldContinue reads `_revisionContext`, which is populated
        // by onPhasePreLoop (NOT onPhaseComplete). Earlier this ran in
        // onPhaseComplete — after the loop — so the gate always saw undefined
        // and the loop never iterated (dead code). Moving assessment into
        // onPhasePreLoop fixed the ordering.
        loop: {
          level: 'phase',
          maxIterations: 2,
          shouldContinue: (_output: string, mutable: Record<string, any>) => {
            const rc = (mutable as any)._revisionContext;
            return !!(rc && (rc.assessment === 'revise' || rc.assessment === 'reject'));
          },
        },
        allowedTools: toolsForPhase('review'),
        systemPromptKey: 'research-review',
        fallbackPrompt: FALLBACK_REVIEW_PROMPT,
        disableForceSynthesis: false,
        // Citation/Claim verification stay disabled: the pipeline runs its own
        // verifyCitations() in buildResult (3-tier R9/P1/R10), which is more
        // pipeline-aware than AgentEngine's generic CitationVerifier.
        disableVerification: true,
        // Metadata verification stays ON: it's the ONLY layer that catches
        // fabricated paper titles/years near [[itemId:N]] citations. It's
        // synchronous, read-only, sub-millisecond, and zero LLM cost — there
        // is no good reason to skip it. Mismatches surface as warnings in
        // buildResult via state.mutable._metadataMismatches.
        disableMetadataVerification: false,
      },
    ],
  },

  hooks: {
    'exploration': (() => {
      const base = createExplorationHooks({ isProject: false });
      return {
        ...base,
        buildMessage: async (ctx: PhaseContext, subTask?: SubTaskDef): Promise<string> => {
          const msg = await base.buildMessage(ctx, subTask);
          // Inject cognitive resume summary on first buildMessage call after resume
          let withResume = msg;
          if (!ctx.mutable._cognitiveResumeInjected && ctx.mutable._cognitiveResumeSummary) {
            (ctx.mutable as any)._cognitiveResumeInjected = true;
            withResume = `${ctx.mutable._cognitiveResumeSummary}\n\n${msg}`;
          }

          // P2-#10: Inject relevant evidence from SemanticMemoryRetriever.
          // Searches pipeline evidence entries via semantic + keyword search
          // and appends top-5 matches so the agent can reuse prior findings.
          try {
            const adapter = ctx.mutable._evidence as any;
            const entries = adapter?.getEntries?.() || [];
            if (entries.length > 0) {
              const relevant = await SemanticMemoryRetriever.search(ctx.config.question, {
                evidenceEntries: entries.map((e: any) => ({
                  title: e.title,
                  excerpt: e.excerpt,
                  source: e.source,
                  type: e.type,
                })),
                limit: 5,
              });
              if (relevant.length > 0) {
                const evidenceContext = relevant
                  .map(r => `[${r.source}] ${r.content.slice(0, 200)}`)
                  .join('\n');
                return `${withResume}\n\n## Semantically Relevant Evidence\n${evidenceContext}`;
              }
            }
          } catch { /* non-blocking */ }

          return withResume;
        },
        onPhaseComplete: async (_output: any, state: RunState) => {
          // Register AI-defined dimensions on GraphTracker for Phase 2 attribution.
          // parseDimensions re-extracts titles from exploration output using the same
          // strategy as base.parseOutput, ensuring labels match the sub-task order.
          const explorationOutput = state.phaseOutputs['exploration'] || '';
          const dims = parseDimensions(typeof explorationOutput === 'string' ? explorationOutput : '')
            .map(d => d.label)
            .filter(label => label && label.length > 0);
          if (dims.length > 0) {
            researchGraphTracker.setDimensions(dims);
            // Persist for CoverageCheck in section-writing qualityGate.
            // Cannot rely on GraphTracker alone since it doesn't expose
            // a per-itemId dimension map; we map by title overlap instead.
            state.mutable._discoveredDimensions = dims;
          }
          // Flush evidence accumulated during exploration (Orchestrator parity).
          try { await state.evidenceStore.flush(); } catch (e) { Zotero.debug('[Leadero] research-task: Phase 1 evidence flush failed: ' + e); /* non-blocking */ }
          // Tag accumulated evidence with phase label (Orchestrator parity).
          try { state.evidenceStore.setPhaseLabel('Phase 1: Exploration'); } catch { /* non-blocking */ }
        },
        // P1.5: Wire exploration LLM output → EvidenceChain. Called per
        // dimension sub-task (exploration has hasSubTasks:true). Non-blocking.
        onSubTaskComplete: async (
          _subIndex: number,
          _subTask: SubTaskDef,
          output: string,
          state: RunState,
        ): Promise<void> => {
          await linkAllPaperAnatomyLayers(output, state);
        },
      };
    })(),
    'investigation': (() => {
      const base = createInvestigationHooks({ isProject: false });
      return {
        ...base,
        buildMessage: async (ctx: PhaseContext, subTask?: SubTaskDef): Promise<string> => {
          const msg = base.buildMessage(ctx, subTask);

          // P2-#10: Inject semantically relevant evidence.
          //
          // Two paths:
          //   - Parallel (precomputed): runSubTasksParallel computes the shared
          //     context ONCE before any sub-task runs and stores it on the
          //     parent mutable as `_sharedEvidenceContext`. Each sub-task's bag
          //     inherits it via snapshot, so buildMessage just appends the
          //     cached string — no per-sub-task search, no race, every sub-task
          //     gets the same evidence boost.
          //   - Serial (lazy): the first sub-task computes the context and sets
          //     `_evidenceInjected` so later sub-tasks skip the (expensive)
          //     search. Only the first sub-task's message carries the context
          //     in this path (intentional — see original P2-#10 comment).
          const shared = (ctx.mutable as any)._sharedEvidenceContext;
          if (shared) {
            return `${msg}\n\n## Semantically Relevant Evidence\n${shared}`;
          }

          if (ctx.mutable._evidenceInjected) return msg;
          (ctx.mutable as any)._evidenceInjected = true;

          try {
            const adapter = ctx.mutable._evidence as any;
            const entries = adapter?.getEntries?.() || [];
            if (entries.length > 0) {
              const relevant = await SemanticMemoryRetriever.search(ctx.config.question, {
                evidenceEntries: entries.map((e: any) => ({
                  title: e.title,
                  excerpt: e.excerpt,
                  source: e.source,
                  type: e.type,
                })),
                limit: 5,
              });
              if (relevant.length > 0) {
                const evidenceContext = relevant
                  .map(r => `[${r.source}] ${r.content.slice(0, 200)}`)
                  .join('\n');
                return `${msg}\n\n## Semantically Relevant Evidence\n${evidenceContext}`;
              }
            }
          } catch { /* non-blocking */ }

          return msg;
        },
        onSubTaskStart: (subIndex: number, subTask: SubTaskDef, state: RunState) => {
          // Sets the tracker's global current dimension. In PARALLEL mode this
          // call races across concurrent sub-tasks (last writer wins), but it's
          // harmless: shared-hooks forwards each sub-task's explicit
          // dimensionIndex (from mutable._currentDimensionIndex) into
          // researchGraphTracker.update(), bypassing this global. The global is
          // only read as a fallback when no explicit index is passed, which
          // never happens in the parallel path. Kept for the serial path where
          // it remains the source of truth.
          researchGraphTracker.setCurrentDimension(subIndex);
          state.mutable._currentDimensionIndex = subIndex;
          try {
            state.evidenceStore.setPhaseLabel('Phase 2: Deep Dive', subTask.label || '');
          } catch { /* non-blocking */ }
          // P0-A: record baseline for stagnation detection
          state.mutable._dimStartLearningsCount = (state.mutable.learnings?.length as number) ?? 0;
          // P2-B: initialize per-dimension summary slot
          if (!state.mutable._iterationSummaries) state.mutable._iterationSummaries = {};
          state.mutable._iterationSummaries[subIndex] = { startTime: Date.now(), toolCalls: 0 };
        },
        onSubTaskComplete: async (subIndex: number, _subTask: SubTaskDef, output: string, state: RunState) => {
          // P2-B: record iteration summary
          if (state.mutable._iterationSummaries?.[subIndex]) {
            const s = state.mutable._iterationSummaries[subIndex];
            s.endTime = Date.now();
            s.outputLength = output.length;
            s.learningsAdded = (state.mutable.learnings?.length as number) - (state.mutable._dimStartLearningsCount ?? 0);
          }
          // P1.5 NEW: wire all Paper Anatomy layers (claims + toulmin + uncertainty)
          await linkAllPaperAnatomyLayers(output, state);
        },
        // Parallel-only precomputation: compute the shared semantic-evidence
        // context ONCE on the parent mutable so every concurrent sub-task's bag
        // inherits it. Without this, the lazy per-sub-task path in buildMessage
        // would (a) re-run the SemanticMemoryRetriever search N times and (b)
        // race on the shared _evidenceInjected flag. See buildMessage above.
        // Stores the formatted context string (or undefined if no relevant
        // evidence) on `_sharedEvidenceContext`; buildMessage appends it.
        preParallel: async (state: RunState) => {
          try {
            const adapter = state.mutable._evidence as any;
            const entries = adapter?.getEntries?.() || [];
            if (entries.length === 0) return;
            const relevant = await SemanticMemoryRetriever.search(state.config.question, {
              evidenceEntries: entries.map((e: any) => ({
                title: e.title,
                excerpt: e.excerpt,
                source: e.source,
                type: e.type,
              })),
              limit: 5,
            });
            if (relevant.length > 0) {
              (state.mutable as any)._sharedEvidenceContext = relevant
                .map(r => `[${r.source}] ${r.content.slice(0, 200)}`)
                .join('\n');
            }
          } catch { /* non-blocking — sub-tasks run without shared context */ }
        },
      };
    })(),
    'outline': (() => {
      const base = createOutlineHooks();
      return {
        ...base,
        // Outline phase has no sub-tasks or onPhaseComplete; tag via the adapter
        // available in ctx.mutable. parseOutput is sync, so this is safe.
        parseOutput: (content: string, ctx: PhaseContext) => {
          try {
            const adapter = (ctx.mutable as any)._evidence;
            adapter?.setPhaseLabel?.('Phase 3: Outline');
          } catch { /* non-blocking */ }
          return base.parseOutput(content, ctx);
        },
        buildLoopMessage: async (ctx: PhaseContext, previousOutput: string) => {
          // Include full context from base buildMessage + previous output + improvement instructions
          const baseMessage = await base.buildMessage(ctx);
          return [
            baseMessage,
            `\n## Your Previous Outline (needs improvement)\n${previousOutput.slice(0, 5000)}`,
            '',
            '## Review & Improve Your Outline',
            '- Ensure at least 3 sections with meaningful descriptions',
            '- Avoid redundancy, ensure comprehensive coverage',
            '- Output sections as `## N. Section Title` followed by a description.',
          ].join('\n\n');
        },
      };
    })(),
    'section-writing': (() => {
      return {
        ...writingHooks,
        onSubTaskStart: (_subIndex: number, subTask: SubTaskDef, state: RunState) => {
          try {
            state.evidenceStore.setPhaseLabel('Phase 4: Writing', subTask.label || '');
          } catch { /* non-blocking */ }
        },
        parseOutput: (_content: string, ctx: PhaseContext) => {
          // Build subTasks from outline sections stored in mutable.
          // This enables runSubTasks for per-section execution.
          const sections = (ctx.mutable as any)._outlineSections || [];
          return {
            output: _content,
            subTasks: sections.map((s: any, i: number) => ({
              id: `section-${i}`,
              label: s.title || `Section ${i + 1}`,
              payload: { section: s, index: i },
            })),
          };
        },
      };
    })(),
    'review': (() => {
      /**
       * Cross-soul assessment + revision-plan generation.
       *
       * Lives in onPhasePreLoop (NOT onPhaseComplete) so that `_revisionContext`
       * is populated BEFORE the phase loop's `shouldContinue` is evaluated.
       * Previously this ran in onPhaseComplete (after the loop), making the
       * loop gate read an undefined `_revisionContext` and the documented
       * "revise retry" (FIX #6) was dead code — the loop never iterated.
       *
       * Runs once per execute (initial + each loop iteration) and must be
       * idempotent across re-evaluations of different drafts: each call
       * overwrites `_crossSoulReview` / `_revisionContext` with the verdict
       * for the CURRENT output.
       */
      const assessAndPlan = async (output: any, state: RunState) => {
        // R1: clear stale _crossSoulReview BEFORE calling crossSoulReview.
        // crossSoulReview only writes _crossSoulReview on the SUCCESS path
        // (CrossSoulValidator.ts:136). On timeout/skip it returns warnings
        // without touching _crossSoulReview, leaving the previous iteration's
        // verdict. This caused a false 'revise' loop + wrong confidence when
        // the reviewer timed out after a prior 'revise' round.
        (state.mutable as any)._crossSoulReview = undefined;
        // Cross-soul review: peer-reviewer soul evaluates the report
        try {
          const crossWarnings = await crossSoulReview(state);
          // Store in a dedicated REPLACE field (not _qualityWarnings, which
          // accumulates). assessAndPlan runs N+1 times (initial + per loop
          // iteration); previously each run appended, duplicating cross-soul
          // warnings and inflating the -3%/warning confidence penalty.
          // result-builder merges this into the final warnings + count.
          state.mutable._crossSoulWarnings = crossWarnings;
        } catch (e) {
          const errMsg = toErrorMessage(e);
          Zotero.debug(`[Leadero] research-task: cross-soul review failed (non-blocking): ${errMsg}`);
          if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
          state.mutable._qualityWarnings.push(
            getString('research-warning-cross-soul-skipped', { args: { detail: errMsg } }),
          );
        }

        // CorrectionLoop (P2 #9): when reviewer says "revise" or "reject",
        // generate a structured revision plan from the stored ReviewResult.
        //
        // FIX (#1): the revision prompt was previously appended to
        // phaseOutputs['review'], leaking agent-internal "Revision Instructions"
        // markdown into the user-facing final report.
        //
        // Now the plan is stored in mutable._revisionPlan (debugging) and its
        // human-readable form is stored in mutable._revisionInstructions,
        // which buildResult surfaces as a WARNING (visible to the user via the
        // warnings panel, not embedded in the report text).
        try {
          const crossReview = (state.mutable as any)._crossSoulReview;
          if (crossReview && (crossReview.overallAssessment === 'revise' || crossReview.overallAssessment === 'reject')) {
            const plan = generateRevisionPlan(crossReview);
            if (plan) {
              // Store plan for buildResult / debugging consumption
              (state.mutable as any)._revisionPlan = plan;
              // Surface revision guidance as a user-visible warning instead of
              // polluting the report body. buildResult merges _revisionInstructions
              // into report.warnings / top-level warnings.
              (state.mutable as any)._revisionInstructions = buildRevisionPrompt(plan);
              // Store revision context for the auto-revision closed loop.
              // The review phase's `loop.shouldContinue` reads this to decide
              // whether to re-run the phase with injected revision instructions.
              (state.mutable as any)._revisionContext = {
                assessment: crossReview.overallAssessment,
                plan,
                prompt: buildRevisionPrompt(plan),
              };
            } else {
              // No plan could be generated — clear stale context so the loop
              // doesn't re-trigger on a previous run's verdict.
              (state.mutable as any)._revisionContext = undefined;
            }
          } else {
            // approve (or no review) — clear context so loop exits cleanly.
            // R2: also clear _revisionInstructions/_revisionPlan so a prior
            // revise round's guidance doesn't surface as a warning on a
            // report that ultimately passed review.
            (state.mutable as any)._revisionContext = undefined;
            (state.mutable as any)._revisionInstructions = undefined;
            (state.mutable as any)._revisionPlan = undefined;
          }
        } catch (e) {
          const errMsg = toErrorMessage(e);
          Zotero.debug(`[Leadero] research-task: correction loop failed (non-blocking): ${errMsg}`);
          if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
          state.mutable._qualityWarnings.push(
            getString('research-warning-correction-skipped', { args: { detail: errMsg } }),
          );
        }
      };

      return {
        ...reviewHooks,
        // Pre-loop: assess + set _revisionContext so shouldContinue can read it.
        onPhasePreLoop: assessAndPlan,
        // Post-loop: phase-label bookkeeping only. Assessment moved above.
        onPhaseComplete: async (_output: any, state: RunState) => {
          try { state.evidenceStore.setPhaseLabel('Phase 5: Review'); } catch { /* non-blocking */ }
        },
      };
    })(),
  },

  beforePipeline: async (config, sessionId) => {
    let outputCollectionId: number | undefined;
    let subCollectionId: number | undefined;
    const preMessage: string | undefined = undefined;
    const initialState: Record<string, any> = {};

    try {
      // Create output collection. Prefer topicName (short, user-authored)
      // and fall back to the question text — matches the active-view
      // display order in ActiveResearchView (session.topicName || session.question).
      // topicName lives on ResearchConfig (frontend contract); the preset hook
      // is typed against the generic PipelineConfig, so narrow locally.
      const topicName = (config as { topicName?: string }).topicName;
      const collectionTitle = (topicName || config.question || '').slice(0, 60);
      const collection = new Zotero.Collection();
      collection.name = collectionTitle;
      await collection.saveTx();
      outputCollectionId = collection.id;

      // Sub-collection for evidence
      const subCollection = new Zotero.Collection();
      subCollection.name = 'Evidence';
      subCollection.parentID = outputCollectionId;
      await subCollection.saveTx();
      subCollectionId = subCollection.id;
    } catch (e) { initialState._collectionError = String(e); }

    // Reset singletons for this session
    researchGraphTracker.reset();

    // Load contexts
    const { libraryContext, brainContext } = await loadContexts(config);
    if (libraryContext) initialState.libraryContext = libraryContext;
    if (brainContext) initialState.brainContext = brainContext;
    initialState.learnings = [];

    // EvidenceAdapter will be created by PipelineEngine before phase loop
    // Store adapter creation info
    initialState._adapterConfig = { sessionId, outputCollectionId, subCollectionId };

    return {
      preMessage,
      initialState,
      outputCollectionId,
      subCollectionId,
    };
  },

  afterInit: async (state: RunState) => {
    // ── Build EvidenceAdapter (matches onResume's reconstruction) ──
    // Must be created here because beforePipeline runs before RunState exists.
    // onToolResult (Phase 1+) will use this adapter via state.mutable._evidence.
    const cfg = state.mutable._adapterConfig;
    if (cfg) {
      try {
        const adapter = new TaskEvidenceAdapter(cfg.sessionId, cfg.outputCollectionId, cfg.subCollectionId);
        await adapter.init();
        state.mutable._evidence = adapter;
        // Sync engine's evidenceStore with adapter's internal store so
        // checkpoint serialization captures the correct evidence data.
        const store = adapter.getStore();
        if (store) (state as any).evidenceStore = store;
      } catch (e) {
        Zotero.debug(`[Leadero] afterInit: adapter creation failed: ${e}`);
      }
    }

    // Report collection creation failure if any (non-blocking degradation)
    if (state.mutable._collectionError) {
      state.report('Warning: collection creation failed — evidence will still be archived to notes');
    }

    // R7: HypothesisTree initialization removed (dead code — tree was never
    // mutated after init; no fork/addEvidence/setConfidence calls exist).

    // ── P3-#17: Resolve per-domain validation standards ──
    // Loads the domain's validationStandards from DimensionRegistry once
    // (async) and stores the resolved object in mutable._validationStandards
    // so the sync section-writing qualityGate can read it without making the
    // PhaseDefinition.qualityGate signature async.
    try {
      const domainId = state.config.params?.domainId as string | undefined;
      state.mutable._validationStandards = await DimensionRegistry.getValidationStandards(domainId);
    } catch (e) {
      // Registry unavailable — qualityGate falls back to inline defaults.
      Zotero.debug(`[Leadero] afterInit: validation standards resolve failed (non-blocking): ${e}`);
    }

    // ── Pre-search (non-blocking, best-effort) ──
    // Mirrors ResearchOrchestrator.runDeepSearchPrefetch: runs SearchPipeline
    // before Phase 1 so exploration has a landscape summary and evidence archive.
    const adapter = state.mutable._evidence as TaskEvidenceAdapter | undefined;
    if (!adapter) return;

    // ── Tracking backflow (T7): inject undigested tracking events as citable evidence ──
    // Pulls events newer than the theme's last research run, creates a Zotero
    // item per event, and writes it into EvidenceStore so Phase 1+ can cite it.
    // 60s timeout (mirrors pre-search) prevents a slow tracking query from
    // stalling pipeline start. Entirely non-blocking: failure only degrades to
    // "no tracking evidence this run".
    const themeId = state.config.params?.themeId as string | undefined;
    if (themeId) {
      try {
        const { injectIncrementalEvidence, markInjected } = await import(
          '../../tracking/injectIncrementalEvidence'
        );
        // H-7: the old Promise.race abandoned the injection promise on
        // timeout — it kept creating Zotero items in the background that
        // never entered the EvidenceStore (orphans) and were never marked
        // digested (re-injected by the next partial/crashed run). Now: abort
        // → await the PARTIAL result → finalize it (archive + mark). The
        // worst-case extra wait is a single in-flight saveTx.
        const BACKFLOW_TIMEOUT_MS = 60_000;
        const controller = new AbortController();
        const injectPromise = injectIncrementalEvidence(themeId, {
          signal: controller.signal,
        });
        let timeoutId: ReturnType<typeof setTimeout> | null = setTimeout(
          () => controller.abort(),
          BACKFLOW_TIMEOUT_MS,
        );
        const result = await injectPromise.catch(() => ({
          injected: [],
          eventIds: [],
        }));
        if (timeoutId !== null) {
          clearTimeout(timeoutId);
          timeoutId = null;
        }
        if (result.injected.length > 0) {
          const store = adapter.getStore();
          if (store?.archiveTrackingEvidence) {
            store.archiveTrackingEvidence(result.injected);
            await markInjected(result.eventIds);
            state.report(`Injected ${result.injected.length} tracking events as evidence`);
          }
        }
      } catch (e) {
        Zotero.debug(`[Leadero] afterInit: tracking backflow failed (non-blocking): ${e}`);
      }
    }

    const config = state.config;
    try {
      const { runSearchPipeline } = await import('../../search/SearchPipeline');
      state.report('Pre-search: expanding queries...');

      // I1: wrap with 60s timeout — if search provider hangs (network issue),
      // pre-search would block afterInit forever, preventing pipeline from reaching
      // savePhaseState/report. Timeout throws → caught by outer try/catch (non-blocking).
      const PRE_SEARCH_TIMEOUT_MS = 60_000;
      // L-10: clear the timer on success (it used to hold the closure for the
      // full 60s even after a fast result). The losing search continues in the
      // background by design — SearchPipeline has no AbortSignal support, and
      // plumbing one through for a best-effort pre-search is not worth it.
      let preSearchTimer: ReturnType<typeof setTimeout> | null = setTimeout(
        () => {},
        0,
      );
      const result = await Promise.race([
        runSearchPipeline({
          query: config.question,
          maxRounds: 2,
          maxResultsPerRound: 15,
          maxTotalResults: 30,
          scoreThreshold: 40,
          aiWeight: DEFAULT_AI_WEIGHT,
          // Phase A: comprehensive review/survey search (replaces former
          // disabled web search). Seeds dimension discovery with review papers.
          includeReviewSearch: true,
        }),
        new Promise<never>((_, reject) => {
          clearTimeout(preSearchTimer!);
          preSearchTimer = setTimeout(
            () => reject(new Error(`Pre-search timeout (${PRE_SEARCH_TIMEOUT_MS}ms)`)),
            PRE_SEARCH_TIMEOUT_MS,
          );
        }),
      ]);
      clearTimeout(preSearchTimer!);

      const papers = result?.papers || [];
      const metadata = result?.metadata;
      if (papers.length === 0 || !metadata) return;

      state.report(`Pre-search: ${papers.length} papers in ${metadata.rounds} rounds`);

      // 1. Archive papers (domain-grouped) + full texts
      adapter.setPhaseLabel('pre-search');
      adapter.archiveBatchFromPipeline(papers, config.question);
      adapter.archiveFullTexts(papers);

      // 2. Collect pipeline queries for the final keywords index note
      const queriesByRound: string[][] = metadata.queriesByRound;
      for (let roundIdx = 0; roundIdx < queriesByRound.length; roundIdx++) {
        const meta = roundIdx === 0 ? {
          rounds: metadata.rounds,
          discoveredQueries: metadata.discoveredQueries,
          enrichedQueriesFromReviews: metadata.enrichedQueriesFromReviews,
          decomposedEventQueries: metadata.decomposedEvents?.flatMap(e => e.queries || []),
        } : undefined;
        for (const q of queriesByRound[roundIdx]) {
          adapter.collectPipelineQuery('pre-search', q, meta);
        }
      }

      // 3. Push synthetic action for resume replay (so GraphTracker can rebuild)
      state.actionLog.push({
        toolCallId: 'deep-search-pipeline',
        toolName: 'deep-search-pipeline',
        arguments: JSON.stringify({
          queriesByRound,
          discoveredQueries: metadata.discoveredQueries,
        }),
        result: '',
        success: true,
      } as any);

      // 4. Feed GraphTracker with pipeline queries
      try {
        await researchGraphTracker.feedFromPipeline(
          queriesByRound,
          metadata.discoveredQueries,
        );
      } catch (e) {
        Zotero.debug(`[Leadero] afterInit: GraphTracker feed failed: ${e}`);
      }

      // 5. Build landscape summary and inject into Phase 1 via mutable
      const summary = buildLandscapeSummary(papers, metadata);
      if (summary) state.mutable.preSearchSummary = summary;
    } catch (e) {
      // Non-blocking — pre-search failure must not stop the pipeline
      Zotero.debug(`[Leadero] afterInit: pre-search failed: ${e}`);
    }
  },

  onResume: async (state) => {
    // Rebuild mutable state
    if (!state.mutable.learnings) state.mutable.learnings = [];
    if (!state.mutable._readNoteIds) state.mutable._readNoteIds = [];
    if (!state.mutable._sectionDraftNoteIds) state.mutable._sectionDraftNoteIds = [];

    // Stagnation warnings are per-execution diagnostics, not state to survive
    // a pause/resume. If carried across (mutable is serialized as a whole),
    // they resurface on resume and the UI immediately renders a "stuck" hint
    // even though the upcoming phase hasn't started yet. Reset both the
    // accumulated warnings and the per-subtask baselines so the next phase
    // starts with a clean stagnation slate.
    state.mutable._stagnationWarnings = [];
    state.mutable._stagnation = {};

    // I-A: reset one-shot injection flags so resume's first buildMessage re-runs
    // semantic-memory + cognitive-resume injection. Previously these flags
    // survived checkpoint restore, silently skipping injection for resumed runs.
    state.mutable._evidenceInjected = false;
    state.mutable._cognitiveResumeInjected = false;

    // Rebuild evidence adapter from serialized state
    const cfg = state.mutable._adapterConfig;
    if (cfg) {
      try {
        const adapter = new TaskEvidenceAdapter(cfg.sessionId, cfg.outputCollectionId, cfg.subCollectionId);
        await adapter.init();
        const serialized = state.mutable._evidenceSerialized;
        if (serialized) adapter.deserialize(serialized);
        state.mutable._evidence = adapter;
        // Sync engine's evidenceStore with adapter's internal store
        const store = adapter.getStore();
        if (store) (state as any).evidenceStore = store;
      } catch { /* non-blocking */ }
    }

    // GraphTracker replay — reconstruct dimension attribution from action log.
    // Only search/reading/pipeline tools carry attribution-relevant data.
    const SEARCH_TOOLS = new Set(['search-web', 'search-online-papers', 'search-library', 'visit-webpage', 'get-pdf-text']);
    for (const action of state.actionLog) {
      if (!action.success) continue;
      try {
        const args = typeof action.arguments === 'string'
          ? JSON.parse(action.arguments || '{}')
          : (action.arguments || {});
        if (SEARCH_TOOLS.has(action.toolName)) {
          await researchGraphTracker.update(
            action.toolName, args, action.result, action.success, action.iteration ?? 0,
          );
        } else if (action.toolName === 'deep-search-pipeline') {
          await researchGraphTracker.feedFromPipeline(
            args.queriesByRound || [], args.discoveredQueries || [],
          );
        }
      } catch { /* skip malformed action entries */ }
    }

    // Restore dimensions from exploration output (re-registers + retroactively
    // assigns prior exploration searches via assignExplorationSearches).
    const explorationOutput = state.phaseOutputs['exploration'] || '';
    if (explorationOutput) {
      const dims = parseDimensions(typeof explorationOutput === 'string' ? explorationOutput : '')
        .map(d => d.label)
        .filter(label => label && label.length > 0);
      if (dims.length > 0) {
        researchGraphTracker.setDimensions(dims);
        // Restore mutable copy consumed by CoverageCheck (mirrors onPhaseComplete).
        state.mutable._discoveredDimensions = dims;
      }
    }

    // I4: re-derive _outlineSections if outline ran but mutable field is missing.
    // section-writing's parseOutput reads this to build subtasks; without it,
    // section-writing silently runs as a single non-subtask phase.
    const outlineOutput = state.phaseOutputs['outline'];
    if (outlineOutput && !state.mutable._outlineSections) {
      const sections = parseSections(
        typeof outlineOutput === 'string' ? outlineOutput : '',
      );
      if (sections.length > 0) {
        state.mutable._outlineSections = sections.slice(0, MAX_SECTIONS);
      }
    }

    // ── Cognitive Resume Summary ──
    // Build a structured resume summary so the AI knows where it left off.
    // Injected once by buildMessage (see exploration hooks below).
    const resumeSummary = buildCognitiveResume(state);
    state.mutable._cognitiveResumeSummary = resumeSummary;
    state.mutable._cognitiveResumeInjected = false;

    // R7: HypothesisTree restore removed (dead code — see afterInit comment).

    // ── P3-#17: Re-resolve validation standards ──
    // _validationStandards is JSON-serializable so it survives checkpoint
    // save/restore, but re-resolving on resume keeps the pipeline honest if
    // the domain's DimensionRegistry config changed between sessions. Mirrors
    // afterInit's resolve step so the sync qualityGate always has fresh data.
    try {
      const domainId = state.config.params?.domainId as string | undefined;
      state.mutable._validationStandards = await DimensionRegistry.getValidationStandards(domainId);
    } catch (e) {
      // Falls back to whatever was restored from metadata, or qualityGate
      // will use its inline defaults.
      Zotero.debug(`[Leadero] onResume: validation standards resolve failed (non-blocking): ${e}`);
    }

    // ── C-A: EvidenceChain restore (P1.5) ──
    // buildPhaseState now serializes the chain via chain.serialize() into
    // _evidenceChainSerialized. Restore the instance here so BeliefRevisor /
    // ContradictionSync can read detectContradictions() after resume.
    try {
      const chainSerialized = state.mutable._evidenceChainSerialized as string | undefined;
      if (chainSerialized && !state.mutable._evidenceChain) {
        // I-3: use statically-imported EvidenceChain (top-level import) instead of
        // dynamic import — prevents instanceof identity mismatch if module resolves
        // to a different instance (e.g., dual CJS/ESM, test harness quirks).
        const chain = new EvidenceChain();
        if (chain.deserialize(chainSerialized)) {
          state.mutable._evidenceChain = chain;
          // I-2: clear the stale serialized blob — live instance is now authoritative.
          delete state.mutable._evidenceChainSerialized;
          Zotero.debug('[Leadero] onResume: EvidenceChain restored from serialized state');
        }
      }
    } catch (e) {
      const errMsg = toErrorMessage(e);
      Zotero.debug(`[Leadero] onResume: EvidenceChain restore failed (non-blocking): ${errMsg}`);
      if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
      state.mutable._evidenceErrors.push(
        getString('research-warning-evidence-restore-failed', { args: { detail: errMsg } }),
      );
    }
  },

  onTruncated: (_state, _phaseIndex, _subIndex) => {
    // Pipeline handles truncation natively
  },

  buildResult: async (state: RunState, opts?: { partial?: boolean }): Promise<PipelineResult> => {
    return buildResult(state, opts);
  },
};
