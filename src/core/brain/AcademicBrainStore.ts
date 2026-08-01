/**
 * AcademicBrainStore - CRUD operations for the Academic Brain knowledge base
 *
 * Manages academic knowledge entries, concept relations, and processing logs.
 * Reuses EmbeddingStore for vector storage (negative IDs distinguish from Zotero items).
 *
 * @module core/brain/AcademicBrainStore
 */

import type {
  BrainKnowledge,
  BrainRelation,
  BrainSearchFilters,
  BrainSearchResult,
  BrainStats,
  BrainNetworkGraph,
  BrainNetworkNode,
  BrainNetworkEdge,
  BrainSourceType,
  BrainLevel,
  BrainKnowledgeType,
  BrainConceptStatus,
} from "../../types/brain";

import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";

class AcademicBrainStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Schema is initialized by brain/schema.ts in hooks.ts Phase 1
    this.initialized = true;
  }

  // ─── Knowledge CRUD ──────────────────────────────────────────────

  async storeKnowledge(entry: {
    concept: string;
    description: string;
    level: BrainLevel;
    knowledgeType?: BrainKnowledgeType | null;
    domain?: string | null;
    confidence: number;
    keywords?: string[] | null;
    metadata?: Record<string, any> | null;
    itemId?: number;
  }): Promise<number> {
    const now = Date.now();
    const keywordsJson = entry.keywords ? JSON.stringify(entry.keywords) : null;
    const metadataJson = entry.metadata ? JSON.stringify(entry.metadata) : null;

    try {
      let id = 0;
      const domainVal = entry.domain ?? null;
      const typeVal = entry.knowledgeType ?? "method";
      await Zotero.DB.executeTransaction(async () => {
        // Check for existing row with matching concept + domain.
        // SQLite treats NULLs as distinct in UNIQUE constraints, so
        // ON CONFLICT alone would allow duplicates when domain IS NULL.
        // We explicitly check first to prevent this.
        const existing = await Zotero.DB.queryAsync(
          `SELECT id, description, level, confidence, keywords, source_item_ids, knowledge_type FROM leadero_academic_knowledge
           WHERE concept = ? AND domain IS ?`,
          [entry.concept, domainVal],
        );
        const old = existing?.[0] ?? null;

        if (old) {
          // Smart merge: preserve better data from either old or new
          const newDesc =
            (entry.description?.length ?? 0) > (old.description?.length ?? 0)
              ? entry.description
              : old.description;
          const newLevel = !old.level
            ? entry.level
            : !entry.level
              ? old.level
              : parseInt(old.level.slice(1)) >= parseInt(entry.level.slice(1))
                ? old.level
                : entry.level;
          const newConf = Math.max(old.confidence ?? 0, entry.confidence);
          let oldKeywordCount = 0;
          try {
            oldKeywordCount = old.keywords
              ? JSON.parse(old.keywords as string).length
              : 0;
          } catch {
            /* corrupted JSON — treat as empty */
          }
          const newKeywords =
            (entry.keywords?.length ?? 0) > oldKeywordCount
              ? keywordsJson
              : old.keywords;

          // Merge knowledge_type: keep existing if it's non-default, otherwise use new
          const oldType = (old.knowledge_type as string) || "method";
          const newType = entry.knowledgeType || "method";
          const mergedType = oldType === "method" ? newType : oldType;

          // Merge source_item_ids: union of old and new
          let mergedItemIds = old.source_item_ids as string | null;
          if (entry.itemId != null) {
            let oldIds: number[];
            try {
              oldIds = mergedItemIds ? JSON.parse(mergedItemIds) : [];
            } catch {
              oldIds = [];
            }
            if (!oldIds.includes(entry.itemId)) {
              oldIds.push(entry.itemId);
              mergedItemIds = JSON.stringify(oldIds);
            }
          }

          await Zotero.DB.queryAsync(
            `UPDATE leadero_academic_knowledge
             SET description = ?, level = ?, confidence = ?, keywords = ?,
                 metadata = ?, source_item_ids = ?, knowledge_type = ?, updated_at = ?
             WHERE id = ?`,
            [
              newDesc,
              newLevel,
              newConf,
              newKeywords,
              metadataJson,
              mergedItemIds,
              mergedType,
              now,
              old.id,
            ],
          );
          id = old.id;
        } else {
          await Zotero.DB.queryAsync(
            `INSERT INTO leadero_academic_knowledge (concept, description, level, knowledge_type, domain, confidence, keywords, metadata, source_item_ids, created_at, updated_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              entry.concept,
              entry.description,
              entry.level,
              typeVal,
              domainVal,
              entry.confidence,
              keywordsJson,
              metadataJson,
              entry.itemId != null ? JSON.stringify([entry.itemId]) : null,
              now,
              now,
            ],
          );
          // Use last_insert_rowid() instead of re-querying by concept+domain
          const idRows = await Zotero.DB.queryAsync(
            "SELECT last_insert_rowid() as lid",
          );
          const idRow0 = idRows?.[0];
          if (idRow0) {
            try {
              id = Number(idRow0.getResultByName('lid'));
            } catch {
              id = Number((idRow0 as any).lid ?? 0);
            }
          }
        }
      });
      return id;
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.storeKnowledge failed: ${e}`);
      return 0;
    }
  }

  async getKnowledge(id: number): Promise<BrainKnowledge | null> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_academic_knowledge WHERE id = ?`,
        [id],
      );
      return rows?.[0] ? this.rowToKnowledge(rows[0]) : null;
    } catch (_e) {
      return null;
    }
  }

  async getKnowledgeBatch(ids: number[]): Promise<Map<number, BrainKnowledge>> {
    const result = new Map<number, BrainKnowledge>();
    if (ids.length === 0) return result;
    try {
      const batches = this.chunkArray(ids, BATCH_SIZE);
      for (const batch of batches) {
        const placeholders = batch.map(() => "?").join(",");
        const rows = await Zotero.DB.queryAsync(
          `SELECT * FROM leadero_academic_knowledge WHERE id IN (${placeholders})`,
          batch,
        );
        for (const row of rows || []) {
          const k = this.rowToKnowledge(row);
          result.set(k.id, k);
        }
      }
    } catch {
      /* silent */
    }
    return result;
  }

  async searchKnowledge(
    query: string,
    filters: BrainSearchFilters,
    page: number = 1,
    pageSize: number = 20,
  ): Promise<BrainSearchResult> {
    try {
      const conditions: string[] = [];
      const params: any[] = [];

      // Text search on concept and description
      if (query.trim()) {
        conditions.push(
          `(concept LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\' OR keywords LIKE ? ESCAPE '\\')`,
        );
        const escaped = query
          .replace(/\\/g, "\\\\")
          .replace(/%/g, "\\%")
          .replace(/_/g, "\\_");
        const likeQuery = `%${escaped}%`;
        params.push(likeQuery, likeQuery, likeQuery);
      }

      // Hidden filter — default hides hidden concepts
      if (!filters.showHidden) {
        conditions.push(`is_hidden = 0`);
      }

      // Filters
      if (filters.level) {
        conditions.push(`level = ?`);
        params.push(filters.level);
      }
      if (filters.knowledgeType) {
        conditions.push(`knowledge_type = ?`);
        params.push(filters.knowledgeType);
      }
      if (filters.domain) {
        conditions.push(`domain = ?`);
        params.push(filters.domain);
      }
      if (filters.minConfidence != null) {
        conditions.push(`confidence >= ?`);
        params.push(filters.minConfidence / 100);
      }
      if (filters.dateFrom) {
        conditions.push(`created_at >= ?`);
        params.push(filters.dateFrom);
      }
      if (filters.dateTo) {
        conditions.push(`created_at <= ?`);
        params.push(filters.dateTo);
      }

      // Filter by source item — use application-layer filtering after query
      // to avoid LIKE '%id%' false matches (e.g. itemId=1 matching [11, 21])
      const filterByItemId = filters.itemId;
      const filterByCollectionItemIds: Set<number> | null =
        filters.collectionId != null
          ? (() => {
              try {
                const col = Zotero.Collections.get(filters.collectionId!);
                if (!col) return new Set<number>();
                return new Set(
                  col.getChildItems().map((i: any) => i.id as number),
                );
              } catch {
                return new Set<number>();
              }
            })()
          : null;

      const whereClause =
        conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

      // Count
      const countRows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) as total FROM leadero_academic_knowledge ${whereClause}`,
        params,
      );
      const total = countRows?.[0]?.total ?? 0;

      // Paginated query — over-fetch to account for post-filter
      const offset = (page - 1) * pageSize;
      const fetchLimit =
        filterByItemId != null || filterByCollectionItemIds
          ? pageSize * 5
          : pageSize;
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_academic_knowledge ${whereClause} ORDER BY updated_at DESC LIMIT ? OFFSET ?`,
        [...params, fetchLimit, offset],
      );

      // Application-layer filter for item ID matching (avoids LIKE false positives like "1" matching [11, 21])
      let items = (rows || []).map((r: any) => this.rowToKnowledge(r));
      if (filterByItemId != null || filterByCollectionItemIds) {
        items = items.filter((_k, idx) => {
          try {
            const row = (rows as unknown[])[idx] as any;
            const ids: number[] = row.source_item_ids
              ? JSON.parse(row.source_item_ids)
              : [];
            if (filterByItemId != null && !ids.includes(filterByItemId))
              return false;
            if (
              filterByCollectionItemIds &&
              !ids.some((id) => filterByCollectionItemIds!.has(id))
            )
              return false;
            return true;
          } catch {
            return false;
          }
        });
      }

      return {
        items: items.slice(0, pageSize),
        total,
        page,
        pageSize,
      };
    } catch (_e) {
      return { items: [], total: 0, page, pageSize };
    }
  }

  /**
   * Verify (refresh) a concept's last_verified_at timestamp.
   * Used after Discovery/Research confirms a concept is still relevant.
   */
  async verifyConcept(conceptId: number): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_academic_knowledge SET last_verified_at = ? WHERE id = ?`,
        [Date.now(), conceptId],
      );
    } catch {
      /* best effort */
    }
  }

  /**
   * Get concepts whose last_verified_at is older than threshold_days.
   * Concepts with no last_verified_at are considered stale.
   */
  async getStaleConcepts(
    thresholdDays: number = 180,
  ): Promise<BrainKnowledge[]> {
    try {
      const threshold = Date.now() - thresholdDays * 24 * 60 * 60 * 1000;
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_academic_knowledge
         WHERE (last_verified_at IS NULL OR last_verified_at < ?)
         AND is_hidden = 0
         ORDER BY updated_at DESC LIMIT 100`,
        [threshold],
      );
      return (rows || []).map((r: any) => this.rowToKnowledge(r));
    } catch {
      return [];
    }
  }

  async deleteKnowledge(ids: number[]): Promise<void> {
    if (ids.length === 0) return;

    // Delete in batches to respect SQLite variable limit
    for (let i = 0; i < ids.length; i += BATCH_SIZE) {
      const batch = ids.slice(i, i + BATCH_SIZE);
      const placeholders = batch.map(() => "?").join(",");

      // Delete relations first, then knowledge — atomic per batch
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_knowledge_relations WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})`,
          [...batch, ...batch],
        );

        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_academic_knowledge WHERE id IN (${placeholders})`,
          batch,
        );
      });
    }
  }

  async setHidden(id: number, hidden: boolean): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_academic_knowledge SET is_hidden = ?, updated_at = ? WHERE id = ?`,
        [hidden ? 1 : 0, Date.now(), id],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.setHidden failed: ${e}`);
    }
  }

  // ─── Relations ───────────────────────────────────────────────────

  async storeRelation(
    sourceId: number,
    targetId: number,
    relationType: string,
    strength: number = 0.5,
    description?: string,
  ): Promise<void> {
    const now = Date.now();
    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_knowledge_relations (source_id, target_id, relation_type, strength, description, created_at)
         VALUES (?, ?, ?, ?, ?, ?)
         ON CONFLICT(source_id, target_id, relation_type) DO UPDATE SET
           strength = MAX(leadero_knowledge_relations.strength, excluded.strength),
           description = COALESCE(excluded.description, leadero_knowledge_relations.description)`,
        [sourceId, targetId, relationType, strength, description ?? null, now],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.storeRelation failed: ${e}`);
    }
  }

  async getRelationsForConcept(id: number): Promise<BrainRelation[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT r.* FROM leadero_knowledge_relations r
         WHERE r.source_id = ? OR r.target_id = ?
         ORDER BY r.strength DESC`,
        [id, id],
      );
      return (rows || []).map((r: any) => this.rowToRelation(r));
    } catch (_e) {
      return [];
    }
  }

  // ─── Network Graph ───────────────────────────────────────────────

  async getNetworkGraph(
    seedIds: number[],
    depth: number = 2,
    maxNodes: number = 100,
  ): Promise<BrainNetworkGraph> {
    // clamp 到渲染层约定的硬上限（与 CitationGraphBuilder.MAX_NODES_LIMIT 一致）
    const effectiveMax = Math.max(1, Math.min(maxNodes, 2048));
    const visitedIds = new Set<number>();
    const currentFrontier = new Set(seedIds);
    const allNodeIds = new Set<number>();
    const edges: BrainNetworkEdge[] = [];
    const nodes: BrainNetworkNode[] = [];

    try {
      // Phase 1: BFS to collect node IDs and edges (no per-node queries)
      for (let d = 0; d < depth; d++) {
        if (allNodeIds.size >= effectiveMax) break;
        if (currentFrontier.size === 0) break;

        const frontierIds = Array.from(currentFrontier).filter(
          (id) => !visitedIds.has(id),
        );
        if (frontierIds.length === 0) break;

        for (const id of frontierIds) {
          if (allNodeIds.size >= effectiveMax) break;
          visitedIds.add(id);
          allNodeIds.add(id);
        }

        // Fetch relations for frontier (batched)
        const idBatches = this.chunkArray(frontierIds, BATCH_SIZE);
        const nextFrontier = new Set<number>();

        for (const batch of idBatches) {
          const placeholders = batch.map(() => "?").join(",");
          const rows = await Zotero.DB.queryAsync(
            `SELECT * FROM leadero_knowledge_relations
             WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})`,
            [...batch, ...batch],
          );

          for (const row of rows || []) {
            edges.push({
              source: row.source_id,
              target: row.target_id,
              type: row.relation_type,
              strength: row.strength,
            });

            if (
              !visitedIds.has(row.source_id) &&
              allNodeIds.size + nextFrontier.size < effectiveMax
            ) {
              nextFrontier.add(row.source_id);
            }
            if (
              !visitedIds.has(row.target_id) &&
              allNodeIds.size + nextFrontier.size < effectiveMax
            ) {
              nextFrontier.add(row.target_id);
            }
          }
        }

        currentFrontier.clear();
        for (const id of nextFrontier) {
          currentFrontier.add(id);
        }
      }

      // Add any edge endpoints that weren't in BFS
      for (const edge of edges) {
        if (!allNodeIds.has(edge.source)) allNodeIds.add(edge.source);
        if (!allNodeIds.has(edge.target)) allNodeIds.add(edge.target);
      }

      // Phase 2: Batch fetch all knowledge entries (1-2 queries instead of ~60)
      const knowledgeMap = await this.getKnowledgeBatch(Array.from(allNodeIds));

      // Phase 3: Assemble nodes
      nodes.length = 0; // reuse outer declaration
      for (const id of allNodeIds) {
        const k = knowledgeMap.get(id);
        if (k) {
          nodes.push({
            id: k.id,
            label: k.concept,
            level: k.level,
            knowledgeType: k.knowledgeType,
            domain: k.domain,
            confidence: k.confidence,
          });
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.getNetworkGraph failed: ${e}`);
    }

    return { nodes, edges };
  }

  /**
   * 最近 N 天建立的 concept 子图。概念「建立时间」= 其来源文章里最早的 dateAdded
   * （= 概念首次被建立的时间；source_item_ids 记录概念来自哪些 Zotero item）。
   * source_item_ids 是 JSON 数组，不能用 SQL LIKE 匹配（数字子串误匹配），
   * 必须应用层 JSON.parse 后按文章 dateAdded 过滤——同 cleanupForItems 的模式。
   */
  async getRecentConceptGraph(
    sinceMs: number,
    maxNodes: number,
  ): Promise<BrainNetworkGraph> {
    // clamp 到渲染层约定的硬上限
    const effectiveMax = Math.max(1, Math.min(maxNodes, 2048));
    // Cap the candidate pool: we only ever keep effectiveMax after date-filtering,
    // so fetching more than a few multiples of that is wasted work. Ordered by
    // updated_at DESC so the most recently touched concepts are preferred.
    const candidateCap = Math.max(effectiveMax * 5, 200);
    const rows = (await Zotero.DB.queryAsync(
      `SELECT id, source_item_ids FROM leadero_academic_knowledge
       WHERE status = 'active' AND is_hidden = 0 AND source_item_ids IS NOT NULL
       ORDER BY updated_at DESC
       LIMIT ?`,
      [candidateCap],
    )) as any[];

    // 应用层：解析所有概念的 source_item_ids，单次批量取 item dateAdded（避免 N+1 查询）
    const conceptItems = new Map<number, number[]>(); // concept row id -> source item ids
    const allItemIds = new Set<number>();
    for (const row of rows) {
      let ids: number[];
      try {
        ids = row.source_item_ids ? JSON.parse(row.source_item_ids) : [];
      } catch {
        continue; // 单条损坏不拖垮全部
      }
      if (ids.length === 0) continue;
      conceptItems.set(row.id, ids);
      for (const id of ids) allItemIds.add(id);
    }

    // 单次 getAsync 批量取所有来源 item 的 dateAdded
    const items = (await Zotero.Items.getAsync(
      Array.from(allItemIds),
    )) as any[];
    const valid = Array.isArray(items) ? items : items ? [items] : [];
    const dateMap = new Map<number, number>(); // itemId -> 毫秒时间戳
    for (const it of valid) {
      if (!it || !it.dateAdded) continue;
      // item.dateAdded 是 SQL datetime 字符串，转毫秒（同 Zotero itemTest.js:321 用法）
      const d = (Zotero as any).Date.sqlToDate(it.dateAdded, true);
      if (d) dateMap.set(it.id, d.getTime());
    }

    // 聚合每个概念的 min(来源文章 dateAdded) 作为「首次建立时间」
    // （min=概念最早被哪篇文章建立；落在近 N 天 → 近 N 天首次建立的新概念）
    const candidates: Array<{ id: number; createdAt: number }> = [];
    for (const [conceptId, ids] of conceptItems) {
      let minDate = Infinity;
      for (const id of ids) {
        const ts = dateMap.get(id);
        if (ts && ts < minDate) minDate = ts;
      }
      if (minDate !== Infinity && minDate >= sinceMs)
        candidates.push({ id: conceptId, createdAt: minDate });
    }

    candidates.sort((a, b) => b.createdAt - a.createdAt);
    const topIds = candidates.slice(0, effectiveMax).map((c) => c.id);

    // 复用 getKnowledgeBatch 组装节点（类型干净，DRY）
    const knowledgeMap = await this.getKnowledgeBatch(topIds);
    const nodes: BrainNetworkNode[] = [];
    for (const id of topIds) {
      const k = knowledgeMap.get(id);
      if (k) {
        nodes.push({
          id: k.id,
          label: k.concept,
          level: k.level,
          knowledgeType: k.knowledgeType,
          domain: k.domain,
          confidence: k.confidence,
        });
      }
    }

    // 取这些节点间的关系（分批 + 双端 IN 去重）
    const idSet = new Set(topIds);
    const edges: BrainNetworkEdge[] = [];
    const seenEdge = new Set<string>();
    for (const batch of this.chunkArray(topIds, BATCH_SIZE)) {
      const placeholders = batch.map(() => "?").join(",");
      const relRows = (await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_knowledge_relations
         WHERE source_id IN (${placeholders}) OR target_id IN (${placeholders})`,
        [...batch, ...batch],
      )) as any[];
      for (const r of relRows || []) {
        const key = `${r.source_id}:${r.target_id}:${r.relation_type}`;
        if (
          idSet.has(r.source_id) &&
          idSet.has(r.target_id) &&
          !seenEdge.has(key)
        ) {
          seenEdge.add(key);
          edges.push({
            source: r.source_id,
            target: r.target_id,
            type: r.relation_type,
            strength: r.strength,
          });
        }
      }
    }

    return { nodes, edges };
  }

  // ─── Processing Log ──────────────────────────────────────────────

  async logProcessing(
    itemId: number | null,
    sourceType: BrainSourceType,
    conceptsExtracted: number,
    relationsExtracted: number,
    tokensUsed: number,
    status: "success" | "partial" | "failed" = "success",
    errorMessage?: string,
  ): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_knowledge_processing_log (item_id, source_type, concepts_extracted, relations_extracted, tokens_used, status, error_message, processed_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(item_id, source_type) DO UPDATE SET
           concepts_extracted = excluded.concepts_extracted,
           relations_extracted = excluded.relations_extracted,
           tokens_used = excluded.tokens_used,
           status = excluded.status,
           error_message = excluded.error_message,
           processed_at = excluded.processed_at`,
        [
          itemId,
          sourceType,
          conceptsExtracted,
          relationsExtracted,
          tokensUsed,
          status,
          errorMessage ?? null,
          Date.now(),
        ],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.logProcessing failed: ${e}`);
    }
  }

  async isProcessed(itemId: number, sourceType: string): Promise<boolean> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT id FROM leadero_knowledge_processing_log WHERE item_id = ? AND source_type = ? AND status = 'success'`,
        [itemId, sourceType],
      );
      return (rows?.length ?? 0) > 0;
    } catch (_e) {
      return false;
    }
  }

  // ─── Batch Queries ──────────────────────────────────────────────

  /**
   * Get all successfully processed item IDs (no filter).
   */
  async getAllProcessedItemIds(): Promise<number[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT DISTINCT item_id FROM leadero_knowledge_processing_log WHERE status = 'success' ORDER BY item_id`,
      );
      return (rows || []).map((r: any) => r.item_id as number);
    } catch {
      return [];
    }
  }

  async getProcessedItemIds(
    itemIds: number[],
    sourceType?: BrainSourceType,
  ): Promise<Set<number>> {
    const result = new Set<number>();
    if (itemIds.length === 0) return result;

    try {
      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");
        const params: (number | string)[] = [...batch];
        const sourceFilter = sourceType ? " AND source_type = ?" : "";
        if (sourceType) params.push(sourceType);
        const rows = await Zotero.DB.queryAsync(
          `SELECT DISTINCT item_id FROM leadero_knowledge_processing_log WHERE status = 'success' AND item_id IN (${placeholders})${sourceFilter}`,
          params,
        );
        for (const row of rows || []) {
          result.add(row.item_id as number);
        }
      }
    } catch {
      // Best-effort: return what we found
    }

    return result;
  }

  /**
   * Get extraction stats for a specific collection.
   */
  async getCollectionStats(
    collectionId: number,
  ): Promise<{ total: number; processed: number; unprocessed: number }> {
    try {
      const collection = await Zotero.Collections.getAsync(collectionId);
      if (!collection) return { total: 0, processed: 0, unprocessed: 0 };

      const childItems = collection.getChildItems();
      // Only count regular items (papers), skip attachments/annotations/notes
      const paperIds = childItems
        .filter(
          (item: any) =>
            !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
        )
        .map((item: any) => item.id);

      const processedIds = await this.getProcessedItemIds(paperIds);

      return {
        total: paperIds.length,
        processed: processedIds.size,
        unprocessed: paperIds.length - processedIds.size,
      };
    } catch {
      return { total: 0, processed: 0, unprocessed: 0 };
    }
  }

  /**
   * Batch version: get stats for multiple collections in one pass.
   * Collects all paper IDs, runs a single getProcessedItemIds call, then distributes results.
   */
  async getBatchCollectionStats(
    collections: Array<{
      id: number;
      name: string;
      itemCount: number;
      parentId: number | null;
    }>,
  ): Promise<
    Map<number, { total: number; processed: number; unprocessed: number }>
  > {
    const result = new Map<
      number,
      { total: number; processed: number; unprocessed: number }
    >();
    if (collections.length === 0) return result;

    try {
      // Collect paper IDs per collection
      const collPaperIds = new Map<number, number[]>();
      const allPaperIds: number[] = [];

      for (const c of collections) {
        const zoteroCol = await Zotero.Collections.getAsync(c.id);
        if (!zoteroCol) {
          collPaperIds.set(c.id, []);
          continue;
        }
        const childItems = zoteroCol.getChildItems();
        const paperIds = childItems
          .filter(
            (item: any) =>
              !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
          )
          .map((item: any) => item.id);
        collPaperIds.set(c.id, paperIds);
        allPaperIds.push(...paperIds);
      }

      // Single batch query for all paper IDs
      const processedIds = await this.getProcessedItemIds(allPaperIds);

      // Distribute results
      for (const [colId, paperIds] of collPaperIds) {
        const total = paperIds.length;
        let processed = 0;
        for (const pid of paperIds) {
          if (processedIds.has(pid)) processed++;
        }
        result.set(colId, { total, processed, unprocessed: total - processed });
      }
    } catch {
      // Return empty stats on error
      for (const c of collections) {
        result.set(c.id, { total: 0, processed: 0, unprocessed: 0 });
      }
    }

    return result;
  }

  /**
   * Get all collection item IDs for a given collection, filtering to papers only.
   */
  async getCollectionPaperIds(collectionId: number): Promise<number[]> {
    try {
      const collection = await Zotero.Collections.getAsync(collectionId);
      if (!collection) return [];
      return collection
        .getChildItems()
        .filter(
          (item: any) =>
            !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
        )
        .map((item: any) => item.id);
    } catch {
      return [];
    }
  }

  async getAllLibraryPaperIds(): Promise<number[]> {
    try {
      // Use lightweight SQL query first — avoids loading all item objects into memory.
      // Zotero 7 itemTypes: 14=attachment, 1=note, 42=annotation
      const EXCLUDED_ITEM_TYPE_IDS = [14, 1, 42];
      const rows = await Zotero.DB.queryAsync(
        `SELECT itemID FROM items WHERE libraryID = ? AND itemTypeID NOT IN (${EXCLUDED_ITEM_TYPE_IDS.join(",")})`,
        [Zotero.Libraries.userLibraryID],
      );
      if (rows && rows.length > 0) {
        return rows.map((r: any) => r.itemID);
      }
      // Fallback: use Zotero API filtering (full load, but handles edge cases)
      const items = await Zotero.Items.getAll(
        Zotero.Libraries.userLibraryID,
      ).catch((): null => null);
      if (items) {
        return items
          .filter(
            (item: any) =>
              !item.isAttachment() && !item.isAnnotation() && !item.isNote(),
          )
          .map((item: any) => item.id);
      }
      return [];
    } catch {
      return [];
    }
  }

  /**
   * Remove processing_log entries where status='success' but concepts_extracted=0.
   * These are stale records from previous empty extractions that would block re-extraction.
   */
  async cleanupEmptyProcessingLogs(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_knowledge_processing_log WHERE status = 'success' AND concepts_extracted = 0 AND item_id IN (${placeholders})`,
          batch,
        );
      }
    } catch {
      /* best effort */
    }
  }

  /**
   * Clean up data associated with the given item IDs:
   * 1. Delete processing_log entries for these items
   * 2. Remove these item IDs from knowledge.source_item_ids JSON arrays
   *    (concepts are shared across items — only remove the link, not the concept)
   */
  async cleanupForItems(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    try {
      // 1. Delete processing_log entries
      for (let i = 0; i < itemIds.length; i += BATCH_SIZE) {
        const batch = itemIds.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_knowledge_processing_log WHERE item_id IN (${placeholders})`,
          batch,
        );
      }

      // 2. Remove item IDs from source_item_ids JSON arrays
      // Fetch all rows that have any source_item_ids and filter in application layer
      // (avoids LIKE '%id%' false positives)
      const allRows: any[] = await Zotero.DB.queryAsync(
        `SELECT id, source_item_ids FROM leadero_academic_knowledge WHERE source_item_ids IS NOT NULL`,
      );
      if (allRows && allRows.length > 0) {
        const idSet = new Set(itemIds);
        const updates: Array<{ id: number; newValue: string | null }> = [];
        for (const row of allRows) {
          try {
            let ids: number[] = row.source_item_ids
              ? JSON.parse(row.source_item_ids)
              : [];
            const before = ids.length;
            ids = ids.filter((id: number) => !idSet.has(id));
            if (ids.length !== before) {
              updates.push({
                id: row.id,
                newValue: ids.length > 0 ? JSON.stringify(ids) : null,
              });
            }
          } catch {
            /* corrupted JSON — skip */
          }
        }

        if (updates.length > 0) {
          await Zotero.DB.executeTransaction(async () => {
            for (const u of updates) {
              await Zotero.DB.queryAsync(
                `UPDATE leadero_academic_knowledge SET source_item_ids = ? WHERE id = ?`,
                [u.newValue, u.id],
              );
            }
          });
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.cleanupForItems failed: ${e}`);
    }
  }

  // ─── Statistics ───────────────────────────────────────────────────

  async getStats(): Promise<BrainStats> {
    try {
      const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
      const [
        knowledgeRows,
        relationRows,
        processedRows,
        libraryRows,
        recentRows,
        recentRelationRows,
        processedWeekRows,
      ] = await Promise.all([
        Zotero.DB.queryAsync(
          `SELECT domain, level, knowledge_type, COUNT(*) as count FROM leadero_academic_knowledge GROUP BY domain, level, knowledge_type`,
        ),
        Zotero.DB.queryAsync(
          `SELECT COUNT(*) as count FROM leadero_knowledge_relations`,
        ),
        Zotero.DB.queryAsync(
          `SELECT COUNT(DISTINCT item_id) as count FROM leadero_knowledge_processing_log WHERE status = 'success'`,
        ),
        Zotero.DB.queryAsync(
          `SELECT COUNT(*) as count FROM items WHERE libraryID = ?
             AND itemTypeID NOT IN (14, 1, 42)`,
          [Zotero.Libraries.userLibraryID],
        ),
        Zotero.DB.queryAsync(
          `SELECT COUNT(*) as count FROM leadero_academic_knowledge WHERE created_at > ?`,
          [weekAgo],
        ),
        Zotero.DB.queryAsync(
          `SELECT COUNT(*) as count FROM leadero_knowledge_relations WHERE created_at > ?`,
          [weekAgo],
        ),
        Zotero.DB.queryAsync(
          `SELECT COUNT(DISTINCT item_id) as count FROM leadero_knowledge_processing_log WHERE status = 'success' AND processed_at > ?`,
          [weekAgo],
        ),
      ]);

      const byDomain: Record<string, number> = {};
      const byLevel = {} as Record<BrainLevel, number>;
      const byKnowledgeType: Record<string, number> = {};
      let totalKnowledge = 0;

      for (const row of knowledgeRows || []) {
        const domain = row.domain || "general";
        byDomain[domain] = (byDomain[domain] ?? 0) + row.count;
        const lv = row.level as BrainLevel;
        byLevel[lv] = (byLevel[lv] ?? 0) + row.count;
        const kt = row.knowledge_type || "method";
        byKnowledgeType[kt] = (byKnowledgeType[kt] ?? 0) + row.count;
        totalKnowledge += row.count;
      }

      return {
        totalKnowledge,
        totalRelations: relationRows?.[0]?.count ?? 0,
        processedItems: processedRows?.[0]?.count ?? 0,
        totalLibraryItems: libraryRows?.[0]?.count ?? 0,
        recentNew: recentRows?.[0]?.count ?? 0,
        relationsNew: recentRelationRows?.[0]?.count ?? 0,
        processedThisWeek: processedWeekRows?.[0]?.count ?? 0,
        byDomain,
        byLevel,
        byKnowledgeType,
      };
    } catch (_e) {
      return {
        totalKnowledge: 0,
        totalRelations: 0,
        processedItems: 0,
        totalLibraryItems: 0,
        recentNew: 0,
        relationsNew: 0,
        processedThisWeek: 0,
        byDomain: {},
        byLevel: {} as Record<BrainLevel, number>,
        byKnowledgeType: {},
      };
    }
  }

  async getAllDomains(): Promise<string[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT DISTINCT domain FROM leadero_academic_knowledge WHERE domain IS NOT NULL ORDER BY domain`,
      );
      return (rows || []).map((r: any) => r.domain);
    } catch (_e) {
      return [];
    }
  }

  async getTopConcepts(limit: number = 20): Promise<BrainKnowledge[]> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT k.* FROM leadero_academic_knowledge k
         ORDER BY k.confidence DESC, k.updated_at DESC
         LIMIT ?`,
        [limit],
      );
      return (rows || []).map((r: any) => this.rowToKnowledge(r));
    } catch (_e) {
      return [];
    }
  }

  // ─── Bulk Operations ─────────────────────────────────────────────

  async clearAll(): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(`DELETE FROM leadero_knowledge_relations`);
      await Zotero.DB.queryAsync(`DELETE FROM leadero_academic_knowledge`);
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_knowledge_processing_log`,
      );
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_embeddings WHERE item_id < 0`,
      );
    });
  }

  async exportKnowledge(
    ids?: number[],
    format: "json" | "csv" = "json",
  ): Promise<string> {
    try {
      let rows: any[];
      if (ids && ids.length > 0) {
        // Batch to respect SQLite variable limit
        rows = [];
        for (let i = 0; i < ids.length; i += BATCH_SIZE) {
          const batch = ids.slice(i, i + BATCH_SIZE);
          const placeholders = batch.map(() => "?").join(",");
          const batchRows = await Zotero.DB.queryAsync(
            `SELECT * FROM leadero_academic_knowledge WHERE id IN (${placeholders})`,
            batch,
          );
          rows.push(...(batchRows || []));
        }
      } else {
        // Full export: safety cap to avoid loading an unbounded corpus into
        // memory in one shot. Ordered consistently with the per-id path.
        rows = await Zotero.DB.queryAsync(
          `SELECT * FROM leadero_academic_knowledge ORDER BY domain, concept LIMIT 10000`,
        );
      }

      if (format === "json") {
        return JSON.stringify(
          (rows || []).map((r: any) => this.rowToKnowledge(r)),
          null,
          2,
        );
      }

      // CSV format
      const items = (rows || []).map((r: any) => this.rowToKnowledge(r));
      const header =
        "id,concept,description,level,knowledgeType,domain,confidence,keywords,createdAt\n";
      const body = items
        .map(
          (i) =>
            `${i.id},"${i.concept.replace(/"/g, '""')}","${i.description.replace(/"/g, '""')}",${i.level},${i.knowledgeType || ""},"${i.domain || ""}",${i.confidence},"${(i.keywords || []).join(";")}",${i.createdAt}`,
        )
        .join("\n");
      return header + body;
    } catch (_e) {
      // Return empty CSV header on error instead of JSON '[]'
      return "id,concept,description,level,knowledgeType,domain,confidence,keywords,createdAt\n";
    }
  }

  // ─── Cleanup ─────────────────────────────────────────────────────

  async cleanupOrphans(olderThanDays: number = 30): Promise<number> {
    try {
      // Only delete concepts that are old, have no relations, AND have low confidence
      // (high-confidence concepts without relations are still valuable knowledge)
      const result = await Zotero.DB.queryAsync(
        `DELETE FROM leadero_academic_knowledge
         WHERE id NOT IN (SELECT DISTINCT source_id FROM leadero_knowledge_relations UNION SELECT DISTINCT target_id FROM leadero_knowledge_relations)
         AND confidence < 0.3
         AND created_at < ?`,
        [Date.now() - olderThanDays * 24 * 60 * 60 * 1000],
      );
      return (result as any)?.changes ?? 0;
    } catch (_e) {
      return 0;
    }
  }

  // ─── Helpers ──────────────────────────────────────────────────────

  private rowToKnowledge(row: any): BrainKnowledge {
    // P3-#14: status column is added by the v6 schema migration. Older rows
    // (or rows created before migration completes) read back as undefined;
    // coerce to 'active' so callers always see a valid BrainConceptStatus.
    const rawStatus = row.status as BrainConceptStatus | undefined;
    const status: BrainConceptStatus =
      rawStatus === "deprecated" || rawStatus === "superseded"
        ? rawStatus
        : "active";
    return {
      id: row.id,
      concept: row.concept,
      description: row.description,
      level: row.level as BrainLevel,
      knowledgeType: (row.knowledge_type as BrainKnowledgeType) || null,
      domain: row.domain,
      confidence: row.confidence,
      keywords: row.keywords ? JSON.parse(row.keywords) : null,
      metadata: row.metadata ? JSON.parse(row.metadata) : null,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      lastVerifiedAt: row.last_verified_at ?? undefined,
      isHidden: !!row.is_hidden,
      status,
    };
  }

  private rowToRelation(row: any): BrainRelation {
    return {
      id: row.id,
      sourceId: row.source_id,
      targetId: row.target_id,
      relationType: row.relation_type,
      strength: row.strength,
      description: row.description,
      createdAt: row.created_at,
    };
  }

  private chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size));
    }
    return chunks;
  }
}

export default new AcademicBrainStore();
