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
  linkClaimsToEvidence,
  MAX_DIMENSIONS,
} from './research-task/shared-helpers';
import {
  verifyCitations,
  calculateConfidence,
  getEvidenceEntries,
  checkDimensionCoverage,
  checkCitationBalance,
} from './research-task/citation-verification';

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
            warnings.push(
              ...checkDimensionCoverage(
                state, sections, standards.coverageThreshold ?? 0.5,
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
            const { default: retriever } = await import('../../../core/memory/SemanticMemoryRetriever');
            const adapter = ctx.mutable._evidence as any;
            const entries = adapter?.getEntries?.() || [];
            if (entries.length > 0) {
              const relevant = await retriever.search(ctx.config.question, {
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
          linkClaimsToEvidence(output, state);
        },
      };
    })(),
    'investigation': (() => {
      const base = createInvestigationHooks({ isProject: false });
      return {
        ...base,
        buildMessage: async (ctx: PhaseContext, subTask?: SubTaskDef): Promise<string> => {
          const msg = base.buildMessage(ctx, subTask);

          // P2-#10: Inject relevant evidence on first subtask only.
          // Uses _evidenceInjected mutable flag to avoid repeating the
          // (potentially expensive) search on every dimension subtask.
          if (ctx.mutable._evidenceInjected) return msg;
          (ctx.mutable as any)._evidenceInjected = true;

          try {
            const { default: retriever } = await import('../../../core/memory/SemanticMemoryRetriever');
            const adapter = ctx.mutable._evidence as any;
            const entries = adapter?.getEntries?.() || [];
            if (entries.length > 0) {
              const relevant = await retriever.search(ctx.config.question, {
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
          // P1.5 NEW: wire claim-evidence links
          linkClaimsToEvidence(output, state);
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
      return {
        ...reviewHooks,
        onPhaseComplete: async (_output: any, state: RunState) => {
          try { state.evidenceStore.setPhaseLabel('Phase 5: Review'); } catch { /* non-blocking */ }

          // Cross-soul review: peer-reviewer soul evaluates the report
          try {
            const { review: crossSoulReview } = await import('../../../core/validation/CrossSoulValidator');
            const crossWarnings = await crossSoulReview(state);
            if (crossWarnings.length > 0) {
              if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
              state.mutable._qualityWarnings.push(...crossWarnings);
            }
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
          // markdown into the user-facing final report. Since onPhaseComplete
          // runs AFTER the review agent's final execute() (no further agent step
          // consumes the instructions), appending them to the report body has no
          // corrective effect — it only pollutes the output.
          //
          // Now the plan is stored in mutable._revisionPlan (debugging) and its
          // human-readable form is stored in mutable._revisionInstructions,
          // which buildResult surfaces as a WARNING (visible to the user via the
          // warnings panel, not embedded in the report text).
          try {
            const { generateRevisionPlan, buildRevisionPrompt } = await import('../../../core/validation/CorrectionLoop');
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
              }
            }
          } catch (e) {
            const errMsg = toErrorMessage(e);
            Zotero.debug(`[Leadero] research-task: correction loop failed (non-blocking): ${errMsg}`);
            if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
            state.mutable._qualityWarnings.push(
              getString('research-warning-correction-skipped', { args: { detail: errMsg } }),
            );
          }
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

    // ── P2-#8: HypothesisTree — initialize with research question as root hypothesis ──
    // Stored in mutable._hypothesisTree; serialized to mutable._hypothesisTreeSerialized
    // on checkpoint save (see PipelineEngine.buildPhaseState).
    // All failures are non-blocking: a missing tree only degrades branch tracking,
    // not pipeline correctness.
    try {
      const { HypothesisTree } = await import('../HypothesisTree');
      const tree = new HypothesisTree();
      tree.initialize(state.config.question, 'afterInit');
      state.mutable._hypothesisTree = tree;
    } catch (e) {
      Zotero.debug(`[Leadero] afterInit: HypothesisTree init failed (non-blocking): ${e}`);
    }

    // ── P3-#17: Resolve per-domain validation standards ──
    // Loads the domain's validationStandards from DimensionRegistry once
    // (async) and stores the resolved object in mutable._validationStandards
    // so the sync section-writing qualityGate can read it without making the
    // PhaseDefinition.qualityGate signature async.
    try {
      const { default: dimRegistry } = await import('../DimensionRegistry');
      const domainId = state.config.params?.domainId as string | undefined;
      state.mutable._validationStandards = await dimRegistry.getValidationStandards(domainId);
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
        const BACKFLOW_TIMEOUT_MS = 60_000;
        const result = await Promise.race([
          injectIncrementalEvidence(themeId),
          new Promise<{ injected: []; eventIds: [] }>((r) =>
            setTimeout(() => r({ injected: [], eventIds: [] }), BACKFLOW_TIMEOUT_MS),
          ),
        ]);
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
        new Promise<never>((_, reject) =>
          setTimeout(
            () => reject(new Error(`Pre-search timeout (${PRE_SEARCH_TIMEOUT_MS}ms)`)),
            PRE_SEARCH_TIMEOUT_MS,
          ),
        ),
      ]);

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

    // ── P2-#8: HypothesisTree restore ──
    // Tree was serialized as JSON at checkpoint time (HypothesisTree instances
    // are not directly JSON-serializable). Rebuild from the serialized blob.
    try {
      const treeSerialized = state.mutable._hypothesisTreeSerialized as string | undefined;
      if (treeSerialized) {
        const { HypothesisTree } = await import('../HypothesisTree');
        const tree = new HypothesisTree();
        if (tree.deserialize(treeSerialized)) {
          state.mutable._hypothesisTree = tree;
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] onResume: HypothesisTree restore failed (non-blocking): ${e}`);
    }

    // ── P3-#17: Re-resolve validation standards ──
    // _validationStandards is JSON-serializable so it survives checkpoint
    // save/restore, but re-resolving on resume keeps the pipeline honest if
    // the domain's DimensionRegistry config changed between sessions. Mirrors
    // afterInit's resolve step so the sync qualityGate always has fresh data.
    try {
      const { default: dimRegistry } = await import('../DimensionRegistry');
      const domainId = state.config.params?.domainId as string | undefined;
      state.mutable._validationStandards = await dimRegistry.getValidationStandards(domainId);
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

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const reviewContent = state.phaseOutputs['review'] || state.phaseOutputs['writing'] || '';
    const sessionId = state.sessionId;
    const config = state.config;

    // Phase 5 completion sequence — flush evidence before reading final entries.
    try { await state.evidenceStore.flush(); } catch (e) { Zotero.debug('[Leadero] research-task: Phase 5 evidence flush failed: ' + e); /* non-blocking */ }

    // Read raw review content for verification.
    const rawContent = typeof reviewContent === 'string' ? reviewContent : String(reviewContent || '');

    // 3-tier citation verification (R9 invalid / P1 unread / R10 low-similarity).
    const verify = verifyCitations(rawContent, state);
    const checkedContent = verify.content;

    // Fallback content when review fails (mirrors Orchestrator.buildFallbackContent):
    //   1) section drafts → 2) evidence entries listing → 3) search queries log
    let effectiveContent = checkedContent;
    // usedFallback tracks whether effectiveContent diverged from the verified
    // review output. When true, `verify`'s counts (computed against rawContent)
    // no longer match effectiveContent's citations, so confidence must be
    // re-derived from effectiveContent (see FIX #3 below).
    let usedFallback = false;
    if (!effectiveContent?.trim()) {
      usedFallback = true;
      const draftNoteIds = (state.mutable._sectionDraftNoteIds || []) as number[];
      if (draftNoteIds.length > 0) {
        const drafts = Object.values(state.subTaskOutputs['section-writing'] || {}).filter(Boolean) as string[];
        if (drafts.length > 0) effectiveContent = drafts.join('\n\n');
      }
      if (!effectiveContent?.trim()) {
        const fallbackEntries = getEvidenceEntries(state);
        if (fallbackEntries.length > 0) {
          effectiveContent = fallbackEntries.slice(0, 20).map((e: any) =>
            `• ${e.title || e.type} — ${e.excerpt ? truncate(String(e.excerpt), 100) : ''}`,
          ).join('\n');
        }
        // Third fallback: extract search queries from action log
        const SEARCH_TOOLS_FALLBACK = ['search-web', 'search-library', 'search-online-papers'];
        const searchQueries = state.actionLog
          .filter(a => SEARCH_TOOLS_FALLBACK.includes(a.toolName) && a.success)
          .map(a => {
            try {
              const args = typeof a.arguments === 'string' ? JSON.parse(a.arguments) : a.arguments;
              return args?.query;
            } catch { return null; }
          })
          .filter(Boolean) as string[];
        if (searchQueries.length > 0) {
          const querySection = `\n## Search Queries\n${searchQueries.map(q => `- ${q}`).join('\n')}`;
          effectiveContent = (effectiveContent || '') + querySection;
        }
      }
    }

    // C-B: ensure internal emission blocks are stripped from ALL effectiveContent
    // paths (normal verifyCitations path already strips, but fallback drafts/query
    // paths bypass verifyCitations and may still contain JSON blocks).
    effectiveContent = (effectiveContent || '')
      .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, '')
      .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, '');

    // Build bibliography from evidence entries (Orchestrator parity)
    const evidenceEntries = getEvidenceEntries(state);
    const bibliography = evidenceEntries.map((e: any) => {
      if (e.parentItemId) {
        return {
          itemId: e.parentItemId,
          citation: `[${e.title || 'Untitled'}](zotero://select?itemId=${e.parentItemId})`,
          type: e.type,
          excerpt: e.excerpt,
        };
      }
      if (e.type === 'webpage') {
        return {
          noteId: e.noteId,
          citation: `[${e.title || 'Untitled'}](${e.source || ''})`,
          type: e.type,
          excerpt: e.excerpt,
        };
      }
      if (e.type === 'academic-search') {
        return {
          noteId: e.noteId,
          citation: getString('research-academic-search', { args: { source: e.source || '' } }),
          type: e.type,
          excerpt: e.excerpt,
        };
      }
      return {
        noteId: e.noteId,
        citation: e.title || 'Untitled',
        type: e.type || 'other',
        excerpt: e.excerpt,
      };
    });

    // Confidence = fraction of citations without issues (Orchestrator parity).
    //
    // FIX (#3): previously this always used `verify`'s counts, which were
    // computed against rawContent (the review output). When review failed and
    // the fallback path supplied section drafts as effectiveContent, those
    // counts were all 0 (rawContent was empty), so confidence became
    // (N citations - 0) / N = 100% — a failing report showed perfect confidence.
    //
    // Now, when the fallback path was taken, re-run citation verification on
    // effectiveContent so the invalid/unverified/lowSim counts match the
    // content whose citations form the denominator.
    let confidence: number | null;
    if (usedFallback) {
      const fallbackVerify = verifyCitations(effectiveContent, state);
      // Re-verification strips invalid citations from effectiveContent; adopt
      // the cleaned content so the saved report and bibliography are consistent
      // with the confidence value.
      effectiveContent = fallbackVerify.content;
      confidence = calculateConfidence(
        effectiveContent,
        fallbackVerify.invalidCount,
        fallbackVerify.unverifiedCount,
        fallbackVerify.lowSimCount,
      );
      // Flag that this report was assembled from fallback content — the review
      // phase did not produce a final merged report, so confidence reflects
      // un-reviewed section drafts, not a vetted synthesis.
      if (!state.mutable._qualityWarnings) state.mutable._qualityWarnings = [];
      state.mutable._qualityWarnings.push(
        getString('research-warning-fallback-report', {
          args: {
            invalid: fallbackVerify.invalidCount,
            unverified: fallbackVerify.unverifiedCount,
            lowSim: fallbackVerify.lowSimCount,
          },
        }),
      );
    } else {
      confidence = calculateConfidence(
        effectiveContent,
        verify.invalidCount,
        verify.unverifiedCount,
        verify.lowSimCount,
      );
    }

    // Save report note with structured header (Orchestrator.saveReportNote parity).
    // Prefers subCollectionId (Evidence sub-collection) over the top-level output collection.
    let reportNoteId: number | undefined;
    try {
      const timestamp = new Date().toISOString().slice(0, 19).replace('T', ' ');
      const title = (config.question || '').slice(0, 60);
      const html =
        `<h1>${getString('research-report-note-title')} ${escapeHtml(title)}</h1>\n` +
        `<p><b>${getString('research-generated-at')}</b> ${timestamp}</p><hr/>\n` +
        noteMarkdownToHtml(effectiveContent);
      const note = new Zotero.Item('note');
      note.setNote(html);
      await note.saveTx();
      reportNoteId = note.id;

      const targetCollectionId = state.subCollectionId ?? state.outputCollectionId;
      if (targetCollectionId) {
        const collection = Zotero.Collections.get(targetCollectionId);
        if (collection) await Zotero.DB.executeTransaction(async () => { collection.addItem(note.id); });
      }
    } catch (e) {
      const errMsg = toErrorMessage(e);
      Zotero.debug(`[Leadero] report note save failed: ${errMsg}`);
      if (!state.mutable._evidenceErrors) state.mutable._evidenceErrors = [];
      state.mutable._evidenceErrors.push(
        getString('research-warning-report-note-save-failed', { args: { detail: errMsg } }),
      );
    }

    // Archive collected search keywords as a unified note (Orchestrator Phase 5 parity)
    try {
      await state.evidenceStore.archiveAllCollectedKeywords(config.question);
    } catch (e) {
      Zotero.debug(`[Leadero] Failed to archive keywords: ${e}`);
    }

    // Brain learning on all imported papers (Orchestrator Phase 5 parity, fire-and-forget)
    try {
      const importedIds = evidenceEntries
        .filter((e: any) => e.parentItemId && e.parentItemId > 0 && e.type === 'imported')
        .map((e: any) => e.parentItemId);
      const uniqueIds = [...new Set(importedIds)];
      if (uniqueIds.length > 0) {
        const { default: brainTriggers } = await import('../../brain/BrainTriggers');
        await Promise.all(uniqueIds.map(id => brainTriggers.processItemAuto(id).catch(() => {})));
      }
    } catch { /* non-blocking */ }

    // ── Caveat banner: honest positioning of what verification does/doesn't guarantee ──
    // Always present as the first warning so users understand the report's
    // verification scope before relying on it. Citation existence and metadata
    // integrity are checked; interpretation correctness, balance, and currency
    // are NOT. See research-lifecycle-critique.md §7.
    const caveatWarning = getString('research-caveat-expert-review-required');

    // ── P2-#8: HypothesisTree summary ──
    // Append the tree summary to warnings only when forks were explored.
    // A tree with only the root node (0 forks) is the normal basic-version state
    // and does not need to be surfaced as a warning to the user.
    const hypothesisWarnings: string[] = [];
    try {
      const tree = state.mutable._hypothesisTree as any;
      if (tree && typeof tree.getSummary === 'function') {
        const treeSummary = tree.getSummary();
        // Only include summary if there are forks (nodes > 1)
        if (treeSummary && tree.size?.() > 1) {
          hypothesisWarnings.push(treeSummary);
        }
      }
    } catch { /* non-blocking */ }

    // ── P3-#14: BeliefRevisor — detect evidence contradictions ──
    // Consumes ContradictionRecord[] from EvidenceChain when an instance
    // was attached to state.mutable._evidenceChain (populated by future
    // pipeline hooks that call chain.linkClaimToEvidence). Basic version
    // only FLAGS conflicts — it never mutates Brain concepts.
    //
    // Non-blocking: any failure (missing chain, import error, etc.) is
    // swallowed. The warnings array stays clean when there is nothing to
    // report. The structured Conflict[] is stored on mutable so downstream
    // consumers (UI, future auto-revision) can read it without re-parsing
    // the warnings string.
    const beliefConflictWarnings: string[] = [];
    try {
      const { detectConflicts, formatConflictReport } = await import('../../brain/BeliefRevisor');
      // I7: use instanceof instead of duck-type — prevents silent failure if
      // EvidenceChain.detectContradictions is ever renamed.
      const chain = state.mutable._evidenceChain;
      const contradictions =
        chain instanceof EvidenceChain ? chain.detectContradictions() : [];
      const conflicts = detectConflicts(contradictions);
      if (conflicts.length > 0) {
        const report = formatConflictReport(conflicts);
        if (report) beliefConflictWarnings.push(report);
        state.mutable._beliefConflicts = conflicts;
      }
      // ── Task 7: ContradictionSync — persist contradictions to Lens table ──
      // Reuses the `contradictions` array already produced above. Non-fatal:
      // wrapped in its own try/catch so a sync failure never blocks the
      // pipeline and never confuses the BeliefRevisor error path.
      if (contradictions.length > 0) {
        try {
          const { default: contradictionSync } = await import(
            '../../brain/domainLens/ContradictionSync'
          );
          await contradictionSync.syncFromRecords(contradictions, {
            inquiryId: null,
          });
        } catch (syncErr) {
          Zotero.debug(
            `[Leadero] research-task: ContradictionSync failed (non-blocking): ${syncErr}`,
          );
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] research-task: BeliefRevisor failed (non-blocking): ${e}`);
    }

    // ── Revision guidance from Cross-Soul review (FIX #1) ──
    // _revisionInstructions was populated in the review phase onPhaseComplete
    // when the peer-reviewer assessed 'revise' or 'reject'. Previously this
    // text was appended to the report body (phaseOutputs['review']), leaking
    // agent-internal "Revision Instructions" into the user-facing report. Now
    // it is surfaced only as a warning so the user sees the review verdict
    // without polluting the report content.
    const revisionWarnings: string[] = [];
    const revisionInstructions = (state.mutable as any)._revisionInstructions as string | undefined;
    if (revisionInstructions?.trim()) {
      revisionWarnings.push(revisionInstructions.trim());
    }

    // ── Metadata verification warnings ──
    // MetadataVerifier (run during the review phase because
    // disableMetadataVerification: false) flags paper titles/years near
    // [[itemId:N]] citations that look fabricated (trigram similarity in the
    // 0.1–0.7 band vs. the real Zotero record, or year differing by > 1).
    // Each mismatch becomes a user-visible warning so the user can spot
    // AI-invented bibliographic data at a glance.
    const metadataWarnings: string[] = [];
    const metadataMismatches = (state.mutable as any)._metadataMismatches as
      | Array<{ itemId: number; field: 'title' | 'year'; aiSaid: string; zoteroSays: string; similarity?: number }>
      | undefined;
    if (metadataMismatches && metadataMismatches.length > 0) {
      for (const m of metadataMismatches) {
        if (m.field === 'title') {
          const simSuffix = m.similarity != null ? ` (similarity ${m.similarity.toFixed(2)})` : '';
          metadataWarnings.push(
            getString('research-warning-metadata-title-mismatch', {
              args: {
                itemId: m.itemId,
                aiSaid: m.aiSaid,
                zoteroSays: m.zoteroSays,
                detail: simSuffix,
              },
            }),
          );
        } else if (m.field === 'year') {
          metadataWarnings.push(
            getString('research-warning-metadata-year-mismatch', {
              args: {
                itemId: m.itemId,
                aiSaid: m.aiSaid,
                zoteroSays: m.zoteroSays,
              },
            }),
          );
        }
      }
    }

    // ── Tracking backflow (T7): advance the theme's research cursor so the next
    // run only sees events newer than this one. Best-effort + non-blocking.
    try {
      const themeId = state.config.params?.themeId as string | undefined;
      if (themeId) {
        const { advanceThemeCursor } = await import('../../tracking/injectIncrementalEvidence');
        await advanceThemeCursor(themeId);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] buildResult: theme cursor advance failed (non-blocking): ${e}`);
    }

    return {
      sessionId,
      pipelineType: 'research-task',
      data: {
        phaseOutputs: state.phaseOutputs,
        evidenceEntries: evidenceEntries.map((e: any) => ({
          text: String(e.excerpt || e.content || '').slice(0, 200),
          source: e.title || e.source || 'Unknown',
          type: e.type || 'unknown',
        })),
        learningsCount: state.mutable.learnings?.length ?? 0,
        // Structured report (Orchestrator.ResearchReport parity)
        report: {
          title: getString('research-report-title', { args: { question: (config.question || '').slice(0, 50) } }),
          fullContent: effectiveContent,
          bibliography,
          summary: effectiveContent.slice(0, 500),
          confidence,
          sections: [],
          warnings: [
            caveatWarning,
            ...(state.mutable._stagnationWarnings || []),
            ...(state.mutable._qualityWarnings || []),
            ...(state.mutable._evidenceErrors || []),
            ...hypothesisWarnings,
            ...beliefConflictWarnings,
            ...revisionWarnings,
            ...metadataWarnings,
          ],
        },
      },
      reportContent: effectiveContent,
      noteIds: reportNoteId ? [reportNoteId] : [],
      confidence: confidence ?? undefined,
      warnings: [
        caveatWarning,
        ...(state.mutable._stagnationWarnings || []),
        ...(state.mutable._qualityWarnings || []),
        ...(state.mutable._evidenceErrors || []),
        ...hypothesisWarnings,
        ...beliefConflictWarnings,
        ...revisionWarnings,
        ...metadataWarnings,
      ],
      completedAt: Date.now(),
    };
  },
};
