/**
 * PaperStructureStore — CRUD for PMR four-tuple rows (paper-level singleton).
 *
 * Dedup key: UNIQUE(item_id). Re-extraction overwrites the row entirely
 * (REPLACE), since PMR is a holistic description per paper.
 *
 * @module core/brain/PaperStructureStore
 */

import type {
  ExtractedPaperStructure,
  PaperStructure,
  ResultMetric,
  ReproducibilityInfo,
} from "../../types/paperAnatomy";

class PaperStructureStore {
  /**
   * Store a PMR structure for a paper. Overwrites any existing row
   * (REPLACE semantics via UNIQUE(item_id)).
   *
   * Returns the row id (0 on failure).
   */
  async storeStructure(structure: ExtractedPaperStructure): Promise<number> {
    try {
      const problemKeywords = structure.problemKeywords
        ? JSON.stringify(structure.problemKeywords.slice(0, 30))
        : null;
      const methodKeywords = structure.methodKeywords
        ? JSON.stringify(structure.methodKeywords.slice(0, 30))
        : null;
      const resultMetrics = structure.resultMetrics
        ? JSON.stringify(structure.resultMetrics.slice(0, 50))
        : null;
      const domainOverlay = structure.domainOverlay
        ? JSON.stringify(structure.domainOverlay)
        : null;
      const reproducibility = structure.reproducibility
        ? JSON.stringify(structure.reproducibility)
        : null;

      await Zotero.DB.queryAsync(
        `INSERT OR REPLACE INTO leadero_paper_structures
           (item_id, problem, problem_keywords, method, method_keywords,
            method_type, result, result_metrics, limitation, design_type,
            domain_overlay, reproducibility)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`,
        [
          structure.itemId,
          structure.problem?.slice(0, 2000) || null,
          problemKeywords,
          structure.method?.slice(0, 2000) || null,
          methodKeywords,
          structure.methodType?.slice(0, 100) || null,
          structure.result?.slice(0, 3000) || null,
          resultMetrics,
          structure.limitation?.slice(0, 2000) || null,
          structure.designType?.slice(0, 100) || null,
          domainOverlay,
          reproducibility,
        ],
      );
      const row = (await Zotero.DB.queryAsync(
        "SELECT id FROM leadero_paper_structures WHERE item_id = ?",
        [structure.itemId],
      )) as any[];
      return row[0]?.id ?? 0;
    } catch (e) {
      Zotero.debug(`[Leadero] PaperStructureStore.storeStructure failed: ${e}`);
      return 0;
    }
  }

  async getStructure(itemId: number): Promise<PaperStructure | null> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_paper_structures WHERE item_id = ?",
        [itemId],
      )) as any[];
      return rows[0] ? this.rowToStructure(rows[0]) : null;
    } catch (e) {
      Zotero.debug(`[Leadero] PaperStructureStore.getStructure failed: ${e}`);
      return null;
    }
  }

  /**
   * Batch fetch structures for multiple items.
   * Returns a Map<itemId, PaperStructure>.
   */
  async getStructuresBatch(
    itemIds: number[],
  ): Promise<Map<number, PaperStructure>> {
    const result = new Map<number, PaperStructure>();
    if (itemIds.length === 0) return result;
    try {
      const placeholders = itemIds.map(() => "?").join(",");
      const rows = (await Zotero.DB.queryAsync(
        `SELECT * FROM leadero_paper_structures WHERE item_id IN (${placeholders})`,
        itemIds,
      )) as any[];
      for (const row of rows) {
        const s = this.rowToStructure(row);
        result.set(s.itemId, s);
      }
    } catch (e) {
      Zotero.debug(`[Leadero] PaperStructureStore.getStructuresBatch failed: ${e}`);
    }
    return result;
  }

  async getStructuresByDesign(methodType: string): Promise<PaperStructure[]> {
    try {
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM leadero_paper_structures WHERE method_type = ? ORDER BY extracted_at DESC",
        [methodType],
      )) as any[];
      return rows.map((r) => this.rowToStructure(r));
    } catch (e) {
      Zotero.debug(`[Leadero] PaperStructureStore.getStructuresByDesign failed: ${e}`);
      return [];
    }
  }

  /**
   * Compare a specific metric across multiple papers.
   * Returns array of {itemId, value, unit?} sorted by itemId.
   */
  async compareMetricsAcrossPapers(
    itemIds: number[],
    metricName: string,
  ): Promise<{ itemId: number; value: string; unit?: string }[]> {
    const structures = await this.getStructuresBatch(itemIds);
    const results: { itemId: number; value: string; unit?: string }[] = [];
    for (const [itemId, s] of structures) {
      if (!s.resultMetrics) continue;
      const metric = s.resultMetrics.find(
        (m: ResultMetric) => m.name.toLowerCase() === metricName.toLowerCase(),
      );
      if (metric) {
        results.push({ itemId, value: metric.value, unit: metric.unit });
      }
    }
    return results.sort((a, b) => a.itemId - b.itemId);
  }

  async deleteStructure(itemId: number): Promise<void> {
    try {
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_paper_structures WHERE item_id = ?",
        [itemId],
      );
    } catch (e) {
      Zotero.debug(`[Leadero] PaperStructureStore.deleteStructure failed: ${e}`);
    }
  }

  private rowToStructure(row: any): PaperStructure {
    return {
      id: row.id,
      itemId: row.item_id,
      problem: row.problem,
      problemKeywords: row.problem_keywords ? JSON.parse(row.problem_keywords) : null,
      method: row.method,
      methodKeywords: row.method_keywords ? JSON.parse(row.method_keywords) : null,
      methodType: row.method_type,
      result: row.result,
      resultMetrics: row.result_metrics ? JSON.parse(row.result_metrics) : null,
      limitation: row.limitation,
      designType: row.design_type,
      domainOverlay: row.domain_overlay ? JSON.parse(row.domain_overlay) : null,
      reproducibility: row.reproducibility
        ? (JSON.parse(row.reproducibility) as ReproducibilityInfo)
        : null,
      extractedAt: row.extracted_at,
    };
  }
}

export default new PaperStructureStore();
