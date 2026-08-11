/**
 * UncertaintyStore — CRUD for uncertainty signal rows (claim/concept/result level).
 *
 * Dedup key: UNIQUE(target_type, target_id, signal_type). On conflict,
 * keep the higher confidence and merge hedging_words (union).
 *
 * Also provides aggregation methods that feed back into
 * BrainKnowledgeStore.updateAnatomy for concept-level scores.
 *
 * @module core/brain/UncertaintyStore
 */

import type {
  UncertaintySignal,
  StoredUncertaintySignal,
  UncertaintySignalType,
  UncertaintyTargetType,
  Modality,
  ConceptAnatomySummary,
  ClaimAnatomySummary,
} from "../../types/paperAnatomy";
import {
  MODALITY_ORDER,
  weakerModality,
} from "../../types/paperAnatomy";
import brainSchema from "./schema";

const VALID_SIGNAL_TYPES = new Set<UncertaintySignalType>([
  "hedging",
  "sample_size",
  "conflict",
  "bias",
  "limitation",
  "reproducibility",
]);

const VALID_TARGET_TYPES = new Set<UncertaintyTargetType>(["claim", "concept", "result"]);

const VALID_MODALITIES = new Set<Modality>(MODALITY_ORDER);

class UncertaintyStore {
  /**
   * Store an uncertainty signal. Dedup by (target_type, target_id, signal_type).
   */
  async storeSignal(signal: UncertaintySignal): Promise<void> {
    try {
      if (!VALID_SIGNAL_TYPES.has(signal.signalType)) return;
      if (!VALID_TARGET_TYPES.has(signal.targetType)) return;

      const modality = signal.modality && VALID_MODALITIES.has(signal.modality)
        ? signal.modality
        : null;
      const confidence = signal.confidence !== undefined
        ? Math.min(1, Math.max(0, Number(signal.confidence) || 0.5))
        : null;
      const hedgingWords = signal.hedgingWords
        ? JSON.stringify(signal.hedgingWords.slice(0, 20))
        : null;

      // Check for existing row to merge hedging_words
      const existing = (await Zotero.DB.queryAsync(
        "SELECT hedging_words, confidence FROM leadero_uncertainty_signals WHERE target_type = ? AND target_id = ? AND signal_type = ?",
        [signal.targetType, signal.targetId, signal.signalType],
      )) as any[];

      if (existing.length > 0) {
        const old = existing[0];
        const oldWords = old.hedging_words ? JSON.parse(old.hedging_words) : [];
        const newWords = signal.hedgingWords || [];
        const mergedWords = Array.from(new Set([...oldWords, ...newWords])).slice(0, 20);
        const mergedConfidence = Math.max(old.confidence ?? 0, confidence ?? 0);
        await Zotero.DB.queryAsync(
          `UPDATE leadero_uncertainty_signals SET
             hedging_words = ?, confidence = ?, reason = ?,
             detected_at = (strftime('%s','now') * 1000)
           WHERE target_type = ? AND target_id = ? AND signal_type = ?`,
          [
            JSON.stringify(mergedWords),
            mergedConfidence,
            signal.reason.slice(0, 500),
            signal.targetType,
            signal.targetId,
            signal.signalType,
          ],
        );
      } else {
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_uncertainty_signals
             (target_type, target_id, signal_type, modality, hedging_words,
              confidence, reason, source_item_id)
           VALUES (?,?,?,?,?,?,?,?)`,
          [
            signal.targetType,
            signal.targetId,
            signal.signalType,
            modality,
            hedgingWords,
            confidence,
            signal.reason.slice(0, 500),
            signal.sourceItemId ?? null,
          ],
        );
      }
    } catch (e) {
      Zotero.debug(`[Leadero] UncertaintyStore.storeSignal failed: ${e}`);
    }
  }

  async getSignalsForTarget(
    targetType: UncertaintyTargetType,
    targetId: string,
  ): Promise<StoredUncertaintySignal[]> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_uncertainty_signals WHERE target_type = ? AND target_id = ? ORDER BY detected_at DESC",
        [targetType, targetId],
      )) as any[];
      return rows.map((r) => this.rowToSignal(r));
    } catch (e) {
      Zotero.debug(`[Leadero] UncertaintyStore.getSignalsForTarget failed: ${e}`);
      return [];
    }
  }

  /**
   * Aggregate uncertainty for a concept: collect all signals, compute
   * a simple transparent score. No magic-number weights.
   *
   * uncertaintyScore = min(1, signalCount × 0.2)
   *   — 0 signals = 0 (certain), 5+ signals = 1.0 (highly uncertain)
   *
   * evidenceStrength = hasConflict ? 0 : max(0, 1 - uncertaintyScore)
   *   — conflict/bias signals zero out evidence strength
   *
   * modality = weakest signal modality (conservative)
   */
  async aggregateForConcept(conceptId: number): Promise<ConceptAnatomySummary> {
    const signals = await this.getSignalsForTarget("concept", String(conceptId));
    const uncertaintyScore = Math.min(1, signals.length * 0.2);
    const hasConflict = signals.some(
      (s) => s.signalType === "conflict" || s.signalType === "bias",
    );
    const evidenceStrength = hasConflict ? 0 : Math.max(0, 1 - uncertaintyScore);
    const signalModalities = signals.map((s) => s.modality).filter(Boolean) as Modality[];
    const modality = signalModalities.length > 0
      ? signalModalities.reduce((w, m) => weakerModality(w, m))
      : "probable";
    return { conceptId, modality, uncertaintyScore, evidenceStrength, signals };
  }

  /**
   * Aggregate uncertainty for a claim.
   * netConfidence = 1 - min(1, signalCount × 0.2)
   *   — simple inverse: more signals → less confidence. Transparent.
   */
  async aggregateForClaim(claimId: string): Promise<ClaimAnatomySummary> {
    const signals = await this.getSignalsForTarget("claim", claimId);
    const uncertaintyScore = Math.min(1, signals.length * 0.2);
    const signalModalities = signals.map((s) => s.modality).filter(Boolean) as Modality[];
    const modality = signalModalities.length > 0
      ? signalModalities.reduce((w, m) => weakerModality(w, m))
      : "probable";
    return {
      claimId,
      modality,
      netConfidence: 1 - uncertaintyScore,
      signals,
    };
  }

  async deleteSignalsForTarget(
    targetType: UncertaintyTargetType,
    targetId: string,
  ): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_uncertainty_signals WHERE target_type = ? AND target_id = ?",
        [targetType, targetId],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] UncertaintyStore.deleteSignalsForTarget failed: ${e}`);
    }
  }

  private rowToSignal(row: any): StoredUncertaintySignal {
    const rawModality = row.modality;
    const modality: Modality | undefined =
      rawModality && VALID_MODALITIES.has(rawModality) ? rawModality : undefined;
    return {
      targetType: row.target_type,
      targetId: row.target_id,
      signalType: row.signal_type,
      modality,
      hedgingWords: row.hedging_words ? JSON.parse(row.hedging_words) : undefined,
      confidence: row.confidence ?? undefined,
      reason: row.reason || "",
      sourceItemId: row.source_item_id ?? undefined,
      id: row.id,
      detectedAt: row.detected_at,
    };
  }
}

// Ensure schema is initialized before any store operation.
// brainSchema.initialize() is idempotent (guards on this.initialized).
export async function ensureUncertaintySchema(): Promise<void> {
  await brainSchema.initialize();
}

export default new UncertaintyStore();
