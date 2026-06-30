/**
 * Citation Trace Pipeline Preset
 *
 * From seed papers, trace bidirectional citation networks:
 *   seed-analysis → trace-citations → deep-dive (per paper) → build-graph → report
 *
 * Input: selectedItems (seed papers)
 * Output: citation graph (Mermaid), discovery report
 */

import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseContext, PhaseHooks, SubTaskDef } from '../types';

const MAX_DEEP_DIVE = 20;

const SEED_TOOLS = [
  'get-item', 'get-pdf-text', 'parse-pdf-to-markdown',
  'extract-paper-references', 'get-annotations',
  'get-item-notes', 'summarize-paper',
];

const TRACE_TOOLS = [
  'search-online-papers', 'import-article',
  'trace-citation-chain', 'search-library',
  'get-item', 'get-pdf-text', 'extract-paper-references',
  'rank-items-by-relevance',
];

const DEEP_DIVE_TOOLS = [
  'get-item', 'get-pdf-text', 'summarize-paper',
  'get-annotations', 'qa-paper-fulltext',
  'extract-paper-keywords', 'get-item-notes',
];

const GRAPH_TOOLS = [
  'get-item', 'find-item-backlinks', 'get-annotations',
  'get-item-notes', 'cross-analyze-papers',
];

const REPORT_TOOLS = [
  'create-note', 'append-to-note', 'format-citation',
  'generate-bibliography', 'get-item',
];

// ── Phase Hooks ──

const seedHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config } = ctx;
    const parts = [
      'Analyze the seed papers to extract their reference lists.',
    ];
    if (config.selectedItems && config.selectedItems.length > 0) {
      parts.push(`Seed paper IDs: ${config.selectedItems.join(', ')}`);
    }
    parts.push(
      '\nFor each seed paper:',
      '- Extract the full reference list',
      '- Identify the most frequently cited works',
      '- Note the key research streams represented',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const traceHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { config, phaseOutputs } = ctx;
    const seedAnalysis = phaseOutputs['seed-analysis'] || '';
    const depth = config.params?.traceDepth || 2;

    const parts = [
      `Trace citations bidirectionally from the seed papers (depth: ${depth}).`,
      '\n## Seed Analysis\n' + seedAnalysis.slice(0, 4000),
      '\nFor each discovered paper:',
      '- Determine if it is a forward citation (cites seed) or backward citation (cited by seed)',
      '- Import it into the library if not already present',
      '\nList all discovered papers with their citation direction:',
      '### [FORWARD/BACKWARD] Paper Title (Year) — Source',
    ];
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => {
    const papers = content.match(/###\s+\[?(?:FORWARD|BACKWARD)\]?\s+(.+)/gi) || [];
    return {
      output: content,
      subTasks: papers.slice(0, MAX_DEEP_DIVE).map((p, i) => ({
        id: `cite-paper-${i}`,
        label: p.replace(/###\s+\[?(?:FORWARD|BACKWARD)\]?\s*/, '').trim().slice(0, 80),
        payload: { paper: p, index: i },
      })),
    };
  },
};

const deepDiveHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
    const paper = subTask?.payload?.paper || 'Unknown paper';
    return [
      `Analyze this discovered paper: ${paper}`,
      '\nExtract:',
      '- Core contribution and novelty',
      '- Methodology summary',
      '- How it relates to the seed papers',
      '- Significance in the citation chain',
    ].join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const graphHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { phaseOutputs, subTaskOutputs } = ctx;
    const seedAnalysis = phaseOutputs['seed-analysis'] || '';
    const traceOutput = phaseOutputs['trace-citations'] || '';
    const diveOutputs = subTaskOutputs['deep-dive'] || {};

    const parts = [
      'Build a citation graph from all collected information.',
      '\n## Seed Papers\n' + seedAnalysis.slice(0, 2000),
      '\n## Discovered Citations\n' + traceOutput.slice(0, 2000),
      `\n## Deep Dive Analysis (${Object.keys(diveOutputs).length} papers)`,
    ];
    parts.push(
      '\nGenerate a Mermaid graph showing:',
      '- Seed papers as central nodes',
      '- Forward citations (papers that cite seeds)',
      '- Backward citations (papers cited by seeds)',
      '- Key connections between discovered papers',
      '\nUse this Mermaid format:',
      '```mermaid',
      'graph LR',
      '    Seed1["Seed Title"] --> Paper1["Cited Paper"]',
      '    Paper2["Forward Citation"] --> Seed1',
      '```',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const reportHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext): string => {
    const { phaseOutputs } = ctx;
    const graphContent = phaseOutputs['build-graph'] || '';

    const parts = [
      'Generate a citation trace discovery report.',
    ];
    if (graphContent) {
      parts.push('\n## Citation Graph\n' + graphContent);
    }
    parts.push(
      '\nReport structure:',
      '### Seed Paper Analysis',
      '### Citation Network Overview',
      '### Key Discoveries',
      '### Research Frontier (recent forward citations)',
      '### Foundational Works (backward citations)',
    );
    return parts.join('\n\n');
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

// ── Preset ──

export const citationTracePreset: PipelinePreset = {
  definition: {
    type: 'citation-trace',
    label: 'Citation Trace',
    description: 'Trace bidirectional citation networks from seed papers, build citation graph, and discover research frontiers.',
    phases: [
      {
        id: 'seed-analysis',
        label: 'Seed Analysis',
        allowedTools: SEED_TOOLS,
        fallbackPrompt: 'You are a citation analyst. Analyze seed papers to extract reference lists and identify key research streams.',
        disableVerification: true,
      },
      {
        id: 'trace-citations',
        label: 'Trace Citations',
        allowedTools: TRACE_TOOLS,
        fallbackPrompt: 'You are a citation network tracer. Discover forward and backward citations from seed papers. Import new papers as needed.',
        disableForceSynthesis: false,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_DEEP_DIVE,
        pauseAfter: true,
      },
      {
        id: 'deep-dive',
        label: 'Deep Dive',
        allowedTools: DEEP_DIVE_TOOLS,
        fallbackPrompt: 'You are a paper analyst. Analyze each discovered paper for its contribution, methodology, and relationship to seed papers.',
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_DEEP_DIVE,
        pauseBefore: true,
      },
      {
        id: 'build-graph',
        label: 'Build Graph',
        allowedTools: GRAPH_TOOLS,
        fallbackPrompt: 'You are a citation graph builder. Synthesize all citation data into a Mermaid diagram showing the full citation network.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
      {
        id: 'report',
        label: 'Report',
        allowedTools: REPORT_TOOLS,
        fallbackPrompt: 'You are a research report writer. Create a comprehensive citation trace discovery report with the citation graph.',
        disableForceSynthesis: false,
        disableVerification: true,
      },
    ],
  },

  hooks: {
    'seed-analysis': seedHooks,
    'trace-citations': traceHooks,
    'deep-dive': deepDiveHooks,
    'build-graph': graphHooks,
    'report': reportHooks,
  },

  beforePipeline: async (config, _sessionId) => {
    let outputCollectionId: number | undefined;
    let subCollectionId: number | undefined;

    try {
      const collection = new Zotero.Collection();
      collection.name = `Citation Trace: ${(config.question || '').slice(0, 60)}`;
      await collection.saveTx();
      outputCollectionId = collection.id;

      const subCollection = new Zotero.Collection();
      subCollection.name = 'Discovered Papers';
      subCollection.parentID = outputCollectionId;
      await subCollection.saveTx();
      subCollectionId = subCollection.id;
    } catch {
      // Non-blocking
    }

    return {
      initialState: {
        traceDepth: config.params?.traceDepth ?? 2,
        discoveredPapers: [],
        citationEdges: [],
      },
      outputCollectionId,
      subCollectionId,
    };
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const reportContent = state.phaseOutputs['report'] || '';
    const graphContent = state.phaseOutputs['build-graph'] || '';

    return {
      sessionId: state.sessionId,
      pipelineType: 'citation-trace',
      data: {
        graphContent,
        seedAnalysis: state.phaseOutputs['seed-analysis'] || '',
        discoveredCount: state.mutable.discoveredPapers?.length ?? 0,
      },
      reportContent: typeof reportContent === 'string' ? reportContent : String(reportContent),
      completedAt: Date.now(),
    };
  },
};
