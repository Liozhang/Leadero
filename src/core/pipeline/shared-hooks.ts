/**
 * Shared Hooks — Phase 1-2 common logic for both task and project presets.
 *
 * Extracted from ResearchOrchestrator's executePhase onIteration callback.
 * Covers:
 *   - Exploration buildMessage + parseOutput (with parseDimensions)
 *   - Investigation (deep-dive) buildMessage + parseOutput
 *   - Common onToolResult: learnings, graphTracker, evidenceStore, BrainTriggers
 *   - Pre-search setup (beforePipeline helper)
 */

import promptTemplateManager from '../prompt/PromptTemplateManager';
import researchGraphTracker from '../research/ResearchGraphTracker';
import citationNetwork from '../research/CitationNetwork';
import { LibraryContextBuilder } from '../research/LibraryContext';
import type { SearchPipelineConfig, FusionPaper } from '../search/SearchPipeline';
import { parseDimensions } from './dimensions';
import type { DimensionProposal } from './types';
import type {
  PipelineConfig, RunState, PhaseContext, PhaseHooks, SubTaskDef,
} from './types';

// ── Constants ──

const MAX_DIMENSIONS = 10;
const MAX_SECTIONS = 10;
const MAX_LEARNINGS = 100;
const LEARNING_SLICE = 300;

// ── Exploration Hooks ──

export function createExplorationHooks(
  options?: { isProject?: boolean },
): PhaseHooks {
  const isProject = options?.isProject;

  return {
    buildMessage: async (ctx: PhaseContext, _subTask?: SubTaskDef): Promise<string> => {
      const { config, mutable } = ctx;
      const parts: string[] = [
        `Research Question: ${config.question}`,
      ];
      if (config.scope) parts.push(`Scope: ${config.scope}`);
      if (config.constraints) parts.push(`Constraints: ${config.constraints}`);
      if (config.collectionId) {
        parts.push(`Zotero Collection: Prioritize items in collection ID ${config.collectionId}`);
      }
      if (config.selectedItems?.length) {
        parts.push(`Selected Items: [${config.selectedItems.join(', ')}]`);
      }

      // Pre-search landscape injected via preMessage by engine
      if (mutable.preSearchSummary) {
        parts.push(
          `\n## Pre-Search Landscape (auto-discovered)\n${mutable.preSearchSummary}`,
          'IMPORTANT: The above directions have already been explored. Focus on gap-filling, non-academic sources, and library items.',
        );
      }

      // Library context
      if (mutable.libraryContext) {
        parts.push(`\n## User Library Clues\n${mutable.libraryContext}`);
      }

      // Brain context
      if (mutable.brainContext) {
        parts.push(`\n${mutable.brainContext}`);
      }

      // Existing dimensions (project mode)
      if (isProject && mutable.existingDimensions) {
        const dims: DimensionProposal[] = mutable.existingDimensions;
        const dimList = dims.map(d => `- **${d.label}** (${d.id})${d.subTypes?.length ? `: ${d.subTypes.slice(0, 4).join(', ')}` : ''}`).join('\n');
        parts.push(`\n## Existing Domain Dimensions\n${dimList}`);
        parts.push(
          'These dimensions already exist in this domain. Focus on discovering NEW entities and relationships within these dimensions. Use discover-propose-dimension only if you find a truly new aspect not covered above.',
        );
      }

      parts.push(
        '\nConduct a broad survey to identify the key dimensions of this research topic.',
        'Focus on breadth, not depth. Identify 3-8 major dimensions for investigation.',
        'List each dimension as a numbered header: `### 1. Dimension Title`',
      );

      return parts.join('\n\n');
    },

    parseOutput: (content: string, ctx: PhaseContext) => {
      const existing = ctx.mutable.existingDimensions as DimensionProposal[] | undefined;
      const dimensions = parseDimensions(content, {
        inferTypes: true,
        existingDimensions: existing,
      });

      return {
        output: content,
        subTasks: dimensions.slice(0, MAX_DIMENSIONS).map((d, i) => ({
          id: `dimension-${i}`,
          label: d.label,
          payload: { dimension: d, index: i },
        })),
      };
    },

    onToolResult: createCommonToolResultHandler({ isProject }),
  };
}

// ── Investigation (Deep-Dive) Hooks ──

export function createInvestigationHooks(
  options?: { isProject?: boolean; mode?: 'quick-scan' | 'deep-mining' },
): PhaseHooks {
  const isProject = options?.isProject;
  const mode = options?.mode;

  return {
    buildMessage: (ctx: PhaseContext, subTask?: SubTaskDef): string => {
      const { config, mutable } = ctx;
      const dimension = subTask?.payload?.dimension as DimensionProposal | undefined;
      const dimLabel = dimension?.label || subTask?.payload?.dimension || 'General Analysis';
      const dimId = dimension?.id || '';
      const dimSubTypes = dimension?.subTypes?.join(', ') || '';

      const parts: string[] = [
        `Research Question: ${config.question}`,
        `\n## Your Assigned Dimension: ${dimLabel}`,
      ];

      if (dimSubTypes) {
        parts.push(`Sub-types to look for: ${dimSubTypes}`);
      }

      // Cross-dimension learnings feedback
      if (mutable.learnings?.length > 0) {
        const recentLearnings = (mutable.learnings as Array<{ content: string; source: string }>)
          .slice(-10);
        parts.push(
          '\n## Learnings from Other Dimensions',
          recentLearnings.map(l => `- [${l.source}] ${l.content}`).join('\n'),
        );
      }

      if (isProject) {
        parts.push(
          '\nConduct a focused investigation into this dimension.',
          'Extract specific entities (people, organizations, papers, etc.)',
          'Use discover-add-entity to persist each discovered entity.',
          'Use discover-add-evidence to document sources.',
        );
      } else {
        parts.push(
          '\nConduct a deep investigation into ONLY this dimension.',
          'Read full papers, extract key findings, methods, and evidence.',
          'Report your findings in structured markdown.',
        );
      }

      return parts.join('\n\n');
    },

    parseOutput: (content: string, _ctx: PhaseContext) => {
      return { output: content };
    },

    onToolResult: createCommonToolResultHandler({ isProject, mode }),
  };
}

// ── Outline Hooks ──

export function createOutlineHooks(): PhaseHooks {
  return {
    buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
      const { config, phaseOutputs, subTaskOutputs } = ctx;
      const phase1Content = phaseOutputs['exploration'] || '';
      const phase2SubTasks = subTaskOutputs['investigation'] || subTaskOutputs['deep-dive'] || {};
      const summaries = Object.values(phase2SubTasks);
      const budget = Math.max(2000, Math.min(3000, Math.floor(18000 / Math.max(summaries.length, 1))));

      const parts: string[] = [
        `Research Question: ${config.question}`,
        `\n## Phase 1: Exploration Findings\n${phase1Content.slice(0, 6000)}`,
      ];

      if (summaries.length > 0) {
        parts.push('\n## Phase 2: Investigation Summaries');
        for (let i = 0; i < summaries.length; i++) {
          parts.push(`\n### Dimension ${i + 1}\n${String(summaries[i]).slice(0, budget)}`);
        }
      }

      parts.push(
        '\nCreate a structured report outline based on the above findings.',
        'Output sections as `## N. Section Title` followed by a brief description.',
        'Aim for 4-8 sections.',
      );

      return parts.join('\n\n');
    },

    parseOutput: (content: string, _ctx: PhaseContext) => {
      const sections = parseSections(content);
      return {
        output: content,
        subTasks: sections.slice(0, MAX_SECTIONS).map((s, i) => ({
          id: `section-${i}`,
          label: s.title,
          payload: { section: s, index: i },
        })),
      };
    },
  };
}

// ── Common onToolResult Handler ──

function createCommonToolResultHandler(
  options?: { isProject?: boolean; mode?: 'quick-scan' | 'deep-mining' },
): PhaseHooks['onToolResult'] {
  return (toolName, args, result, success, state) => {
    if (!success) return;

    // 1. Learnings extraction (cross-dimension feedback)
    if (!state.mutable.learnings) state.mutable.learnings = [];
    const text = typeof result === 'string' ? result : JSON.stringify(result);
    if (text.length > 50) {
      state.mutable.learnings.push({ content: text.slice(0, LEARNING_SLICE), source: toolName });
      if (state.mutable.learnings.length > MAX_LEARNINGS) {
        state.mutable.learnings.splice(0, 20);
      }
    }

    // 2. GraphTracker update
    researchGraphTracker.update(toolName, args, result, success, 0);

    // 3. Evidence archival
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      try {
        const opts: any = {};
        // Project mode: try to extract entityIds from context
        if (options?.isProject && state.mutable._recentEntityIds) {
          const recentIds = (state.mutable._recentEntityIds as Array<[string, number]>)
            .filter(([, eid]) => eid > 0)
            .map(([, eid]) => eid);
          if (recentIds.length > 0) opts.entityIds = recentIds;
        }
        adapter.archive(toolName, args, result, success, opts);
      } catch { /* non-blocking */ }
    }

    // 4. CitationNetwork metadata relations (task mode, import-article)
    if (!options?.isProject && toolName === 'import-article') {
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
            state.mutable.learnings.push({
              content: `Related to library: ${relText}`,
              source: 'metadata-relation',
            });
          }
        }
      } catch { /* skip */ }
    }

    // 5. BrainTriggers — fire-and-forget on import-article
    if (toolName === 'import-article') {
      try {
        const parsed = JSON.parse(text);
        const itemId = parsed?.itemId || parsed?.item_id;
        if (itemId) {
          import('../brain/BrainTriggers').then(({ default: bt }) => {
            bt.processItemAuto(itemId).catch(() => {});
          }).catch(() => {});
        }
      } catch { /* best effort */ }
    }

    // 6. Project mode: track recent entity IDs for evidence linking
    if (options?.isProject) {
      if ((toolName === 'discover-add-entity' || toolName === 'discover-update-entity') && success) {
        try {
          const parsed = JSON.parse(text);
          const eid = parsed?.entity?.id || parsed?.id;
          if (eid) {
            if (!state.mutable._recentEntityIds) state.mutable._recentEntityIds = [];
            (state.mutable._recentEntityIds as Array<[string, number]>).push([toolName, eid]);
            // Cap at 50 recent IDs
            if (state.mutable._recentEntityIds.length > 50) {
              state.mutable._recentEntityIds.splice(0, 10);
            }
          }
        } catch { /* skip */ }
      }

      // Mining progress tracking
      if (!state.mutable._miningStats) {
        state.mutable._miningStats = { entitiesFound: 0, queriesRun: 0 };
      }
      if (['search-library', 'search-online-papers', 'search-web', 'deep-search',
           'discover-search-domain', 'trace-citation-chain'].includes(toolName)) {
        state.mutable._miningStats.queriesRun++;
      }
    }
  };
}

// ── Section Parser ──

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

// ── Pre-Search Helper ──

export async function runPreSearch(
  config: PipelineConfig,
  state: RunState,
): Promise<string | undefined> {
  try {
    const { runSearchPipeline } = await import('../search/SearchPipeline');
    const report = state.report;

    report('Pre-search: expanding queries...');

    const result = await runSearchPipeline({
      query: config.question,
      maxRounds: 2,
      maxResultsPerRound: 15,
      maxTotalResults: 30,
      scoreThreshold: 40,
      aiWeight: 0.7,
    });

    const { papers, metadata } = result;
    if (papers.length === 0) return undefined;

    report(`Pre-search: ${papers.length} papers in ${metadata.rounds} rounds`);

    // Archive to evidence store
    const adapter = state.mutable._evidence as any;
    if (adapter?.archive) {
      for (const paper of papers.slice(0, 20)) {
        adapter.archive('deep-search-pipeline', { query: config.question },
          `${paper.title} (${paper.year}) — ${paper.authors}`, true);
      }
    }

    // Feed to graph tracker
    if (metadata.queriesByRound) {
      await researchGraphTracker.feedFromPipeline(
        metadata.queriesByRound,
        metadata.discoveredQueries,
      );
    }

    // Build landscape summary
    const summary = buildLandscapeSummary(papers, metadata);
    state.mutable.preSearchSummary = summary;
    return summary;
  } catch {
    return undefined;
  }
}

// ── Brain + Library Context Helper ──

export async function loadContexts(config: PipelineConfig): Promise<{
  libraryContext?: string;
  brainContext?: string;
}> {
  let libraryContext: string | undefined;
  let brainContext: string | undefined;

  try {
    const ctx = await new LibraryContextBuilder().build(config.question, config.collectionId);
    if (ctx.isValid) libraryContext = ctx.toString();
  } catch { /* non-blocking */ }

  try {
    const { default: builder } = await import('../brain/BrainContextBuilder');
    const ctx = await builder.build(config.question);
    if (ctx.valid) brainContext = ctx.formattedText;
  } catch { /* non-blocking */ }

  return { libraryContext, brainContext };
}

// ── Landscape Summary Builder ──

function buildLandscapeSummary(
  papers: FusionPaper[],
  metadata: { rounds?: number; discoveredQueries?: string[]; decomposedEvents?: Array<{ title: string; queries?: string[] }>; scoreDistribution?: { high: number; medium: number; low: number } },
): string {
  const sections: string[] = [];

  if (metadata.discoveredQueries?.length > 0) {
    sections.push(`**Discovered search directions:** ${metadata.discoveredQueries.slice(0, 8).join('; ')}`);
  }

  if (metadata.decomposedEvents?.length > 0) {
    sections.push('**Sub-events from review articles:**');
    for (const event of metadata.decomposedEvents.slice(0, 5)) {
      sections.push(`- ${event.title}${event.queries?.length ? ` → ${event.queries.slice(0, 2).join(', ')}` : ''}`);
    }
  }

  const tagFreq = new Map<string, number>();
  const emerging: string[] = [];
  for (const p of papers) {
    for (const tag of (p.tags || [])) tagFreq.set(tag, (tagFreq.get(tag) || 0) + 1);
    if (p.isBreakthrough && p.title) sections.push(`- **Breakthrough:** ${p.title}`);
    for (const tag of (p.tags || []).slice(0, 3)) {
      if (/^[A-Z]/.test(tag) || tag.includes('-')) {
        if (!emerging.includes(tag)) emerging.push(tag);
      }
    }
  }

  const hotTags = [...tagFreq.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([t, c]) => `${t}(${c})`);
  if (hotTags.length > 0) sections.push(`**Hot topics:** ${hotTags.join(', ')}`);
  if (emerging.length > 0) sections.push(`**Emerging tools/methods:** ${emerging.slice(0, 8).join(', ')}`);

  const webCount = papers.filter(p => p.paperType === 'web').length;
  if (webCount > 0) sections.push(`**Source composition:** ${papers.length - webCount} academic + ${webCount} web`);

  if (metadata.scoreDistribution) {
    const d = metadata.scoreDistribution;
    sections.push(`**Quality:** high(${d.high}) / medium(${d.medium}) / low(${d.low})`);
  }

  const result = sections.join('\n');
  return result.length > 3000 ? result.slice(0, 2997) + '...' : result;
}
