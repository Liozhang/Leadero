/** discovery skill handlers — domain mining entity operations. */

import type { EntityType } from "../../../../../types/discovery";
import type { EntityEvidence } from "../../../../../types/discovery";
import { DEFAULT_AI_WEIGHT } from "../../../../../utils/constants";
import { toErrorMessage } from "../../../../../utils/error";

function slugify(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);
}

// ── Unified tracking integration (T15) ─────────────────────────────
// Domain Discovery produces entities with its own EntityType taxonomy; unified
// tracking uses a narrower EntityKind. Resolvable kinds: person (ORCID/OpenAlex),
// organization (OpenAlex institutions), venue (OpenAlex sources). Methods and
// theories have no stable per-entity external id, so they are NOT auto-resolved.

/** Domain EntityType values that map to a trackable unified EntityKind. */
const TRACKABLE_PERSON_TYPES = new Set([
  'researcher', 'person', 'author',
]);
const TRACKABLE_ORG_TYPES = new Set([
  'institution', 'organization', 'lab', 'company', 'funding_agency',
]);
const TRACKABLE_VENUE_TYPES = new Set([
  'venue', 'journal', 'conference',
]);

function isTrackableKind(entityType: EntityType): boolean {
  return (
    TRACKABLE_PERSON_TYPES.has(entityType) ||
    TRACKABLE_ORG_TYPES.has(entityType) ||
    TRACKABLE_VENUE_TYPES.has(entityType)
  );
}

function mapEntityTypeToKind(
  entityType: EntityType,
): 'person' | 'organization' | 'venue' {
  if (TRACKABLE_ORG_TYPES.has(entityType)) return 'organization';
  if (TRACKABLE_VENUE_TYPES.has(entityType)) return 'venue';
  return 'person';
}

const handlers = {

  // ── Search Domain ───────────────────────────────────────────

  async discoverSearchDomain(args: {
    domainId: string;
    query: string;
    maxResults?: number;
    /** Passed through from toolExecutor; when the engine is cancelled this
     *  signal fires so we can abort the search pipeline instead of hanging. */
    signal?: AbortSignal;
  }): Promise<{
    success: boolean;
    results: Array<{ title: string; abstract: string; url: string; snippet: string }>;
    totalFound: number;
  }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const domain = await store.getDomain(args.domainId);
      if (!domain) return { success: false, results: [], totalFound: 0 };

      let keywords: string[] = [];
      try { keywords = JSON.parse(domain.seed_keywords || '[]'); } catch { /* use empty */ }

      // Build search query from domain keywords + user query
      const searchQuery = `${keywords.slice(0, 3).join(' ')} ${args.query}`.trim();
      const maxResults = args.maxResults || 15;

      // Use existing search pipeline — forward the engine's cancel signal so
      // SearchPipeline.checkAbort() can terminate the run on user stop.
      const { runSearchPipeline } = await import("../../../../search/SearchPipeline");
      const result = await runSearchPipeline({
        query: searchQuery,
        maxRounds: 1,
        maxResultsPerRound: maxResults,
        maxTotalResults: maxResults,
        scoreThreshold: 30,
        aiWeight: DEFAULT_AI_WEIGHT,
        abortSignal: args.signal,
      });

      const formatted = (result.papers || []).map((r: any) => ({
        title: r.title || '',
        abstract: r.abstract || r.snippet || '',
        url: r.url || '',
        snippet: r.snippet || r.abstract || '',
      }));

      return { success: true, results: formatted, totalFound: formatted.length };
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      return { success: false, results: [], totalFound: 0 };
    }
  },

  // ── Extract Entities ───────────────────────────────────────

  async discoverExtractEntities(args: {
    searchResults: Array<{ title: string; abstract: string; url: string; snippet: string }>;
  }): Promise<{
    success: boolean;
    summary: string;
    hintCount: number;
  }> {
    try {
      if (!args.searchResults || args.searchResults.length === 0) {
        return { success: true, summary: 'No search results to analyze.', hintCount: 0 };
      }
      // Analyze the search results to produce a structured summary
      // that helps the agent quickly identify entities.
      const papers = args.searchResults.filter(r => r.title);
      const summaries = papers.slice(0, 20).map((r, i) =>
        `[${i + 1}] "${r.title}"${r.url ? ` (${r.url})` : ''}\n${(r.abstract || r.snippet || '').slice(0, 300)}`
      );
      const summary = `Analyzed ${papers.length} results. Key findings:\n${summaries.join('\n\n')}`;
      return { success: true, summary, hintCount: papers.length };
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      return { success: false, summary: '', hintCount: 0 };
    }
  },

  // ── Add Entity ─────────────────────────────────────────────

  async discoverAddEntity(args: {
    domainId: string;
    entityType: EntityType;
    name: string;
    description: string;
    metadata?: Record<string, any>;
    confidence?: number;
    sourceUrls?: string[];
    aliases?: string[];
    relatedItemIds?: number[];
  }): Promise<{ success: boolean; entity?: any; error?: string }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");

      // Check for existing entity with same type+name+domain
      const existing = await store.searchEntities(args.domainId, args.name);
      const duplicate = existing.find(
        e => e.entity_type === args.entityType && e.name.toLowerCase() === args.name.toLowerCase()
      );
      if (duplicate) {
        // Update existing entity if new info has higher confidence
        if ((args.confidence ?? 0.8) > duplicate.confidence) {
          await store.updateEntity(duplicate.id, {
            description: args.description || duplicate.description,
            confidence: args.confidence ?? 0.8,
          });
        }
        return { success: true, entity: duplicate };
      }

      const entity = await store.addEntity({
        domainId: args.domainId,
        entityType: args.entityType,
        name: args.name,
        description: args.description,
        metadata: args.metadata || {},
        aliases: args.aliases || [],
        relatedItemIds: args.relatedItemIds ?? [],
        source: 'ai',
      });

      // Patch optional fields if provided
      if (args.confidence || args.sourceUrls) {
        const patch: any = {};
        if (args.confidence) patch.confidence = args.confidence;
        if (args.sourceUrls) patch.source_urls = JSON.stringify(args.sourceUrls);
        await store.updateEntity(entity.id, patch);
      }

      // T15: async-trigger unified tracking ID resolution for newly discovered
      // entities. Fire-and-forget — never blocks discovery, never throws into it.
      // Maps the domain EntityType to a unified EntityKind; only trackable kinds
      // (person/organization) proceed, since methods/theories have no external id.
      if (isTrackableKind(args.entityType)) {
        (async () => {
          try {
            const { resolveEntity } = await import("../../../../tracking/registry/resolvers/resolveEntity");
            const { default: trackingEntityStore } = await import("../../../../tracking/EntityStore");
            const kind = mapEntityTypeToKind(args.entityType);
            // Upsert into the unified entity table (links to domain entity by name).
            const unified = await trackingEntityStore.upsert({
              kind,
              name: args.name,
              metadata: { domainEntityId: entity.id, sourceUrls: args.sourceUrls, aliases: args.aliases },
              source: 'resolver',
            });
            const resolved = await resolveEntity(unified);
            if (resolved.strategies.length > 0) {
              for (const strat of resolved.strategies) {
                await trackingEntityStore.addStrategy(unified.id, strat);
              }
              // Only set active if at least one strategy is enabled (high confidence).
              if (resolved.autoEnable) {
                await trackingEntityStore.setStatus(unified.id, 'active');
              }
              // #11: Write resolved IDs back to entity metadata.tracking so that
              // backends can use them as fallbacks (e.g. OrcidBackend reads
              // metadata.tracking.openalexId when ORCID returns no works).
              if (resolved.bestMatch) {
                const trackingMeta: Record<string, string> = {};
                // bestMatch.source tells us which resolver won (e.g. 'openalex_author').
                if (resolved.bestMatch.source === 'openalex_author') {
                  trackingMeta.openalexId = resolved.bestMatch.identifier;
                }
                // ORCID may appear as a secondary identifier in bestMatch's
                // sibling strategies; collect it from the strategies list.
                const orcidStrat = resolved.strategies.find(s => s.source === 'orcid');
                if (orcidStrat) trackingMeta.orcid = orcidStrat.identifier;
                if (Object.keys(trackingMeta).length > 0) {
                  await trackingEntityStore.mergeMetadata(unified.id, { tracking: trackingMeta });
                }
              }
              Zotero.debug(`[Leadero] discoverAddEntity: resolved ${args.name} → ${resolved.strategies.length} strategy(s), autoEnable=${resolved.autoEnable}`);
            }
          } catch (e) {
            Zotero.debug(`[Leadero] discoverAddEntity: tracking resolve failed (non-blocking): ${e}`);
          }
        })();
      }

      return { success: true, entity };

    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Add Relation ───────────────────────────────────────────

  async discoverAddRelation(args: {
    domainId: string;
    sourceType: EntityType;
    sourceName: string;
    targetType: EntityType;
    targetName: string;
    relationType: string;
    strength?: number;
    evidence?: string;
  }): Promise<{ success: boolean; relation?: any; error?: string }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const relation = await store.addRelation({
        domainId: args.domainId,
        sourceType: args.sourceType,
        sourceName: args.sourceName,
        targetType: args.targetType,
        targetName: args.targetName,
        relationType: args.relationType,
        strength: args.strength,
        evidence: args.evidence,
      });
      return { success: true, relation };
     
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Check Library ──────────────────────────────────────────

  async checkEntitiesInLibrary(args: {
    entityNames: string[];
    entityType?: string;
  }): Promise<{ success: boolean; results: Array<{ name: string; itemIds: number[]; isInLibrary: boolean }> }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const results = await store.checkLibrary(args.entityNames, args.entityType as EntityType);
      return { success: true, results };
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      return { success: false, results: [] };
    }
  },

  // ── Get Domain State ───────────────────────────────────────

  async discoverGetDomainState(args: {
    domainId: string;
  }): Promise<{
    success: boolean;
    domain?: any;
    entityCounts?: Record<string, number>;
    recentActivities?: any[];
    error?: string;
  }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const domain = await store.getDomain(args.domainId);
      if (!domain) return { success: false, error: `Domain ${args.domainId} not found` };

      const [entityCounts, activities] = await Promise.all([
        store.getDomainEntityCounts(args.domainId),
        store.getActivities(args.domainId, 1, 10),
      ]);

      return {
        success: true,
        domain,
        entityCounts,
        recentActivities: activities.items,
      };
     
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Search Entities ────────────────────────────────────────

  async discoverSearchEntities(args: {
    domainId: string;
    query: string;
    entityType?: string;
  }): Promise<{ success: boolean; entities: any[] }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const entities = await store.searchEntities(args.domainId, args.query);
      let results = entities;
      if (args.entityType) {
        results = entities.filter(e => e.entity_type === args.entityType);
      }
      return { success: true, entities: results };
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    } catch (e: any) {
      return { success: false, entities: [] };
    }
  },

  // ── Update Entity ──────────────────────────────────────────

  async discoverUpdateEntity(args: {
    entityId: number;
    description?: string;
    metadata?: Record<string, any>;
    confidence?: number;
    relevanceScore?: number;
    isInLibrary?: boolean;
    relatedItemIds?: number[];
  }): Promise<{ success: boolean; error?: string }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const patch: any = {};
      if (args.description !== undefined) patch.description = args.description;
      if (args.metadata !== undefined) patch.metadata = JSON.stringify(args.metadata);
      if (args.confidence !== undefined) patch.confidence = args.confidence;
      if (args.relevanceScore !== undefined) patch.relevance_score = args.relevanceScore;
      if (args.isInLibrary !== undefined) patch.is_in_library = args.isInLibrary ? 1 : 0;
      if (args.relatedItemIds !== undefined) patch.related_item_ids = JSON.stringify(args.relatedItemIds);

      await store.updateEntity(args.entityId, patch);
      return { success: true };
     
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Add Evidence ───────────────────────────────────────────

  async discoverAddEvidence(args: {
    entityId: number;
    evidenceType: string;
    source: string;
    title: string;
    excerpt?: string;
    confidence?: string;
    parentItemId?: number;
    miningRunId?: string;
  }): Promise<{ success: boolean; evidence?: EntityEvidence; error?: string }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");

      // Verify entity exists
      const entity = await store.getEntity(args.entityId);
      if (!entity) {
        return { success: false, error: `Entity ${args.entityId} not found` };
      }

      const evidence = await store.addEvidence({
        entityId: args.entityId,
        domainId: entity.domain_id,
        evidenceType: args.evidenceType as EntityEvidence['evidence_type'],
        source: args.source,
        title: args.title,
        excerpt: args.excerpt,
        confidence: args.confidence ?? 'medium',
        parentItemId: args.parentItemId,
        miningRunId: args.miningRunId,
      });

      return { success: true, evidence };
     
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Suggest Merges ───────────────────────────────────────────

  async discoverSuggestMerges(args: {
    domainId: string;
    minSimilarity?: number;
  }): Promise<{ success: boolean; candidates?: any[]; error?: string }> {
    try {
      const { suggestMerges } = await import("../../../../discovery/EntityMerger");
      const candidates = await suggestMerges(args.domainId, args.minSimilarity || 0.6);
      return { success: true, candidates };
     
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Log Activity ───────────────────────────────────────────

  async discoverLogActivity(args: {
    domainId: string;
    activityType: string;
    title: string;
    description?: string;
    importance?: string;
    relatedEntityIds?: number[];
  }): Promise<{ success: boolean; activity?: any; error?: string }> {
    try {
      const { default: store } = await import("../../../../discovery/DomainEntityStore");
      const activity = await store.addActivity({
        domainId: args.domainId,
        activityType: args.activityType,
        title: args.title,
        description: args.description,
        importance: args.importance || 'medium',
        relatedEntityIds: args.relatedEntityIds || [],
      });
      return { success: true, activity };
     
    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },

  // ── Propose Dimension ─────────────────────────────────────────

  async discoverProposeDimension(args: {
    label: string;
    suggestedEntityType: string;
    sampleQuery: string;
    subTypes?: string[];
    rationale?: string;
    domainId?: string;
    _domainId?: string;
  }): Promise<{ success: boolean; dimension?: any; persisted?: boolean; error?: string }> {
    try {
      const { default: registry } = await import("../../../../pipeline/DimensionRegistry");
      const proposal = {
        id: slugify(args.label),
        label: args.label,
        suggestedEntityType: args.suggestedEntityType,
        sampleQuery: args.sampleQuery,
        priority: 2 as const,
        subTypes: args.subTypes,
        rationale: args.rationale,
        origin: 'ai-discovered' as const,
      };
      // domainId: documented param, or injected by the research-project
      // pipeline via the _domainId convention. Without a domain the proposal
      // is returned but NOT persisted — reported honestly via `persisted`.
      const domainId = args.domainId || args._domainId || '';
      if (domainId) {
        await registry.mergeAndSave(domainId, [proposal]);
      }
      return { success: true, dimension: proposal, persisted: !!domainId };

    } catch (e: any) {
      return { success: false, error: toErrorMessage(e) };
    }
  },
};

export default handlers;