/**
 * Crosslink handlers — read-only cross-module query tools.
 *
 * Allows agents in one module to query data from another module.
 * All tools are read-only — no writes to any module's data.
 */

import type { BrainSearchFilters } from "../../../../types/brain";

const crosslinkHandlers = {
  /**
   * Search Academic Brain for concepts related to a query/domain.
   * Read-only — does not modify brain data.
   */
  async crosslinkSearchBrain(args: {
    query: string;
    domain?: string;
    limit?: number;
  }): Promise<{
    success: boolean;
    concepts: Array<{
      id: number;
      concept: string;
      description: string;
      level: string;
      domain: string;
      confidence: number;
      keywords: string[];
    }>;
    total: number;
    error?: string;
  }> {
    try {
      const { default: academicBrainStore } = await import("../../../brain/AcademicBrainStore");

      const filters: BrainSearchFilters = {};
      if (args.domain) filters.domain = args.domain;

      const result = await academicBrainStore.searchKnowledge(
        args.query,
        filters,
        1,
        args.limit || 10,
      );

      const concepts = result.items.map((item) => ({
        id: item.id,
        concept: item.concept,
        description: item.description,
        level: item.level,
        domain: item.domain || "",
        confidence: item.confidence,
        keywords: item.keywords ? JSON.parse(item.keywords) : [],
      }));

      return { success: true, concepts, total: result.total };
    } catch (e: any) {
      return { success: false, concepts: [], total: 0, error: e.message || String(e) };
    }
  },
};

export default crosslinkHandlers;
