/**
 * DomainEntityStore — CRUD operations for Domain Discovery entities.
 *
 * Manages domains, entities, relations, and activity logs.
 * Singleton pattern, following AcademicBrainStore.
 *
 * @module core/discovery/DomainEntityStore
 */

import type {
  ResearchDomain,
  DomainEntity,
  EntityRelation,
  DomainActivity,
  EntityType,
  DomainStatus,
  CreateDomainPayload,
  UpdateDomainPayload,
  AddEntityPayload,
  UpdateEntityPayload,
  EntityGraph,
  LibraryCheckResult,
  PaginatedResult,
} from '../../types/discovery';

const BATCH_SIZE = 900;

/**
 * Zotero DB wraps SELECT results in Proxy objects (db.js:677).
 * Proxy objects cannot survive postMessage structured clone,
 * so we unwrap them to plain objects before returning through the bridge.
 *
 * Uses Object.keys + explicit property copy instead of spread ({...r})
 * to avoid triggering the Proxy get handler on inherited XPCOM prototype
 * properties like QueryInterface in SpiderMonkey.
 */
function unwrapRows(rows: any[]): any[] {
  if (!Array.isArray(rows)) return [];
  return rows.map((r: any) => {
    const obj: any = {};
    for (const key of Object.keys(r)) {
      try { obj[key] = r[key]; } catch { /* skip inaccessible property */ }
    }
    return obj;
  });
}

function generateDomainId(): string {
  return `dom_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

class DomainEntityStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Schema is initialized by DomainSchema in hooks.ts Phase 1
    this.initialized = true;
  }

  // ═══════════════════════════════════════════════════════════════
  // Domain CRUD
  // ═══════════════════════════════════════════════════════════════

  async listDomains(): Promise<ResearchDomain[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_domains ORDER BY updated_at DESC`,
      );
      return unwrapRows(rows);
    } catch {
      // Table may not exist yet if schema initialization failed silently
      return [];
    }
  }

  async getDomain(id: string): Promise<ResearchDomain | null> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_domains WHERE id = ?`,
      [id],
    );
    return unwrapRows(rows)?.[0] ?? null;
  }

  async createDomain(payload: CreateDomainPayload): Promise<ResearchDomain> {
    const id = generateDomainId();
    const now = Date.now();
    const keywords = JSON.stringify(payload.seedKeywords || []);
    const paperIds = JSON.stringify(payload.seedPaperIds || []);

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domains (id, name, seed_keywords, seed_paper_ids, scope, status, config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'draft', '{}', ?, ?)`,
      [id, payload.name, keywords, paperIds, payload.scope || '', now, now],
    );

    return (await this.getDomain(id))!;
  }

  async updateDomain(id: string, patch: UpdateDomainPayload): Promise<void> {
    const now = Date.now();
    const fields: string[] = [];
    const values: any[] = [];

    if (patch.name !== undefined) { fields.push('name = ?'); values.push(patch.name); }
    if (patch.seed_keywords !== undefined) { fields.push('seed_keywords = ?'); values.push(patch.seed_keywords); }
    if (patch.seed_paper_ids !== undefined) { fields.push('seed_paper_ids = ?'); values.push(patch.seed_paper_ids); }
    if (patch.scope !== undefined) { fields.push('scope = ?'); values.push(patch.scope); }
    if (patch.status !== undefined) { fields.push('status = ?'); values.push(patch.status); }
    if (patch.config !== undefined) { fields.push('config = ?'); values.push(patch.config); }
    if (patch.mining_progress !== undefined) { fields.push('mining_progress = ?'); values.push(patch.mining_progress); }

    if (fields.length === 0) return;

    fields.push('updated_at = ?');
    values.push(now, id);

    await Zotero.DB.queryAsync(
      `UPDATE leadero_domains SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async updateDomainStatus(id: string, status: DomainStatus): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_domains SET status = ?, updated_at = ? WHERE id = ?`,
      [status, Date.now(), id],
    );
  }

  async deleteDomain(id: string): Promise<void> {
    if (!id) throw new Error('deleteDomain: id is required');
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(`DELETE FROM leadero_domain_activities WHERE domain_id = ?`, [id]);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_entity_relations WHERE domain_id = ?`, [id]);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_domain_entities WHERE domain_id = ?`, [id]);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_domains WHERE id = ?`, [id]);
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // Entity CRUD
  // ═══════════════════════════════════════════════════════════════

  async getEntities(
    domainId: string,
    entityType?: EntityType,
    page: number = 1,
    pageSize: number = 20,
    sortBy?: string,
  ): Promise<PaginatedResult<DomainEntity>> {
    const typeFilter = entityType ? `AND entity_type = ?` : '';
    const orderBy = sortBy === 'name' ? 'name ASC' :
                    sortBy === 'confidence' ? 'confidence DESC' :
                    sortBy === 'relevance_score' ? 'relevance_score DESC' :
                    'updated_at DESC';
    const params: any[] = entityType ? [domainId, entityType] : [domainId];

    const countRows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) as cnt FROM leadero_domain_entities WHERE domain_id = ? ${typeFilter}`,
      params,
    );
    const total = countRows?.[0]?.cnt ?? 0;

    const offset = (page - 1) * pageSize;
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_domain_entities WHERE domain_id = ? ${typeFilter}
       ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );

    return { items: unwrapRows(rows), total, page, pageSize };
  }

  async getEntity(id: number): Promise<DomainEntity | null> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_domain_entities WHERE id = ?`,
      [id],
    );
    return unwrapRows(rows)?.[0] ?? null;
  }

  async searchEntities(domainId: string, query: string): Promise<DomainEntity[]> {
    const escaped = query.replace(/[%_\\]/g, '\\$&');
    const like = `%${escaped}%`;
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_domain_entities
       WHERE domain_id = ? AND (name LIKE ? OR description LIKE ?)
       ORDER BY relevance_score DESC LIMIT 50`,
      [domainId, like, like],
    );
    return unwrapRows(rows);
  }

  async addEntity(payload: AddEntityPayload): Promise<DomainEntity> {
    const domain = await this.getDomain(payload.domainId);
    if (!domain) throw new Error(`Domain ${payload.domainId} not found`);

    const now = Date.now();
    const aliases = JSON.stringify(payload.aliases || []);
    const metadata = JSON.stringify(payload.metadata || {});
    const relatedIds = JSON.stringify(payload.relatedItemIds || []);

    return await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_domain_entities
         (entity_type, name, aliases, description, domain_id, domain_name, metadata,
          related_item_ids, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'manual', ?, ?)`,
        [payload.entityType, payload.name, aliases, payload.description,
         payload.domainId, domain.name, metadata, relatedIds, now, now],
      );

      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_domain_entities WHERE domain_id = ? AND entity_type = ? AND name = ? ORDER BY id DESC LIMIT 1`,
        [payload.domainId, payload.entityType, payload.name],
      );
      return unwrapRows(rows)[0];
    });
  }

  async updateEntity(entityId: number, patch: UpdateEntityPayload): Promise<void> {
    const now = Date.now();
    const fields: string[] = [];
    const values: any[] = [];

    if (patch.name !== undefined) { fields.push('name = ?'); values.push(patch.name); }
    if (patch.description !== undefined) { fields.push('description = ?'); values.push(patch.description); }
    if (patch.metadata !== undefined) { fields.push('metadata = ?'); values.push(patch.metadata); }
    if (patch.confidence !== undefined) { fields.push('confidence = ?'); values.push(patch.confidence); }
    if (patch.relevance_score !== undefined) { fields.push('relevance_score = ?'); values.push(patch.relevance_score); }
    if (patch.related_item_ids !== undefined) { fields.push('related_item_ids = ?'); values.push(patch.related_item_ids); }
    if (patch.is_in_library !== undefined) { fields.push('is_in_library = ?'); values.push(patch.is_in_library); }
    if (patch.source !== undefined) { fields.push('source = ?'); values.push(patch.source); }
    if (patch.source_urls !== undefined) { fields.push('source_urls = ?'); values.push(patch.source_urls); }
    if (patch.source_queries !== undefined) { fields.push('source_queries = ?'); values.push(patch.source_queries); }

    if (fields.length === 0) return;

    fields.push('updated_at = ?');
    values.push(now, entityId);

    await Zotero.DB.queryAsync(
      `UPDATE leadero_domain_entities SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async deleteEntity(entityId: number): Promise<void> {
    if (!entityId) throw new Error('deleteEntity: entityId is required');
    await Zotero.DB.executeTransaction(async () => {
      // Also remove relations referencing this entity
      const entity = await this.getEntity(entityId);
      if (entity) {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_entity_relations
           WHERE domain_id = ? AND
           ((source_type = ? AND source_name = ?) OR (target_type = ? AND target_name = ?))`,
          [entity.domain_id, entity.entity_type, entity.name, entity.entity_type, entity.name],
        );
      }
      await Zotero.DB.queryAsync(`DELETE FROM leadero_domain_entities WHERE id = ?`, [entityId]);
    });
  }

  // ═══════════════════════════════════════════════════════════════
  // Relations
  // ═══════════════════════════════════════════════════════════════

  async getRelationsForEntity(entityId: number): Promise<EntityRelation[]> {
    const entity = await this.getEntity(entityId);
    if (!entity) return [];

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_entity_relations
       WHERE domain_id = ?
       AND ((source_type = ? AND source_name = ?) OR (target_type = ? AND target_name = ?))`,
      [entity.domain_id, entity.entity_type, entity.name, entity.entity_type, entity.name],
    );
    return unwrapRows(rows);
  }

  async addRelation(relation: {
    domainId: string;
    sourceType: EntityType;
    sourceName: string;
    targetType: EntityType;
    targetName: string;
    relationType: string;
    strength?: number;
    evidence?: string;
  }): Promise<EntityRelation> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      `INSERT OR IGNORE INTO leadero_entity_relations
       (source_type, source_name, target_type, target_name, relation_type, strength, evidence, domain_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [relation.sourceType, relation.sourceName, relation.targetType, relation.targetName,
       relation.relationType, relation.strength ?? 0.5, relation.evidence ?? null,
       relation.domainId, now],
    );

    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_entity_relations
       WHERE source_type = ? AND source_name = ? AND target_type = ? AND target_name = ?
       AND relation_type = ? AND domain_id = ?`,
      [relation.sourceType, relation.sourceName, relation.targetType, relation.targetName,
       relation.relationType, relation.domainId],
    );
    return unwrapRows(rows)[0];
  }

  async getEntityGraph(
    domainId: string,
    entityType?: EntityType,
  ): Promise<EntityGraph> {
    // Get entities (nodes)
    const typeFilter = entityType ? `AND entity_type = ?` : '';
    const typeParams: any[] = entityType ? [domainId, entityType] : [domainId];
    const entityRows = await Zotero.DB.queryAsync(
      `SELECT id, entity_type, name, confidence FROM leadero_domain_entities
       WHERE domain_id = ? ${typeFilter} ORDER BY confidence DESC LIMIT 500`,
      typeParams,
    );
    const unwrappedEntities = unwrapRows(entityRows);

    const nodes = unwrappedEntities.map((r: any) => ({
      id: `entity_${r.id}`,
      type: r.entity_type as EntityType,
      name: r.name,
      confidence: r.confidence,
    }));

    // Get relations (edges) for these entities
    const entityNames = unwrappedEntities.map((r: any) => r.name);
    if (entityNames.length === 0) return { nodes: [], edges: [] };

    // Build edge list — batch by entity names in chunks
    const edges: EntityGraph['edges'] = [];
    for (let i = 0; i < entityNames.length; i += Math.floor(BATCH_SIZE / 2)) {
      const batch = entityNames.slice(i, i + Math.floor(BATCH_SIZE / 2));
      const placeholders = batch.map(() => '?').join(',');
      const relRows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_entity_relations
         WHERE domain_id = ? AND source_name IN (${placeholders}) AND target_name IN (${placeholders})`,
        [domainId, ...batch, ...batch],
      );
      for (const r of unwrapRows(relRows)) {
        const sourceNode = nodes.find(n => n.name === r.source_name && n.type === r.source_type);
        const targetNode = nodes.find(n => n.name === r.target_name && n.type === r.target_type);
        if (sourceNode && targetNode) {
          edges.push({
            source: sourceNode.id,
            target: targetNode.id,
            relation_type: r.relation_type,
            strength: r.strength,
          });
        }
      }
    }

    return { nodes, edges };
  }

  // ═══════════════════════════════════════════════════════════════
  // Activities
  // ═══════════════════════════════════════════════════════════════

  async getActivities(
    domainId: string,
    page: number = 1,
    pageSize: number = 20,
  ): Promise<PaginatedResult<DomainActivity>> {
    const countRows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) as cnt FROM leadero_domain_activities WHERE domain_id = ?`,
      [domainId],
    );
    const total = countRows?.[0]?.cnt ?? 0;

    const offset = (page - 1) * pageSize;
    const rows = await Zotero.DB.queryAsync(
      `SELECT * FROM leadero_domain_activities
       WHERE domain_id = ? ORDER BY timestamp DESC LIMIT ? OFFSET ?`,
      [domainId, pageSize, offset],
    );

    return { items: unwrapRows(rows), total, page, pageSize };
  }

  async addActivity(activity: {
    domainId: string;
    activityType: string;
    title: string;
    description?: string;
    importance?: string;
    relatedEntityIds?: number[];
  }): Promise<DomainActivity> {
    const now = Date.now();
    const relatedIds = JSON.stringify(activity.relatedEntityIds || []);

    return await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_domain_activities
         (domain_id, activity_type, title, description, importance, related_entity_ids, timestamp)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [activity.domainId, activity.activityType, activity.title,
         activity.description ?? null, activity.importance ?? 'medium', relatedIds, now],
      );

      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_domain_activities WHERE domain_id = ? ORDER BY id DESC LIMIT 1`,
        [activity.domainId],
      );
      return unwrapRows(rows)[0];
    });
  }

  async markActivityRead(activityId: number): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_domain_activities SET is_read = 1 WHERE id = ?`,
      [activityId],
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // Entity Counts per Domain
  // ═══════════════════════════════════════════════════════════════

  async getDomainEntityCounts(domainId: string): Promise<Record<string, number>> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT entity_type, COUNT(*) as cnt FROM leadero_domain_entities
       WHERE domain_id = ? GROUP BY entity_type`,
      [domainId],
    );
    const counts: Record<string, number> = {};
    for (const r of unwrapRows(rows)) {
      counts[r.entity_type] = r.cnt;
    }
    return counts;
  }

  // ═══════════════════════════════════════════════════════════════
  // Library Cross-Reference
  // ═══════════════════════════════════════════════════════════════

  async checkLibrary(
    entityNames: string[],
    _entityType?: EntityType,
  ): Promise<LibraryCheckResult[]> {
    const results: LibraryCheckResult[] = [];
    // Limit to prevent excessive Zotero.Search calls (C1)
    const limited = entityNames.slice(0, 20);

    for (const name of limited) {
      try {
        const s = new (Zotero as any).Search();
        s.addCondition('title', 'contains', name);
        const itemIds = await s.search();
        const ids = (itemIds || []).slice(0, 10);

        results.push({
          name,
          itemIds: ids,
          isInLibrary: ids.length > 0,
        });
      } catch {
        results.push({ name, itemIds: [], isInLibrary: false });
      }
    }

    return results;
  }

  // ═══════════════════════════════════════════════════════════════
  // Domain Stats
  // ═══════════════════════════════════════════════════════════════

  async getStats(): Promise<{
    totalDomains: number;
    totalEntities: number;
    totalRelations: number;
  }> {
    const [domains, entities, relations] = await Promise.all([
      Zotero.DB.queryAsync(`SELECT COUNT(*) as cnt FROM leadero_domains`),
      Zotero.DB.queryAsync(`SELECT COUNT(*) as cnt FROM leadero_domain_entities`),
      Zotero.DB.queryAsync(`SELECT COUNT(*) as cnt FROM leadero_entity_relations`),
    ]);
    return {
      totalDomains: (domains?.[0] as any)?.cnt ?? 0,
      totalEntities: (entities?.[0] as any)?.cnt ?? 0,
      totalRelations: (relations?.[0] as any)?.cnt ?? 0,
    };
  }
}

export default new DomainEntityStore();