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
  } catch {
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

/** Max tokens budget for entity summary injection (~60 chars per entity) */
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
  const config = JSON.parse(domain.config || '{}') || {};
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
    const count = countsByType[dim] || 0;
    if (count === 0) {
      emptyDimensions.push(dim);
    } else if (count < SPARSE_THRESHOLD) {
      sparseDimensions.push(dim);
    }
  }

  // Identify entities that need deep verification (no evidence — e.g. quick-scan → deep-mining switch)
  const needsDeepVerification: number[] = [];
  try {
    const { default: store } = await import('./DomainEntityStore');
    const allEntities = await store.getEntities(domain.id, undefined, 1, 200);
    for (const entity of allEntities.items) {
      const evidence = await store.getEvidenceForEntity(entity.id);
      if (evidence.length === 0) {
        needsDeepVerification.push(entity.id);
      }
    }
  } catch { /* best effort */ }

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
    } catch { /* Brain context is optional */ }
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
    const count = countsByType[dim] || 0;
    if (count === 0) continue;

    try {
      const entities = await domainEntityStore.getEntities(domainId, dim, 1, maxPerType);
      const names = entities.items.map(e => e.name).join(', ');
      lines.push(`**${dim}** (${count} total): ${names}`);
    } catch { /* skip */ }

    // Check if we're exceeding the budget
    if (lines.join('\n').length > MAX_ENTITY_SUMMARY_CHARS) break;
  }

  return lines.join('\n') || '(no existing entities)';
}

/**
 * Sync Discovery findings back to Academic Brain.
 * Writes new concepts discovered during mining as Brain knowledge entries.
 * Marked with source='discovery' for easy cleanup.
 */
export async function syncToBrain(
  domainId: string,
  newEntityCount: number,
): Promise<void> {
  if (!getPref('brain.enabled') || newEntityCount === 0) return;

  try {
    const { default: brainStore } = await import('../brain/AcademicBrainStore');

    // Get the most recent entities added to the domain (sorted by updated_at DESC)
    const recentEntities = await domainEntityStore.getEntities(domainId, undefined, 1, 20);

    for (const entity of recentEntities.items) {
      // Skip if this concept already exists in Brain (exact match via rowToKnowledge check)
      // Use a specific search to avoid fuzzy LIKE matching missing partial matches
      const exactRows = await brainStore.searchKnowledge(entity.name, {
        showHidden: false,
        domain: entity.entity_type,
      }, 1, 5);
      if (exactRows?.total && exactRows.total > 0) {
        // Verify it's an exact match, not a partial LIKE hit
        const match = exactRows.items.find(
          (c: any) => c.concept === entity.name && c.domain === entity.entity_type,
        );
        if (match) continue;
      }

      // Store as a Brain knowledge entry from discovery
      await brainStore.storeKnowledge({
        concept: entity.name,
        description: entity.description || `Entity of type ${entity.entity_type} in domain ${domainId}`,
        domain: entity.entity_type,
        level: 'L1',
        keywords: [entity.entity_type, entity.name],
        confidence: entity.confidence || 0.5,
        metadata: { source: 'discovery', domainId },
      });
    }
  } catch { /* Brain sync is best-effort */ }
}

export default { buildIncrementalContext, syncToBrain };
