/**
 * EntityMerger — AI-assisted entity deduplication and merging.
 *
 * Scans a domain's entities for potential duplicates using name similarity,
 * then provides merge candidates for user confirmation.
 *
 * Merge operation (transactional):
 *   1. Update entity_relations: point source/target names to target entity
 *   2. Merge evidence: reassign entity_id to target
 *   3. Merge aliases
 *   4. Clean up self-referencing relations
 *   5. Delete source entity (hard-delete; by now relations/evidence/aliases
 *      are all on target, source is orphaned. is_hidden soft-delete was removed
 *      because discovery queries never filtered on it — soft-deleted sources
 *      were still returned, causing duplicates.)
 *
 * @module core/discovery/EntityMerger
 */

import domainEntityStore from './DomainEntityStore';
import type { EntityType, DomainEntity } from '../../types/discovery';

export interface MergeCandidate {
  sourceId: number;
  sourceName: string;
  sourceType: EntityType;
  targetId: number;
  targetName: string;
  targetType: EntityType;
  similarity: number;
}

/** Tokenize and compute word-overlap similarity between two strings */
function wordSimilarity(a: string, b: string): number {
  const tokenize = (s: string): Set<string> => {
    return new Set(
      s.toLowerCase().split(/[\s,;.:()/\u3000-\u303F\uFF00-\uFFEF]+/).filter(w => w.length >= 2),
    );
  };
  const setA = tokenize(a);
  const setB = tokenize(b);
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;

  let intersection = 0;
  for (const w of setA) {
    if (setB.has(w)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
}

/**
 * Suggest potential merges within a domain.
 * Only considers entities of the same type.
 */
export async function suggestMerges(
  domainId: string,
  minSimilarity: number = 0.6,
): Promise<MergeCandidate[]> {
  // Get all entities grouped by type
  const entities = await domainEntityStore.getEntities(domainId, undefined, 1, 500);
  const byType = new Map<EntityType, DomainEntity[]>();
  for (const e of entities.items) {
    const list = byType.get(e.entity_type) || [];
    list.push(e);
    byType.set(e.entity_type, list);
  }

  const candidates: MergeCandidate[] = [];

  for (const [, group] of byType) {
    for (let i = 0; i < group.length; i++) {
      for (let j = i + 1; j < group.length; j++) {
        const a = group[i];
        const b = group[j];

        const sim = wordSimilarity(a.name, b.name);
        if (sim >= minSimilarity) {
          candidates.push({
            sourceId: a.id,
            sourceName: a.name,
            sourceType: a.entity_type,
            targetId: b.id,
            targetName: b.name,
            targetType: b.entity_type,
            similarity: sim,
          });
        }
      }
    }
  }

  return candidates.sort((a, b) => b.similarity - a.similarity);
}

/**
 * Merge source entity into target entity.
 * Transactional: updates relations, evidence, aliases, then hides source.
 */
export async function mergeEntities(
  domainId: string,
  sourceId: number,
  targetId: number,
): Promise<void> {
  const source = await domainEntityStore.getEntity(sourceId);
  const target = await domainEntityStore.getEntity(targetId);
  if (!source || !target) throw new Error('Entity not found');
  if (source.domain_id !== domainId || target.domain_id !== domainId) {
    throw new Error('Entities must belong to the same domain');
  }

  await Zotero.DB.executeTransaction(async () => {
    // 1. Update relations: point source_name references to target_name (batch UPDATEs)
    const relations = await domainEntityStore.getRelationsForEntity(sourceId);
    // Batch update source side
    const sourceRelIds = relations
      .filter(rel => rel.source_type === source.entity_type && rel.source_name === source.name)
      .map(rel => rel.id);
    if (sourceRelIds.length > 0) {
      for (let i = 0; i < sourceRelIds.length; i += 900) {
        const batch = sourceRelIds.slice(i, i + 890);
        const ph = batch.map(() => '?').join(',');
        await Zotero.DB.queryAsync(
          `UPDATE leadero_entity_relations SET source_name = ?, source_type = ? WHERE id IN (${ph})`,
          [target.name, target.entity_type, ...batch],
        );
      }
    }
    // Batch update target side
    const targetRelIds = relations
      .filter(rel => rel.target_type === source.entity_type && rel.target_name === source.name)
      .map(rel => rel.id);
    if (targetRelIds.length > 0) {
      for (let i = 0; i < targetRelIds.length; i += 900) {
        const batch = targetRelIds.slice(i, i + 890);
        const ph = batch.map(() => '?').join(',');
        await Zotero.DB.queryAsync(
          `UPDATE leadero_entity_relations SET target_name = ?, target_type = ? WHERE id IN (${ph})`,
          [target.name, target.entity_type, ...batch],
        );
      }
    }

    // 2. Merge evidence: reassign to target entity
    await Zotero.DB.queryAsync(
      `UPDATE leadero_entity_evidence SET entity_id = ? WHERE entity_id = ?`,
      [targetId, sourceId],
    );

    // 3. Merge aliases: add source name + aliases to target
    let targetAliases: string[] = [];
    try { targetAliases = JSON.parse(target.aliases || '[]'); } catch (e) {       Zotero.debug("[Leadero] EntityMerger: " + e);  /* empty */ }
    let sourceAliases: string[] = [];
    try { sourceAliases = JSON.parse(source.aliases || '[]'); } catch (e) {       Zotero.debug("[Leadero] EntityMerger: " + e);  /* empty */ }

    const allAliases = new Set([...targetAliases, ...sourceAliases, source.name]);
    allAliases.delete(target.name); // Don't add target's own name as alias
    await domainEntityStore.updateEntity(targetId, {
      aliases: JSON.stringify([...allAliases]),
    } as any);

    // 4. Clean up self-referencing relations (A→A after merge)
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_entity_relations
       WHERE source_name = ? AND target_name = ? AND source_type = ? AND target_type = ? AND domain_id = ?`,
      [target.name, target.name, target.entity_type, target.entity_type, domainId],
    );

    // 5. Delete source entity — orphaned by now (steps 1-3 transferred its
    // relations/evidence/aliases to target). Avoids duplicate display.
    // (is_hidden soft-delete was removed: discovery queries never filtered on
    // it, so soft-deleted sources were still returned.)
    await Zotero.DB.queryAsync(
      `DELETE FROM leadero_domain_entities WHERE id = ?`,
      [sourceId],
    );
  });
}

export default { suggestMerges, mergeEntities };
