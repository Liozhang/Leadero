/**
 * Gap Analysis Pipeline Preset
 *
 * Identify research gaps by mapping method/topic coverage:
 *   scope → inventory (per paper) → method-map → cross-analysis → online-validation → report
 *
 * Input: research domain description + optional collectionId
 * Output: structured gap report with confidence scores
 */

import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseContext, PhaseHooks, SubTaskDef } from '../types';

const MAX_INVENTORY = 15;

const SCOPE_TOOLS = [
  'search-library', 'analyze-domain-trends', 'get-item',
  'list-collections', 'search-online-papers',
];

const INVENTORY_TOOLS = [
  'get-item', 'get-pdf-text', 'qa-paper-fulltext',
  'extract-paper-keywords', 'get-annotations',
  'get-item-notes', 'summarize-paper',
];

const METHOD_MAP_TOOLS = [
  'cross-analyze-papers', 'synthesize-notes',
  'get-item', 'get-item-notes',
];

const CROSS_ANALYSIS_TOOLS = [
  'cross-analyze-papers', 'synthesize-notes',
];

const VALIDATION_TOOLS = [
  'search-online-papers', 'search-web', 'visit-webpage',
];

const REPORT_TOOLS = [
  'create-note', 'replace-note-content', 'format-citation',
  'get-item',
];

// ── Phase Hooks ──

const scopeHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config } = ctx;
    const parts = [
      `Define the research scope for gap analysis: ${config.question}`,
    ];
    if (config.scope) {
      parts.push(`Scope: ${config.scope}`);
    }
    if (config.collectionId) {
      parts.push(`Collection ID: ${config.collectionId}`);
    }
    parts.push(
      '\nIdentify:',
      '- Key topics and themes in the domain',
      '- Major methodologies employed',
      '- Time range of existing literature',
      '- Leading researchers and institutions',
      '\nOutput structured scope definition with clear categories.',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const inventoryHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config, phaseOutputs } = ctx;
    const scopeOutput = phaseOutputs['scope'] || '';
    return [
      `Extract methodology information from each paper in the scope.`,
      '\n## Defined Scope\n' + scopeOutput.slice(0, 3000),
      config.collectionId ? `Collection ID: ${config.collectionId}` : '',
      '\nFor each paper, extract:',
      '- Primary methodology used',
      '- Research questions addressed',
      '- Dataset/sample characteristics',
      '- Key limitations noted by authors',
    ].filter(Boolean).join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const methodMapHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { phaseOutputs, subTaskOutputs } = ctx;
    const scopeOutput = phaseOutputs['scope'] || '';
    const inventoryOutputs = subTaskOutputs['inventory'] || {};
    const count = Object.keys(inventoryOutputs).length;

    return [
      'Map the methodology-topic space based on extracted inventories.',
      '\n## Scope\n' + scopeOutput.slice(0, 2000),
      `\n## Papers Analyzed: ${count}`,
      '\nCreate a matrix of:',
      '- Methods used × Topics covered',
      '- Identify densely covered combinations',
      '- Identify sparsely covered combinations (potential gaps)',
      '\nOutput a structured method-topic map.',
    ].join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const crossAnalysisHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { phaseOutputs } = ctx;
    const methodMap = phaseOutputs['method-map'] || '';

    return [
      'Cross-analyze the method-topic map to identify research gaps.',
      '\n## Method-Topic Map\n' + methodMap.slice(0, 4000),
      '\nIdentify gaps:',
      '- Method-topic combinations with zero or very few papers',
      '- Promising but under-explored approaches',
      '- Contradictory findings that need resolution',
      '- Emerging trends not yet fully developed',
      '\nFor each gap, assess:',
      '- Severity (how significant is the gap?)',
      '- Feasibility (can it be addressed?)',
      '- Impact (what would filling it contribute?)',
    ].join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const validationHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { phaseOutputs } = ctx;
    const gaps = phaseOutputs['cross-analysis'] || '';

    return [
      'Validate identified gaps against the broader literature.',
      '\n## Identified Gaps\n' + gaps.slice(0, 4000),
      '\nFor each high-severity gap:',
      '- Search online for recent publications that may have addressed it',
      '- Check if the gap is real or an artifact of collection scope',
      '- Update confidence scores accordingly',
      '\nOutput validated gap list with updated confidence ratings.',
    ].join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const reportHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { phaseOutputs } = ctx;
    const validationOutput = phaseOutputs['online-validation'] || '';
    const crossAnalysis = phaseOutputs['cross-analysis'] || '';
    const methodMap = phaseOutputs['method-map'] || '';

    const parts = [
      'Generate a structured research gap analysis report.',
    ];
    if (crossAnalysis) {
      parts.push('\n## Identified Gaps\n' + crossAnalysis.slice(0, 3000));
    }
    if (validationOutput) {
      parts.push('\n## Validation Results\n' + validationOutput.slice(0, 3000));
    }
    parts.push(
      '\nReport structure:',
      '### Executive Summary',
      '### Method-Topic Coverage Overview',
      '### Identified Research Gaps (ranked by severity × confidence)',
      '### Recommendations',
      '### Methodology',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

// ── Preset ──

export const gapAnalysisPreset: PipelinePreset = {
  definition: {
    type: 'gap-analysis',
    label: 'Gap Analysis',
    description: 'Analyze method/topic coverage in a literature collection to identify research gaps and opportunities.',
    phases: [
      {
        id: 'scope',
        label: 'Scope',
        allowedTools: SCOPE_TOOLS,
        fallbackPrompt: 'You are a research scope analyst. Define the key topics, methodologies, and boundaries of the research domain.',
        disableVerification: true,
      },
      {
        id: 'inventory',
        label: 'Inventory',
        allowedTools: INVENTORY_TOOLS,
        fallbackPrompt: 'You are a methodology extraction specialist. Extract detailed methodology information from each paper in the scope.',
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_INVENTORY,
      },
      {
        id: 'method-map',
        label: 'Method Map',
        allowedTools: METHOD_MAP_TOOLS,
        fallbackPrompt: 'You are a research landscape mapper. Create a method-topic matrix showing coverage density across the literature.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
      {
        id: 'cross-analysis',
        label: 'Cross Analysis',
        allowedTools: CROSS_ANALYSIS_TOOLS,
        fallbackPrompt: 'You are a research gap analyst. Identify under-explored method-topic combinations and assess gap severity.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
      {
        id: 'online-validation',
        label: 'Online Validation',
        allowedTools: VALIDATION_TOOLS,
        fallbackPrompt: 'You are a research validator. Search online to verify whether identified gaps are real or already addressed in recent publications.',
        disableForceSynthesis: false,
        disableVerification: true,
        pauseBefore: true,
      },
      {
        id: 'report',
        label: 'Report',
        allowedTools: REPORT_TOOLS,
        fallbackPrompt: 'You are a research gap report writer. Create a structured report with ranked gaps, confidence scores, and actionable recommendations.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
    ],
  },

  hooks: {
    scope: scopeHooks,
    inventory: inventoryHooks,
    'method-map': methodMapHooks,
    'cross-analysis': crossAnalysisHooks,
    'online-validation': validationHooks,
    report: reportHooks,
  },

  beforePipeline: async (config, _sessionId) => {
    let outputCollectionId: number | undefined;
    let subCollectionId: number | undefined;

    try {
      const collection = new Zotero.Collection();
      collection.name = `Gap Analysis: ${(config.question || '').slice(0, 60)}`;
      await collection.saveTx();
      outputCollectionId = collection.id;

      const subCollection = new Zotero.Collection();
      subCollection.name = 'Gap Report';
      subCollection.parentID = outputCollectionId;
      await subCollection.saveTx();
      subCollectionId = subCollection.id;
    } catch {
      // Non-blocking
    }

    return {
      initialState: {},
      outputCollectionId,
      subCollectionId,
    };
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const reportContent = state.phaseOutputs['report'] || '';

    return {
      sessionId: state.sessionId,
      pipelineType: 'gap-analysis',
      data: {
        scope: state.phaseOutputs['scope'] || '',
        methodMap: state.phaseOutputs['method-map'] || '',
        gaps: state.phaseOutputs['cross-analysis'] || '',
        validation: state.phaseOutputs['online-validation'] || '',
        paperCount: Object.keys(state.subTaskOutputs['inventory'] || {}).length,
      },
      reportContent: typeof reportContent === 'string' ? reportContent : String(reportContent),
      completedAt: Date.now(),
    };
  },
};
