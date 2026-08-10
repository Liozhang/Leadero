/**
 * LensAggregator - real-time aggregate queries for the Domain Lens top bar.
 *
 * Four dimensions:
 *   - consensus     : high-confidence claims (P1 proxy: confidence >= 0.7)
 *   - contradictions: scoped by inquiry (leadero_brain_contradictions)
 *   - open          : low-evidence or low-confidence claims
 *   - crossDomain   : concepts appearing in >=2 distinct domains
 *
 * P1 simplification: the `inquiryId` parameter is accepted by all methods
 * but only `getContradictions` / `countContradictions` filter by it.
 * consensus / open / crossDomain use GLOBAL aggregations across the whole
 * knowledge base as a proxy. P2/P3 will refactor these to consume real
 * EvidenceChain `Σsupport − Σcontradict` per claim (scoped by inquiry).
 *
 * SQL convention for occurrence count (proxy for evidence count):
 *   length(source_item_ids) - length(replace(source_item_ids, ',', '')) + 1
 * guarded by NULL/empty checks (returns 0 occurrences when column is NULL
 * or empty string) to avoid NULL propagation in arithmetic.
 *
 * @module core/brain/domainLens/LensAggregator
 */

import lensStore from './DomainLensStore';
import type { Contradiction } from './types';

export interface AggregateCounts {
  consensus: number;
  contradictions: number;
  open: number;
  crossDomain: number;
}

export interface ConsensusItem {
  conceptId: number;
  concept: string;
  domain: string | null;
  evidenceCount: number;
}

export interface CrossDomainItem {
  concept: string;
  domains: string[];
  occurrenceCount: number;
}

class LensAggregator {
  /**
   * Get all 4 aggregate counts for an inquiry (for the top bar).
   *
   * Note: P1 — only `contradictions` is truly inquiry-scoped; the other
   * three are global proxy counts. See file header.
   */
  async getAggregateCounts(inquiryId: number): Promise<AggregateCounts> {
    const [contradictions, consensus, open, crossDomain] = await Promise.all([
      this.countContradictions(inquiryId),
      this.countConsensus(inquiryId),
      this.countOpen(inquiryId),
      this.countCrossDomain(inquiryId),
    ]);
    return { contradictions, consensus, open, crossDomain };
  }

  async getContradictions(inquiryId: number): Promise<Contradiction[]> {
    // P1: return this inquiry's contradictions + global ones (inquiry_id IS NULL).
    // Spec §6: 矛盾本身全库持久化（不绑定 inquiry），视图查询时按 inquiry.scope 过滤显示。
    // Deep Research pipeline (research-task.ts) syncs with inquiryId=null;
    // UI must surface these global contradictions for any selected inquiry.
    // LIMIT 100: prevent UI flooding when many global contradictions accumulate.
    return lensStore.listContradictions({
      inquiryId,
      status: 'active',
      includeGlobal: true,
      limit: 100,
    });
  }

  private async countContradictions(inquiryId: number): Promise<number> {
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_brain_contradictions
         WHERE (inquiry_id = ? OR inquiry_id IS NULL) AND status = 'active'`,
        [inquiryId],
      );
      return ((rows?.[0] as { c?: number } | undefined) ?? { c: 0 }).c ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.countContradictions failed: ${e}`);
      return 0;
    }
  }

  /**
   * Consensus: claims with high confidence and occurrence_count >= 3.
   * P1 proxy: knowledge.confidence + source_item_ids length.
   * P2/P3 will replace with real EvidenceChain aggregation.
   *
   * Note: `inquiryId` accepted but NOT used for filtering in P1.
   */
  async getConsensus(inquiryId: number): Promise<ConsensusItem[]> {
    void inquiryId; // P1: global aggregation; P2/P3 will scope by inquiry.
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT id, concept, domain, confidence,
           CASE
             WHEN source_item_ids IS NULL OR source_item_ids = '' THEN 0
             ELSE length(source_item_ids)
                  - length(replace(source_item_ids, ',', '')) + 1
           END AS occ
         FROM leadero_academic_knowledge
         WHERE confidence >= 0.7
         ORDER BY confidence DESC, occ DESC
         LIMIT 50`,
      );
      return (rows ?? []).map((r) => {
        const row = r as Record<string, unknown>;
        return {
          conceptId: row.id as number,
          concept: row.concept as string,
          domain: (row.domain as string | null) ?? null,
          evidenceCount: row.occ as number,
        };
      });
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.getConsensus failed: ${e}`);
      return [];
    }
  }

  private async countConsensus(inquiryId: number): Promise<number> {
    void inquiryId; // P1: global aggregation.
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_academic_knowledge WHERE confidence >= 0.7`,
      );
      return ((rows?.[0] as { c?: number } | undefined) ?? { c: 0 }).c ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.countConsensus failed: ${e}`);
      return 0;
    }
  }

  /**
   * Open issues: claims with evidence count < 3 OR confidence < 0.4.
   *
   * Note: `inquiryId` accepted but NOT used for filtering in P1.
   */
  async getOpenIssues(inquiryId: number): Promise<ConsensusItem[]> {
    void inquiryId; // P1: global aggregation.
    try {
      // Wrap in subquery so WHERE can reference the computed `occ` column
      // without relying on SQLite's lenient alias-in-WHERE behavior.
      const rows = await Zotero.DB.queryAsync(
        `SELECT * FROM (
           SELECT k.id, k.concept, k.domain, k.confidence,
             CASE
               WHEN k.source_item_ids IS NULL OR k.source_item_ids = '' THEN 0
               ELSE length(k.source_item_ids)
                    - length(replace(k.source_item_ids, ',', '')) + 1
             END AS occ
           FROM leadero_academic_knowledge k
         ) WHERE occ < 3 OR confidence < 0.4
         ORDER BY occ ASC
         LIMIT 50`,
      );
      return (rows ?? []).map((r) => {
        const row = r as Record<string, unknown>;
        return {
          conceptId: row.id as number,
          concept: row.concept as string,
          domain: (row.domain as string | null) ?? null,
          evidenceCount: row.occ as number,
        };
      });
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.getOpenIssues failed: ${e}`);
      return [];
    }
  }

  private async countOpen(inquiryId: number): Promise<number> {
    void inquiryId; // P1: global aggregation.
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM leadero_academic_knowledge
         WHERE (CASE
                  WHEN source_item_ids IS NULL OR source_item_ids = '' THEN 0
                  ELSE length(source_item_ids)
                       - length(replace(source_item_ids, ',', '')) + 1
                END) < 3
            OR confidence < 0.4`,
      );
      return ((rows?.[0] as { c?: number } | undefined) ?? { c: 0 }).c ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.countOpen failed: ${e}`);
      return 0;
    }
  }

  /**
   * Cross-domain: concepts appearing in >=2 distinct domains.
   *
   * Note: `inquiryId` accepted but NOT used for filtering in P1.
   */
  async getCrossDomain(inquiryId: number): Promise<CrossDomainItem[]> {
    void inquiryId; // P1: global aggregation.
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT concept,
           COUNT(DISTINCT domain) AS domain_count,
           GROUP_CONCAT(DISTINCT domain) AS domains
         FROM leadero_academic_knowledge
         WHERE domain IS NOT NULL
         GROUP BY concept
         HAVING domain_count >= 2
         ORDER BY domain_count DESC
         LIMIT 50`,
      );
      return (rows ?? []).map((r) => {
        const row = r as Record<string, unknown>;
        const domainsRaw = (row.domains as string | null) ?? '';
        return {
          concept: row.concept as string,
          domains: domainsRaw ? domainsRaw.split(',') : [],
          occurrenceCount: row.domain_count as number,
        };
      });
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.getCrossDomain failed: ${e}`);
      return [];
    }
  }

  private async countCrossDomain(inquiryId: number): Promise<number> {
    void inquiryId; // P1: global aggregation.
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS c FROM (
          SELECT concept
          FROM leadero_academic_knowledge
          WHERE domain IS NOT NULL
          GROUP BY concept
          HAVING COUNT(DISTINCT domain) >= 2
        )`,
      );
      return ((rows?.[0] as { c?: number } | undefined) ?? { c: 0 }).c ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] LensAggregator.countCrossDomain failed: ${e}`);
      return 0;
    }
  }
}

export default new LensAggregator();
