/**
 * BrainNetworkStore - Network graph operations for Academic Brain
 *
 * Manages concept network graph queries including BFS traversal
 * and recent concept subgraph extraction.
 */

import type { BrainNetworkGraph, BrainNetworkNode, BrainNetworkEdge } from "../../types/brain";
import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";
import { BrainKnowledgeStore } from "./BrainKnowledgeStore";

export class BrainNetworkStore extends BrainKnowledgeStore {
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
      } catch (e) {
        Zotero.debug("[Leadero] BrainNetworkStore: source_item_ids JSON parse failed (row " + row.id + "): " + e);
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

  // ─── Helpers ──────────────────────────────────────────────────────

  protected chunkArray<T>(arr: T[], size: number): T[][] {
    const chunks: T[][] = [];
    for (let i = 0; i < arr.length; i += size) {
      chunks.push(arr.slice(i, i + size));
    }
    return chunks;
  }
}
