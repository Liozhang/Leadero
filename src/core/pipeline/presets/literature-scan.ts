/**
 * Literature Scan Pipeline Preset
 *
 * Batch process a collection of papers:
 *   collect → extract (per paper) → relate → categorize → digest
 *
 * Input: selectedItems or collectionId
 * Output: structured notes per paper, tags, collection organization, summary report
 */

import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseContext, PhaseHooks, SubTaskDef } from '../types';

const MAX_EXTRACT = 30;

const COLLECT_TOOLS = [
  'search-library', 'get-item', 'list-collections', 'search-online-papers',
  'recommend-papers', 'rank-items-by-relevance',
];

const EXTRACT_TOOLS = [
  'get-item', 'get-pdf-text', 'parse-pdf-to-markdown',
  'extract-paper-keywords', 'extract-paper-references',
  'get-annotations', 'get-item-notes', 'get-note-sections',
  'qa-paper-fulltext', 'summarize-paper', 'summarize-section',
  'suggest-tags', 'analyze-paper-figures',
];

const RELATE_TOOLS = [
  'recommend-papers', 'find-item-backlinks', 'search-library',
  'cross-analyze-papers', 'discover-related-papers',
];

const CATEGORIZE_TOOLS = [
  'suggest-tags', 'add-to-collection', 'list-collections',
  'modify-tags', 'batch-update-item-fields',
  'create-collection', 'move-items-to-collection',
];

const DIGEST_TOOLS = [
  'create-note', 'append-to-note', 'cross-analyze-papers',
  'synthesize-notes', 'summarize-paper', 'get-item',
  'get-pdf-text', 'format-citation', 'generate-bibliography',
];

// ── Phase Hooks ──

const collectHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config } = ctx;
    const parts = [
      'Scan the target collection and identify all papers to process.',
    ];
    if (config.collectionId) {
      parts.push(`Collection ID: ${config.collectionId}`);
    }
    if (config.selectedItems && config.selectedItems.length > 0) {
      parts.push(`Selected items: ${config.selectedItems.join(', ')}`);
    }
    if (config.question) {
      parts.push(`Focus: ${config.question}`);
    }
    parts.push(
      '\nList all papers found as numbered items: `### N. Paper Title (Year) — Authors`',
      'Include the Zotero item ID in parentheses when available.',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    const papers = content.match(/###\s+\d+[.)]?\s+(.+)/g) || [];
    return {
      output: content,
      subTasks: papers.slice(0, MAX_EXTRACT).map((p, i) => ({
        id: `paper-${i}`,
        label: p.replace(/###\s+\d+[.)]?\s*/, '').trim().slice(0, 80),
        payload: { paper: p, index: i },
      })),
    };
  },
};

const extractHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const paper = subTask?.payload?.paper || 'Unknown paper';
    return [
      `Extract structured information from this paper: ${paper}`,
      '\nUse available tools to:',
      '- Read the PDF text or annotations',
      '- Extract keywords, methodology, key findings',
      '- Summarize the main contribution',
      '\nOutput a structured summary in markdown with sections:',
      '### Title, ### Authors, ### Year, ### Methodology, ### Key Findings, ### Keywords',
    ].join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const relateHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config, phaseOutputs, subTaskOutputs } = ctx;
    const extractOutputs = subTaskOutputs['extract'] || {};
    const count = Object.keys(extractOutputs).length;
    const parts = [
      `Analyze relationships among ${count} extracted papers.`,
    ];
    if (config.question) {
      parts.push(`Focus area: ${config.question}`);
    }
    parts.push(
      '\nDiscover connections: shared methods, cited works, author overlap, temporal trends.',
      'Group related papers and describe their relationships.',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const categorizeHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config } = ctx;
    const parts = [
      'Categorize the extracted papers and apply tags.',
    ];
    if (config.question) {
      parts.push(`Context: ${config.question}`);
    }
    parts.push(
      '\nFor each paper:',
      '- Suggest relevant tags based on methodology, domain, and findings',
      '- Identify which sub-collection it belongs to',
      '\nList proposed categorizations clearly.',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const digestHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config, phaseOutputs, subTaskOutputs } = ctx;
    const extractOutputs = subTaskOutputs['extract'] || {};
    const count = Object.keys(extractOutputs).length;
    const relateOutput = phaseOutputs['relate'] || '';
    const categorizeOutput = phaseOutputs['categorize'] || '';

    const parts = [
      `Generate a digest report summarizing ${count} papers.`,
    ];
    if (config.question) {
      parts.push(`Focus: ${config.question}`);
    }
    if (relateOutput) {
      parts.push(`\n## Relationships\n${relateOutput.slice(0, 3000)}`);
    }
    if (categorizeOutput) {
      parts.push(`\n## Categorization\n${categorizeOutput.slice(0, 2000)}`);
    }
    parts.push(
      '\nCreate a structured summary report with:',
      '- Overview of the collection',
      '- Key themes and patterns',
      '- Notable individual papers',
      '- Suggestions for further reading',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

// ── Preset ──

export const literatureScanPreset: PipelinePreset = {
  definition: {
    type: 'literature-scan',
    label: 'Literature Scan',
    description: 'Batch extract, classify, and summarize papers from a collection or selection.',
    phases: [
      {
        id: 'collect',
        label: 'Collect',
        allowedTools: COLLECT_TOOLS,
        fallbackPrompt: 'You are a literature collection assistant. Identify and list all papers in the target collection or selection.',
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_EXTRACT,
      },
      {
        id: 'extract',
        label: 'Extract',
        allowedTools: EXTRACT_TOOLS,
        fallbackPrompt: 'You are a paper extraction assistant. Extract structured information from each paper: title, authors, methodology, key findings, keywords.',
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_EXTRACT,
      },
      {
        id: 'relate',
        label: 'Relate',
        allowedTools: RELATE_TOOLS,
        fallbackPrompt: 'You are a literature relationship analyst. Discover connections and patterns among the extracted papers.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
      {
        id: 'categorize',
        label: 'Categorize',
        allowedTools: CATEGORIZE_TOOLS,
        fallbackPrompt: 'You are a literature classification assistant. Categorize papers by theme, methodology, and domain, and suggest tags.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
      {
        id: 'digest',
        label: 'Digest',
        allowedTools: DIGEST_TOOLS,
        fallbackPrompt: 'You are a literature digest writer. Synthesize all findings into a comprehensive summary report. Create a Zotero note with the report.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
    ],
  },

  hooks: {
    collect: collectHooks,
    extract: extractHooks,
    relate: relateHooks,
    categorize: categorizeHooks,
    digest: digestHooks,
  },

  beforePipeline: async (config, _sessionId) => {
    let outputCollectionId: number | undefined;
    let subCollectionId: number | undefined;

    // For literature scan, output collection is optional (user may use existing)
    if (!config.collectionId && config.question) {
      try {
        const collection = new Zotero.Collection();
        collection.name = `Scan: ${(config.question || '').slice(0, 60)}`;
        await collection.saveTx();
        outputCollectionId = collection.id;

        const subCollection = new Zotero.Collection();
        subCollection.name = 'Digest';
        subCollection.parentID = outputCollectionId;
        await subCollection.saveTx();
        subCollectionId = subCollection.id;
      } catch {
        // Non-blocking
      }
    }

    return {
      initialState: { extractedPapers: [], paperCount: 0 },
      outputCollectionId,
      subCollectionId,
    };
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const digestContent = state.phaseOutputs['digest'] || '';
    const extractOutputs = state.subTaskOutputs['extract'] || {};

    return {
      sessionId: state.sessionId,
      pipelineType: 'literature-scan',
      data: {
        paperCount: Object.keys(extractOutputs).length,
        relationships: state.phaseOutputs['relate'] || '',
        categorization: state.phaseOutputs['categorize'] || '',
      },
      reportContent: typeof digestContent === 'string' ? digestContent : String(digestContent),
      completedAt: Date.now(),
    };
  },
};
