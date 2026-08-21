/**
 * IncrementalAnalyzer — Analyzes domain state for incremental mining.
 *
 * Computes what has changed since the last mining run and builds context
 * for the AI agent to perform targeted incremental discovery.
 *
 * Three analysis strategies:
 *   1. Time-based: search for new papers/entities since last_mining_at
 *   2. Entity gap: identify empty/sparse dimensions
 *   3. Brain knowledge delta: new Brain concepts added since last mining
 *
 * Also handles Discovery → Brain sync after incremental mining completes.
 *
 * @module core/discovery/IncrementalAnalyzer
 */

import type { ResearchDomain, EntityType } from '../../types/discovery';
import domainEntityStore from './DomainEntityStore';
import { getPref } from '../../utils/prefs';

/**
 * Dimension types for gap analysis.
 * Tries DimensionRegistry for per-domain config; falls back to 7 base types.
 */
async function getDimensionTypes(domainId: string): Promise<string[]> {
  try {
    const { default: registry } = await import('../pipeline/DimensionRegistry');
    return await registry.getDimensionTypes(domainId);
  } catch (e) {
    Zotero.debug("[Leadero] IncrementalAnalyzer: " + e);
    // DimensionRegistry or DB not ready — use base types as fallback
    return ['person', 'organization', 'venue', 'work', 'method', 'funding', 'policy'];
  }
}

/** Legacy fallback dimension list (for backward compat with existing data) */
const LEGACY_DIMENSIONS: EntityType[] = [
  'researcher', 'journal', 'technology', 'lab', 'institution',
  'company', 'conference', 'funding_agency', 'dataset',
  'opensource_project', 'key_paper', 'patent', 'standard',
  'regulation', 'grant',
];

/** Dimensions considered "sparse" if entity count is below threshold */
const SPARSE_THRESHOLD = 2;

/** Max chars budget for entity summary injection (~1250 tokens at 4 chars/token) */
const MAX_ENTITY_SUMMARY_CHARS = 5000;

export interface IncrementalContext {
  lastMiningAt: number;
  daysSinceLastRun: number;
  existingEntitySummary: {
    totalEntities: number;
    countsByType: Record<string, number>;
    emptyDimensions: EntityType[];
    sparseDimensions: EntityType[];
    needsDeepVerification: number[];  // entity IDs with no evidence
  };
  newBrainConcepts: string[];
  formattedEntitySummary: string;
}

/**
 * Build incremental context for a domain.
 * Gathers existing entity state, identifies gaps, and fetches new Brain concepts.
 */
export async function buildIncrementalContext(domain: ResearchDomain): Promise<IncrementalContext> {
  const _config = JSON.parse(domain.config || '{}') || {};
  const lastMiningAt = domain.last_mining_at || domain.created_at;
  const daysSinceLastRun = Math.max(1, Math.floor((Date.now() - lastMiningAt) / (1000 * 60 * 60 * 24)));

  // Gather entity counts by type
  const countsByType = await domainEntityStore.getDomainEntityCounts(domain.id);
  const totalEntities = Object.values(countsByType).reduce((sum, n) => sum + n, 0);

  // Load dimension types from registry (dynamic per-domain) + legacy fallback
  const dimTypes = await getDimensionTypes(domain.id);
  const allDimsToCheck = [...new Set([...dimTypes, ...LEGACY_DIMENSIONS])] as EntityType[];

  // Identify empty and sparse dimensions
  const emptyDimensions: EntityType[] = [];
  const sparseDimensions: EntityType[] = [];
  for (const dim of allDimsToCheck) {
    const count = countsByType[dim] ?? 0;
    if (count === 0) {
      emptyDimensions.push(dim);
    } else if (count < SPARSE_THRESHOLD) {
      sparseDimensions.push(dim);
    }
  }

  // Identify entities that need deep verification (no evidence — e.g. quick-scan → deep-mining switch)
  // M9: batch query instead of N+1 per-entity SELECTs.
  const needsDeepVerification: number[] = [];
  try {
    const { default: store } = await import('./DomainEntityStore');
    const allEntities = await store.getEntities(domain.id, undefined, 1, 200);
    const entityIds = allEntities.items.map(e => e.id);
    if (entityIds.length > 0) {
      const evidencedIds = await store.getEntitiesWithEvidence(entityIds);
      const evidencedSet = new Set(evidencedIds);
      for (const id of entityIds) {
        if (!evidencedSet.has(id)) needsDeepVerification.push(id);
      }
    }
  } catch (e) {     Zotero.debug("[Leadero] IncrementalAnalyzer: " + e);  /* best effort */ }

  // New Brain concepts since last mining
  const newBrainConcepts: string[] = [];
  if (getPref('brain.enabled')) {
    try {
      const { default: brainStore } = await import('../brain/AcademicBrainStore');
      // Use dateFrom filter for efficient server-side time range query
      const result = await brainStore.searchKnowledge('', {
        showHidden: false,
        dateFrom: lastMiningAt,
      }, 1, 20);
      if (result?.items) {
        for (const item of result.items) {
          newBrainConcepts.push(item.concept);
        }
      }
    } catch (e) {       Zotero.debug("[Leadero] IncrementalAnalyzer: " + e);  /* Brain context is optional */ }
  }

  // Build formatted entity summary (compact: type + name only)
  const formattedEntitySummary = await buildEntitySummary(domain.id, countsByType, totalEntities, allDimsToCheck);

  return {
    lastMiningAt,
    daysSinceLastRun,
    existingEntitySummary: {
      totalEntities,
      countsByType,
      emptyDimensions,
      sparseDimensions,
      needsDeepVerification,
    },
    newBrainConcepts,
    formattedEntitySummary,
  };
}

/**
 * Build a compact entity summary for prompt injection.
 * Format: one line per entity — "[type] name (~60 chars each).
 */
async function buildEntitySummary(
  domainId: string,
  countsByType: Record<string, number>,
  totalEntities: number,
  dimTypes: EntityType[],
): Promise<string> {
  if (totalEntities === 0) return '(no existing entities)';

  // For large domains, only include a sample per type
  const lines: string[] = [];
  const maxPerType = totalEntities > 200 ? 5 : 20;

  for (const dim of dimTypes) {
    const count = countsByType[dim] ?? 0;
    if (count === 0) continue;

    try {
      const entities = await domainEntityStore.getEntities(domainId, dim, 1, maxPerType);
      const names = entities.items.map(e => e.name).join(', ');
      lines.push(`**${dim}** (${count} total): ${names}`);
    } catch (e) {       Zotero.debug("[Leadero] IncrementalAnalyzer: " + e);  /* skip */ }

    // Check if we're exceeding the budget
    if (lines.join('\n').length > MAX_ENTITY_SUMMARY_CHARS) break;
  }

  return lines.join('\n') || '(no existing entities)';
}

/**
 * Sync Discovery findings back to Academic Brain.
 * Writes new concepts discovered during mining as Brain knowledge entries.
 * Marked with source='discovery' for easy cleanup.
 *
 * M4: takes only the entities added in this mining run (newEntityCount)
 * instead of always fetching the latest 20 by updated_at, which mixed
 * pre-existing entities into the sync on small incremental runs.
 * H10: domain field uses the domain's name (the brain knowledge domain
 * semantics — academic field/topic) instead of entity.entity_type, which
 * collided with Brain's domain column meaning. aliases include keywords
 * derived from entity_type + name to preserve searchability.
 */
export async function syncToBrain(
  domainId: string,
  newEntityCount: number,
): Promise<void> {
  if (!getPref('brain.enabled') || newEntityCount <= 0) return;

  let domainName: string | undefined;
  try {
    const domain = await domainEntityStore.getDomain(domainId);
    domainName = domain?.name;
  } catch (e) {
    Zotero.debug(`[Leadero] syncToBrain: getDomain failed: ${e}`);
  }

  try {
    const { default: brainStore } = await import('../brain/AcademicBrainStore');

    // M4: fetch only the entities newly added in this mining run.
    // Sort by created_at DESC so the most recent discoveries are synced
    // when newEntityCount exceeds what's actually persistable.
    const pageSize = Math.max(1, Math.min(newEntityCount, 500));
    const recentEntities = await domainEntityStore.getEntities(
      domainId,
      undefined,
      1,
      pageSize,
      // created_at DESC — see getEntities orderBy mapping; absent from the
      // explicit branches, it falls through to the default 'updated_at DESC'.
      // To get created_at ordering we pass a sentinel the switch recognises.
      'created_at',
    );

    for (const entity of recentEntities.items) {
      // Skip if this concept already exists in Brain (exact match via rowToKnowledge check)
      // Use a specific search to avoid fuzzy LIKE matching missing partial matches
      try {
        const exactRows = await brainStore.searchKnowledge(entity.name, {
          showHidden: false,
          domain: domainName,
        }, 1, 5);
        if (exactRows?.total && exactRows.total > 0) {
          // Verify it's an exact match, not a partial LIKE hit
          const match = exactRows.items.find(
            (c: any) => c.concept === entity.name && c.domain === domainName,
          );
          if (match) continue;
        }
      } catch (e) {
        Zotero.debug(`[Leadero] syncToBrain: searchKnowledge failed for "${entity.name}": ${e}`);
      }

      // Build keyword list from entity_type + name so the concept remains
      // searchable by its original type even though the Brain domain field
      // now carries the academic domain name (H10).
      const keywords: string[] = [entity.entity_type];
      if (entity.name && entity.name.length > 0) keywords.push(entity.name);
      // Merge any pre-existing aliases stored on the entity
      try {
        const aliases = typeof entity.aliases === 'string'
          ? JSON.parse(entity.aliases)
          : (entity.aliases as unknown as string[] | null);
        if (Array.isArray(aliases)) {
          for (const a of aliases) {
            if (typeof a === 'string' && a.trim() && !keywords.includes(a)) keywords.push(a);
          }
        }
      } catch (e) {         Zotero.debug("[Leadero] IncrementalAnalyzer: " + e);  /* malformed aliases JSON — skip */ }

      // Store as a Brain knowledge entry from discovery.
      // Brain.confidence is 0-1 (matches entity.confidence scale), so we
      // pass through directly without unit conversion.
      try {
        await brainStore.storeKnowledge({
          concept: entity.name,
          description: entity.description || `Entity of type ${entity.entity_type} in domain ${domainName ?? domainId}`,
          domain: domainName,
          level: 'L1',
          keywords,
          confidence: entity.confidence ?? 0.5,
          metadata: { source: 'discovery', domainId, entityType: entity.entity_type },
        });
      } catch (e) {
        Zotero.debug(`[Leadero] syncToBrain: storeKnowledge failed for "${entity.name}": ${e}`);
      }
    }
  } catch (e) {
    Zotero.debug(`[Leadero] syncToBrain: outer failure: ${e}`);
  }
}

export default { buildIncrementalContext, syncToBrain };
