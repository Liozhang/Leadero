/**
 * ContradictionSync — sync EvidenceChain in-memory contradictions to the
 * persistent leadero_brain_contradictions table.
 *
 * EvidenceChain.detectContradictions() returns records with type
 * 'direct' | 'medium_conflict'. The Lens table stores ContradictionType
 * ('direct' | 'medium' | 'latent' | 'cross_domain'), so 'medium_conflict'
 * is mapped to 'medium'.
 *
 * Dedup: the evidence pair (evidenceIdA, evidenceIdB) is encoded as
 * "evidenceIdA vs evidenceIdB" in the stance_b column. Subsequent syncs
 * with the same pair are skipped.
 *
 * Non-fatal: callers (research-task pipeline) wrap calls in try/catch so
 * that any failure is logged but never blocks the pipeline.
 */

import lensStore from './DomainLensStore';
import type { ContradictionType } from './types';

interface EvidenceChainContradiction {
  evidenceIdA: string;
  evidenceIdB: string;
  type: 'direct' | 'medium_conflict';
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

    for (const r of records) {
      const dupKey = this.buildDupKey(r.evidenceIdA, r.evidenceIdB);
      const already = await this.findExisting(dupKey);
      if (already) {
        duplicates++;
        continue;
      }
      const type: ContradictionType =
        r.type === 'medium_conflict' ? 'medium' : 'direct';
      const stanceA = suffix ? `${suffix} ${r.description}` : r.description;
      await lensStore.addContradiction({
        inquiryId,
        claimId: null,
        type,
        severity: type === 'direct' ? 0.85 : 0.5,
        stanceA,
        stanceB: dupKey,
        evidenceAIds: [],
        evidenceBIds: [],
      });
      synced++;
    }
    return { synced, duplicates };
  }

  /**
   * Build the dedup key stored in stance_b. Format: "A vs B".
   */
  private buildDupKey(evidenceIdA: string, evidenceIdB: string): string {
    return `${evidenceIdA} vs ${evidenceIdB}`;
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
