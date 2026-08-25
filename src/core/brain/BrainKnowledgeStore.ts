/**
 * BrainKnowledgeStore - CRUD operations for Academic Brain knowledge entries
 *
 * Manages knowledge entry storage, retrieval, search, and metadata operations.
 * Reuses EmbeddingStore for vector storage (negative IDs distinguish from Zotero items).
 */

import type {
  BrainKnowledge,
  BrainSearchFilters,
  BrainSearchResult,
  BrainStats,
  BrainLevel,
  BrainKnowledgeType,
  BrainConceptStatus,
  CoverageMatrix,
  CoverageMatrixCell,
} from "../../types/brain";
import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";

export class BrainKnowledgeStore {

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
          } catch (e) {
            Zotero.debug("[Leadero] BrainKnowledgeStore.storeKnowledge: keyword JSON parse failed (id=" + old.id + "): " + e);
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
            } catch (e) {
              Zotero.debug("[Leadero] BrainKnowledgeStore.storeKnowledge: source_item_ids JSON parse failed (id=" + old.id + "): " + e);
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
            } catch (e) {
              Zotero.debug("[Leadero] BrainKnowledgeStore.storeKnowledge: idRow0 result access failed: " + e);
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
    } catch (e) {
      Zotero.debug("[Leadero] BrainKnowledgeStore.getKnowledge(" + id + ") failed: " + e);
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
    } catch (e) {
      Zotero.debug("[Leadero] BrainKnowledgeStore.getAllKnowledge failed: " + e);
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
      // v1.53 2026-08-24：chip 多选筛选（Concepts 页接入）；数组非空时与单值字段 AND 叠加
      if (filters.levels && filters.levels.length > 0) {
        conditions.push(
          `level IN (${filters.levels.map(() => "?").join(", ")})`,
        );
        params.push(...filters.levels);
      }
      if (
        filters.knowledgeTypes &&
        filters.knowledgeTypes.length > 0
      ) {
        conditions.push(
          `knowledge_type IN (${filters.knowledgeTypes.map(() => "?").join(", ")})`,
        );
        params.push(...filters.knowledgeTypes);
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
              } catch (e) {
                Zotero.debug("[Leadero] BrainKnowledgeStore.searchKnowledge: collection get failed (id=" + filters.collectionId + "): " + e);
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
          } catch (e) {
            Zotero.debug("[Leadero] BrainKnowledgeStore.searchKnowledge: source_item_ids JSON parse failed (idx=" + idx + "): " + e);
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
    } catch (e) {
      // Zotero integration: best-effort timestamp refresh
      Zotero.debug("[Leadero] BrainKnowledgeStore.verifyConcept(" + conceptId + ") failed: " + e);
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
    } catch (e) {
      Zotero.debug("[Leadero] BrainKnowledgeStore.getStaleConcepts failed: " + e);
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

  /**
   * Paper Anatomy: update the three anatomy columns for a concept.
   * Called by UncertaintyStore.aggregateForConcept.
   *
   * Only writes non-undefined fields, so callers can update a subset.
   * Setting undefined leaves the column unchanged.
   */
  async updateAnatomy(
    id: number,
    fields: {
      modality?: BrainKnowledge["modality"];
      evidenceStrength?: number;
      uncertaintyScore?: number;
    },
  ): Promise<void> {
    const sets: string[] = [];
    const params: any[] = [];
    if (fields.modality !== undefined) {
      sets.push("modality = ?");
      params.push(fields.modality);
    }
    if (fields.evidenceStrength !== undefined) {
      sets.push("evidence_strength = ?");
      params.push(fields.evidenceStrength);
    }
    if (fields.uncertaintyScore !== undefined) {
      sets.push("uncertainty_score = ?");
      params.push(fields.uncertaintyScore);
    }
    if (sets.length === 0) return;
    sets.push("updated_at = ?");
    params.push(Date.now());
    params.push(id);
    try {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_academic_knowledge SET ${sets.join(", ")} WHERE id = ?`,
        params,
      );
    } catch (e) {
      Zotero.debug(`[Leadero] AcademicBrainStore.updateAnatomy failed: ${e}`);
    }
  }


  protected rowToKnowledge(row: any): BrainKnowledge {
    // P3-#14: status column is added by the v6 schema migration. Older rows
    // (or rows created before migration completes) read back as undefined;
    // coerce to 'active' so callers always see a valid BrainConceptStatus.
    const rawStatus = row.status as BrainConceptStatus | undefined;
    const status: BrainConceptStatus =
      rawStatus === "deprecated" || rawStatus === "superseded" ||
      rawStatus === "retracted" || rawStatus === "disputed"
        ? rawStatus
        : "active";
    // Paper Anatomy (v7): modality / evidenceStrength / uncertaintyScore
    const rawModality = row.modality as BrainKnowledge["modality"] | undefined;
    const modality: BrainKnowledge["modality"] =
      rawModality === "definitive" ||
      rawModality === "probable" ||
      rawModality === "possible" ||
      rawModality === "speculative"
        ? rawModality
        : "probable";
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
      modality,
      evidenceStrength: row.evidence_strength ?? 0,
      uncertaintyScore: row.uncertainty_score ?? 0,
      sourceItemIds: (() => {
        try {
          const raw = row.source_item_ids;
          if (!raw) return [];
          const parsed = JSON.parse(raw);
          return Array.isArray(parsed) ? parsed.filter((n: any) => Number.isFinite(n)) : [];
        } catch (e) {
          Zotero.debug("[Leadero] BrainKnowledgeStore.rowToKnowledge: source_item_ids JSON parse failed (id=" + row.id + "): " + e);
          return [];
        }
      })(),
    };
  }

  protected chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size));
    }
    return chunks;
  }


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

  /**
   * Coverage matrix for the metacognitive heatmap (C18).
   *
   * Returns a domain × level grid of concept counts + avg confidence.
   * Reuses the same GROUP BY as getStats() but keeps the two dimensions
   * separate (getStats collapses them). Sparse/zero cells are the
   * "knowledge boundary" the heatmap visualizes.
   *
   * Excludes deprecated/superseded concepts (status='active' only) so the
   * heatmap reflects current knowledge, not abandoned ideas.
   */
  async getCoverageMatrix(): Promise<CoverageMatrix> {
    const LEVELS: BrainLevel[] = ['L1', 'L2', 'L3', 'L4', 'L5'];
    const empty: CoverageMatrix = {
      domains: [],
      levels: LEVELS,
      cells: [],
      domainTotals: [],
      levelTotals: LEVELS.map(() => 0),
      totalConcepts: 0,
    };
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT domain, level, COUNT(*) as count, AVG(confidence) as avgConf
         FROM leadero_academic_knowledge
         WHERE status = 'active'
         GROUP BY domain, level`,
      );
      if (!rows || rows.length === 0) return empty;

      // Aggregate into a map: domain → level → {count, avgConf, sumConf}
      const domainMap = new Map<string, Map<BrainLevel, { count: number; confSum: number }>>();
      const domainTotalsMap = new Map<string, number>();
      for (const row of rows) {
        const domain = row.domain || 'general';
        const level = (row.level as BrainLevel) || 'L2';
        const count = row.count || 0;
        const avgConf = row.avgConf ?? 0;
        if (!domainMap.has(domain)) domainMap.set(domain, new Map());
        const levelMap = domainMap.get(domain)!;
        const prev = levelMap.get(level) ?? { count: 0, confSum: 0 };
        levelMap.set(level, { count: prev.count + count, confSum: prev.confSum + count * avgConf });
        domainTotalsMap.set(domain, (domainTotalsMap.get(domain) ?? 0) + count);
      }

      // Sort domains by total concept count desc (dense areas first).
      const domains = [...domainMap.keys()].sort(
        (a, b) => (domainTotalsMap.get(b) ?? 0) - (domainTotalsMap.get(a) ?? 0),
      );

      // Build cell matrix + level totals.
      const cells: CoverageMatrixCell[][] = [];
      const levelTotals = LEVELS.map(() => 0);
      let totalConcepts = 0;
      for (const domain of domains) {
        const levelMap = domainMap.get(domain)!;
        const rowCells: CoverageMatrixCell[] = LEVELS.map((lv) => {
          const entry = levelMap.get(lv);
          const count = entry?.count ?? 0;
          const avgConfidence = count > 0 ? entry!.confSum / count : 0;
          levelTotals[LEVELS.indexOf(lv)] += count;
          totalConcepts += count;
          return { count, avgConfidence };
        });
        cells.push(rowCells);
      }

      return {
        domains,
        levels: LEVELS,
        cells,
        domainTotals: domains.map((d) => domainTotalsMap.get(d) ?? 0),
        levelTotals,
        totalConcepts,
      };
    } catch (_e) {
      return empty;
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
    } catch (e) {
      Zotero.debug("[Leadero] BrainKnowledgeStore.cleanupOrphans failed: " + e);
      return 0;
    }
  }
}
