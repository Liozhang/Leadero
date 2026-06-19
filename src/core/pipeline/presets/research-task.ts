/**
 * Research Task Preset — 5-phase deep research for one-shot reports.
 *
 * Migrated from ResearchOrchestrator.ts. Uses PipelineEngine as executor.
 * Phases: exploration → investigation(dim×N) → outline → writing(sec×N) → review
 *
 * Key differences from Orchestrator:
 *   - Declarative preset format (PhaseHooks instead of monolithic class)
 *   - EvidenceAdapter abstraction (TaskEvidenceAdapter wraps EvidenceStore)
 *   - shared-hooks.ts for Phase 1-2 common logic
 *   - Citation verification in buildResult (same 3-tier system)
 */

import promptTemplateManager from '../../prompt/PromptTemplateManager';
import {
  FALLBACK_EXPLORATION_PROMPT,
  FALLBACK_DEEP_DIVE_PROMPT,
  FALLBACK_OUTLINE_PROMPT,
  FALLBACK_SECTION_WRITING_PROMPT,
  FALLBACK_REVIEW_PROMPT,
} from '../../research/prompts';
import researchGraphTracker from '../../research/ResearchGraphTracker';
import citationNetwork from '../../research/CitationNetwork';
import { toolsForPhase } from '../ToolRegistry';
import { TaskEvidenceAdapter } from '../EvidenceAdapter';
import {
  createExplorationHooks,
  createInvestigationHooks,
  createOutlineHooks,
  buildLandscapeSummary,
  loadContexts,
  parseSections,
  smartTruncate,
  SEARCH_TOOLS_FOR_LEARNINGS,
  appendStructuredLearning,
  recordEvidenceError,
} from '../shared-hooks';
import { parseDimensions } from '../dimensions';
import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseHooks, SubTaskDef, PhaseContext } from '../types';
import { noteMarkdownToHtml } from '../../../utils/markdown';
import { getString } from '../../../utils/locale';
import { escapeHtml } from '../../../utils/escapeHtml';
import { truncate } from '../../../utils/truncate';

// ── Constants ──

const MAX_DIMENSIONS = 10;
const MAX_SECTIONS = 10;

// ── Phase-Specific Hooks ──

/**
 * Find the dimension index whose label best matches a section title via keyword overlap.
 * Mirrors ResearchOrchestrator's keyword-overlap heuristic so writing phase injects
 * the most relevant investigation summary rather than always picking summaries[0].
 *
 * Returns -1 if no dimension clears the minimum overlap threshold (0.1).
 */
function findBestDimensionMatch(sectionTitle: string, dimensions: string[]): number {
  if (!sectionTitle || !dimensions || dimensions.length === 0) return -1;
  const sectionWords = new Set(
    sectionTitle.toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2),
  );
  if (sectionWords.size === 0) return -1;
  let bestIdx = -1;
  let bestScore = 0.1; // minimum threshold
  for (let i = 0; i < dimensions.length; i++) {
    const dimWords = new Set(
      (dimensions[i] || '').toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2),
    );
    let overlap = 0;
    for (const w of sectionWords) {
      if (dimWords.has(w)) overlap++;
    }
    const score = overlap / sectionWords.size;
    if (score > bestScore) {
      bestScore = score;
      bestIdx = i;
    }
  }
  return bestIdx;
}

/**
 * Build the closed citation universe prompt fragment.
 * Constrains the writer/reviewer to only cite itemIds present in the evidence store.
 * Reads from ctx.mutable._evidence (TaskEvidenceAdapter) since buildMessage only receives PhaseContext.
 */
function buildCitationUniverse(ctx: PhaseContext): string {
  const adapter = ctx.mutable._evidence as any;
  const entries = adapter?.getEntries?.() || [];
  const validItemIds = entries
    .filter((e: any) => e.parentItemId && e.parentItemId > 0)
    .map((e: any) => e.parentItemId!);
  if (validItemIds.length > 0) {
    return `\n## Allowed Citation IDs\nOnly these itemIds may be cited (use [[itemId:N]] format): ${validItemIds.join(', ')}\nCiting any other itemId will be flagged as invalid.`;
  }
  return '';
}

const writingHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const section = subTask?.payload?.section as { title: string; content: string } | undefined;
    const outline = phaseOutputs['outline'] || '';
    const phase2SubTasks = subTaskOutputs['investigation'] || subTaskOutputs['deep-dive'] || {};
    const summaries = Object.values(phase2SubTasks);
    const dimensionLabels = Object.keys(phase2SubTasks);

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Section: ${section?.title || 'Main Content'}`,
      section?.content ? `\nSection Description: ${section.content}` : '',
      `\n## Full Outline\n${outline.slice(0, 4000)}`,
    ];

    // Best-matching dimension summary (keyword overlap) instead of always picking summaries[0].
    // Falls back to summaries[0] if no dimension clears the threshold so we still inject context.
    if (summaries.length > 0) {
      const sectionTitle = subTask?.label || section?.title || '';
      let bestIdx = findBestDimensionMatch(sectionTitle, dimensionLabels);
      if (bestIdx < 0 || bestIdx >= summaries.length) bestIdx = 0;
      const bestSummary = smartTruncate(String(summaries[bestIdx] || ''), 3000);
      if (bestSummary) {
        parts.push(`\n## Relevant Investigation Context\n${bestSummary}`);
      }
    }

    // Previous section ending for continuity
    if (mutable.prevDraftEnding) {
      parts.push(`\n## Previous Section Ending\n${mutable.prevDraftEnding}`);
    }

    // Evidence manifest
    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 4000)}`);
    }

    // Closed citation universe — only allow citing items we have evidence for
    const citationUniverse = buildCitationUniverse(ctx);
    if (citationUniverse) parts.push(citationUniverse);

    parts.push(
      '\nWrite this section based on the outline and evidence above.',
      'Use inline citations: `[[itemId:N]]` to reference Zotero items.',
      'Write in academic style with clear structure.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    // prevDraftEnding is updated in PipelineEngine.runSubTasks (both main loop
    // and subtask loop), not here. This parseOutput may be overridden by the
    // section-writing hooks in research-task.ts hooks map.
    return { output: content };
  },

  onToolResult: (toolName, _args, result, success, state) => {
    if (!success) return;

    // Structured learnings (search tools only, Orchestrator parity).
    // Phase 4 (writing) typically doesn't run searches, but keep the format
    // consistent with Phase 1-2 in case the agent calls a search mid-writing.
    if (SEARCH_TOOLS_FOR_LEARNINGS.has(toolName)) {
      try {
        const argsObj = typeof _args === 'string' ? JSON.parse(_args || '{}') : (_args || {});
        const resultObj = typeof result === 'string' ? JSON.parse(result || '{}') : (result || {});
        const query = argsObj?.query || '';
        const items = resultObj?.items || resultObj?.articles || resultObj?.data || [];
        const finding = (items as any[])
          .slice(0, 3)
          .map((it: any) => it.title || it.name || '')
          .filter(Boolean)
          .join('; ');
        if (query && finding) {
          appendStructuredLearning(state, {
            query,
            source: toolName,
            finding: finding.slice(0, 300),
            dimensionIndex: (state.mutable._currentDimensionIndex as number) ?? -1,
          });
        }
      } catch { /* skip malformed tool results */ }
    }
    const text = typeof result === 'string' ? result : JSON.stringify(result);

    // GraphTracker
    researchGraphTracker.update(toolName, _args, result, success, 0);

    // Evidence archival
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      try { adapter.archive(toolName, _args, result, success); }
      catch (e) {
        recordEvidenceError(state, toolName, e);
      }
    }

    // CitationNetwork metadata relations
    if (toolName === 'import-article') {
      try {
        const parsed = JSON.parse(text);
        const itemId = parsed?.itemId || parsed?.item_id;
        if (itemId && state.config.selectedItems?.length) {
          const allIds = [itemId, ...state.config.selectedItems];
          const relations = citationNetwork.findMetadataRelations(allIds);
          const strong = relations.filter(r => r.score >= 0.3 && r.relatedItemId === itemId);
          if (strong.length > 0) {
            const relText = strong.slice(0, 3).map(r => {
              const item = Zotero.Items.get(r.itemId);
              return `${item?.getField('title') || 'Item ' + r.itemId} (${r.relationType}, ${Math.round(r.score * 100)}%)`;
            }).join('; ');
            appendStructuredLearning(state, {
              query: 'metadata-relation',
              source: 'metadata-relation',
              finding: `Related to library: ${relText}`,
              dimensionIndex: (state.mutable._currentDimensionIndex as number) ?? -1,
            });
          }
        }
      } catch { /* skip */ }
    }

    // BrainTriggers
    if (toolName === 'import-article') {
      try {
        const parsed = JSON.parse(text);
        const itemId = parsed?.itemId || parsed?.item_id;
        if (itemId) {
          import('../../brain/BrainTriggers').then(({ default: bt }) => {
            bt.processItemAuto(itemId).catch(() => {});
          }).catch(() => {});
        }
      } catch { /* best effort */ }
    }

    // Track readNoteIds for citation verification
    if (toolName === 'get-item-notes' && success) {
      try {
        const parsed = JSON.parse(text);
        if (Array.isArray(parsed)) {
          if (!state.mutable._readNoteIds) state.mutable._readNoteIds = [];
          for (const note of parsed) {
            if (note.id && typeof note.id === 'number') {
              (state.mutable._readNoteIds as number[]).push(note.id);
            }
          }
        }
      } catch { /* skip */ }
    }
  },

  onSubTaskComplete: async (subIndex: number, subTask: SubTaskDef, output: string, state: RunState) => {
    const title = subTask.label || `Section ${subIndex + 1}`;
    // If a note already exists (loop rewrite scenario), update content instead of creating new
    const existingNoteId = state.mutable._sectionDraftNoteIds?.[subIndex];
    if (existingNoteId && existingNoteId > 0) {
      try {
        const note = Zotero.Items.get(existingNoteId);
        if (note?.isNote()) {
          note.setNote(noteMarkdownToHtml(output || ''));
          await note.saveTx();
          await state.evidenceStore.flush();
          return;
        }
      } catch { /* fallback to create new below */ }
    }
    // First write — create new note
    const noteId = await state.evidenceStore.archiveSectionDraft(
      subIndex, title, output || '', noteMarkdownToHtml(output || ''),
    );
    // Only overwrite stored noteId on successful creation; preserve valid noteId on failure
    if (noteId && noteId > 0) {
      if (!state.mutable._sectionDraftNoteIds) state.mutable._sectionDraftNoteIds = [];
      state.mutable._sectionDraftNoteIds[subIndex] = noteId;
    }
    await state.evidenceStore.flush();
  },

  buildSubTaskLoopMessage: (ctx: PhaseContext, subTask: SubTaskDef, previousDraft: string) => {
    const { config, phaseOutputs, evidenceManifest } = ctx;
    const section = subTask?.payload?.section as { title: string; content: string } | undefined;
    const outline = phaseOutputs['outline'] || '';

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Section: ${section?.title || 'Main Content'}`,
      section?.content ? `\nSection Description: ${section.content}` : '',
      `\n## Full Outline\n${outline.slice(0, 3000)}`,
      `\n## Your Previous Draft\n${previousDraft.slice(0, 5000)}`,
    ];

    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 3000)}`);
    }

    const citationUniverse = buildCitationUniverse(ctx);
    if (citationUniverse) parts.push(citationUniverse);

    parts.push(
      '\n## Self-Review Protocol',
      'Before rewriting, analyze your previous draft:',
      '',
      '### Step 1: Identify Issues',
      'Read the draft carefully and list specific problems:',
      '- **Thin paragraphs**: which paragraphs lack evidence, examples, or depth?',
      '- **Missing citations**: which factual claims lack `[[itemId:N]]` references?',
      '- **Weak logic**: where are transitions abrupt or arguments unsupported?',
      '- **Claim strength**: are any claims stronger than their evidence warrants? (e.g. "demonstrates" with only one source)',
      '',
      '### Step 2: Prioritize',
      'Select the **top 3 most impactful issues** to fix. Be specific about which claim or paragraph needs work.',
      '',
      '### Step 3: Produce Improved Version',
      'Rewrite the section addressing these 3 issues. Use tools to find additional evidence if needed.',
      '',
      'Output the complete improved section. Do NOT output a partial section.',
      'At the very end, append exactly one of: `<!-- self-review: pass -->` or `<!-- self-review: fail -->`.',
    );

    return parts.join('\n\n');
  },
};

const reviewHooks: PhaseHooks = {
  // Phase 5 reviewer also uses tool result handler — tracks readNoteIds for P1 verification.
  onToolResult: writingHooks.onToolResult,
  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const outline = phaseOutputs['outline'] || '';
    const writingOutputs = subTaskOutputs['section-writing'] || {};
    const draftNoteIds = (mutable._sectionDraftNoteIds || []) as number[];

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Report Outline\n${outline.slice(0, 3000)}`,
    ];

    // Draft noteIds for deep review
    if (draftNoteIds.length > 0) {
      parts.push('\n## Section Drafts (read via get-item-notes)');
      for (let i = 0; i < draftNoteIds.length; i++) {
        if (draftNoteIds[i] > 0) parts.push(`- Section ${i + 1}: noteId ${draftNoteIds[i]}`);
      }
    }

    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 3000)}`);
    }

    // Closed citation universe — reviewer must not introduce new citations
    const citationUniverse = buildCitationUniverse(ctx);
    if (citationUniverse) parts.push(citationUniverse);

    parts.push(
      '\nReview all section drafts for global consistency, transition quality, citation accuracy, and duplicate content.',
      'Read full section drafts using get-item-notes on the noteIds above before merging.',
      'Produce the complete final report with all sections merged.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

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

          return warnings;
        },
        loop: {
          level: 'subtask' as const,
          maxIterations: 1,
          shouldContinue: (draftOutput: string, _subTask: SubTaskDef, mutable: Record<string, any>) => {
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
        disableVerification: true,
      },
    ],
  },

  hooks: {
    'exploration': (() => {
      const base = createExplorationHooks({ isProject: false });
      return {
        ...base,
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
          }
          // Flush evidence accumulated during exploration (Orchestrator parity).
          try { await state.evidenceStore.flush(); } catch (e) { Zotero.debug('[Leadero] research-task: Phase 1 evidence flush failed: ' + e); /* non-blocking */ }
          // Tag accumulated evidence with phase label (Orchestrator parity).
          try { state.evidenceStore.setPhaseLabel('Phase 1: Exploration'); } catch { /* non-blocking */ }
        },
      };
    })(),
    'investigation': (() => {
      const base = createInvestigationHooks({ isProject: false });
      return {
        ...base,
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
        },
      };
    })(),
  },

  beforePipeline: async (config, sessionId) => {
    let outputCollectionId: number | undefined;
    let subCollectionId: number | undefined;
    let preMessage: string | undefined;
    const initialState: Record<string, any> = {};

    try {
      // Create output collection
      const collection = new Zotero.Collection();
      collection.name = `Research: ${(config.question || '').slice(0, 60)}`;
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

    // ── Pre-search (non-blocking, best-effort) ──
    // Mirrors ResearchOrchestrator.runDeepSearchPrefetch: runs SearchPipeline
    // before Phase 1 so exploration has a landscape summary and evidence archive.
    const adapter = state.mutable._evidence as TaskEvidenceAdapter | undefined;
    if (!adapter) return;

    const config = state.config;
    try {
      const { runSearchPipeline } = await import('../../search/SearchPipeline');
      state.report('Pre-search: expanding queries...');

      const result = await runSearchPipeline({
        query: config.question,
        maxRounds: 2,
        maxResultsPerRound: 15,
        maxTotalResults: 30,
        scoreThreshold: 40,
        aiWeight: 0.7,
      });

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
          enrichedQueriesFromWeb: metadata.enrichedQueriesFromWeb,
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
      }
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
    if (!effectiveContent?.trim()) {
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
    // Use effectiveContent (post-verification + fallback) as the citation base —
    // rawContent may be empty when review fails, making confidence incorrectly 0.
    const confidence = calculateConfidence(
      effectiveContent,
      verify.invalidCount,
      verify.unverifiedCount,
      verify.lowSimCount,
    );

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
    } catch { /* best effort */ }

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
            ...(state.mutable._stagnationWarnings || []),
            ...(state.mutable._qualityWarnings || []),
            ...(state.mutable._evidenceErrors || []),
          ],
        },
      },
      reportContent: effectiveContent,
      noteIds: reportNoteId ? [reportNoteId] : [],
      confidence,
      warnings: [
        ...(state.mutable._stagnationWarnings || []),
        ...(state.mutable._qualityWarnings || []),
        ...(state.mutable._evidenceErrors || []),
      ],
      completedAt: Date.now(),
    };
  },
};

// ── Citation Verification (3-tier, from ResearchOrchestrator) ──

interface VerifyResult {
  content: string;
  invalidCount: number;
  unverifiedCount: number;
  lowSimCount: number;
}

function verifyCitations(content: string, state: RunState): VerifyResult {
  let checkedContent = content;
  const evidenceEntries = getEvidenceEntries(state);
  const readNoteIds = new Set(state.mutable._readNoteIds || []);

  // R9: Remove invalid citations (itemId not in evidence store)
  const validItemIds = new Set(
    evidenceEntries.filter(e => e.parentItemId && e.parentItemId > 0).map(e => e.parentItemId!),
  );
  const flaggedItemIds = new Set<number>();
  let invalidCount = 0;

  checkedContent = checkedContent.replace(
    /\[\[itemId:(\d+)\]\]/g,
    (fullMatch, idStr) => {
      const itemId = parseInt(idStr, 10);
      if (!validItemIds.has(itemId)) { flaggedItemIds.add(itemId); invalidCount++; return ''; }
      return fullMatch;
    },
  );

  // P1: Remove unread citations (agent cited without reading evidence)
  const itemIdToNoteId = new Map<number, number>();
  for (const e of evidenceEntries) {
    if (e.parentItemId && e.noteId > 0) itemIdToNoteId.set(e.parentItemId, e.noteId);
  }
  let unverifiedCount = 0;

  if (readNoteIds.size > 0) {
    checkedContent = checkedContent.replace(
      /\[\[itemId:(\d+)\]\]/g,
      (fullMatch, idStr) => {
        const itemId = parseInt(idStr, 10);
        if (flaggedItemIds.has(itemId)) return '';
        const noteId = itemIdToNoteId.get(itemId);
        if (noteId && validItemIds.has(itemId) && !readNoteIds.has(noteId)) {
          flaggedItemIds.add(itemId); unverifiedCount++; return '';
        }
        return fullMatch;
      },
    );
  }

  // R10: Remove low-similarity citations
  const itemIdToExcerpt = new Map<number, string>();
  for (const e of evidenceEntries) {
    if (e.parentItemId && e.excerpt) itemIdToExcerpt.set(e.parentItemId, e.excerpt);
  }
  let lowSimCount = 0;

  if (itemIdToExcerpt.size > 0) {
    checkedContent = checkedContent.replace(
      /\[\[itemId:(\d+)\]\]/g,
      (fullMatch, idStr, offset) => {
        const itemId = parseInt(idStr, 10);
        if (flaggedItemIds.has(itemId)) return '';
        const excerpt = itemIdToExcerpt.get(itemId);
        if (!excerpt) return fullMatch;

        const ctxStart = Math.max(0, offset - 50);
        const ctxEnd = Math.min(checkedContent.length, offset + fullMatch.length + 50);
        const claimText = checkedContent.slice(ctxStart, ctxEnd);

        if (jaccardSimilarity(claimText, excerpt) < 0.1) {
          flaggedItemIds.add(itemId); lowSimCount++; return '';
        }
        return fullMatch;
      },
    );
  }

  return { content: checkedContent, invalidCount, unverifiedCount, lowSimCount };
}

/**
 * Confidence = fraction of citations with no issues.
 * Uses original (pre-removal) citation count as denominator, matching
 * ResearchOrchestrator.buildReport semantics.
 */
function calculateConfidence(
  originalContent: string,
  invalidCount: number,
  unverifiedCount: number,
  lowSimCount: number,
): number {
  const totalCitations = (originalContent.match(/\[\[itemId:\d+\]\]/g) || []).length;
  if (totalCitations === 0) return 0;
  const flaggedCount = invalidCount + unverifiedCount + lowSimCount;
  return Math.max(0, (totalCitations - flaggedCount) / totalCitations);
}

function getEvidenceEntries(state: RunState): any[] {
  try {
    const adapter = state.mutable._evidence as any;
    return adapter?.getEntries?.() || [];
  } catch { return []; }
}

function jaccardSimilarity(textA: string, textB: string): number {
  const tokenize = (text: string): Set<string> => {
    return new Set(text.toLowerCase().split(/[^a-zA-Z0-9\u4e00-\u9fff]+/).filter(w => w.length >= 2));
  };
  const setA = tokenize(textA);
  const setB = tokenize(textB);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const word of setA) { if (setB.has(word)) intersection++; }
  return intersection / (setA.size + setB.size - intersection);
}
