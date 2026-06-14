/**
 * Research Pipeline Preset
 *
 * Migrated from ResearchOrchestrator. 5-phase deep research:
 *   exploration → deep-dive (per dimension) → outline → writing (per section) → review
 *
 * This is a FULL implementation that mirrors ResearchOrchestrator's behavior
 * via the PipelineEngine + PipelinePreset interface.
 *
 * NOTE: ResearchOrchestrator.ts is the authoritative implementation.
 * This preset is for when we migrate to PipelineEngine as the executor.
 * Until then, it serves as a reference and is registered but not yet used.
 */

import promptTemplateManager from '../../prompt/PromptTemplateManager';
import {
  FALLBACK_EXPLORATION_PROMPT,
  FALLBACK_DEEP_DIVE_PROMPT,
  FALLBACK_OUTLINE_PROMPT,
  FALLBACK_SECTION_WRITING_PROMPT,
  FALLBACK_REVIEW_PROMPT,
} from '../../research/prompts';
import { LibraryContextBuilder } from '../../research/LibraryContext';
import type { SearchPipelineConfig } from '../../search/SearchPipeline';

import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseContext, PhaseHooks, SubTaskDef } from '../types';

// ── Constants ──

const MAX_DIMENSIONS = 10;
const MAX_SECTIONS = 10;

// ── Allowed tools per phase (from ResearchOrchestrator PHASE_ALLOWED_TOOLS) ──

const EXPLORATION_TOOLS = [
  'search-library', 'search-online-papers', 'search-web', 'visit-webpage',
  'trace-citation-chain', 'rank-items-by-relevance', 'search-annotations',
  'deep-search', 'get-item', 'get-item-notes', 'get-annotations', 'get-pdf-text',
  'parse-pdf-to-markdown', 'extract-paper-keywords', 'extract-paper-references',
  'get-note-sections', 'import-article', 'download-and-attach-pdf',
  'attach-web-snapshot', 'create-note', 'append-to-note', 'list-collections',
  'suggest-tags', 'extract-paper-images',
];

const DEEP_DIVE_TOOLS = [
  'search-library', 'search-online-papers', 'search-web', 'visit-webpage',
  'trace-citation-chain', 'rank-items-by-relevance', 'search-annotations',
  'deep-search', 'get-item', 'get-item-notes', 'get-annotations', 'get-pdf-text',
  'parse-pdf-to-markdown', 'extract-paper-keywords', 'extract-paper-references',
  'get-note-sections', 'import-article', 'download-and-attach-pdf',
  'attach-web-snapshot', 'create-note', 'append-to-note', 'list-collections',
  'suggest-tags', 'extract-paper-images',
  'qa-paper-fulltext', 'summarize-paper', 'summarize-section',
  'recommend-papers', 'find-item-backlinks', 'score-paper',
  'analyze-paper-figures', 'check-item-retraction',
];

const OUTLINE_TOOLS = [
  'search-library', 'search-online-papers',
  'get-item', 'get-item-notes', 'get-annotations', 'get-pdf-text',
  'parse-pdf-to-markdown', 'extract-paper-keywords', 'get-note-sections',
  'create-note', 'list-collections', 'suggest-tags',
];

const WRITING_TOOLS = [
  'search-library', 'search-web', 'visit-webpage',
  'get-item', 'get-item-notes', 'get-annotations', 'get-pdf-text',
  'parse-pdf-to-markdown', 'extract-paper-keywords', 'extract-paper-references',
  'get-note-sections', 'create-note', 'replace-note-content', 'append-to-note',
  'replace-in-note', 'insert-at-heading', 'import-article', 'download-and-attach-pdf',
  'list-collections', 'qa-paper-fulltext', 'summarize-paper', 'summarize-section',
  'format-citation', 'generate-bibliography', 'suggest-citations',
  'check-citations', 'recommend-papers', 'suggest-tags', 'extract-paper-images',
];

const REVIEW_TOOLS = [
  'get-item', 'get-item-notes', 'get-annotations', 'get-pdf-text',
  'parse-pdf-to-markdown', 'get-note-sections',
  'create-note', 'replace-note-content', 'append-to-note', 'replace-in-note',
  'insert-at-heading', 'list-collections',
  'qa-paper-fulltext', 'summarize-paper', 'summarize-section',
  'format-citation', 'generate-bibliography', 'suggest-citations',
  'check-citations', 'recommend-papers',
  'export-notes', 'export-docx', 'export-bibtex',
];

// ── Phase Hooks ──

const explorationHooks: PhaseHooks = {
  buildMessage: async (ctx: PhaseContext, _subTask?: SubTaskDef): Promise<string> => {
    const { config, mutable } = ctx;
    const parts: string[] = [
      `Research Question: ${config.question}`,
    ];
    if (config.scope) parts.push(`Scope: ${config.scope}`);
    if (config.constraints) parts.push(`Constraints: ${config.constraints}`);

    // Note: preSearchSummary and libraryContext are injected via preMessage
    // by the engine (beforePipeline → mutable.preMessage), not duplicated here.

    parts.push(
      '\nConduct a broad survey to identify the key dimensions of this research topic.',
      'Focus on breadth, not depth. Identify 3-8 major dimensions for deep investigation.',
      'List each dimension as a numbered header: `### 1. Dimension Title`',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    const dimensions = parseDimensions(content);
    return {
      output: content,
      subTasks: dimensions.map((d, i) => ({
        id: `dimension-${i}`,
        label: d,
        payload: { dimension: d, index: i },
      })),
    };
  },

  onToolResult: (toolName, _args, result, success, state) => {
    if (!success) return;
    // Extract brief learnings from search/discovery tools
    if (!state.mutable.learnings) state.mutable.learnings = [];
    const text = typeof result === 'string' ? result : JSON.stringify(result);
    if (text.length > 50) {
      state.mutable.learnings.push({ content: text.slice(0, 300), source: toolName });
    }
    // Cap learnings to prevent unbounded growth
    if (state.mutable.learnings.length > 100) {
      state.mutable.learnings.splice(0, 20);
    }
  },
};

const deepDiveHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const { config, mutable } = ctx;
    const dimension = subTask?.payload?.dimension || 'General Analysis';
    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Dimension: ${dimension}`,
    ];

    // Cross-dimension learnings feedback
    if (mutable.learnings?.length > 0) {
      parts.push(
        '\n## Learnings from Other Dimensions',
        mutable.learnings.slice(-10).map((l: any) => `- ${l.content}`).join('\n'),
      );
    }

    parts.push(
      '\nConduct a deep investigation into ONLY this dimension.',
      'Read full papers, extract key findings, methods, and evidence.',
      'Report your findings in structured markdown.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),

  onToolResult: (toolName, _args, result, success, state) => {
    if (!success) return;
    if (!state.mutable.learnings) state.mutable.learnings = [];
    const text = typeof result === 'string' ? result : JSON.stringify(result);
    if (text.length > 50) {
      state.mutable.learnings.push({ content: text.slice(0, 300), source: toolName });
    }
    if (state.mutable.learnings.length > 100) {
      state.mutable.learnings.splice(0, 20);
    }
  },
};

const outlineHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs } = ctx;
    const phase1Content = phaseOutputs['exploration'] || '';
    const phase2SubTasks = subTaskOutputs['deep-dive'] || {};
    const summaries = Object.values(phase2SubTasks);
    const budget = Math.max(2000, Math.min(3000, Math.floor(18000 / Math.max(summaries.length, 1))));

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Phase 1: Exploration Findings\n${phase1Content.slice(0, 6000)}`,
    ];

    if (summaries.length > 0) {
      parts.push('\n## Phase 2: Deep Dive Summaries');
      for (let i = 0; i < summaries.length; i++) {
        parts.push(`\n### Dimension ${i + 1}\n${summaries[i].slice(0, budget)}`);
      }
    }

    parts.push(
      '\nCreate a structured report outline based on the above findings.',
      'Output sections as `## N. Section Title` followed by a brief description of content.',
      'Aim for 4-8 sections.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    const sections = parseSections(content);
    return {
      output: content,
      subTasks: sections.map((s, i) => ({
        id: `section-${i}`,
        label: s.title,
        payload: { section: s, index: i },
      })),
    };
  },
};

const writingHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs, evidenceManifest, mutable } = ctx;
    const section = subTask?.payload?.section || { title: 'Main Content', content: '' };
    const outline = phaseOutputs['outline'] || '';
    const phase2SubTasks = subTaskOutputs['deep-dive'] || {};
    const summaries = Object.values(phase2SubTasks);

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Your Assigned Section: ${section.title}`,
      section.content ? `\nSection Description: ${section.content}` : '',
      `\n## Full Outline\n${outline.slice(0, 4000)}`,
    ];

    // Find best matching dimension summary
    if (summaries.length > 0) {
      const bestMatch = summaries[0] || '';
      parts.push(`\n## Relevant Deep Dive Context\n${bestMatch.slice(0, 3000)}`);
    }

    if (mutable.prevDraftEnding) {
      parts.push(`\n## Previous Section Ending\n${mutable.prevDraftEnding}`);
    }

    parts.push(
      '\nWrite this section based on the outline and evidence above.',
      'Use inline citations: `[[itemId:N]]` to reference Zotero items.',
      'Write in academic style with clear structure.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    return { output: content };
  },

  onPhaseComplete: async (_output: any, state: RunState) => {
    // Track previous draft ending for continuity (runs on full phase, not per sub-task)
    const writingOutputs = state.subTaskOutputs['writing'] || {};
    const lastKey = Object.keys(writingOutputs).pop();
    if (lastKey != null && writingOutputs[Number(lastKey)]) {
      state.mutable.prevDraftEnding = writingOutputs[Number(lastKey)].slice(-1500);
    }
  },
};

const reviewHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, phaseOutputs, subTaskOutputs } = ctx;
    const outline = phaseOutputs['outline'] || '';
    const writingOutputs = subTaskOutputs['writing'] || {};

    const parts: string[] = [
      `Research Question: ${config.question}`,
      `\n## Report Outline\n${outline.slice(0, 3000)}`,
    ];

    if (Object.keys(writingOutputs).length > 0) {
      parts.push('\n## Section Drafts (read via get-item-notes)');
    }

    parts.push(
      '\nReview all section drafts for global consistency, transition quality, and citation accuracy.',
      'Produce the complete final report with all sections merged.',
    );

    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

// ── Parsers (from ResearchOrchestrator) ──

function parseDimensions(content: string): string[] {
  // Strategy 1: numbered ### headers
  const h3Match = content.match(/###\s+\d+[.)]\s+(.+)/g);
  if (h3Match) {
    return h3Match.slice(0, MAX_DIMENSIONS).map(h => h.replace(/###\s+\d+[.)]\s+/, '').trim());
  }
  // Strategy 2: unnumbered ### headers
  const h3Plain = content.match(/###\s+(.+)/g);
  if (h3Plain) {
    return h3Plain.slice(0, MAX_DIMENSIONS).map(h => h.replace('###', '').trim());
  }
  // Strategy 3: numbered ## headers
  const h2Match = content.match(/##\s+\d+[.)]\s+(.+)/g);
  if (h2Match) {
    return h2Match.slice(0, MAX_DIMENSIONS).map(h => h.replace(/##\s+\d+[.)]\s+/, '').trim());
  }
  // Strategy 4: keyword-prefixed lines
  const keywordMatch = content.match(/(?:Dimension|Aspect|维度|方向)[：:]\s*(.+)/g);
  if (keywordMatch) {
    return keywordMatch.slice(0, MAX_DIMENSIONS).map(h =>
      h.replace(/(?:Dimension|Aspect|维度|方向)[：:]\s*/, '').trim()
    );
  }
  // Fallback
  return ['General Analysis'];
}

function parseSections(outline: string): Array<{ title: string; content: string }> {
  // Strategy 1: split by ## headers
  const sections = outline.split(/(?=^##\s)/m).filter(s => s.trim());
  if (sections.length > 1) {
    return sections.slice(0, MAX_SECTIONS).map(s => {
      const match = s.match(/##\s+\d*[.)]?\s*(.+)/);
      const title = match ? match[1].trim() : 'Untitled';
      const content = s.replace(/##\s+\d*[.)]?\s*.+/, '').trim();
      return { title, content };
    });
  }
  // Strategy 2: bold lines
  const boldLines = outline.match(/\*\*([^*]+)\*\*/g);
  if (boldLines) {
    return boldLines.slice(0, MAX_SECTIONS).map(b => ({
      title: b.replace(/\*\*/g, '').trim(),
      content: '',
    }));
  }
  // Fallback
  return [{ title: 'Main Content', content: outline.slice(0, 4000) }];
}

// ── Preset Definition ──

export const researchPreset: PipelinePreset = {
  definition: {
    type: 'research',
    label: 'Deep Research',
    description: 'Multi-phase comprehensive literature review with automatic search, analysis, and synthesis.',
    phases: [
      {
        id: 'exploration',
        label: 'Exploration',
        allowedTools: EXPLORATION_TOOLS,
        systemPromptKey: 'research-exploration',
        fallbackPrompt: FALLBACK_EXPLORATION_PROMPT,
        disableForceSynthesis: false,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_DIMENSIONS,
      },
      {
        id: 'deep-dive',
        label: 'Deep Dive',
        allowedTools: DEEP_DIVE_TOOLS,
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
        allowedTools: OUTLINE_TOOLS,
        systemPromptKey: 'research-outline',
        fallbackPrompt: FALLBACK_OUTLINE_PROMPT,
        disableForceSynthesis: false,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_SECTIONS,
      },
      {
        id: 'writing',
        label: 'Writing',
        allowedTools: WRITING_TOOLS,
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
        allowedTools: REVIEW_TOOLS,
        systemPromptKey: 'research-review',
        fallbackPrompt: FALLBACK_REVIEW_PROMPT,
        disableForceSynthesis: false,
        disableVerification: true,
      },
    ],
  },

  hooks: {
    'exploration': explorationHooks,
    'deep-dive': deepDiveHooks,
    'outline': outlineHooks,
    'writing': writingHooks,
    'review': reviewHooks,
  },

  beforePipeline: async (config, sessionId) => {
    let outputCollectionId: number | undefined;
    let subCollectionId: number | undefined;
    let preMessage: string | undefined;
    let initialState: Record<string, any> = {};

    try {
      // Create output collection
      const collectionName = `Research: ${(config.question || '').slice(0, 60)}`;
      const collection = new Zotero.Collection();
      collection.name = collectionName;
      await collection.saveTx();
      outputCollectionId = collection.id;

      // Create sub-collection for evidence
      const subCollection = new Zotero.Collection();
      subCollection.name = 'Evidence';
      subCollection.parentID = outputCollectionId;
      await subCollection.saveTx();
      subCollectionId = subCollection.id;
    } catch {
      // Non-blocking
    }

    try {
      // Library context
      const libraryCtx = await new LibraryContextBuilder().build(config.question, config.collectionId);
      if (libraryCtx.isValid) {
        initialState.libraryContext = libraryCtx.toString();
      }
    } catch {
      // Non-blocking
    }

    try {
      // Pre-search
      if (config.question) {
        const { runSearchPipeline } = await import('../../search/SearchPipeline');
        const searchResult = await runSearchPipeline({
          query: config.question,
          maxRounds: 2,
          maxResultsPerRound: 15,
          maxTotalResults: 30,
          scoreThreshold: 40,
          aiWeight: 0.7,
        });
        preMessage = searchResult.papers?.map(p => `• ${p.title} (${p.year}) — ${p.authors}`).join('\n') || '';
        initialState.preSearchSummary = preMessage;
      }
    } catch {
      // Non-blocking
    }

    initialState.learnings = [];

    return {
      preMessage,
      initialState,
      outputCollectionId,
      subCollectionId,
    };
  },

  onResume: (state) => {
    // Rebuild mutable learnings array if missing
    if (!state.mutable.learnings) {
      state.mutable.learnings = [];
    }
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const reviewContent = state.phaseOutputs['review'] || state.phaseOutputs['writing'] || '';
    const sessionId = state.sessionId;

    // Build evidence entries
    const evidenceEntries: Array<{ text: string; source: string; type: string }> = [];
    try {
      const entries = state.evidenceStore.getEntries?.() || [];
      for (const entry of entries) {
        if (entry.content) {
          evidenceEntries.push({
            text: entry.content.slice(0, 200),
            source: entry.title || entry.source || 'Unknown',
            type: entry.type || 'unknown',
          });
        }
      }
    } catch {
      // Non-blocking
    }

    return {
      sessionId,
      pipelineType: 'research',
      data: {
        phaseOutputs: state.phaseOutputs,
        evidenceEntries,
        learningsCount: state.mutable.learnings?.length || 0,
      },
      reportContent: typeof reviewContent === 'string' ? reviewContent : String(reviewContent),
      completedAt: Date.now(),
    };
  },
};
