/** discovery skill handlers — domain mining entity operations. */

import type { EntityType } from "../../../../types/discovery";

const handlers = {

  // ── Search Domain ───────────────────────────────────────────

  async discoverSearchDomain(args: {
    domainId: string;
    query: string;
    maxResults?: number;
  }): Promise<{
    success: boolean;
    results: Array<{ title: string; abstract: string; url: string; snippet: string }>;
    totalFound: number;
  }> {
    try {
      const { default: store } = await import("../../../discovery/DomainEntityStore");
      const domain = await store.getDomain(args.domainId);
      if (!domain) return { success: false, results: [], totalFound: 0 };

      let keywords: string[] = [];
      try { keywords = JSON.parse(domain.seed_keywords || '[]'); } catch { /* use empty */ }

      // Build search query from domain keywords + user query
      const searchQuery = `${keywords.slice(0, 3).join(' ')} ${args.query}`.trim();
      const maxResults = args.maxResults || 15;

      // Use existing search pipeline
      const { runSearchPipeline } = await import("../../../search/SearchPipeline");
      const result = await runSearchPipeline({
        query: searchQuery,
        maxRounds: 1,
        maxResultsPerRound: maxResults,
        maxTotalResults: maxResults,
        scoreThreshold: 30,
        aiWeight: 0.7,
      });

      const formatted = (result.papers || []).map((r: any) => ({
        title: r.title || '',
        abstract: r.abstract || r.snippet || '',
        url: r.url || '',
        snippet: r.snippet || r.abstract || '',
      }));

      return { success: true, results: formatted, totalFound: formatted.length };
    } catch (e: any) {
      return { success: false, results: [], totalFound: 0 };
    }
  },

  // ── Extract Entities ───────────────────────────────────────

  async discoverExtractEntities(args: {
    domainId: string;
    searchResults: Array<{ title: string; abstract: string; url: string; snippet: string }>;
  }): Promise<{
    success: boolean;
    entities: Array<{
      entityType: EntityType;
      name: string;
      description: string;
      metadata: Record<string, any>;
      confidence: number;
    }>;
  }> {
    try {
      // This is a pass-through for the Agent's AI-powered extraction.
      // The agent itself will analyze searchResults using its LLM and
      // call discover-add-entity for each extracted entity.
      // We return the raw results so the agent can process them.
      return {
        success: true,
        entities: [], // Agent fills this via its own LLM analysis
      };
    } catch (e: any) {
      return { success: false, entities: [] };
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
  }): Promise<{ success: boolean; entity?: any; error?: string }> {
    try {
      const { default: store } = await import("../../../discovery/DomainEntityStore");

      // Check for existing entity with same type+name+domain
      const existing = await store.searchEntities(args.domainId, args.name);
      const duplicate = existing.find(
        e => e.entity_type === args.entityType && e.name.toLowerCase() === args.name.toLowerCase()
      );
      if (duplicate) {
        // Update existing entity if new info has higher confidence
        if ((args.confidence || 0.8) > duplicate.confidence) {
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
        relatedItemIds: [],
      });

      // Update confidence and source if provided
      if (args.confidence || args.sourceUrls) {
        const patch: any = {};
        if (args.confidence) patch.confidence = args.confidence;
        if (args.sourceUrls) patch.source_urls = JSON.stringify(args.sourceUrls);
        patch.source = 'ai';
        await store.updateEntity(entity.id, patch);
      }

      return { success: true, entity };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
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
      const { default: store } = await import("../../../discovery/DomainEntityStore");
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
      return { success: false, error: e.message || String(e) };
    }
  },

  // ── Check Library ──────────────────────────────────────────

  async discoverCheckLibrary(args: {
    entityNames: string[];
    entityType?: string;
  }): Promise<{ success: boolean; results: Array<{ name: string; itemIds: number[]; isInLibrary: boolean }> }> {
    try {
      const { default: store } = await import("../../../discovery/DomainEntityStore");
      const results = await store.checkLibrary(args.entityNames, args.entityType as EntityType);
      return { success: true, results };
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
      const { default: store } = await import("../../../discovery/DomainEntityStore");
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
      return { success: false, error: e.message || String(e) };
    }
  },

  // ── Search Entities ────────────────────────────────────────

  async discoverSearchEntities(args: {
    domainId: string;
    query: string;
    entityType?: string;
  }): Promise<{ success: boolean; entities: any[] }> {
    try {
      const { default: store } = await import("../../../discovery/DomainEntityStore");
      const entities = await store.searchEntities(args.domainId, args.query);
      let results = entities;
      if (args.entityType) {
        results = entities.filter(e => e.entity_type === args.entityType);
      }
      return { success: true, entities: results };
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
  }): Promise<{ success: boolean; error?: string }> {
    try {
      const { default: store } = await import("../../../discovery/DomainEntityStore");
      const patch: any = {};
      if (args.description !== undefined) patch.description = args.description;
      if (args.metadata !== undefined) patch.metadata = JSON.stringify(args.metadata);
      if (args.confidence !== undefined) patch.confidence = args.confidence;
      if (args.relevanceScore !== undefined) patch.relevance_score = args.relevanceScore;
      if (args.isInLibrary !== undefined) patch.is_in_library = args.isInLibrary ? 1 : 0;

      await store.updateEntity(args.entityId, patch);
      return { success: true };
    } catch (e: any) {
      return { success: false, error: e.message || String(e) };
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
      const { default: store } = await import("../../../discovery/DomainEntityStore");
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
      return { success: false, error: e.message || String(e) };
    }
  },
};

export default handlers;