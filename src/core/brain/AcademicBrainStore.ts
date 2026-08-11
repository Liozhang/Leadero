/**
 * AcademicBrainStore - CRUD operations for the Academic Brain knowledge base
 *
 * Facade that composes specialized sub-stores:
 *   BrainKnowledgeStore   — knowledge entry CRUD + search
 *   BrainRelationStore    — concept relations
 *   BrainNetworkStore     — network graph queries
 *   BrainQueryStore       — processing logs, batch stats, cleanup
 *
 * Reuses EmbeddingStore for vector storage (negative IDs distinguish from Zotero items).
 *
 * @module core/brain/AcademicBrainStore
 */

import type {
  BrainKnowledge,
  BrainRelation,
  BrainSearchFilters,
  BrainSearchResult,
  BrainStats,
  BrainNetworkGraph,
  BrainSourceType,
  BrainLevel,
  CoverageMatrix,
} from "../../types/brain";

import { BrainKnowledgeStore } from "./BrainKnowledgeStore";
import { BrainRelationStore } from "./BrainRelationStore";
import { BrainNetworkStore } from "./BrainNetworkStore";
import { BrainQueryStore } from "./BrainQueryStore";

class AcademicBrainStore {
  private initialized = false;
  private readonly knowledge = new BrainKnowledgeStore();
  private readonly relations = new BrainRelationStore();
  private readonly network = new BrainNetworkStore();
  private readonly queries = new BrainQueryStore();

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Schema is initialized by brain/schema.ts in hooks.ts Phase 1
    this.initialized = true;
  }

  // ─── Knowledge CRUD ──────────────────────────────────────────────

  async storeKnowledge(entry: {
    concept: string;
    description: string;
    level: BrainLevel;
    knowledgeType?: any;
    domain?: string | null;
    confidence: number;
    keywords?: string[] | null;
    metadata?: Record<string, any> | null;
    itemId?: number;
  }): Promise<number> {
    return this.knowledge.storeKnowledge(entry);
  }

  async getKnowledge(id: number): Promise<BrainKnowledge | null> {
    return this.knowledge.getKnowledge(id);
  }

  async getKnowledgeBatch(ids: number[]): Promise<Map<number, BrainKnowledge>> {
    return this.knowledge.getKnowledgeBatch(ids);
  }

  async searchKnowledge(
    query: string,
    filters: BrainSearchFilters,
    page: number = 1,
    pageSize: number = 20,
  ): Promise<BrainSearchResult> {
    return this.knowledge.searchKnowledge(query, filters, page, pageSize);
  }

  async verifyConcept(conceptId: number): Promise<void> {
    return this.knowledge.verifyConcept(conceptId);
  }

  async getStaleConcepts(thresholdDays: number = 180): Promise<BrainKnowledge[]> {
    return this.knowledge.getStaleConcepts(thresholdDays);
  }

  async deleteKnowledge(ids: number[]): Promise<void> {
    return this.knowledge.deleteKnowledge(ids);
  }

  async setHidden(id: number, hidden: boolean): Promise<void> {
    return this.knowledge.setHidden(id, hidden);
  }

  /**
   * Paper Anatomy: update modality / evidenceStrength / uncertaintyScore
   * for a concept. Delegates to BrainKnowledgeStore.updateAnatomy.
   */
  async updateAnatomy(
    id: number,
    fields: {
      modality?: import("../../types/brain").BrainKnowledge["modality"];
      evidenceStrength?: number;
      uncertaintyScore?: number;
    },
  ): Promise<void> {
    return this.knowledge.updateAnatomy(id, fields);
  }

  // ─── Relations ───────────────────────────────────────────────────

  async storeRelation(
    sourceId: number,
    targetId: number,
    relationType: string,
    strength: number = 0.5,
    description?: string,
  ): Promise<void> {
    return this.relations.storeRelation(sourceId, targetId, relationType, strength, description);
  }

  async getRelationsForConcept(id: number): Promise<BrainRelation[]> {
    return this.relations.getRelationsForConcept(id);
  }

  // ─── Network Graph ───────────────────────────────────────────────

  async getNetworkGraph(
    seedIds: number[],
    depth: number = 2,
    maxNodes: number = 100,
  ): Promise<BrainNetworkGraph> {
    return this.network.getNetworkGraph(seedIds, depth, maxNodes);
  }

  async getRecentConceptGraph(
    sinceMs: number,
    maxNodes: number,
  ): Promise<BrainNetworkGraph> {
    return this.network.getRecentConceptGraph(sinceMs, maxNodes);
  }

  // ─── Processing Log ──────────────────────────────────────────────

  async logProcessing(
    itemId: number | null,
    sourceType: BrainSourceType,
    conceptsExtracted: number,
    relationsExtracted: number,
    tokensUsed: number,
    status: "success" | "partial" | "failed" = "success",
    errorMessage?: string,
  ): Promise<void> {
    return this.queries.logProcessing(itemId, sourceType, conceptsExtracted, relationsExtracted, tokensUsed, status, errorMessage);
  }

  async isProcessed(itemId: number, sourceType: string): Promise<boolean> {
    return this.queries.isProcessed(itemId, sourceType);
  }

  async getAllProcessedItemIds(): Promise<number[]> {
    return this.queries.getAllProcessedItemIds();
  }

  async getProcessedItemIds(itemIds: number[], sourceType?: string): Promise<Set<number>> {
    return this.queries.getProcessedItemIds(itemIds, sourceType);
  }

  // ─── Collection Stats ────────────────────────────────────────────

  async getCollectionStats(
    collectionId: number,
  ): Promise<{ total: number; processed: number; unprocessed: number }> {
    return this.queries.getCollectionStats(collectionId);
  }

  async getBatchCollectionStats(
    collections: Array<{
      id: number;
      name: string;
      itemCount: number;
      parentId: number | null;
    }>,
  ): Promise<Map<number, { total: number; processed: number; unprocessed: number }>> {
    return this.queries.getBatchCollectionStats(collections);
  }

  async getCollectionPaperIds(collectionId: number): Promise<number[]> {
    return this.queries.getCollectionPaperIds(collectionId);
  }

  async getAllLibraryPaperIds(): Promise<number[]> {
    return this.queries.getAllLibraryPaperIds();
  }

  // ─── Cleanup ─────────────────────────────────────────────────────

  async cleanupEmptyProcessingLogs(itemIds: number[]): Promise<void> {
    return this.queries.cleanupEmptyProcessingLogs(itemIds);
  }

  async cleanupForItems(itemIds: number[]): Promise<void> {
    return this.queries.cleanupForItems(itemIds);
  }

  async cleanupOrphans(olderThanDays: number = 30): Promise<number> {
    return this.knowledge.cleanupOrphans(olderThanDays);
  }

  // ─── Statistics ───────────────────────────────────────────────────

  async getStats(): Promise<BrainStats> {
    return this.knowledge.getStats();
  }

  /** Coverage matrix for the metacognitive heatmap (C18). */
  async getCoverageMatrix(): Promise<CoverageMatrix> {
    return this.knowledge.getCoverageMatrix();
  }

  async getAllDomains(): Promise<string[]> {
    return this.knowledge.getAllDomains();
  }

  async getTopConcepts(limit: number = 20): Promise<BrainKnowledge[]> {
    return this.knowledge.getTopConcepts(limit);
  }

  async clearAll(): Promise<void> {
    return this.knowledge.clearAll();
  }

  async exportKnowledge(
    ids?: number[],
    format: "json" | "csv" = "json",
  ): Promise<string> {
    return this.knowledge.exportKnowledge(ids, format);
  }
}

export default new AcademicBrainStore();
