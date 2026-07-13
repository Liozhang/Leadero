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

import {
  FALLBACK_EXPLORATION_PROMPT,
  FALLBACK_DEEP_DIVE_PROMPT,
  FALLBACK_OUTLINE_PROMPT,
  FALLBACK_SECTION_WRITING_PROMPT,
  FALLBACK_REVIEW_PROMPT,
} from '../../research/prompts';
import researchGraphTracker from '../../research/ResearchGraphTracker';
import citationNetwork from '../../research/CitationNetwork';
import { EvidenceChain } from '../../research/EvidenceChain';
import { parseClaimEvidenceLinks } from '../../research/ClaimEvidenceLinkParser';
import { hashClaim } from '../../research/claimIdHash';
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
  smartTruncate,
  SEARCH_TOOLS_FOR_LEARNINGS,
  appendStructuredLearning,
  recordEvidenceError,
} from '../shared-hooks';
import { parseDimensions } from '../dimensions';
import { build as buildCognitiveResume } from '../CognitiveResumeBuilder';
import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseHooks, SubTaskDef, PhaseContext } from '../types';
import { noteMarkdownToHtml } from '../../../utils/markdown';
import { getString } from '../../../utils/locale';
import { toErrorMessage } from '../../../utils/error';
import { escapeHtml } from '../../../utils/escapeHtml';
import { truncate } from '../../../utils/truncate';

// ── Constants ──

const MAX_DIMENSIONS = 10;
// MAX_SECTIONS imported from shared-hooks (M-6: single source of truth)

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

/**
 * P1.5: Lazy-init _evidenceChain on first access. Avoids needing a
 * pipeline init hook. Stored on state.mutable (Record<string, any>).
 */
function ensureEvidenceChain(state: RunState): EvidenceChain {
  let chain = state.mutable._evidenceChain as EvidenceChain | undefined;
  if (!chain) {
    chain = new EvidenceChain();
    state.mutable._evidenceChain = chain;
  }
  return chain;
}

/**
 * P1.5: Wire claim-evidence links from a sub-task's LLM output into
 * the pipeline's EvidenceChain instance. Called from each phase's
 * onSubTaskComplete hook (exploration/investigation/section-writing).
 *
 * Robust: if _evidenceChain missing or parser fails, silently returns
 * (pipeline must not break on linking failure).
 */
function linkClaimsToEvidence(output: string, state: RunState): void {
  try {
    const chain = ensureEvidenceChain(state);
    const links = parseClaimEvidenceLinks(output);
    for (const link of links) {
      const claimId = hashClaim(link.claim);
      chain.linkClaimToEvidence(
        claimId,
        String(link.evidenceItemId),
        link.relation,
      );
    }
  } catch (e) {
    Zotero.debug(
      `[Leadero] linkClaimsToEvidence failed (non-blocking): ${
        e instanceof Error ? e.message : String(e)
      }`,
    );
  }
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
        const finding = (items as unknown[])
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

    // Auto-add imported items to research output collection
    if (toolName === 'import-article') {
      try {
        const parsed = JSON.parse(text);
        const itemIds: number[] = (parsed?.results || [])
          .filter((r: any) => r.success && r.itemId)
          .map((r: any) => r.itemId);
        const outputColId = state.mutable._adapterConfig?.outputCollectionId;
        if (outputColId && itemIds.length > 0) {
          try {
            const col = Zotero.Collections.get(outputColId);
            if (col) {
              // Fire-and-forget; addItems calls saveTx internally.
              Promise.resolve(col.addItems(itemIds)).catch(() => {});
            }
          } catch { /* best effort */ }
        }
      } catch { /* skip */ }
    }

    // CitationNetwork metadata relations — check each successfully imported item
    // against existing library items for author/journal/co-citation relationships.
    if (toolName === 'import-article') {
      try {
        const parsed = JSON.parse(text);
        const importedIds: number[] = (parsed?.results || [])
          .filter((r: any) => r.success && r.itemId)
          .map((r: any) => r.itemId as number);
        if (importedIds.length > 0 && state.config.selectedItems?.length) {
          const allIds = [...importedIds, ...state.config.selectedItems];
          const relations = citationNetwork.findMetadataRelations(allIds);
          // Bidirectional match: findMetadataRelations returns pairs where
          // relatedItemId is the larger-index endpoint, so check both ends.
          const strong = relations.filter(r =>
            r.score >= 0.3 && (importedIds.includes(r.itemId) || importedIds.includes(r.relatedItemId)),
          );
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

    // BrainTriggers — process each successfully imported item for auto-learning
    if (toolName === 'import-article') {
      try {
        const parsed = JSON.parse(text);
        const importedIds: number[] = (parsed?.results || [])
          .filter((r: any) => r.success && r.itemId)
          .map((r: any) => r.itemId as number);
        for (const itemId of importedIds) {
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
          // P1.5 NEW: wire claim-evidence links
          linkClaimsToEvidence(output, state);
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
    // P1.5 NEW: wire claim-evidence links
    linkClaimsToEvidence(output, state);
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
        pauseAfter: true,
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
        pauseAfter: true,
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
          // generate a structured revision plan from the stored ReviewResult
          // and append revision instructions to the review phase output. The
          // review phase agent incorporates these into the final merged report.
          // Basic version: no AI call, no phase rollback.
          try {
            const { generateRevisionPlan, buildRevisionPrompt } = await import('../../../core/validation/CorrectionLoop');
            const crossReview = (state.mutable as any)._crossSoulReview;
            if (crossReview && (crossReview.overallAssessment === 'revise' || crossReview.overallAssessment === 'reject')) {
              const plan = generateRevisionPlan(crossReview);
              if (plan) {
                const reviewOutput = state.phaseOutputs['review'];
                if (typeof reviewOutput === 'string') {
                  state.phaseOutputs['review'] = reviewOutput + '\n\n' + buildRevisionPrompt(plan);
                }
                // Store plan for buildResult / debugging consumption
                (state.mutable as any)._revisionPlan = plan;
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
    //
    // Domain id mirrors research-project.ts convention: config.params?.domainId.
    // When absent, registry returns defaults — backward compatible with
    // pre-P3 runs and one-shot task pipelines that don't track a domain id.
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
    // The serialized blob is consumed by PipelineEngine.buildPhaseState on the
    // next checkpoint save, so we re-derive it here for consistency.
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
    // Without this, any pause/resume loses all claim-evidence links collected
    // in pre-pause phases, and BeliefRevisor operates on empty data.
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
          // Future schema changes won't accidentally read stale data.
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

    // ── P2-#8: HypothesisTree summary ──
    // Append the tree summary to warnings so users see if forks were explored.
    // Tree state is best-effort: a missing/empty tree adds nothing.
    const hypothesisWarnings: string[] = [];
    try {
      const tree = state.mutable._hypothesisTree as any;
      if (tree && typeof tree.getSummary === 'function') {
        const treeSummary = tree.getSummary();
        if (treeSummary) hypothesisWarnings.push(treeSummary);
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
            ...hypothesisWarnings,
            ...beliefConflictWarnings,
          ],
        },
      },
      reportContent: effectiveContent,
      noteIds: reportNoteId ? [reportNoteId] : [],
      confidence: confidence ?? undefined,
      warnings: [
        ...(state.mutable._stagnationWarnings || []),
        ...(state.mutable._qualityWarnings || []),
        ...(state.mutable._evidenceErrors || []),
        ...hypothesisWarnings,
        ...beliefConflictWarnings,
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

  // C-B: Strip pipeline-internal emission blocks before any citation processing.
  // P1.5 prompts instruct the LLM to append a <!-- claim-evidence-links --> JSON
  // block at the end of analysis. Without stripping, this internal data leaks
  // into the user-visible report and Zotero note. Also strip self-review tags
  // (<!-- self-review: pass -->) which serve the same internal-only purpose.
  // This runs FIRST so subsequent regex passes see clean markdown.
  checkedContent = checkedContent
    .replace(/<!-- claim-evidence-links -->[\s\S]*?<!-- \/claim-evidence-links -->\s*/g, '')
    .replace(/<!-- self-review:\s*\w+\s*-->\s*/g, '');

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
        // I-E: strip OTHER [[itemId:N]] markers from claimText before similarity.
        // Without this, densely-cited passages overlap neighbors' markers,
        // distorting the jaccard score and potentially misclassifying valid citations.
        const claimText = checkedContent
          .slice(ctxStart, ctxEnd)
          .replace(/\[\[itemId:\d+\]\]/g, ' ');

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
): number | null {
  const totalCitations = (originalContent.match(/\[\[itemId:\d+\]\]/g) || []).length;
  // I-F: return null when there are no citations — distinguishable from
  // "0% of citations valid" (which is a real confidence: 0). null tells the
  // UI to render "N/A" rather than a misleading 0% bar.
  if (totalCitations === 0) return null;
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

// ── Quality Gates: CoverageCheck & CitationBalanceCheck ──

/**
 * CoverageCheck — flag when cited items cover < threshold of discovered dimensions.
 *
 * EvidenceEntry has no dimension field, so we map itemId → dimension via
 * title keyword overlap (same heuristic as findBestDimensionMatch). A dimension
 * is "covered" if at least one cited item's title clears the 0.1 overlap bar.
 *
 * `coverageThreshold` (0-1) is the minimum fraction of dimensions that must be
 * covered to avoid a warning. Defaults to 0.5 (backward compatible with P2).
 * Per-domain thresholds are resolved in afterInit via
 * DimensionRegistry.getValidationStandards (P3-#17) and stored in
 * mutable._validationStandards.
 *
 * Only invoked when total citations >= 50 (gate enforced by caller).
 */
function checkDimensionCoverage(
  state: RunState,
  sections: [string, unknown][],
  coverageThreshold: number = 0.5,
): string[] {
  // Guard against invalid thresholds — fall back to 0.5 to preserve old behavior.
  const threshold = (typeof coverageThreshold === 'number'
    && coverageThreshold > 0 && coverageThreshold <= 1)
    ? coverageThreshold
    : 0.5;

  const dims = state.mutable._discoveredDimensions as string[] | undefined;
  if (!dims || dims.length === 0) return [];

  // Collect unique cited itemIds across all sections.
  const citedItemIds = new Set<number>();
  for (const [, content] of sections) {
    const text = typeof content === 'string' ? content : '';
    for (const m of text.matchAll(/\[\[itemId:(\d+)\]\]/g)) {
      const id = parseInt(m[1], 10);
      if (id > 0) citedItemIds.add(id);
    }
  }
  if (citedItemIds.size === 0) return [];

  // Map itemId → title via evidence entries (preferred) or Zotero.Items.get fallback.
  const entries = getEvidenceEntries(state);
  const itemIdToTitle = new Map<number, string>();
  for (const e of entries) {
    if (e.parentItemId && e.parentItemId > 0 && e.title) {
      itemIdToTitle.set(e.parentItemId, e.title);
    }
  }
  // Fill any gaps with Zotero.Items.get (try/catch per item — not all ids may be loaded).
  for (const id of citedItemIds) {
    if (!itemIdToTitle.has(id)) {
      try {
        const item = Zotero.Items.get(id);
        const title = item?.getField?.('title');
        if (title) itemIdToTitle.set(id, title);
      } catch { /* skip inaccessible item */ }
    }
  }

  // Count coverage: a dimension is covered if >=1 cited item title matches it.
  const tokenize = (text: string): Set<string> =>
    new Set(text.toLowerCase().split(/[\s,;.]+/).filter(w => w.length > 2));

  let covered = 0;
  for (const dim of dims) {
    const dimWords = tokenize(dim);
    if (dimWords.size === 0) { covered++; continue; }
    let isCovered = false;
    for (const id of citedItemIds) {
      const title = itemIdToTitle.get(id);
      if (!title) continue;
      const titleWords = tokenize(title);
      let overlap = 0;
      for (const w of dimWords) { if (titleWords.has(w)) overlap++; }
      if (overlap / dimWords.size >= 0.1) { isCovered = true; break; }
    }
    if (isCovered) covered++;
  }

  const ratio = covered / dims.length;
  if (ratio < threshold) {
    return [
      `[Coverage] Citations cover only ${covered}/${dims.length} discovered dimensions (${Math.round(ratio * 100)}%, threshold ${Math.round(threshold * 100)}%) — sections may be ignoring major aspects of the question`,
    ];
  }
  return [];
}

/**
 * CitationBalanceCheck — detect citation over-concentration.
 *
 * Three signals (each emits a separate warning so the report can rank severity):
 *   1. Single itemId cited >40% of the time (source over-reliance)
 *      In strict mode (P3-#17), threshold drops to 25% — clinical / systematic
 *      review domains expect broader sourcing than literature surveys.
 *   2. Single creator (author) accounts for >50% of cited items
 *      In strict mode, threshold drops to 35%.
 *   3. Single publication year accounts for >50% of cited items
 *      In strict mode, threshold drops to 40%.
 *
 * Zotero API access is wrapped in try/catch — checks degrade silently
 * (return no warning) if items cannot be loaded. Only invoked when
 * total citations >= 50 (gate enforced by caller).
 */
function checkCitationBalance(
  state: RunState,
  sections: [string, unknown][],
  strict: boolean = false,
): string[] {
  const warnings: string[] = [];

  // Per-domain thresholds — strict mode tightens the bars (P3-#17).
  const sourceThreshold = strict ? 0.25 : 0.4;
  const creatorThreshold = strict ? 0.35 : 0.5;
  const yearThreshold = strict ? 0.4 : 0.5;

  // Tally itemId frequencies across all sections.
  const itemIdCounts = new Map<number, number>();
  let totalCitations = 0;
  for (const [, content] of sections) {
    const text = typeof content === 'string' ? content : '';
    for (const m of text.matchAll(/\[\[itemId:(\d+)\]\]/g)) {
      const id = parseInt(m[1], 10);
      if (id > 0) {
        itemIdCounts.set(id, (itemIdCounts.get(id) ?? 0) + 1);
        totalCitations++;
      }
    }
  }
  if (totalCitations === 0) return warnings;

  // Signal 1: single source over threshold
  let maxItemId = -1;
  let maxItemCount = 0;
  for (const [id, count] of itemIdCounts) {
    if (count > maxItemCount) { maxItemCount = count; maxItemId = id; }
  }
  if (maxItemId > 0 && maxItemCount / totalCitations > sourceThreshold) {
    warnings.push(
      `[CitationBalance] Single source itemId:${maxItemId} accounts for ${maxItemCount}/${totalCitations} citations (${Math.round(maxItemCount / totalCitations * 100)}%, threshold ${Math.round(sourceThreshold * 100)}%) — over-reliance detected`,
    );
  }

  // Signals 2 & 3 require Zotero item metadata. Resolve unique itemIds in bulk.
  const uniqueIds = [...itemIdCounts.keys()];
  const itemsById = new Map<number, any>();
  try {
    // Zotero.Items.get accepts an array and returns loaded items only.
    const items = Zotero.Items.get(uniqueIds) || [];
    for (const item of items) {
      if (item?.id) itemsById.set(item.id, item);
    }
  } catch { /* best-effort — skip author/year checks if bulk fetch fails */ }

  if (itemsById.size === 0) return warnings;

  // Signal 2: single creator >50% of cited items (weighted by citation count)
  const creatorCounts = new Map<string, number>();
  let creatorTotal = 0;
  for (const [id, citeCount] of itemIdCounts) {
    const item = itemsById.get(id);
    if (!item) continue;
    try {
      const creators = item.getCreators?.() || [];
      if (creators.length === 0) continue;
      // Use first author's lastName as the representative key.
      const first = creators[0];
      const key = first?.lastName || first?.name || 'Unknown';
      creatorCounts.set(key, (creatorCounts.get(key) ?? 0) + citeCount);
      creatorTotal += citeCount;
    } catch { /* skip item */ }
  }
  if (creatorTotal > 0) {
    let topCreator = '';
    let topCreatorCount = 0;
    for (const [name, count] of creatorCounts) {
      if (count > topCreatorCount) { topCreatorCount = count; topCreator = name; }
    }
    if (topCreator && topCreatorCount / creatorTotal > creatorThreshold) {
      warnings.push(
        `[CitationBalance] Author "${topCreator}" accounts for ${topCreatorCount}/${creatorTotal} cited items (${Math.round(topCreatorCount / creatorTotal * 100)}%, threshold ${Math.round(creatorThreshold * 100)}%) — consider diversifying sources`,
      );
    }
  }

  // Signal 3: single year >50% of cited items (weighted)
  const yearCounts = new Map<string, number>();
  let yearTotal = 0;
  for (const [id, citeCount] of itemIdCounts) {
    const item = itemsById.get(id);
    if (!item) continue;
    try {
      const date = item.getField?.('date');
      if (!date) continue;
      // Extract 4-digit year from Zotero date strings (e.g. "2024-05" or "May 5, 2024").
      const yearMatch = String(date).match(/\d{4}/);
      if (!yearMatch) continue;
      const year = yearMatch[0];
      yearCounts.set(year, (yearCounts.get(year) ?? 0) + citeCount);
      yearTotal += citeCount;
    } catch { /* skip item */ }
  }
  if (yearTotal > 0) {
    let topYear = '';
    let topYearCount = 0;
    for (const [year, count] of yearCounts) {
      if (count > topYearCount) { topYearCount = count; topYear = year; }
    }
    if (topYear && topYearCount / yearTotal > yearThreshold) {
      warnings.push(
        `[CitationBalance] Year ${topYear} accounts for ${topYearCount}/${yearTotal} cited items (${Math.round(topYearCount / yearTotal * 100)}%, threshold ${Math.round(yearThreshold * 100)}%) — recentism bias detected`,
      );
    }
  }

  return warnings;
}
