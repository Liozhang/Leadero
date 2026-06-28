/**
 * Research Project Preset — 4-phase domain mining for persistent entity graphs.
 *
 * Uses ResearchWorkflowEngine as executor.
 * Phases: exploration → investigation(dim×N) → relation-building → domain-synthesis
 *
 * Key features:
 *   - DimensionRegistry for per-domain dimension config
 *   - ProjectEvidenceAdapter wraps DiscoveryEvidenceArchiver (SQLite)
 *   - MiningRun lifecycle tracking
 *   - syncToBrain on completion
 */

import { ProjectEvidenceAdapter } from '../EvidenceAdapter';
import { toolsForPhase } from '../ToolRegistry';
import {
  createExplorationHooks,
  createInvestigationHooks,
  loadContexts,
  recordEvidenceError,
} from '../shared-hooks';
import domainEntityStore from '../../discovery/DomainEntityStore';
import domainManager from '../../discovery/DomainManager';
import { buildIncrementalContext, syncToBrain } from '../../discovery/IncrementalAnalyzer';
import dimensionRegistry from '../DimensionRegistry';
import type { PipelinePreset, PipelineConfig, PipelineResult, RunState, PhaseHooks, PhaseContext, SubTaskDef } from '../types';
import type { DimensionProposal } from '../types';

// ── Constants ──

const MAX_DIMENSIONS = 10;
const MINING_SYSTEM_PROMPT = `You are a research domain mining agent. Systematically discover and catalog entities in the assigned domain. Use ONLY the provided tools. For each discovery, use discover-add-entity to persist it. Quality over quantity.`;

function generateMiningRunId(): string {
  return `run_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

// ── Phase-Specific Hooks ──

const relationBuildingHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, mutable } = ctx;
    const domainId = config.params?.domainId || ctx.config.question;
    const domainName = mutable._domainName || domainId;

    return `## Domain Discovery — Phase 3: Relation Building

**Domain**: ${domainName}

### Your Task
Use discover-search-entities to review all entities, then systematically add relations.

### Relation Types
- works_at: researcher → institution/lab/company
- publishes_in: researcher → journal/conference
- uses_technology: researcher/lab → technology
- collaborates_with: researcher ↔ researcher
- developed_by: technology → researcher/lab/company
- funded_by: researcher/lab → funding_agency
- presented_at: key_paper → conference
- affiliated_with: lab → institution
- competes_with: technology ↔ technology

### Process
1. Use discover-search-entities to get full entity list
2. For researchers: find affiliations, venues, collaborators
3. For technologies: find developers, related tools
4. Record key discoveries with discover-log-activity

Target: 10-20 meaningful relations.`;
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),
};

const domainSynthesisHooks: PhaseHooks = {
  buildMessage: (ctx: PhaseContext, _subTask?: SubTaskDef): string => {
    const { config, mutable } = ctx;
    const domainName = mutable._domainName || config.params?.domainId || config.question;
    const entityCounts = mutable._entityCounts || {};
    const countsText = Object.entries(entityCounts)
      .map(([type, count]) => `${type}: ${count}`)
      .join(', ');

    return `## Domain Discovery — Phase 4: Synthesis

**Domain**: ${domainName}
**Entity counts**: ${countsText || 'N/A'}

### Your Task
Use discover-get-domain-state to review the full domain state, then:

1. Write a comprehensive domain overview (3-5 paragraphs):
   - Research landscape
   - Key players (researchers, labs, institutions)
   - Dominant technologies and methods
   - Important publication venues
   - Emerging trends

2. Identify reading gaps

3. Use discover-log-activity to record completion milestone`;
  },

  parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),

  onPhaseComplete: async (_output, state) => {
    const miningRunId = state.mutable._miningRunId as string;
    if (!miningRunId) return;

    const stats = state.mutable._miningStats || { entitiesFound: 0 };
    const domainId = state.mutable._domainId as string;

    // Step 1: Complete mining run
    try {
      const adapter = state.mutable._evidence as any;
      const evidenceCount = adapter?.getEvidenceCount?.() ?? 0;
      await domainEntityStore.completeMiningRun(miningRunId, {
        entitiesFound: stats.entitiesFound ?? 0,
        evidenceAdded: evidenceCount,
      });
    } catch (e) {
      Zotero.debug(`[Leadero] research-project onPhaseComplete: completeMiningRun failed: ${e}`);
    }

    if (!domainId) return;

    // Step 2: Update domain with mining run reference
    try {
      await domainEntityStore.updateDomain(domainId, {
        last_mining_run_id: miningRunId,
        last_mining_at: Date.now(),
      });
    } catch (e) {
      Zotero.debug(`[Leadero] research-project onPhaseComplete: updateDomain failed: ${e}`);
    }

    // Step 3: Update domain status (retry once on failure)
    try {
      await domainEntityStore.updateDomainStatus(domainId, 'active');
    } catch (e) {
      Zotero.debug(`[Leadero] research-project onPhaseComplete: updateDomainStatus failed (retry): ${e}`);
      try {
        await domainEntityStore.updateDomainStatus(domainId, 'active');
      } catch (e2) {
        Zotero.debug(`[Leadero] research-project onPhaseComplete: updateDomainStatus retry failed: ${e2}`);
      }
    }

    // Step 4: Sync to Brain (non-blocking)
    try {
      await syncToBrain(domainId, stats.entitiesFound ?? 0);
    } catch (e) {
      Zotero.debug(`[Leadero] research-project onPhaseComplete: syncToBrain failed: ${e}`);
    }
  },
};

// ── Preset Definition ──

export const researchProjectPreset: PipelinePreset = {
  definition: {
    type: 'research-project',
    label: 'Domain Mining',
    description: 'Multi-phase domain discovery with persistent entity graphs, relations, and incremental updates.',
    phases: [
      {
        id: 'exploration',
        label: 'Exploration',
        allowedTools: toolsForPhase('exploration'),
        systemPromptKey: 'discovery-scoping',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: false,
      },
      {
        id: 'investigation',
        label: 'Investigation',
        allowedTools: toolsForPhase('investigation', 'quick-scan'),
        systemPromptKey: 'discovery-systematic-search',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
        hasSubTasks: true,
        maxSubTasks: MAX_DIMENSIONS,
        qualityGate: (state: RunState) => {
          const warnings: string[] = [];
          const summaries = state.mutable._iterationSummaries as Record<number, { entitiesAdded?: number; learningsAdded?: number; dimension?: string }> | undefined;
          if (summaries) {
            for (const [idx, s] of Object.entries(summaries)) {
              if (s.entitiesAdded === 0 && s.learningsAdded === 0) {
                warnings.push(
                  `[Investigation #${Number(idx) + 1} "${s.dimension || '?'}"] no new entities or learnings found`,
                );
              }
            }
          }
          return warnings;
        },
      },
      {
        id: 'relation-building',
        label: 'Relation Building',
        allowedTools: toolsForPhase('relation-building'),
        systemPromptKey: 'discovery-relations',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
      },
      {
        id: 'domain-synthesis',
        label: 'Synthesis',
        allowedTools: toolsForPhase('domain-synthesis'),
        systemPromptKey: 'discovery-synthesis',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
      },
    ],
  },

  hooks: {
    'exploration': createExplorationHooks({ isProject: true }),
    'investigation': (() => {
      const base = createInvestigationHooks({ isProject: true });
      return {
        ...base,
        onSubTaskStart: (subIndex: number, subTask: SubTaskDef, state: RunState) => {
          state.mutable._currentDimensionIndex = subIndex;
          // P0-A baseline
          state.mutable._dimStartLearningsCount = (state.mutable.learnings?.length as number) ?? 0;
          state.mutable._dimStartEntitiesCount = state.mutable._miningStats?.entitiesFound ?? 0;
          // P2-B summary slot
          if (!state.mutable._iterationSummaries) state.mutable._iterationSummaries = {};
          state.mutable._iterationSummaries[subIndex] = { startTime: Date.now(), dimension: subTask.label };
        },
        onSubTaskComplete: async (subIndex: number, subTask: SubTaskDef, _output: string, state: RunState) => {
          if (state.mutable._iterationSummaries?.[subIndex]) {
            const s = state.mutable._iterationSummaries[subIndex];
            s.endTime = Date.now();
            s.learningsAdded = (state.mutable.learnings?.length as number) - (state.mutable._dimStartLearningsCount ?? 0);
            s.entitiesAdded = (state.mutable._miningStats?.entitiesFound ?? 0) - (state.mutable._dimStartEntitiesCount ?? 0);
          }
        },
      };
    })(),
    'relation-building': relationBuildingHooks,
    'domain-synthesis': domainSynthesisHooks,
  },

  beforePipeline: async (config, sessionId) => {
    const domainId = config.params?.domainId || sessionId;
    const miningMode = config.params?.miningMode || 'quick-scan';
    const miningRunId = generateMiningRunId();
    const initialState: Record<string, any> = {
      _domainId: domainId,
      _miningRunId: miningRunId,
      _miningStats: { entitiesFound: 0, queriesRun: 0 },
      _recentEntityIds: [],
      _seenEntityNames: [],
      learnings: [],
    };

    try {
      // H3: capture previousStatus BEFORE startMining flips to 'mining'
      // so any later rollback can restore the correct user-facing status
      // instead of hardcoding 'active'.
      const prior = await domainEntityStore.getDomain(domainId);
      if (prior) {
        initialState._previousStatus = prior.status;
      }

      // Start mining (F2: validates transition via DomainManager.transitionStatus)
      const domain = await domainManager.startMining(domainId);
      initialState._domainName = domain?.name || '';

      // Load dimensions from registry
      const dimensions = await dimensionRegistry.load(domainId);
      initialState.existingDimensions = dimensions;

      // Load entity counts
      const counts = await domainEntityStore.getDomainEntityCounts(domainId);
      initialState._entityCounts = counts;

      // Create mining run
      await domainEntityStore.createMiningRun({
        id: miningRunId,
        domainId,
        runType: 'initial',
        mode: miningMode,
      });

      // Clear tool result cache
      try {
        const { default: toolResultCache } = await import('../../cache/ToolResultCache');
        toolResultCache.clear();
      } catch { /* non-blocking */ }

      // Load contexts
      const { libraryContext, brainContext } = await loadContexts(config);
      if (libraryContext) initialState.libraryContext = libraryContext;
      if (brainContext) initialState.brainContext = brainContext;

      // EvidenceAdapter
      initialState._adapterConfig = { domainId, miningRunId };
    } catch (e: any) {
      // H1: close any 'running' MiningRun for this domain.
      // H3: restore previousStatus instead of hardcoding 'active'.
      try {
        const runs = await domainEntityStore.getMiningRuns(domainId);
        for (const run of runs) {
          if (run.status === 'running') {
            await domainEntityStore.completeMiningRun(run.id, { error: e?.message || 'setup_failed' });
          }
        }
      } catch (cleanupErr) {
        Zotero.debug(`[Leadero] research-project beforePipeline: cleanup miningRun failed: ${cleanupErr}`);
      }
      try {
        const prev = initialState._previousStatus as import('../../../types/discovery').DomainStatus | undefined;
        if (prev) {
          await domainManager.transitionStatus(domainId, prev);
        } else {
          await domainEntityStore.updateDomainStatus(domainId, 'active');
        }
      } catch (rollbackErr) {
        Zotero.debug(`[Leadero] research-project beforePipeline: rollback status failed: ${rollbackErr}`);
      }
      // M3: re-throw so ResearchWorkflowEngine enters its catch path instead of
      // continuing with a half-initialized initialState.
      throw e;
    }

    return {
      initialState,
      outputCollectionId: undefined, // Projects don't create collections
    };
  },

  afterInit: async (state: RunState) => {
    // Build EvidenceAdapter on first run (onResume handles resume).
    // beforePipeline runs before RunState exists, so adapter construction
    // is deferred to here. await init() so the archiver is ready before
    // Phase 1 tool results arrive (M8).
    const cfg = state.mutable._adapterConfig;
    if (cfg) {
      try {
        const adapter = new ProjectEvidenceAdapter(cfg.domainId, cfg.miningRunId);
        await adapter.init();
        state.mutable._evidence = adapter;
      } catch (e) {
        Zotero.debug(`[Leadero] research-project afterInit: adapter init failed: ${e}`);
      }
    }
  },

  onResume: async (state) => {
    if (!state.mutable.learnings) state.mutable.learnings = [];
    if (!state.mutable._recentEntityIds) state.mutable._recentEntityIds = [];
    if (!state.mutable._seenEntityNames) state.mutable._seenEntityNames = [];
    if (!state.mutable._miningStats) state.mutable._miningStats = { entitiesFound: 0, queriesRun: 0 };

    // Stagnation warnings are per-execution diagnostics. Mutable is serialized
    // as a whole on checkpoint, so warnings from a prior phase survive the
    // pause and resurface as a "stuck" hint on resume. Reset both the
    // accumulated warnings and per-subtask baselines so the next phase starts
    // with a clean slate (mirrors research-task preset).
    state.mutable._stagnationWarnings = [];
    state.mutable._stagnation = {};

    // Rebuild evidence adapter and await its init so archive() is ready
    // before any tool result arrives. Without the await, the archiver may
    // still be null (dynamic import in flight) and evidence is dropped.
    // F7: guard against duplicate instantiation. _evidence is not JSON-
    // serializable so checkpoint restore leaves it undefined; the guard
    // protects against future code paths that re-enter onResume.
    if (!state.mutable._evidence) {
      const cfg = state.mutable._adapterConfig;
      if (cfg) {
        try {
          const adapter = new ProjectEvidenceAdapter(cfg.domainId, cfg.miningRunId);
          await adapter.init();
          state.mutable._evidence = adapter;
        } catch (e) {
          Zotero.debug(`[Leadero] research-project onResume: adapter init failed: ${e}`);
        }
      }
    }
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const synthesisContent = state.phaseOutputs['domain-synthesis'] || '';
    const domainId = state.mutable._domainId || state.sessionId;

    // Get final entity counts
    let entityCounts: Record<string, number> = {};
    try {
      entityCounts = await domainEntityStore.getDomainEntityCounts(domainId);
    } catch { /* non-blocking */ }

    return {
      sessionId: state.sessionId,
      pipelineType: 'research-project',
      data: {
        domainId,
        synthesis: typeof synthesisContent === 'string' ? synthesisContent : String(synthesisContent),
        entityCounts,
        miningStats: state.mutable._miningStats || {},
      },
      reportContent: typeof synthesisContent === 'string' ? synthesisContent : String(synthesisContent),
      confidence: 0.8,
      warnings: [
        ...(state.mutable._stagnationWarnings || []),
        ...(state.mutable._qualityWarnings || []),
        ...(state.mutable._evidenceErrors || []),
      ],
      completedAt: Date.now(),
    };
  },
};

// ── Incremental Project Preset ──

export const incrementalProjectPreset: PipelinePreset = {
  definition: {
    type: 'incremental-project',
    label: 'Incremental Update',
    description: 'Targeted incremental mining — discovers new entities since last run.',
    phases: [
      {
        id: 'delta-search',
        label: 'Delta Search',
        allowedTools: toolsForPhase('delta-search', 'quick-scan'),
        systemPromptKey: 'discovery-incremental-search',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
      },
      {
        id: 'gap-relations',
        label: 'Gap Relations',
        allowedTools: toolsForPhase('gap-relations'),
        systemPromptKey: 'discovery-gap-relations',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
      },
      {
        id: 'diff-synthesis',
        label: 'Diff Synthesis',
        allowedTools: toolsForPhase('diff-synthesis'),
        systemPromptKey: 'discovery-diff-synthesis',
        fallbackPrompt: MINING_SYSTEM_PROMPT,
        disableForceSynthesis: true,
        disableVerification: true,
      },
    ],
  },

  hooks: {
    'delta-search': {
      buildMessage: async (ctx: PhaseContext): Promise<string> => {
        const { config, mutable } = ctx;
        const domainId = config.params?.domainId || '';
        const domainName = mutable._domainName || domainId;
        const incrementalCtx = mutable._incrementalContext;

        const parts: string[] = [
          `## Incremental Domain Discovery — Delta Search`,
          `**Domain**: ${domainName}`,
        ];

        if (incrementalCtx) {
          parts.push(`\n## What Changed Since Last Mining`);
          parts.push(`- Days since last run: ${incrementalCtx.daysSinceLastRun}`);
          parts.push(`- Total existing entities: ${incrementalCtx.existingEntitySummary.totalEntities}`);

          if (incrementalCtx.existingEntitySummary.emptyDimensions.length > 0) {
            parts.push(`- Empty dimensions: ${incrementalCtx.existingEntitySummary.emptyDimensions.join(', ')}`);
          }
          if (incrementalCtx.existingEntitySummary.sparseDimensions.length > 0) {
            parts.push(`- Sparse dimensions: ${incrementalCtx.existingEntitySummary.sparseDimensions.join(', ')}`);
          }
          if (incrementalCtx.newBrainConcepts.length > 0) {
            parts.push(`- New Brain concepts: ${incrementalCtx.newBrainConcepts.slice(0, 10).join(', ')}`);
          }
          if (incrementalCtx.formattedEntitySummary) {
            parts.push(`\n## Existing Entity Summary\n${incrementalCtx.formattedEntitySummary}`);
          }
        }

        parts.push(
          '\nFocus on discovering NEW entities and filling gaps.',
          'Search for recent papers, new researchers, updated tools.',
          'Use discover-add-entity for each new entity found.',
        );

        return parts.join('\n\n');
      },

      parseOutput: (content: string, _ctx: PhaseContext) => ({ output: content }),

      onToolResult: (toolName, args, result, success, state) => {
        if (!success) return;
        const adapter = state.mutable._evidence as any;
        if (adapter?.archive) {
          const opts: any = {};
          const recentIds = (state.mutable._recentEntityIds as Array<[string, number]> || [])
            .filter(([, eid]) => eid > 0).map(([, eid]) => eid);
          if (recentIds.length > 0) opts.entityIds = recentIds;
          try { adapter.archive(toolName, args, result, success, opts); }
          catch (e) {
            recordEvidenceError(state, toolName, e);
          }
        }
        // Track entities
        if (toolName === 'discover-add-entity') {
          try {
            const parsed = JSON.parse(typeof result === 'string' ? result : JSON.stringify(result));
            const eid = parsed?.entity?.id || parsed?.id;
            if (eid) {
              if (!state.mutable._recentEntityIds) state.mutable._recentEntityIds = [];
              (state.mutable._recentEntityIds as Array<[string, number]>).push([toolName, eid]);
              if (!state.mutable._miningStats) state.mutable._miningStats = { entitiesFound: 0, queriesRun: 0 };
              // P1-C: dedup by entity-name fingerprint before counting
              if (!state.mutable._seenEntityNames) state.mutable._seenEntityNames = [];
              const ename = (parsed?.entity?.name || parsed?.name || '').toLowerCase().replace(/\s+/g, ' ').trim();
              const fp = ename || '';
              if (fp && !state.mutable._seenEntityNames.includes(fp)) {
                state.mutable._seenEntityNames.push(fp);
                if (state.mutable._seenEntityNames.length > 500) {
                  state.mutable._seenEntityNames.splice(0, 100);
                }
                state.mutable._miningStats.entitiesFound++;
              }
            }
          } catch { /* skip */ }
        }
      },
    },

    'gap-relations': {
      buildMessage: (ctx: PhaseContext) => {
        const { mutable } = ctx;
        const domainName = mutable._domainName || 'Domain';

        return `## Incremental Discovery — Gap Relations

**Domain**: ${domainName}

Review recently added entities and discover relations between them and existing entities.
Focus on connections that were missed during initial mining.`;
      },
      parseOutput: (content: string) => ({ output: content }),
    },

    'diff-synthesis': {
      buildMessage: (ctx: PhaseContext) => {
        const { mutable } = ctx;
        const domainName = mutable._domainName || 'Domain';
        const stats = mutable._miningStats || {};

        return `## Incremental Discovery — Diff Synthesis

**Domain**: ${domainName}
**New entities found**: ${stats.entitiesFound ?? 0}

Summarize what changed since last mining. Record with discover-log-activity.`;
      },
      parseOutput: (content: string) => ({ output: content }),

      onPhaseComplete: async (_output, state) => {
        const miningRunId = state.mutable._miningRunId as string;
        if (!miningRunId) return;

        const stats = state.mutable._miningStats || { entitiesFound: 0 };
        const domainId = state.mutable._domainId as string;

        // Step 1: Complete mining run
        try {
          await domainEntityStore.completeMiningRun(miningRunId, {
            entitiesFound: stats.entitiesFound ?? 0,
            evidenceAdded: 0,
          });
        } catch (e) {
          Zotero.debug(`[Leadero] incremental onPhaseComplete: completeMiningRun failed: ${e}`);
        }

        if (!domainId) return;

        // Step 2: Update domain with mining run reference
        try {
          await domainEntityStore.updateDomain(domainId, {
            last_mining_run_id: miningRunId,
            last_mining_at: Date.now(),
          });
        } catch (e) {
          Zotero.debug(`[Leadero] incremental onPhaseComplete: updateDomain failed: ${e}`);
        }

        // Step 3: Update domain status (retry once on failure)
        try {
          await domainEntityStore.updateDomainStatus(domainId, 'active');
        } catch (e) {
          Zotero.debug(`[Leadero] incremental onPhaseComplete: updateDomainStatus failed (retry): ${e}`);
          try {
            await domainEntityStore.updateDomainStatus(domainId, 'active');
          } catch (e2) {
            Zotero.debug(`[Leadero] incremental onPhaseComplete: updateDomainStatus retry failed: ${e2}`);
          }
        }

        // Step 4: Sync to Brain (non-blocking)
        try {
          await syncToBrain(domainId, stats.entitiesFound ?? 0);
        } catch (e) {
          Zotero.debug(`[Leadero] incremental onPhaseComplete: syncToBrain failed: ${e}`);
        }
      },
    },
  },

  beforePipeline: async (config, sessionId) => {
    const domainId = config.params?.domainId || sessionId;
    const miningRunId = generateMiningRunId();
    const initialState: Record<string, any> = {
      _domainId: domainId,
      _miningRunId: miningRunId,
      _miningStats: { entitiesFound: 0, queriesRun: 0 },
      _recentEntityIds: [],
      _seenEntityNames: [],
      learnings: [],
    };

    try {
      // H3: capture previousStatus BEFORE startMining flips to 'mining'.
      const prior = await domainEntityStore.getDomain(domainId);
      if (prior) {
        initialState._previousStatus = prior.status;
      }

      const domain = await domainManager.startMining(domainId);
      initialState._domainName = domain?.name || '';

      // Build incremental context
      if (domain) {
        const incrementalCtx = await buildIncrementalContext(domain);
        initialState._incrementalContext = incrementalCtx;
      }

      // Create mining run
      await domainEntityStore.createMiningRun({
        id: miningRunId,
        domainId,
        runType: 'incremental',
        mode: config.params?.miningMode || 'quick-scan',
      });

      // Clear tool result cache
      try {
        const { default: toolResultCache } = await import('../../cache/ToolResultCache');
        toolResultCache.clear();
      } catch { /* non-blocking */ }

      // EvidenceAdapter
      initialState._adapterConfig = { domainId, miningRunId };
    } catch (e: any) {
      // H1: close any 'running' MiningRun. H3: restore previousStatus.
      try {
        const runs = await domainEntityStore.getMiningRuns(domainId);
        for (const run of runs) {
          if (run.status === 'running') {
            await domainEntityStore.completeMiningRun(run.id, { error: e?.message || 'setup_failed' });
          }
        }
      } catch (cleanupErr) {
        Zotero.debug(`[Leadero] incremental-project beforePipeline: cleanup miningRun failed: ${cleanupErr}`);
      }
      try {
        const prev = initialState._previousStatus as import('../../../types/discovery').DomainStatus | undefined;
        if (prev) {
          await domainManager.transitionStatus(domainId, prev);
        } else {
          await domainEntityStore.updateDomainStatus(domainId, 'active');
        }
      } catch (rollbackErr) {
        Zotero.debug(`[Leadero] incremental-project beforePipeline: rollback status failed: ${rollbackErr}`);
      }
      // M3: re-throw so ResearchWorkflowEngine enters its catch path instead of
      // continuing with a half-initialized initialState.
      throw e;
    }

    return { initialState };
  },

  afterInit: async (state: RunState) => {
    // Build EvidenceAdapter on first run (onResume handles resume).
    // await init() so the archiver is ready before Phase 1 tool results
    // arrive (M8).
    const cfg = state.mutable._adapterConfig;
    if (cfg) {
      try {
        const adapter = new ProjectEvidenceAdapter(cfg.domainId, cfg.miningRunId);
        await adapter.init();
        state.mutable._evidence = adapter;
      } catch (e) {
        Zotero.debug(`[Leadero] incremental-project afterInit: adapter init failed: ${e}`);
      }
    }
  },

  onResume: async (state) => {
    if (!state.mutable._recentEntityIds) state.mutable._recentEntityIds = [];
    if (!state.mutable._seenEntityNames) state.mutable._seenEntityNames = [];
    if (!state.mutable._miningStats) state.mutable._miningStats = { entitiesFound: 0, queriesRun: 0 };

    // Stagnation warnings are per-execution diagnostics. Reset on resume so
    // prior-phase warnings don't resurface as a "stuck" hint before the next
    // phase runs (mirrors research-task preset).
    state.mutable._stagnationWarnings = [];
    state.mutable._stagnation = {};

    // F7: guard against duplicate instantiation — if afterInit already
    // created the adapter (e.g. resume path), skip rebuilding.
    if (!state.mutable._evidence) {
      const cfg = state.mutable._adapterConfig;
      if (cfg) {
        try {
          const adapter = new ProjectEvidenceAdapter(cfg.domainId, cfg.miningRunId);
          await adapter.init();
          state.mutable._evidence = adapter;
        } catch (e) {
          Zotero.debug(`[Leadero] incremental-project onResume: adapter init failed: ${e}`);
        }
      }
    }
  },

  buildResult: async (state: RunState): Promise<PipelineResult> => {
    const diffContent = state.phaseOutputs['diff-synthesis'] || '';

    return {
      sessionId: state.sessionId,
      pipelineType: 'incremental-project',
      data: {
        domainId: state.mutable._domainId || state.sessionId,
        diff: typeof diffContent === 'string' ? diffContent : String(diffContent),
        miningStats: state.mutable._miningStats || {},
      },
      reportContent: typeof diffContent === 'string' ? diffContent : String(diffContent),
      confidence: 0.7,
      warnings: [
        ...(state.mutable._stagnationWarnings || []),
        ...(state.mutable._qualityWarnings || []),
        ...(state.mutable._evidenceErrors || []),
      ],
      completedAt: Date.now(),
    };
  },
};
