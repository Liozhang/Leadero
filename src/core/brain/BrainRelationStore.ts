/**
 * BrainRelationStore - CRUD operations for knowledge concept relations
 *
 * Manages relation storage and retrieval between academic knowledge concepts.
 */

import type { BrainRelation } from "../../types/brain";
import { SAFE_BATCH_SIZE as BATCH_SIZE } from "../../utils/constants";

export class BrainRelationStore {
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

  // ─── Helpers ──────────────────────────────────────────────────────

  protected rowToRelation(row: any): BrainRelation {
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
}
