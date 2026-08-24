/**
 * ContradictionSync — sync EvidenceChain in-memory contradictions to the
 * persistent leadero_brain_contradictions table.
 *
 * EvidenceChain.detectContradictions() returns records with type
 * 'direct' | 'temporal' | 'medium_conflict' (per evidenceChainTypes.ts).
 * The Lens table stores ContradictionType
 * ('direct' | 'medium' | 'latent' | 'cross_domain'), so:
 *   - 'direct'        -> 'direct'      (severity 0.85)
 *   - 'medium_conflict' -> 'medium'    (severity 0.50)
 *   - 'temporal'      -> 'latent'      (severity 0.60, time-based tension)
 *
 * Dedup: the evidence pair (evidenceIdA, evidenceIdB) is encoded as
 * "A vs B" (sorted) in the stance_b column. Order-insensitive to handle
 * EvidenceChain's non-deterministic iteration order.
 *
 * Non-fatal: callers (research-task pipeline) wrap calls in try/catch so
 * that any failure is logged but never blocks the pipeline.
 */

import lensStore from './DomainLensStore';
import type { ContradictionType } from './types';

type EvidenceChainContradictionType =
  | 'direct'
  | 'temporal'
  | 'medium_conflict';

interface EvidenceChainContradiction {
  evidenceIdA: string;
  evidenceIdB: string;
  type: EvidenceChainContradictionType;
  description: string;
  detectedAt: number;
}

export interface SyncResult {
  synced: number;
  duplicates: number;
}

class ContradictionSync {
  /**
   * Sync EvidenceChain in-memory contradictions into the persistent
   * leadero_brain_contradictions table. Skips duplicates by evidence pair.
   *
   * stanceASuffix: a tag (e.g. test prefix) prepended to stance_a to allow
   * test isolation. In production, pass null/undefined.
   */
  async syncFromRecords(
    records: EvidenceChainContradiction[],
    options?: {
      inquiryId?: number | null;
      stanceASuffix?: string | null;
    },
  ): Promise<SyncResult> {
    let synced = 0;
    let duplicates = 0;
    const inquiryId = options?.inquiryId ?? null;
    const suffix = options?.stanceASuffix ?? '';
    // evidenceId 即 Zotero itemId 的字符串形式（shared-helpers.ts:108）→ 转 number[] 供前端溯源
    const toId = (s: string | undefined): number[] => {
      if (!s) return [];
      const n = Number(s);
      return Number.isFinite(n) && n > 0 ? [n] : [];
    };

    for (const r of records) {
      const dupKey = this.buildDupKey(r.evidenceIdA, r.evidenceIdB);
      const already = await this.findExisting(dupKey);
      if (already) {
        duplicates++;
        continue;
      }
      const { type, severity } = this.mapType(r.type);
      const stanceA = suffix ? `${suffix} ${r.description}` : r.description;
      await lensStore.addContradiction({
        inquiryId,
        claimId: null,
        type,
        severity,
        stanceA,
        stanceB: dupKey,
        evidenceAIds: toId(r.evidenceIdA),
        evidenceBIds: toId(r.evidenceIdB),
      });
      synced++;
    }
    return { synced, duplicates };
  }

  /**
   * Map EvidenceChain contradiction type to Lens ContradictionType + severity.
   * Handles all 3 EC types: direct / temporal / medium_conflict.
   */
  private mapType(
    ecType: EvidenceChainContradictionType,
  ): { type: ContradictionType; severity: number } {
    switch (ecType) {
      case 'direct':
        return { type: 'direct', severity: 0.85 };
      case 'medium_conflict':
        return { type: 'medium', severity: 0.5 };
      case 'temporal':
        // Time-based tension — underlying disagreement not yet direct opposition.
        // Treat as latent (the most common contradiction type in longitudinal studies).
        return { type: 'latent', severity: 0.6 };
      default:
        return { type: 'direct', severity: 0.85 };
    }
  }

  /**
   * Build the dedup key stored in stance_b. Format: "A vs B" (sorted).
   * Sort ensures order-insensitive dedup: EvidenceChain may emit the same
   * evidence pair as (A,B) or (B,A) depending on iteration order.
   */
  private buildDupKey(evidenceIdA: string, evidenceIdB: string): string {
    return [evidenceIdA, evidenceIdB].sort().join(' vs ');
  }

  /**
   * Look up whether this evidence pair was already synced.
   * Stored in stance_b field as "evidenceIdA vs evidenceIdB".
   */
  private async findExisting(dupKey: string): Promise<boolean> {
    const rows = await Zotero.DB.queryAsync(
      `SELECT id FROM leadero_brain_contradictions WHERE stance_b = ? LIMIT 1`,
      [dupKey],
    );
    return (rows ?? []).length > 0;
  }
}

export default new ContradictionSync();
