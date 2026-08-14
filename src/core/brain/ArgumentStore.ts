/**
 * ArgumentStore — CRUD for Toulmin argument rows (claim-level).
 *
 * Dedup key: UNIQUE(claim_id, source_item_id). On conflict, keep the
 * higher confidence and merge Toulmin six-tuple fields via COALESCE
 * (existing non-NULL wins, preserving prior extractions).
 *
 * @module core/brain/ArgumentStore
 */

import type {
  ExtractedArgument,
  ToulminArgument,
  Modality,
  ArgumentType,
} from "../../types/paperAnatomy";
import { modalityRank, MODALITY_ORDER } from "../../types/paperAnatomy";
import { hashClaim } from "../research/claimIdHash";

const VALID_ARGUMENT_TYPES = new Set<ArgumentType>([
  "deductive",
  "inductive",
  "abductive",
  "analogical",
]);

const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);

function clampModality(raw: any): Modality {
  return VALID_MODALITIES.has(raw) ? raw : "probable";
}

function clampArgumentType(raw: any): ArgumentType | null {
  return VALID_ARGUMENT_TYPES.has(raw) ? raw : null;
}

class ArgumentStore {
  /**
   * Store an extracted argument. The claimId is derived from claimText
   * via hashClaim — caller does NOT pass it.
   *
   * Returns the row id (0 on failure).
   */
  async storeArgument(
    arg: ExtractedArgument & { sourceItemId?: number },
  ): Promise<number> {
    try {
      const claimText = String(arg.claimText || "").trim().slice(0, 300);
      if (!claimText) return 0;

      const claimId = hashClaim(claimText);
      // H-5: 0 = "no source item" sentinel. The column is NOT NULL since the
      // v8 schema migration — the old `?? null` made UNIQUE(claim_id,
      // source_item_id) inert (SQLite NULLs never conflict) and every call
      // inserted a duplicate row.
      const sourceItemId = arg.sourceItemId ?? 0;
      const modality = clampModality(arg.modality);
      const confidence = Math.min(1, Math.max(0, Number(arg.confidence) || 0.5));
      const argumentType = clampArgumentType(arg.argumentType);

      // Single UPSERT: insert new row, or on conflict keep max(confidence)
      // and overwrite other fields with latest extraction. Two queries total
      // (UPSERT + SELECT id) instead of the previous three-step dance.
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_arguments
           (claim_id, claim_text, source_item_id, datum, warrant, backing,
            qualifier, rebuttal, argument_type, modality, confidence, section,
            location_hint)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(claim_id, source_item_id) DO UPDATE SET
           confidence = MAX(leadero_arguments.confidence, excluded.confidence),
           datum = excluded.datum,
           warrant = excluded.warrant,
           backing = excluded.backing,
           qualifier = excluded.qualifier,
           rebuttal = excluded.rebuttal,
           argument_type = excluded.argument_type,
           modality = excluded.modality,
           section = excluded.section,
           location_hint = excluded.location_hint,
           updated_at = (strftime('%s','now') * 1000)`,
        [
          claimId,
          claimText,
          sourceItemId,
          arg.datum?.slice(0, 1000) || null,
          arg.warrant?.slice(0, 1000) || null,
          arg.backing?.slice(0, 1000) || null,
          arg.qualifier?.slice(0, 200) || null,
          arg.rebuttal?.slice(0, 1000) || null,
          argumentType,
          modality,
          confidence,
          arg.section?.slice(0, 100) || null,
          arg.locationHint?.slice(0, 200) || null,
        ],
      );
      const row = (await Zotero.DB.queryAsync(
        "SELECT id FROM leadero_arguments WHERE claim_id = ? AND source_item_id = ?",
        [claimId, sourceItemId],
      )) as any[];
      return row[0]?.id ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentStore.storeArgument failed: ${e}`);
      return 0;
    }
  }

  async getArgumentsForClaim(claimId: string): Promise<ToulminArgument[]> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_arguments WHERE claim_id = ? ORDER BY confidence DESC",
        [claimId],
      )) as any[];
      return rows.map((r) => this.rowToArgument(r));
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentStore.getArgumentsForClaim failed: ${e}`);
      return [];
    }
  }

  async getArgumentsForItem(itemId: number): Promise<ToulminArgument[]> {
    try {
      // L-24: rank modality by evidential strength (definitive > probable >
      // possible > speculative) via a CASE expression — the old
      // `ORDER BY modality` was lexicographic ('possible' < 'probable'
      // < 'speculative' < 'definitive'), inverting the intended order.
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_arguments WHERE source_item_id = ? " +
          "ORDER BY CASE modality WHEN 'definitive' THEN 0 WHEN 'probable' THEN 1 " +
          "WHEN 'possible' THEN 2 WHEN 'speculative' THEN 3 ELSE 4 END, confidence DESC",
        [itemId],
      )) as any[];
      return rows.map((r) => this.rowToArgument(r));
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentStore.getArgumentsForItem failed: ${e}`);
      return [];
    }
  }

  /**
   * Given a claimId, return the strongest argument + its evidence chain info.
   * evidenceStrength = max(confidence) across all arguments for this claim
   * where modality is probable or stronger.
   */
  async getArgumentChain(
    claimId: string,
  ): Promise<{
    argument: ToulminArgument | null;
    relatedClaims: string[];
    evidenceStrength: number;
  } | null> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_arguments WHERE claim_id = ? ORDER BY confidence DESC",
        [claimId],
      )) as any[];
      if (rows.length === 0) return null;
      const args = rows.map((r) => this.rowToArgument(r));
      const strongest = args[0];
      const relatedClaims = Array.from(
        new Set(args.flatMap((a) => [a.datum, a.backing, a.warrant].filter(Boolean) as string[])),
      ).slice(0, 20);
      const evidenceStrength = Math.max(
        0,
        ...args
          .filter((a) => modalityRank(a.modality) <= modalityRank("probable"))
          .map((a) => a.confidence),
      );
      return { argument: strongest, relatedClaims, evidenceStrength };
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentStore.getArgumentChain failed: ${e}`);
      return null;
    }
  }

  /**
   * Find concept IDs that contain the claim text in their concept or description.
   * Used by BeliefRevisor to populate the reserved conceptIds field.
   */
  async findConceptIdsForClaim(claimId: string): Promise<number[]> {
    try {
      // Get the claim text first
      const claimRow = (await Zotero.DB.queryAsync(
        "SELECT claim_text FROM leadero_arguments WHERE claim_id = ? LIMIT 1",
        [claimId],
      )) as any[];
      if (!claimRow[0]?.claim_text) return [];
      const claimText = claimRow[0].claim_text as string;

      // Extract keywords from the claim text — the prior approach used a
      // single 80-char prefix LIKE which almost never matched concept names
      // (claims are sentences, concepts are short nouns). Now we extract
      // individual keywords and OR-search them.
      const STOP_WORDS = new Set([
        "the", "and", "for", "are", "but", "not", "you", "all", "can", "had",
        "her", "was", "one", "our", "out", "has", "have", "from", "this",
        "that", "with", "they", "will", "each", "make", "like", "were",
        "been", "more", "than", "very", "some", "them", "other", "into",
        "would", "about", "there", "their", "what", "which", "when", "your",
        "study", "result", "show", "shown", "found", "using", "based",
        "的研究", "结果", "表明", "发现", "使用", "基于",
      ]);
      const keywords = claimText
        .toLowerCase()
        .split(/[^a-zA-Z0-9\u4e00-\u9fff]+/)
        .filter((w) =>
          /[\u4e00-\u9fff]/.test(w) ? w.length >= 2 : w.length >= 3,
        )
        .filter((w) => !STOP_WORDS.has(w))
        .slice(0, 5); // limit to avoid over-matching

      if (keywords.length === 0) return [];

      // OR search: any keyword match against concept name or description
      const conditions = keywords
        .map(() => "(concept LIKE ? OR description LIKE ?)")
        .join(" OR ");
      const params = keywords.flatMap((k) => [`%${k}%`, `%${k}%`]);

      const rows = (await Zotero.DB.queryAsync(
        `SELECT DISTINCT id FROM leadero_academic_knowledge
         WHERE ${conditions}
         ORDER BY confidence DESC LIMIT 10`,
        params,
      )) as any[];
      return rows.map((r) => r.id as number);
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentStore.findConceptIdsForClaim failed: ${e}`);
      return [];
    }
  }

  async deleteArgumentsForItem(itemId: number): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_arguments WHERE source_item_id = ?",
        [itemId],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] ArgumentStore.deleteArgumentsForItem failed: ${e}`);
    }
  }

  private rowToArgument(row: any): ToulminArgument {
    return {
      id: row.id,
      claimId: row.claim_id,
      claimText: row.claim_text,
      // H-5: map the 0 sentinel back to null for consumers (0 is never a
      // real Zotero item id).
      sourceItemId: Number(row.source_item_id) > 0 ? row.source_item_id : null,
      datum: row.datum,
      warrant: row.warrant,
      backing: row.backing,
      qualifier: row.qualifier,
      rebuttal: row.rebuttal,
      argumentType: clampArgumentType(row.argument_type),
      modality: clampModality(row.modality),
      confidence: row.confidence,
      section: row.section,
      locationHint: row.location_hint,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
    };
  }
}

export default new ArgumentStore();
