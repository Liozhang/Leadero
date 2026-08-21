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
  EntityEvidence,
  EvidenceType,
  MiningRun,
  DiscoveryCoverageCell,
  DiscoveryCoverageMatrix,
} from '../../types/discovery';

import { OLD_TO_NEW_DIMENSION } from '../../types/discovery';
import { SAFE_BATCH_SIZE as BATCH_SIZE } from '../../utils/constants';

/**
 * Cache for PRAGMA table_info results to avoid repeated queries.
 * Call invalidateTableColumnsCache() after schema migrations.
 */
const _tableColumnsCache = new Map<string, string[]>();

/**
 * Invalidate cached column names (e.g. after ALTER TABLE ADD COLUMN).
 */
export function invalidateTableColumnsCache(tableName?: string): void {
  if (tableName) {
    _tableColumnsCache.delete(tableName);
  } else {
    _tableColumnsCache.clear();
  }
}

/**
 * Get column names for a table via PRAGMA table_info.
 * Uses getResultByIndex which is available on mozIStorageValueArray
 * (parent of mozIStorageRow), unlike getColumnName which only exists
 * on mozIStorageStatement.
 */
async function getTableColumns(tableName: string): Promise<string[]> {
  const cached = _tableColumnsCache.get(tableName);
  if (cached) return cached;

  const cols: string[] = [];
  await Zotero.DB.queryAsync(`PRAGMA table_info(${tableName})`, undefined, {
    onRow: (row: any) => {
      try {
        const name = row.getResultByIndex(1);
        if (typeof name === 'string') cols.push(name);
      } catch (e) {         Zotero.debug("[Leadero] DomainEntityStore: " + e);  /* skip */ }
    },
  });
  _tableColumnsCache.set(tableName, cols);
  return cols;
}

/**
 * Parse column aliases from a SELECT column list.
 * Handles: `col1, col2`, `COUNT(*) as cnt`, `expr AS alias`.
 */
function _parseSelectColumns(colPart: string): string[] {
  return colPart.split(',').map(c => {
    const trimmed = c.trim();
    const asMatch = trimmed.match(/(?:\bAS\s+)?(\w+)\s*$/i);
    return asMatch ? asMatch[1] : trimmed;
  });
}

/**
 * Execute a SELECT query and return plain objects (not Zotero DB Proxy).
 *
 * Zotero DB wraps SELECT results in Proxy objects (db.js:677) that only
 * define `get` and `has` traps — no `ownKeys` trap.
 *
 * Using the onRow callback bypasses Proxy wrapping. Column names are resolved
 * via SQL parsing (for explicit columns) or PRAGMA table_info (for SELECT *),
 * and values are read via getResultByIndex() which is available on
 * mozIStorageValueArray (parent of mozIStorageRow).
 */
async function queryPlain(sql: string, params?: any[]): Promise<any[]> {
  // Resolve column names before executing the query.
  // Uses lastIndexOf('FROM') to handle subqueries — the main table is always
  // the last FROM clause in valid SQL.
  let columns: string[] = [];
  const trimmed = sql.trim();
  const fromIndex = trimmed.lastIndexOf('FROM');
  if (fromIndex !== -1) {
    const afterFrom = trimmed.slice(fromIndex + 4).trim();
    const tableName = afterFrom.split(/\s+/)[0].replace(/[^\w]/g, '');
    if (tableName) {
      columns = await getTableColumns(tableName);
    }
  }

  if (columns.length === 0) {
    throw new Error(`queryPlain: unable to resolve columns for: ${sql.slice(0, 80)}`);
  }

  const rows: any[] = [];
  await Zotero.DB.queryAsync(sql, params, {
    onRow: (row: any) => {
      const obj: any = {};
      for (let i = 0; i < columns.length; i++) {
        try {
          obj[columns[i]] = row.getResultByIndex(i);
        } catch (e) {
          Zotero.debug("[Leadero] DomainEntityStore: " + e);
          try { obj[columns[i]] = row.getResultByName(columns[i]); } catch (e) {             Zotero.debug("[Leadero] DomainEntityStore: " + e);  /* skip */ }
        }
      }
      rows.push(obj);
    },
  });
  return rows;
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
      // 一条 SQL 算出 entityCount/relationCount(替代原 handler 的 N+1 getDomainStats);
      // paperCount 需 parse seed_paper_ids JSON,SQL 不便,后端补。
      const rows = await queryPlain(
        `SELECT d.id, d.name, d.seed_keywords, d.seed_paper_ids, d.scope, d.status, d.mining_progress, d.config, d.created_at, d.updated_at, d.last_mining_run_id, d.last_mining_at, d.collection_id,
           (SELECT COUNT(*) FROM leadero_domain_entities e WHERE e.domain_id = d.id) AS entityCount,
           (SELECT COUNT(*) FROM leadero_entity_relations r WHERE r.domain_id = d.id) AS relationCount
         FROM leadero_domains d
         ORDER BY d.updated_at DESC`,
      );
      return rows.map((r: any) => {
        let paperCount = 0;
        try {
          paperCount = r.seed_paper_ids ? JSON.parse(r.seed_paper_ids).length : 0;
        } catch (e) {           Zotero.debug("[Leadero] DomainEntityStore: " + e);  /* malformed JSON */ }
        return { ...r, paperCount };
      });
    } catch (e) {
      Zotero.debug(`[Leadero] listDomains query failed: ${e}`);
      return [];
    }
  }

  async getDomain(id: string): Promise<ResearchDomain | null> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_domains WHERE id = ?`,
      [id],
    );
    return rows?.[0] ?? null;
  }

  async createDomain(payload: CreateDomainPayload & { config?: string }): Promise<ResearchDomain> {
    const id = generateDomainId();
    const now = Date.now();
    const keywords = JSON.stringify(payload.seedKeywords || []);
    const paperIds = JSON.stringify(payload.seedPaperIds || []);
    const config = payload.config || '{}';

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_domains (id, name, seed_keywords, seed_paper_ids, scope, status, config, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'draft', ?, ?, ?)`,
      [id, payload.name, keywords, paperIds, payload.scope || '', config, now, now],
    );

    // Create Zotero collection for this domain (name = domain name, no prefix)
    try {
      const col = new Zotero.Collection();
      col.name = payload.name;
      await col.saveTx();
      await Zotero.DB.queryAsync(
        `UPDATE leadero_domains SET collection_id = ? WHERE id = ?`,
        [col.id, id],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] createDomain: collection creation failed: ${e}`);
    }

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
    if (patch.last_mining_run_id !== undefined) { fields.push('last_mining_run_id = ?'); values.push(patch.last_mining_run_id); }
    if (patch.last_mining_at !== undefined) { fields.push('last_mining_at = ?'); values.push(patch.last_mining_at); }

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
    // Clean up Zotero collection — detach children first to prevent cascade-delete
    try {
      const domain = await this.getDomain(id);
      if (domain?.collection_id) {
        const col = Zotero.Collections.get(domain.collection_id);
        if (col) {
          // Reparent any child collections to root before erasing.
          // Zotero's _setParentID treats any falsy value (0/null/false) as "no parent".
          // Using 0 satisfies the (incorrect) zotero-types declaration of `parentID: number`.
          const descendents = col.getDescendents(false, 'collection', true);
          for (const d of descendents) {
            if (d.type === 'collection') {
              const child = Zotero.Collections.get(d.id);
              if (child) {
                child.parentID = 0;
                await child.saveTx();
              }
            }
          }
          await col.eraseTx();
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] deleteDomain: collection cleanup failed: ${e}`);
    }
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
                    sortBy === 'created_at' ? 'created_at DESC' :
                    'updated_at DESC';
    const params: any[] = entityType ? [domainId, entityType] : [domainId];

    const countRows = await queryPlain(
      `SELECT COUNT(*) as cnt FROM leadero_domain_entities WHERE domain_id = ? ${typeFilter}`,
      params,
    );
    const total = countRows?.[0]?.cnt ?? 0;

    const offset = (page - 1) * pageSize;
    const rows = await queryPlain(
      `SELECT * FROM leadero_domain_entities WHERE domain_id = ? ${typeFilter}
       ORDER BY ${orderBy} LIMIT ? OFFSET ?`,
      [...params, pageSize, offset],
    );

    return { items: rows, total, page, pageSize };
  }

  async getEntity(id: number): Promise<DomainEntity | null> {
    const rows = await queryPlain(
      `SELECT * FROM leadero_domain_entities WHERE id = ?`,
      [id],
    );
    return rows?.[0] ?? null;
  }

  async searchEntities(domainId: string, query: string): Promise<DomainEntity[]> {
    const escaped = query.replace(/[%_\\]/g, '\\$&');
    const like = `%${escaped}%`;
    return await queryPlain(
      `SELECT * FROM leadero_domain_entities
       WHERE domain_id = ? AND (name LIKE ? OR description LIKE ?)
       ORDER BY relevance_score DESC LIMIT 50`,
      [domainId, like, like],
    );
  }

  async addEntity(payload: AddEntityPayload): Promise<DomainEntity> {
    const domain = await this.getDomain(payload.domainId);
    if (!domain) throw new Error(`Domain ${payload.domainId} not found`);

    const now = Date.now();
    const aliases = JSON.stringify(payload.aliases || []);
    const metadata = JSON.stringify(payload.metadata || {});
    const relatedIds = JSON.stringify(payload.relatedItemIds || []);

    // Normalize legacy entity types to new base dimensions (write-time enforce)
    const entityType = OLD_TO_NEW_DIMENSION[payload.entityType] ?? payload.entityType;

    return await Zotero.DB.executeTransaction(async () => {
      const source = payload.source || 'manual';
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_domain_entities
         (entity_type, name, aliases, description, domain_id, domain_name, metadata,
          related_item_ids, source, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [entityType, payload.name, aliases, payload.description,
         payload.domainId, domain.name, metadata, relatedIds, source, now, now],
      );

      const rows = await queryPlain(
        `SELECT * FROM leadero_domain_entities WHERE domain_id = ? AND entity_type = ? AND name = ? ORDER BY id DESC LIMIT 1`,
        [payload.domainId, entityType, payload.name],
      );
      return rows[0];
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

    const rows = await queryPlain(
      `SELECT * FROM leadero_entity_relations
       WHERE domain_id = ?
       AND ((source_type = ? AND source_name = ?) OR (target_type = ? AND target_name = ?))`,
      [entity.domain_id, entity.entity_type, entity.name, entity.entity_type, entity.name],
    );
    return rows;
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
    // Validate domain exists BEFORE transaction to avoid noisy rollback logging
    const domain = await this.getDomain(relation.domainId);
    if (!domain) throw new Error(`Domain '${relation.domainId}' not found`);

    const now = Date.now();

    return await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT OR IGNORE INTO leadero_entity_relations
         (source_type, source_name, target_type, target_name, relation_type, strength, evidence, domain_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [relation.sourceType, relation.sourceName, relation.targetType, relation.targetName,
         relation.relationType, relation.strength ?? 0.5, relation.evidence ?? null,
         relation.domainId, now],
      );

      const rows = await queryPlain(
        `SELECT * FROM leadero_entity_relations
         WHERE source_type = ? AND source_name = ? AND target_type = ? AND target_name = ?
         AND relation_type = ? AND domain_id = ?`,
        [relation.sourceType, relation.sourceName, relation.targetType, relation.targetName,
         relation.relationType, relation.domainId],
      );
      return rows[0];
    });
  }

  async getEntityGraph(
    domainId: string,
    entityType?: EntityType,
    maxNodes: number = 500,
  ): Promise<EntityGraph> {
    // clamp 到渲染层约定的硬上限
    const effectiveMax = Math.max(1, Math.min(maxNodes, 2048));
    // Get entities (nodes)
    const typeFilter = entityType ? `AND entity_type = ?` : '';
    const typeParams: any[] = entityType ? [domainId, entityType, effectiveMax] : [domainId, effectiveMax];
    const entityRows = await queryPlain(
      `SELECT id, entity_type, name, confidence FROM leadero_domain_entities
       WHERE domain_id = ? ${typeFilter} ORDER BY confidence DESC LIMIT ?`,
      typeParams,
    );
    const unwrappedEntities = entityRows;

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
      const relRows = await queryPlain(
        `SELECT * FROM leadero_entity_relations
         WHERE domain_id = ? AND source_name IN (${placeholders}) AND target_name IN (${placeholders})`,
        [domainId, ...batch, ...batch],
      );
      for (const r of relRows) {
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

  /**
   * 全库最近 N 天建立的实体图（跨域）。实体「建立时间」= created_at。
   * leadero_entity_relations 强绑 domain_id，跨域实体间无关系记录 →
   * 先按 domain_id 分组，再每组内按 name IN 查同域关系（同 getEntityGraph 模式）。
   */
  async getRecentEntityGraph(
    sinceMs: number,
    maxNodes: number,
  ): Promise<EntityGraph> {
    // clamp 到渲染层约定的硬上限
    const effectiveMax = Math.max(1, Math.min(maxNodes, 2048));
    const entityRows = (await queryPlain(
      `SELECT id, entity_type, name, confidence, domain_id
       FROM leadero_domain_entities
       WHERE created_at >= ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [sinceMs, effectiveMax],
    )) as any[];

    const nodes = entityRows.map((r: any) => ({
      id: `entity_${r.id}`,
      type: r.entity_type as EntityType,
      name: r.name,
      confidence: r.confidence,
    }));
    if (nodes.length === 0) return { nodes: [], edges: [] };

    // 按 domain 分组（关系按 domain_id 分区，只能组内查）
    const byDomain = new Map<string, Array<{ id: string; name: string; type: string }>>();
    for (let i = 0; i < entityRows.length; i++) {
      const r = entityRows[i] as any;
      const arr = byDomain.get(r.domain_id) ?? [];
      arr.push({ id: nodes[i].id, name: nodes[i].name, type: nodes[i].type });
      byDomain.set(r.domain_id, arr);
    }

    const edges: EntityGraph['edges'] = [];
    for (const [domainId, group] of byDomain) {
      const names = group.map((n) => n.name);
      for (let i = 0; i < names.length; i += Math.floor(BATCH_SIZE / 2)) {
        const batch = names.slice(i, i + Math.floor(BATCH_SIZE / 2));
        const placeholders = batch.map(() => '?').join(',');
        const relRows = (await queryPlain(
          `SELECT * FROM leadero_entity_relations
           WHERE domain_id = ? AND source_name IN (${placeholders}) AND target_name IN (${placeholders})`,
          [domainId, ...batch, ...batch],
        )) as any[];
        for (const r of relRows) {
          const sourceNode = group.find((n) => n.name === r.source_name && n.type === r.source_type);
          const targetNode = group.find((n) => n.name === r.target_name && n.type === r.target_type);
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
    }

    return { nodes, edges };
  }

  // ═══════════════════════════════════════════════════════════════
  // Coverage Matrix (C18 Discovery dimension)
  // ═══════════════════════════════════════════════════════════════

  /**
   * Discovery coverage matrix (C18) — domain × entity_type grid.
   *
   * Returns entity counts + avg confidence per (domain, normalized-type)
   * cell. Legacy entity types are mapped to the 7 base dimensions via
   * OLD_TO_NEW_DIMENSION so the matrix stays readable. Together with the
   * Brain coverage matrix (domain × level), this gives the full
   * metacognitive heatmap: Brain = conceptual depth, Discovery = breadth
   * of tracked real-world entities.
   */
  async getCoverageMatrix(): Promise<DiscoveryCoverageMatrix> {
    const BASE_TYPES = ['person', 'organization', 'venue', 'work', 'method', 'funding', 'policy'];
    const empty: DiscoveryCoverageMatrix = {
      domains: [],
      entityTypes: BASE_TYPES,
      cells: [],
      domainTotals: [],
      typeTotals: BASE_TYPES.map(() => 0),
      totalEntities: 0,
    };
    try {
      const rows = await queryPlain(
        `SELECT de.domain_id, d.name as domain_name, de.entity_type,
                COUNT(*) as count, AVG(de.confidence) as avgConf
         FROM leadero_domain_entities de
         JOIN leadero_domains d ON d.id = de.domain_id
         GROUP BY de.domain_id, de.entity_type`,
      );
      if (!rows || rows.length === 0) return empty;

      // Normalize legacy types → 7 base types, aggregate into domain × type map.
      const domainMap = new Map<string, string>(); // domainId → name
      const domainOrder: string[] = [];
      const counts = new Map<string, Map<string, { count: number; confSum: number }>>();
      const domainTotalsMap = new Map<string, number>();

      for (const row of rows) {
        const domainId = row.domain_id;
        const domainName = row.domain_name || domainId;
        if (!domainMap.has(domainId)) {
          domainMap.set(domainId, domainName);
          domainOrder.push(domainId);
          counts.set(domainId, new Map());
          domainTotalsMap.set(domainId, 0);
        }
        const rawType = String(row.entity_type || 'work');
        const normType = (OLD_TO_NEW_DIMENSION as any)[rawType] || BASE_TYPES.includes(rawType) ? rawType : 'work';
        const tm = counts.get(domainId)!;
        const prev = tm.get(normType) ?? { count: 0, confSum: 0 };
        const c = row.count || 0;
        tm.set(normType, { count: prev.count + c, confSum: prev.confSum + c * (row.avgConf ?? 0) });
        domainTotalsMap.set(domainId, (domainTotalsMap.get(domainId) ?? 0) + c);
      }

      // Sort domains by total entity count desc.
      domainOrder.sort((a, b) => (domainTotalsMap.get(b) ?? 0) - (domainTotalsMap.get(a) ?? 0));

      // Build cell matrix + type totals.
      const cells: DiscoveryCoverageCell[][] = [];
      const typeTotals = BASE_TYPES.map(() => 0);
      let totalEntities = 0;
      const domains: string[] = [];
      for (const domainId of domainOrder) {
        domains.push(domainMap.get(domainId)!);
        const tm = counts.get(domainId)!;
        const rowCells = BASE_TYPES.map((bt) => {
          const entry = tm.get(bt);
          const count = entry?.count ?? 0;
          const avgConfidence = count > 0 ? entry!.confSum / count : 0;
          typeTotals[BASE_TYPES.indexOf(bt)] += count;
          totalEntities += count;
          return { count, avgConfidence };
        });
        cells.push(rowCells);
      }

      return {
        domains,
        entityTypes: BASE_TYPES,
        cells,
        domainTotals: domainOrder.map((d) => domainTotalsMap.get(d) ?? 0),
        typeTotals,
        totalEntities,
      };
    } catch (_e) {
      return empty;
    }
  }

  // ═══════════════════════════════════════════════════════════════
  // Activities
  // ═══════════════════════════════════════════════════════════════

  async getActivities(
    domainId: string,
    page: number = 1,
    pageSize: number = 20,
  ): Promise<PaginatedResult<DomainActivity>> {
    const countRows = await queryPlain(
      `SELECT COUNT(*) as cnt FROM leadero_domain_activities WHERE domain_id = ?`,
      [domainId],
    );
    const total = countRows?.[0]?.cnt ?? 0;

    const offset = (page - 1) * pageSize;
    const rows = await queryPlain(
      `SELECT * FROM leadero_domain_activities
       WHERE domain_id = ? ORDER BY timestamp DESC LIMIT ? OFFSET ?`,
      [domainId, pageSize, offset],
    );

    return { items: rows, total, page, pageSize };
  }

  async addActivity(activity: {
    domainId: string;
    activityType: string;
    title: string;
    description?: string;
    importance?: string;
    relatedEntityIds?: number[];
  }): Promise<DomainActivity> {
    // Validate domain exists BEFORE transaction to avoid noisy rollback logging
    const domain = await this.getDomain(activity.domainId);
    if (!domain) throw new Error(`Domain '${activity.domainId}' not found`);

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

      const rows = await queryPlain(
        `SELECT * FROM leadero_domain_activities WHERE domain_id = ? ORDER BY id DESC LIMIT 1`,
        [activity.domainId],
      );
      return rows[0];
    });
  }

  async markActivityRead(activityId: number): Promise<void> {
    await Zotero.DB.queryAsync(
      `UPDATE leadero_domain_activities SET is_read = 1 WHERE id = ?`,
      [activityId],
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // Evidence CRUD
  // ═══════════════════════════════════════════════════════════════

  async addEvidence(evidence: {
    entityId: number;
    domainId: string;
    evidenceType: EvidenceType;
    source: string;
    title: string;
    excerpt?: string;
    confidence?: string;
    parentItemId?: number;
    miningRunId?: string;
  }): Promise<EntityEvidence> {
    const now = Date.now();

    return await Zotero.DB.executeTransaction(async () => {
      // Validate entity and domain exist before INSERT
      const entityRows = await queryPlain(
        `SELECT id FROM leadero_domain_entities WHERE id = ?`,
        [evidence.entityId],
      );
      if (entityRows.length === 0) {
        throw new Error(`Entity ${evidence.entityId} not found`);
      }

      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_entity_evidence
         (entity_id, domain_id, evidence_type, source, title, excerpt, confidence, parent_item_id, mining_run_id, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [evidence.entityId, evidence.domainId, evidence.evidenceType, evidence.source,
         evidence.title, evidence.excerpt ?? null, evidence.confidence ?? 'medium',
         evidence.parentItemId ?? null, evidence.miningRunId ?? null, now],
      );

      const rows = await queryPlain(
        `SELECT * FROM leadero_entity_evidence WHERE entity_id = ? ORDER BY id DESC LIMIT 1`,
        [evidence.entityId],
      );
      return rows[0];
    });
  }

  async getEvidenceForEntity(entityId: number): Promise<EntityEvidence[]> {
    return await queryPlain(
      `SELECT * FROM leadero_entity_evidence
       WHERE entity_id = ? ORDER BY created_at DESC`,
      [entityId],
    );
  }

  /**
   * Return entity_ids from the given list that have at least one evidence row.
   * Batched via a single GROUP BY query (M9: replaces N+1 per-entity SELECTs).
   * Respects the SQLite ≤999 bind parameter limit by chunking.
   */
  async getEntitiesWithEvidence(entityIds: number[]): Promise<number[]> {
    if (!entityIds || entityIds.length === 0) return [];
    const uniqueIds = [...new Set(entityIds)].filter(id => id > 0);
    if (uniqueIds.length === 0) return [];

    const result: number[] = [];
    // Chunk to stay under SQLite's 999 bind parameter limit.
    for (let i = 0; i < uniqueIds.length; i += BATCH_SIZE) {
      const chunk = uniqueIds.slice(i, i + BATCH_SIZE);
      const placeholders = chunk.map(() => '?').join(',');
      const rows = await queryPlain(
        `SELECT entity_id FROM leadero_entity_evidence
         WHERE entity_id IN (${placeholders})
         GROUP BY entity_id`,
        chunk,
      );
      for (const r of rows) {
        if (r?.entity_id != null) result.push(r.entity_id);
      }
    }
    return result;
  }

  async getEvidenceByMiningRun(runId: string): Promise<EntityEvidence[]> {
    return await queryPlain(
      `SELECT * FROM leadero_entity_evidence
       WHERE mining_run_id = ? ORDER BY created_at DESC`,
      [runId],
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // Mining Runs
  // ═══════════════════════════════════════════════════════════════

  async createMiningRun(run: {
    id: string;
    domainId: string;
    runType: 'initial' | 'incremental';
    mode: 'quick-scan' | 'deep-mining';
  }): Promise<MiningRun> {
    // Validate domain exists BEFORE transaction to avoid noisy rollback logging
    const domain = await this.getDomain(run.domainId);
    if (!domain) throw new Error(`Domain '${run.domainId}' not found`);

    const now = Date.now();

    return await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_mining_runs
         (id, domain_id, run_type, mode, status, started_at)
         VALUES (?, ?, ?, ?, 'running', ?)`,
        [run.id, run.domainId, run.runType, run.mode, now],
      );

      const rows = await queryPlain(
        `SELECT * FROM leadero_mining_runs WHERE id = ?`,
        [run.id],
      );
      return rows[0];
    });
  }

  async completeMiningRun(
    runId: string,
    stats: { entitiesFound?: number; entitiesUpdated?: number; evidenceAdded?: number; error?: string },
  ): Promise<void> {
    const now = Date.now();
    const status = stats.error ? 'failed' : 'completed';
    const fields = ['status = ?', 'completed_at = ?'];
    const values: any[] = [status, now];

    if (stats.entitiesFound !== undefined) { fields.push('entities_found = ?'); values.push(stats.entitiesFound); }
    if (stats.entitiesUpdated !== undefined) { fields.push('entities_updated = ?'); values.push(stats.entitiesUpdated); }
    if (stats.evidenceAdded !== undefined) { fields.push('evidence_added = ?'); values.push(stats.evidenceAdded); }
    if (stats.error !== undefined) { fields.push('error = ?'); values.push(stats.error); }

    values.push(runId);

    await Zotero.DB.queryAsync(
      `UPDATE leadero_mining_runs SET ${fields.join(', ')} WHERE id = ?`,
      values,
    );
  }

  async getMiningRuns(domainId: string): Promise<MiningRun[]> {
    return await queryPlain(
      `SELECT * FROM leadero_mining_runs
       WHERE domain_id = ? ORDER BY started_at DESC`,
      [domainId],
    );
  }

  // ═══════════════════════════════════════════════════════════════
  // Entity Counts per Domain
  // ═══════════════════════════════════════════════════════════════

  async getDomainEntityCounts(domainId: string): Promise<Record<string, number>> {
    const rows = await queryPlain(
      `SELECT entity_type, COUNT(*) as cnt FROM leadero_domain_entities
       WHERE domain_id = ? GROUP BY entity_type`,
      [domainId],
    );
    const counts: Record<string, number> = {};
    for (const r of rows) {
      counts[r.entity_type] = r.cnt;
    }
    return counts;
  }

  /** Per-domain stats: entity/relation/paper counts(for DomainList 卡片三联)。 */
  async getDomainStats(domainId: string): Promise<{ entityCount: number; relationCount: number; paperCount: number }> {
    const [entityRows, relationRows, domainRows] = await Promise.all([
      queryPlain(`SELECT COUNT(*) AS cnt FROM leadero_domain_entities WHERE domain_id = ?`, [domainId]),
      queryPlain(`SELECT COUNT(*) AS cnt FROM leadero_entity_relations WHERE domain_id = ?`, [domainId]),
      queryPlain(`SELECT seed_paper_ids FROM leadero_domains WHERE id = ?`, [domainId]),
    ]);
    let paperCount = 0;
    try {
      paperCount = domainRows[0]?.seed_paper_ids ? JSON.parse(domainRows[0].seed_paper_ids).length : 0;
    } catch (e) {       Zotero.debug("[Leadero] DomainEntityStore: " + e);  /* malformed JSON */ }
    return {
      entityCount: entityRows[0]?.cnt ?? 0,
      relationCount: relationRows[0]?.cnt ?? 0,
      paperCount,
    };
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
      } catch (e) {
        Zotero.debug("[Leadero] DomainEntityStore: " + e);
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
      queryPlain(`SELECT COUNT(*) as cnt FROM leadero_domains`),
      queryPlain(`SELECT COUNT(*) as cnt FROM leadero_domain_entities`),
      queryPlain(`SELECT COUNT(*) as cnt FROM leadero_entity_relations`),
    ]);
    return {
      totalDomains: domains?.[0]?.cnt ?? 0,
      totalEntities: entities?.[0]?.cnt ?? 0,
      totalRelations: relations?.[0]?.cnt ?? 0,
    };
  }

  // ═══════════════════════════════════════════════════════════════
  // Cross-System: Unified Item View (Brain + Discovery + Evidence)
  // ═══════════════════════════════════════════════════════════════

  // ── Evidence Entries ─────────────────────────────────────────
  // Cleanup: remove item references from entities
  // ═══════════════════════════════════════════════════════════════

  /**
   * Remove the given item IDs from all entities' related_item_ids JSON arrays.
   *
   * Modeled on AcademicBrainStore.cleanupForItems:
   *   1. SELECT all rows with non-null related_item_ids (one query)
   *   2. Application-layer JSON parse + filter (avoids LIKE '%id%' false positives)
   *   3. Batch UPDATE; empty arrays set to NULL
   *
   * Entities themselves are preserved — concepts are shared across items.
   * Only the link is removed.
   */
  async removeItemReferences(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      // Step 1: fetch all candidate rows
      const rows = await queryPlain(
        `SELECT id, related_item_ids FROM leadero_domain_entities
         WHERE related_item_ids IS NOT NULL`,
      );
      if (!rows || rows.length === 0) return;

      // Step 2: filter in application layer
      const idSet = new Set(itemIds);
      const updates: Array<{ id: number; newValue: string | null }> = [];
      for (const row of rows) {
        try {
          let ids: number[] = row.related_item_ids ? JSON.parse(row.related_item_ids) : [];
          if (!Array.isArray(ids)) continue;
          const before = ids.length;
          ids = ids.filter((id: number) => !idSet.has(id));
          if (ids.length !== before) {
            updates.push({
              id: row.id,
              newValue: ids.length > 0 ? JSON.stringify(ids) : null,
            });
          }
        } catch (e) {
          Zotero.debug("[Leadero] DomainEntityStore: " + e);
          // Corrupted JSON — leave untouched, don't propagate
        }
      }
      if (updates.length === 0) return;

      // Step 3: batch UPDATE in a transaction
      await Zotero.DB.executeTransaction(async () => {
        for (const u of updates) {
          await Zotero.DB.queryAsync(
            `UPDATE leadero_domain_entities SET related_item_ids = ? WHERE id = ?`,
            [u.newValue, u.id],
          );
        }
      });
    } catch (e) {
      Zotero.debug(`[Leadero] DomainEntityStore.removeItemReferences failed: ${e}`);
    }
  }

  /**
   * Set parent_item_id to NULL for evidence entries pointing to deleted items.
   *
   * Preserves all content fields (excerpt, title, source, etc.).
   * The evidence record remains valid — it just loses its item backlink.
   * Batched to respect SQLite's 999-variable IN clause limit.
   */
  async clearParentItemIds(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      const BATCH = 900;
      for (let i = 0; i < itemIds.length; i += BATCH) {
        const batch = itemIds.slice(i, i + BATCH);
        const placeholders = batch.map(() => '?').join(',');
        await Zotero.DB.queryAsync(
          `UPDATE leadero_entity_evidence SET parent_item_id = NULL
           WHERE parent_item_id IN (${placeholders})`,
          batch,
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] DomainEntityStore.clearParentItemIds failed: ${e}`);
    }
  }
}

export default new DomainEntityStore();