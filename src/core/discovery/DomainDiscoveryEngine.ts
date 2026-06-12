/**
 * DomainDiscoveryEngine — Multi-phase AI-driven domain mining engine.
 *
 * Orchestrates 4 phases of domain discovery:
 *   Phase 1: Scoping — quick scan to estimate scope and discover sub-directions
 *   Phase 2: Systematic Search — deep search across all 15 entity dimensions
 *   Phase 3: Relation Building — discover relations between entities
 *   Phase 4: Synthesis — generate overview summary and activity log
 *
 * Follows ResearchOrchestrator pattern: dedicated AgentEngine instance,
 * per-phase allowedTools, progress via callback.
 *
 * @module core/discovery/DomainDiscoveryEngine
 */

import type { AgentEngine } from '../agent/AgentEngine';
import type { ResearchDomain } from '../../types/discovery';
import domainEntityStore from './DomainEntityStore';
import domainManager from './DomainManager';
import { DiscoveryEvidenceArchiver } from './DiscoveryEvidenceArchiver';
import { buildIncrementalContext, syncToBrain } from './IncrementalAnalyzer';
import type { IncrementalContext } from './IncrementalAnalyzer';

export type MiningMode = 'quick-scan' | 'deep-mining';

export interface MiningOptions {
  miningMode?: MiningMode;
}

/** Evidence archiver tool names for Phase 2 deep-mining */
const DEEP_MINING_EXTRA_TOOLS = [
  'discover-add-evidence',
];

/** Generate a unique mining run ID (format: run_<timestamp>_<random>) */
function generateMiningRunId(): string {
  return `run_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

// ── Per-phase tool restrictions ───────────────────────────────────

const PHASE_ALLOWED_TOOLS: Record<string, string[]> = {
  scoping: [
    'discover-search-domain',
    'discover-get-domain-state',
    'discover-log-activity',
    'search-web',
    'search-online-papers',
    'search-library',
    'visit-webpage',
  ],

  'systematic-search': [
    // Discovery tools
    'discover-search-domain',
    'discover-extract-entities',
    'discover-add-entity',
    'discover-add-evidence',
    'check-entities-in-library',
    'discover-get-domain-state',
    'discover-search-entities',
    'discover-update-entity',
    'discover-log-activity',
    // Search tools
    'search-web',
    'search-online-papers',
    'search-library',
    'visit-webpage',
    'deep-search',
    // Read tools
    'get-item',
    'get-item-notes',
    'get-annotations',
    'get-pdf-text',
    'extract-paper-keywords',
    'extract-paper-references',
    'parse-pdf-to-markdown',
    // Import
    'import-article',
  ],

  'relation-building': [
    'discover-add-relation',
    'discover-search-entities',
    'discover-get-domain-state',
    'discover-update-entity',
    'discover-log-activity',
  ],

  synthesis: [
    'discover-get-domain-state',
    'discover-search-entities',
    'discover-log-activity',
  ],

  // Incremental mining phases
  'delta-search': [
    // Discovery tools
    'discover-search-domain',
    'discover-extract-entities',
    'discover-add-entity',
    'discover-add-evidence',
    'check-entities-in-library',
    'discover-get-domain-state',
    'discover-search-entities',
    'discover-update-entity',
    'discover-log-activity',
    // Search tools
    'search-web',
    'search-online-papers',
    'search-library',
    'visit-webpage',
    'deep-search',
    // Read tools
    'get-item',
    'get-item-notes',
    'get-annotations',
    'get-pdf-text',
    'extract-paper-keywords',
    'extract-paper-references',
    'parse-pdf-to-markdown',
    // Import
    'import-article',
  ],

  'gap-relations': [
    'discover-add-relation',
    'discover-search-entities',
    'discover-get-domain-state',
    'discover-update-entity',
    'discover-log-activity',
  ],

  'diff-synthesis': [
    'discover-get-domain-state',
    'discover-search-entities',
    'discover-log-activity',
  ],
};

// ── Phase prompts ──────────────────────────────────────────────────

function buildScopingPrompt(domain: ResearchDomain): string {
  const keywords = JSON.parse(domain.seed_keywords || '[]');
  return `## Domain Discovery — Phase 1: Scoping

**Domain ID**: ${domain.id}
You are exploring the research domain "${domain.name}".

**Seed Keywords**: ${keywords.join(', ') || '(none)'}
**Scope Notes**: ${domain.scope || '(none)'}

### Your Task
1. Use **discover-search-domain** to run initial searches with the seed keywords. Try 2-3 different query formulations to get broad coverage.
2. After gathering results, use **discover-log-activity** to record your findings as a scoping summary.
3. Estimate: approximately how many papers are published in this domain annually? What are the main sub-directions?

### Output Format
After completing searches, provide a structured scoping report with:
- Estimated annual paper volume
- 3-7 sub-directions or research themes identified
- Recommended scope adjustments (broader? narrower? specific aspects to focus on)

Do NOT add entities yet — that happens in Phase 2.`;
}

function buildSearchPrompt(domain: ResearchDomain): string {
  const keywords = JSON.parse(domain.seed_keywords || '[]');
  return `## Domain Discovery — Phase 2: Systematic Search

**Domain ID**: ${domain.id}
You are mining the research domain "${domain.name}".

**Context**: ${domain.scope || keywords.join(', ')}

### Your Task
Systematically discover entities across ALL 15 dimensions:

1. **researcher** — Key researchers, lab heads, rising stars
2. **journal** — Top journals, specialized venues
3. **technology** — Methods, tools, techniques, algorithms
4. **lab** — Research groups, labs, teams
5. **institution** — Universities, research institutes
6. **company** — Companies commercializing the technology
7. **conference** — Major conferences, workshops
8. **funding_agency** — Grant agencies, foundations
9. **dataset** — Key datasets, benchmarks
10. **opensource_project** — Open-source tools, repositories
11. **key_paper** — Landmark papers, highly-cited works
12. **patent** — Key patents, IP landscape
13. **standard** — Technical standards, protocols (ISO, IEEE, etc.)
14. **regulation** — Regulatory frameworks, compliance requirements
15. **grant** — Funding opportunities, grant programs

### Process
For each dimension:
1. Use **discover-search-domain** with targeted queries (e.g., "leading researchers in ${keywords[0] || domain.name}")
2. Analyze results and call **discover-add-entity** for each discovered entity
3. Use **check-entities-in-library** to see which entities are already in the user's Zotero library
4. Record important findings with **discover-log-activity**

Target: at least 3-5 entities per dimension. Quality over quantity — prefer well-verified entities with source URLs and type-specific metadata.`;
}

function buildRelationsPrompt(domain: ResearchDomain): string {
  return `## Domain Discovery — Phase 3: Relation Building

**Domain ID**: ${domain.id}
You are analyzing the entity graph for domain "${domain.name}".

### Your Task
Use **discover-search-entities** to review all entities discovered so far, then systematically add relations between them using **discover-add-relation**.

### Relation Types
- **works_at**: researcher → institution/lab/company
- **publishes_in**: researcher → journal/conference
- **uses_technology**: researcher/lab → technology
- **collaborates_with**: researcher ↔ researcher, lab ↔ lab
- **developed_by**: technology/dataset → researcher/lab/company
- **funded_by**: researcher/lab → funding_agency
- **presented_at**: key_paper → conference
- **affiliated_with**: lab → institution
- **competes_with**: technology ↔ technology, company ↔ company

### Process
1. First, use **discover-search-entities** to get the full list of entities grouped by type
2. For researchers: find their affiliations (works_at), publication venues (publishes_in), collaborators
3. For technologies: find who developed them, related tools
4. For key papers: link to conferences, authors, technologies
5. Record key discoveries with **discover-log-activity**

Add at least 10-20 relations to build a meaningful graph.`;
}

function buildSynthesisPrompt(domain: ResearchDomain): string {
  return `## Domain Discovery — Phase 4: Synthesis

**Domain ID**: ${domain.id}
You are completing the domain discovery for "${domain.name}".

### Your Task
Use **discover-get-domain-state** to review the full domain state, then:

1. Write a comprehensive **domain overview** summary (3-5 paragraphs) covering:
   - The research landscape
   - Key players (researchers, labs, institutions)
   - Dominant technologies and methods
   - Important publication venues
   - Emerging trends

2. Identify **reading gaps** — areas where the user might want to read more

3. Use **discover-log-activity** to record the completion milestone

### Output
Provide the final domain overview as your main response. Mention the total entity counts by dimension from the state data.`;
}

function buildIncrementalSearchPrompt(domain: ResearchDomain, ctx: IncrementalContext): string {
  const keywords = JSON.parse(domain.seed_keywords || '[]');
  const { existingEntitySummary, newBrainConcepts } = ctx;

  const gapSection = existingEntitySummary.emptyDimensions.length > 0
    ? `\n**Empty dimensions** (need entities): ${existingEntitySummary.emptyDimensions.join(', ')}`
    : '';
  const sparseSection = existingEntitySummary.sparseDimensions.length > 0
    ? `\n**Sparse dimensions** (need more entities): ${existingEntitySummary.sparseDimensions.join(', ')}`
    : '';
  const brainSection = newBrainConcepts.length > 0
    ? `\n\n### New Brain Knowledge (since last mining)\nThe following concepts were recently added to the user's Academic Brain:\n${newBrainConcepts.map(c => `- ${c}`).join('\n')}`
    : '';

  return `## Incremental Mining — Phase 1: Delta Search

**Domain ID**: ${domain.id}
**Domain**: "${domain.name}"
**Days since last mining**: ${ctx.daysSinceLastRun}

### Existing State
Total entities: ${existingEntitySummary.totalEntities}
${ctx.formattedEntitySummary}
${gapSection}${sparseSection}

### New Brain Knowledge
${brainSection || '(no new Brain concepts since last mining)'}

### Your Task
This is an INCREMENTAL update — the domain already has ${existingEntitySummary.totalEntities} entities. Focus on:
1. **Filling gaps**: Add entities to empty/sparse dimensions listed above
2. **Time-based updates**: Search for new papers, researchers, and developments in the last ${ctx.daysSinceLastRun} days
3. **Verification**: For entities that lack evidence, use **discover-add-evidence** to strengthen their provenance

### Process
For each dimension that needs attention:
1. Use **discover-search-domain** with targeted queries including recency hints (e.g., "${keywords[0] || domain.name} ${new Date().getFullYear()} recent")
2. Check if discovered entities already exist with **discover-search-entities**
3. Add only NEW entities with **discover-add-entity**
4. Record evidence with **discover-add-evidence**
5. Log findings with **discover-log-activity**

Do NOT re-discover entities that already exist. Focus on genuinely new findings.`;
}

function buildGapRelationsPrompt(domain: ResearchDomain): string {
  return `## Incremental Mining — Phase 2: Gap-Driven Relations

**Domain ID**: ${domain.id}
You are updating relations for domain "${domain.name}".

### Your Task
Use **discover-search-entities** to find recently added entities (those without many relations), then add meaningful relations between them and existing entities using **discover-add-relation**.

### Relation Types
- **works_at**: researcher → institution/lab/company
- **publishes_in**: researcher → journal/conference
- **uses_technology**: researcher/lab → technology
- **collaborates_with**: researcher ↔ researcher
- **developed_by**: technology/dataset → researcher/lab/company
- **funded_by**: researcher/lab → funding_agency
- **presented_at**: key_paper → conference
- **affiliated_with**: lab → institution
- **competes_with**: technology ↔ technology, company ↔ company

Focus on connecting NEW entities to the existing graph. Add 5-15 new relations.`;
}

function buildDiffSynthesisPrompt(domain: ResearchDomain): string {
  return `## Incremental Mining — Phase 3: Diff Synthesis

**Domain ID**: ${domain.id}
You are completing an incremental update for domain "${domain.name}".

### Your Task
Use **discover-get-domain-state** to review the current state, then write a **DIFF SUMMARY** (not a full overview):

1. **What changed**: List new entities added, new relations formed
2. **Trend shifts**: Any emerging trends noticed compared to existing entities
3. **Remaining gaps**: Dimensions still sparse or empty
4. **Recommendations**: What to focus on in the next incremental run

Use **discover-log-activity** to record the completion with title "Incremental update complete".

Keep the summary concise (2-3 paragraphs). This supplements the existing domain overview, not replaces it.`;
}

// ── Progress callback type ─────────────────────────────────────────

export type DiscoveryProgressCallback = (
  event: 'miningProgress' | 'miningComplete' | 'miningError',
  payload: {
    domainId: string;
    phase?: string;
    entitiesFound?: number;
    queriesRun?: number;
    entityCounts?: Record<string, number>;
    error?: string;
  },
) => void;

// ── Engine ──────────────────────────────────────────────────────────

export class DomainDiscoveryEngine {
  private agent: InstanceType<typeof import('../agent/AgentEngine').AgentEngine> | null = null;
  private cancelToken: { aborted: boolean } = { aborted: false };
  private onProgress: DiscoveryProgressCallback | null = null;
  private currentDomainId: string = '';
  private totalEntitiesFound = 0;
  private totalQueriesRun = 0;
  private seenToolIds = new Set<string>(); // deduplicate across onIteration calls
  private miningMode: MiningMode = 'quick-scan';
  private miningRunId: string = '';
  private archiver: DiscoveryEvidenceArchiver | null = null;
  /** Track recently added entity IDs for evidence linking */
  private recentEntityIds = new Map<string, number>(); // name → entityId

  async runDiscovery(
    domainId: string,
    onProgress: DiscoveryProgressCallback,
    options?: MiningOptions,
  ): Promise<void> {
    this.cancelToken = { aborted: false };
    this.totalEntitiesFound = 0;
    this.totalQueriesRun = 0;
    this.seenToolIds = new Set();
    this.onProgress = onProgress;
    this.currentDomainId = domainId;
    this.miningMode = options?.miningMode || 'quick-scan';
    this.miningRunId = generateMiningRunId();
    this.recentEntityIds = new Map();

    try {
      // Clear tool result cache so AI sees fresh data during mining
      const { default: toolResultCache } = await import('../cache/ToolResultCache');
      toolResultCache.clear();

      // Transition domain to mining status
      const domain = await domainManager.startMining(domainId);

      // Create evidence archiver
      this.archiver = new DiscoveryEvidenceArchiver(domainId, this.miningRunId);

      // Create mining run record
      await domainEntityStore.createMiningRun({
        id: this.miningRunId,
        domainId,
        runType: 'initial',
        mode: this.miningMode,
      });

      // Create dedicated AgentEngine instance (isolated from chat singleton)
      const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');
      this.agent = new AgentEngineClass();

      // ── Phase 1: Scoping ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('scoping', 0, 0);
      await this.executePhase('scoping', buildScopingPrompt(domain));
      if (this.archiver) await this.archiver.flush();

      // Update domain status after scoping
      const updatedDomain = await domainEntityStore.getDomain(domainId);

      // ── Phase 2: Systematic Search ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('systematic-search', this.totalEntitiesFound, this.totalQueriesRun);
      const searchPrompt = this.miningMode === 'deep-mining'
        ? await this.buildDeepSearchPrompt(updatedDomain!)
        : buildSearchPrompt(updatedDomain!);
      await this.executePhase('systematic-search', searchPrompt);
      if (this.archiver) await this.archiver.flush();

      // ── Phase 3: Relation Building ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('relation-building', this.totalEntitiesFound, this.totalQueriesRun);
      await this.executePhase('relation-building', buildRelationsPrompt(updatedDomain!));

      // ── Phase 4: Synthesis ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('synthesis', this.totalEntitiesFound, this.totalQueriesRun);
      await this.executePhase('synthesis', buildSynthesisPrompt(updatedDomain!));

      // Final flush and complete mining run
      if (this.archiver) {
        await this.archiver.flush();
        const evidenceCount = this.archiver.getEvidenceCount();
        await domainEntityStore.completeMiningRun(this.miningRunId, {
          entitiesFound: this.totalEntitiesFound,
          evidenceAdded: evidenceCount,
        });
      }

      // Update domain with mining run reference
      await domainEntityStore.updateDomain(domainId, {
        last_mining_run_id: this.miningRunId,
        last_mining_at: Date.now(),
      } as any);

      await domainEntityStore.updateDomainStatus(domainId, 'active');
      const entityCounts = await domainEntityStore.getDomainEntityCounts(domainId);
      onProgress('miningComplete', { domainId, entityCounts });

    } catch (e: any) {
      // Record error in mining run
      try {
        await domainEntityStore.completeMiningRun(this.miningRunId, { error: e.message || String(e) });
      } catch { /* best effort */ }

      if (this.cancelToken.aborted) {
        // Restore domain status on cancel — domain was active before mining started (C4)
        await domainEntityStore.updateDomainStatus(domainId, 'active').catch(() => {});
      } else {
        await domainEntityStore.updateDomainStatus(domainId, 'active');
        onProgress('miningError', { domainId, error: e.message || String(e) });
      }
    } finally {
      // Ensure archiver flushes even on cancellation
      if (this.archiver) {
        try { await this.archiver.flush(); } catch { /* best effort */ }
        this.archiver.cancel();
        this.archiver = null;
      }
      this.agent = null;
      this.onProgress = null;
    }
  }

  /** Build deep-mining search prompt with Brain context injection and evidence requirements */
  private async buildDeepSearchPrompt(domain: ResearchDomain): Promise<string> {
    const keywords = JSON.parse(domain.seed_keywords || '[]');
    let brainContext = '';
    try {
      const { default: brainContextBuilder } = await import('../brain/BrainContextBuilder');
      const ctx = await brainContextBuilder.build(keywords.join(' ') + ' ' + (domain.name || ''));
      if (ctx.valid) brainContext = ctx.formattedText;
    } catch { /* Brain context is optional */ }

    return `## Domain Discovery — Phase 2: Deep Mining

**Domain ID**: ${domain.id}
You are performing DEEP mining in the research domain "${domain.name}".

**Context**: ${domain.scope || keywords.join(', ')}

${brainContext}

### Deep Mining Protocol
This is deep-mining mode — you must verify each entity with multiple sources.

**Requirements:**
1. For each dimension, search with 2-3 different query formulations
2. For **key_paper** entities, you MUST use **get-pdf-text** to read the full paper content
3. Each entity must have at least 2 independent source verifications
4. After adding each entity, call **discover-add-evidence** to record the sources that support it
5. Cross-reference discovered entities against the user's Zotero library with **check-entities-in-library**

### Entity Dimensions (15 total)
1. **researcher** — Key researchers, lab heads, rising stars
2. **journal** — Top journals, specialized venues
3. **technology** — Methods, tools, techniques, algorithms
4. **lab** — Research groups, labs, teams
5. **institution** — Universities, research institutes
6. **company** — Companies commercializing the technology
7. **conference** — Major conferences, workshops
8. **funding_agency** — Grant agencies, foundations
9. **dataset** — Key datasets, benchmarks
10. **opensource_project** — Open-source tools, repositories
11. **key_paper** — Landmark papers, highly-cited works (MUST read full text)
12. **patent** — Key patents, IP landscape
13. **standard** — Technical standards, protocols (ISO, IEEE, etc.)
14. **regulation** — Regulatory frameworks, compliance requirements
15. **grant** — Funding opportunities, grant programs

### Process
For each dimension:
1. Use **discover-search-domain** with targeted queries
2. Analyze results with **discover-extract-entities**
3. Call **discover-add-entity** for each verified entity
4. Call **discover-add-evidence** for each source used
5. Use **check-entities-in-library** for cross-referencing
6. Record important findings with **discover-log-activity**

Target: 5+ well-verified entities per dimension with documented evidence.`;
  }

  /**
   * Run incremental discovery — 3-phase lightweight update.
   * Skips Scoping; injects existing entity state and Brain delta.
   */
  async runIncrementalDiscovery(
    domainId: string,
    onProgress: DiscoveryProgressCallback,
    options?: MiningOptions,
  ): Promise<void> {
    this.cancelToken = { aborted: false };
    this.totalEntitiesFound = 0;
    this.totalQueriesRun = 0;
    this.seenToolIds = new Set();
    this.onProgress = onProgress;
    this.currentDomainId = domainId;
    this.miningMode = options?.miningMode || 'quick-scan';
    this.miningRunId = generateMiningRunId();
    this.recentEntityIds = new Map();

    try {
      // Clear tool result cache
      const { default: toolResultCache } = await import('../cache/ToolResultCache');
      toolResultCache.clear();

      // Transition domain to mining status
      const domain = await domainManager.startMining(domainId);

      // Build incremental context — what's changed since last mining
      const incrementalCtx = await buildIncrementalContext(domain);

      // Create evidence archiver (lightweight for incremental)
      this.archiver = new DiscoveryEvidenceArchiver(domainId, this.miningRunId);

      // Create incremental mining run record
      await domainEntityStore.createMiningRun({
        id: this.miningRunId,
        domainId,
        runType: 'incremental',
        mode: this.miningMode,
      });

      // Create dedicated AgentEngine instance
      const { AgentEngine: AgentEngineClass } = await import('../agent/AgentEngine');
      this.agent = new AgentEngineClass();

      // ── Phase 1: Delta Search ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('delta-search', 0, 0);
      const deltaPrompt = buildIncrementalSearchPrompt(domain, incrementalCtx);
      await this.executePhase('delta-search', deltaPrompt);
      if (this.archiver) await this.archiver.flush();

      const updatedDomain = await domainEntityStore.getDomain(domainId);

      // ── Phase 2: Gap-Driven Relations ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('gap-relations', this.totalEntitiesFound, this.totalQueriesRun);
      await this.executePhase('gap-relations', buildGapRelationsPrompt(updatedDomain!));

      // ── Phase 3: Diff Synthesis ──
      if (this.cancelToken.aborted) return;
      this.reportProgress('diff-synthesis', this.totalEntitiesFound, this.totalQueriesRun);
      await this.executePhase('diff-synthesis', buildDiffSynthesisPrompt(updatedDomain!));

      // Final flush and complete mining run
      if (this.archiver) {
        await this.archiver.flush();
        const evidenceCount = this.archiver.getEvidenceCount();
        await domainEntityStore.completeMiningRun(this.miningRunId, {
          entitiesFound: this.totalEntitiesFound,
          evidenceAdded: evidenceCount,
        });
      }

      // Update domain with mining run reference
      await domainEntityStore.updateDomain(domainId, {
        last_mining_run_id: this.miningRunId,
        last_mining_at: Date.now(),
      } as any);

      // Sync new discoveries to Brain
      await syncToBrain(domainId, this.totalEntitiesFound);

      await domainEntityStore.updateDomainStatus(domainId, 'active');
      const entityCounts = await domainEntityStore.getDomainEntityCounts(domainId);
      onProgress('miningComplete', { domainId, entityCounts });

    } catch (e: any) {
      try {
        await domainEntityStore.completeMiningRun(this.miningRunId, { error: e.message || String(e) });
      } catch { /* best effort */ }

      if (this.cancelToken.aborted) {
        await domainEntityStore.updateDomainStatus(domainId, 'active').catch(() => {});
      } else {
        await domainEntityStore.updateDomainStatus(domainId, 'active');
        onProgress('miningError', { domainId, error: e.message || String(e) });
      }
    } finally {
      if (this.archiver) {
        try { await this.archiver.flush(); } catch { /* best effort */ }
        this.archiver.cancel();
        this.archiver = null;
      }
      this.agent = null;
      this.onProgress = null;
    }
  }

  cancel(): void {
    this.cancelToken.aborted = true;
    if (this.agent) {
      try { (this.agent as any).cancel?.(); } catch { /* ignore */ }
    }
  }

  private reportProgress(phase: string, entitiesFound: number, queriesRun: number): void {
    if (this.onProgress) {
      this.onProgress('miningProgress', {
        domainId: this.currentDomainId,
        phase,
        entitiesFound,
        queriesRun,
      });
    }
  }

  private async executePhase(
    phaseName: string,
    userMessage: string,
  ): Promise<void> {
    if (!this.agent) return;

    try {
      const domain = await domainEntityStore.getDomain(this.currentDomainId);

      const result = await this.agent.execute({
        message: userMessage,
        mode: 'agent',
        soulId: this.currentDomainId,
        customInstructions: `You are a research domain mining agent. Your task is to systematically discover and catalog entities (researchers, journals, technologies, labs, etc.) in the domain "${domain?.name || this.currentDomainId}".

Current phase: ${phaseName}.
Use ONLY the tools provided to you (listed in allowedTools). Do NOT use any other tools.
For each discovery, use discover-add-entity to persist it.
Be thorough but focused. Quality over quantity.`,
        allowedTools: PHASE_ALLOWED_TOOLS[phaseName] || [],
        idleTimeoutMs: 10 * 60 * 1000,
        preserveCancel: true,
        disableForceSynthesis: true,
        onToolApproval: (_skillId: string, _argsSummary: string, approvalId: string) => {
          // Auto-approve all tool calls in discovery mode
          if (this.agent) {
            (this.agent as any).resolveApproval?.(approvalId, 'allow_session');
          }
        },
        onIteration: (_iteration: number, info: { status: string; tools?: any[] }) => {
          if (info.status === 'executing' && info.tools) {
            const currentEntityIds = [...this.recentEntityIds.values()];

            for (const tool of info.tools) {
              // Count search-type tools as queries (executed at least once)
              if (tool.success === true && !this.seenToolIds.has(tool.name)) {
                if (tool.name === 'discover-search-domain' || tool.name === 'search-web' ||
                    tool.name === 'search-online-papers' || tool.name === 'deep-search') {
                  this.seenToolIds.add(tool.name);
                  this.totalQueriesRun++;
                }
              }
              // Count successfully added entities (dedup by name)
              if (tool.name === 'discover-add-entity' && tool.success === true) {
                try {
                  const args = typeof tool.arguments === 'string'
                    ? JSON.parse(tool.arguments)
                    : (tool.arguments || {});
                  const key = `entity:${args.name}`;
                  if (!this.seenToolIds.has(key)) {
                    this.seenToolIds.add(key);
                    this.totalEntitiesFound++;
                    // Track entity ID for evidence linking
                    const result = tool.result;
                    if (result?.entity?.id) {
                      this.recentEntityIds.set(args.name, result.entity.id);
                    }
                  }
                } catch { /* skip malformed args */ }
              }

              // Archive evidence in deep-mining mode
              if (this.archiver && this.miningMode === 'deep-mining') {
                try {
                  const args = typeof tool.arguments === 'string'
                    ? JSON.parse(tool.arguments)
                    : (tool.arguments || {});
                  this.archiver.archiveIfNeeded(
                    tool.name, args, tool.result, tool.success === true,
                    currentEntityIds,
                  );
                } catch { /* evidence archival is best-effort */ }
              }

              // Brain learning: import-article succeeded → trigger auto-extraction
              if (tool.name === 'import-article' && tool.success === true) {
                try {
                  const args = typeof tool.arguments === 'string'
                    ? JSON.parse(tool.arguments)
                    : (tool.arguments || {});
                  const itemId = args?.itemId || args?.item_id;
                  if (itemId) {
                    // Fire-and-forget, don't block mining
                    import('../brain/BrainTriggers').then(({ default: brainTriggers }) => {
                      brainTriggers.processItemAuto(itemId).catch(() => {});
                    }).catch(() => {});
                  }
                } catch { /* best effort */ }
              }
            }
          }
          this.reportProgress(phaseName, this.totalEntitiesFound, this.totalQueriesRun);
        },
      });

      // Check for error or cancellation
      if (result.cancelled) {
        this.cancelToken.aborted = true;
      }
      if (result.error && !this.cancelToken.aborted) {
        // Log but don't abort — continue to next phase
        domainEntityStore.addActivity({
          domainId: this.currentDomainId,
          activityType: 'error',
          title: `Phase ${phaseName} had warnings`,
          description: result.error,
          importance: 'low',
        });
      }
    } catch (e: any) {
      if (!this.cancelToken.aborted) {
        throw e;
      }
    }
  }
}

export default DomainDiscoveryEngine;