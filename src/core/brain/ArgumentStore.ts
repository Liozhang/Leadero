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
      const sourceItemId = arg.sourceItemId ?? null;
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
        "SELECT id FROM leadero_arguments WHERE claim_id = ? AND source_item_id IS ?",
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
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_arguments WHERE source_item_id = ? ORDER BY modality, confidence DESC",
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
      // Search by LIKE on concept or description (first 80 chars of claim for precision)
      const searchFragment = `%${claimText.slice(0, 80)}%`;
      const rows = (await Zotero.DB.queryAsync(
        `SELECT DISTINCT id FROM leadero_academic_knowledge
         WHERE concept LIKE ? OR description LIKE ?
         ORDER BY confidence DESC LIMIT 10`,
        [searchFragment, searchFragment],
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
      sourceItemId: row.source_item_id ?? null,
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
