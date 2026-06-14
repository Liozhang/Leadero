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
import { EvidenceStore } from '../../research/EvidenceStore';
import citationNetwork from '../../research/CitationNetwork';
import { toolsForPhase } from '../ToolRegistry';
import { TaskEvidenceAdapter } from '../EvidenceAdapter';
import {
  createExplorationHooks,
  createInvestigationHooks,
  createOutlineHooks,
  runPreSearch,
  loadContexts,
} from '../shared-hooks';
import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseHooks, SubTaskDef, PhaseContext } from '../types';
import { noteMarkdownToHtml } from '../../../utils/markdown';

// ── Constants ──

const MAX_DIMENSIONS = 10;
const MAX_SECTIONS = 10;

// ── Phase-Specific Hooks ──

const writingHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const section = subTask?.payload?.section as { title: string; content: string } | undefined;
    const outline = phaseOutputs['outline'] || '';
    const phase2SubTasks = subTaskOutputs['investigation'] || subTaskOutputs['deep-dive'] || {};
    const summaries = Object.values(phase2SubTasks);

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Section: ${section?.title || 'Main Content'}`,
      section?.content ? `\nSection Description: ${section.content}` : '',
      `\n## Full Outline\n${outline.slice(0, 4000)}`,
    ];

    // Find best matching dimension summary
    if (summaries.length > 0) {
      parts.push(`\n## Relevant Investigation Context\n${String(summaries[0]).slice(0, 3000)}`);
    }

    // Previous section ending for continuity
    if (mutable.prevDraftEnding) {
      parts.push(`\n## Previous Section Ending\n${mutable.prevDraftEnding}`);
    }

    // Evidence manifest
    if (evidenceManifest) {
      parts.push(`\n## Available Evidence\n${evidenceManifest.slice(0, 4000)}`);
    }

    parts.push(
      '\nWrite this section based on the outline and evidence above.',
      'Use inline citations: `[[itemId:N]]` to reference Zotero items.',
      'Write in academic style with clear structure.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, ctx: PhaseContext) => {
    // Track previous draft ending for section-to-section continuity
    (ctx.mutable as any).prevDraftEnding = content.slice(-1500);
    return { output: content };
  },

  onToolResult: (toolName, _args, result, success, state) => {
    if (!success) return;

    // Learnings
    if (!state.mutable.learnings) state.mutable.learnings = [];
    const text = typeof result === 'string' ? result : JSON.stringify(result);
    if (text.length > 50) {
      state.mutable.learnings.push({ content: text.slice(0, 300), source: toolName });
      if (state.mutable.learnings.length > 100) state.mutable.learnings.splice(0, 20);
    }

    // GraphTracker
    researchGraphTracker.update(toolName, _args, result, success, 0);

    // Evidence archival
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      try { adapter.archive(toolName, _args, result, success); } catch { /* non-blocking */ }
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
            state.mutable.learnings.push({ content: `Related: ${relText}`, source: 'metadata-relation' });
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
};

const reviewHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const outline = phaseOutputs['outline'] || '';
    const writingOutputs = subTaskOutputs['writing'] || {};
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

    parts.push(
      '\nReview all section drafts for global consistency, transition quality, and citation accuracy.',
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
      },
      {
        id: 'outline',
        label: 'Outline',
        allowedTools: toolsForPhase('outline'),
        systemPromptKey: 'research-outline',
        fallbackPrompt: FALLBACK_OUTLINE_PROMPT,
        disableForceSynthesis: false,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_SECTIONS,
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
    'exploration': createExplorationHooks({ isProject: false }),
    'investigation': createInvestigationHooks({ isProject: false }),
    'outline': createOutlineHooks(),
    'section-writing': writingHooks,
    'review': reviewHooks,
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
    } catch { /* non-blocking */ }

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

  onResume: (state) => {
    // Rebuild mutable state
    if (!state.mutable.learnings) state.mutable.learnings = [];
    if (!state.mutable._readNoteIds) state.mutable._readNoteIds = [];
    if (!state.mutable._sectionDraftNoteIds) state.mutable._sectionDraftNoteIds = [];

    // Rebuild evidence adapter from serialized state
    const cfg = state.mutable._adapterConfig;
    if (cfg) {
      try {
        const adapter = new TaskEvidenceAdapter(cfg.sessionId, cfg.outputCollectionId, cfg.subCollectionId);
        const serialized = state.mutable._evidenceSerialized;
        if (serialized) adapter.deserialize(serialized);
        state.mutable._evidence = adapter;
      } catch { /* non-blocking */ }
    }
  },

  onTruncated: (_state, _phaseIndex, _subIndex) => {
    // Pipeline handles truncation natively
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const reviewContent = state.phaseOutputs['review'] || state.phaseOutputs['writing'] || '';
    const sessionId = state.sessionId;

    // 3-tier citation verification
    const checkedContent = verifyCitations(
      typeof reviewContent === 'string' ? reviewContent : String(reviewContent || ''),
      state,
    );

    // Save report note
    let reportNoteId: number | undefined;
    try {
      const html = noteMarkdownToHtml(checkedContent);
      const note = new Zotero.Item('note');
      note.setNote(html);
      await note.saveTx();
      reportNoteId = note.id;

      if (state.outputCollectionId) {
        const collection = Zotero.Collections.get(state.outputCollectionId);
        if (collection) collection.addItem(note);
      }
    } catch { /* best effort */ }

    // Evidence entries
    const evidenceEntries: Array<{ text: string; source: string; type: string }> = [];
    try {
      const adapter = state.mutable._evidence as any;
      if (adapter?.getEntries) {
        const entries = adapter.getEntries();
        for (const entry of entries) {
          if (entry.content) {
            evidenceEntries.push({
              text: entry.content.slice(0, 200),
              source: entry.title || entry.source || 'Unknown',
              type: entry.type || 'unknown',
            });
          }
        }
      }
    } catch { /* non-blocking */ }

    return {
      sessionId,
      pipelineType: 'research-task',
      data: {
        phaseOutputs: state.phaseOutputs,
        evidenceEntries,
        learningsCount: state.mutable.learnings?.length || 0,
      },
      reportContent: checkedContent,
      noteIds: reportNoteId ? [reportNoteId] : [],
      confidence: calculateConfidence(checkedContent, state),
      completedAt: Date.now(),
    };
  },
};

// ── Citation Verification (3-tier, from ResearchOrchestrator) ──

function verifyCitations(content: string, state: RunState): string {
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
          flaggedItemIds.add(itemId);
          return '';
        }
        return fullMatch;
      },
    );
  }

  return checkedContent;
}

function calculateConfidence(checkedContent: string, _state: RunState): number {
  const totalCitations = (checkedContent.match(/\[\[itemId:\d+\]\]/g) || []).length;
  if (totalCitations === 0) return 0.5; // No citations → moderate confidence
  // The verification already removed invalid ones, so remaining are valid
  return Math.min(1, totalCitations / Math.max(totalCitations, 5));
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
