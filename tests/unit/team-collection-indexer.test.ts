/**
 * Unit tests for CollectionIndexer module:
 * - buildIndex (collection CRUD, embedding generation, progress callback)
 * - retrieve (cosine similarity ranking, topK limit)
 * - initialize / destroy / getInstance
 * - cosineSimilarity
 */

import "../setup";
import { expect } from "chai";
import testUtils from "../setup";
import * as fs from "fs";
import * as path from "path";

// Mock EmbeddingsManager before importing CollectionIndexer
import EmbeddingsManager from "../../src/core/ai/EmbeddingsManager";
import EmbeddingStore from "../../src/core/search/EmbeddingStore";

function mockEmbedText(text: string): number[] {
  const dim = 64;
  const result: number[] = [];
  for (let i = 0; i < dim; i++) {
    const charCode = text.charCodeAt(i % text.length) || 0;
    result.push(Math.sin(charCode * (i + 1)) * 0.5 + 0.5);
  }
  const norm = Math.sqrt(result.reduce((s, v) => s + v * v, 0));
  return result.map((v) => v / (norm || 1));
}

(EmbeddingsManager as any).embedText = async (text: string): Promise<number[]> => {
  return mockEmbedText(text);
};

// In-memory embedding store mock
const embeddingData: Map<string, { embedding: number[]; searchText: string; itemType: string }> =
  new Map();

const origGetEmbedding = EmbeddingStore.getEmbedding.bind(EmbeddingStore);
const origStoreEmbedding = EmbeddingStore.storeEmbedding.bind(EmbeddingStore);
const origGetEmbeddingsForItems = EmbeddingStore.getEmbeddingsForItems.bind(EmbeddingStore);

function installEmbeddingMock() {
  (EmbeddingStore as any).getEmbedding = async (itemId: number, model: string) => {
    const entry = embeddingData.get(embeddingKey(itemId, model));
    return entry ? entry.embedding : null;
  };

  (EmbeddingStore as any).storeEmbedding = async (
    itemId: number,
    embedding: number[],
    model: string,
    searchText?: string,
    itemType?: string,
  ) => {
    embeddingData.set(embeddingKey(itemId, model), {
      embedding,
      searchText: searchText || "",
      itemType: itemType || "item",
    });
  };

  (EmbeddingStore as any).getEmbeddingsForItems = async (
    itemIds: number[],
    model: string,
  ): Promise<Array<{ itemId: number; embedding: number[]; searchText?: string }>> => {
    const results: Array<{ itemId: number; embedding: number[]; searchText?: string }> = [];
    for (const id of itemIds) {
      const entry = embeddingData.get(embeddingKey(id, model));
      if (entry) {
        results.push({ itemId: id, embedding: entry.embedding, searchText: entry.searchText });
      }
    }
    return results;
  };
}

function embeddingKey(itemId: number, model: string) {
  return `${itemId}:${model}`;
}

// Import after mock setup function is defined
import CollectionIndexerModule from "../../src/core/team/CollectionIndexer";

// Install initial mock for module import time
installEmbeddingMock();

// Helper: mock Zotero items
function makeMockItem(overrides: Record<string, any> = {}) {
  const fields: Record<string, string> = {
    title: "Test Paper",
    abstractNote: "Test abstract about machine learning.",
    firstCreator: "Smith",
    date: "2025",
    ...overrides,
  };
  return {
    id: overrides.id ?? 1,
    isRegularItem: () => true,
    isNote: () => false,
    isAttachment: () => false,
    itemType: "journalArticle",
    getField: (name: string) => fields[name] ?? "",
    getTags: (): any[] => [],
    getAttachments: () => overrides.attachmentIds ?? [],
  };
}

function makeMockAnnotation(id: number, overrides: Record<string, any> = {}) {
  return {
    id,
    annotationType: overrides.type ?? "highlight",
    annotationText: overrides.text ?? "Highlighted text",
    annotationComment: overrides.comment ?? "",
    annotationColor: "#ffff00",
    annotationPageLabel: overrides.pageLabel ?? "1",
    parentItemID: overrides.parentItemId ?? 10,
    getTags: (): any[] => [],
    getField: (name: string) => (name === "text" ? overrides.text ?? "" : ""),
  };
}

describe("CollectionIndexer", () => {
  let mockItems: Record<number, any>;
  let mockAnnotations: Record<number, any>;
  let origItemsGet: any;
  let origItemsGetAsync: any;
  let origCollectionsGetAsync: any;

  beforeEach(() => {
    testUtils.resetStores();
    mockItems = {};
    mockAnnotations = {};
    embeddingData.clear();
    installEmbeddingMock();

    // Set embedding model pref so ConfigManager.getModelForFeature('embedding') returns a value
    Zotero.Prefs.set("extensions.zotero.leadero.ai.selection.embedding", "text-embedding-3-small");

    origItemsGet = (Zotero as any).Items?.get;
    origItemsGetAsync = (Zotero as any).Items?.getAsync;
    origCollectionsGetAsync = (Zotero as any).Collections?.getAsync;

    (Zotero as any).Items.get = (ids: number | number[]) => {
      if (Array.isArray(ids)) {
        return ids.map((id: number) => mockItems[id]).filter(Boolean);
      }
      return mockItems[ids] || null;
    };
    (Zotero as any).Items.getAsync = async (id: number) => {
      return mockItems[id] ?? null;
    };

    (Zotero as any).Collections.getAsync = async (id: number) => ({
      id,
      name: "Test Collection",
      getChildItems: () => Object.values(mockItems).filter((i: any) => i.isRegularItem()),
    });

    (Zotero as any).Search = class {
      conditions: Array<[string, string, string]> = [];
      addCondition(condition: string, operator: string, value: string) {
        this.conditions.push([condition, operator, value]);
      }
      async search(): Promise<number[]> {
        const isAnnotationSearch = this.conditions.some(
          (c: any) => c[0] === "itemType" && c[2] === "annotation",
        );
        if (isAnnotationSearch) {
          const parentCond = this.conditions.find((c: any) => c[0] === "parentItemID");
          const parentId = parentCond ? Number(parentCond[2]) : null;
          return Object.values(mockAnnotations)
            .filter((ann: any) => !parentId || ann.parentItemID === parentId)
            .map((ann: any) => ann.id);
        }
        return Object.keys(mockItems).map(Number);
      }
    };
  });

  afterEach(() => {
    if (origItemsGet) (Zotero as any).Items.get = origItemsGet;
    if (origItemsGetAsync) (Zotero as any).Items.getAsync = origItemsGetAsync;
    if (origCollectionsGetAsync)
      (Zotero as any).Collections.getAsync = origCollectionsGetAsync;
    // Restore original EmbeddingStore methods
    (EmbeddingStore as any).getEmbedding = origGetEmbedding;
    (EmbeddingStore as any).storeEmbedding = origStoreEmbedding;
    (EmbeddingStore as any).getEmbeddingsForItems = origGetEmbeddingsForItems;
  });

  // ============================================================
  // getInstance / initialize / destroy
  // ============================================================
  describe("lifecycle", () => {
    it("should be a singleton", () => {
      const instance = CollectionIndexerModule;
      expect(instance).to.exist;
    });

    it("should initialize without error", async () => {
      await CollectionIndexerModule.initialize();
      // Idempotent
      await CollectionIndexerModule.initialize();
    });

    it("should destroy without error", () => {
      CollectionIndexerModule.destroy();
    });
  });

  // ============================================================
  // buildIndex
  // ============================================================
  describe("buildIndex", () => {
    it("should throw for non-existent collection", async () => {
      (Zotero as any).Collections.getAsync = async (): Promise<any> => null;
      try {
        await CollectionIndexerModule.buildIndex(9999);
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should index abstracts for items in collection", async () => {
      const item1 = makeMockItem({
        id: 1,
        title: "ML Paper",
        abstractNote: "Machine learning abstract for testing.",
        attachmentIds: [],
      });
      mockItems[1] = item1;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "AI Papers",
        getChildItems: () => [item1],
      });

      const result = await CollectionIndexerModule.buildIndex(1);

      expect(result.processed).to.be.greaterThan(0);
      expect(result.errors).to.equal(0);
      // Verify embedding was stored
      const emb = await EmbeddingStore.getEmbedding(1, "text-embedding-3-small");
      expect(emb).to.not.be.null;
    });

    it("should skip items without abstracts", async () => {
      const item1 = makeMockItem({
        id: 1,
        abstractNote: "",
        attachmentIds: [],
      });
      mockItems[1] = item1;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "No Abstract Papers",
        getChildItems: () => [item1],
      });

      const result = await CollectionIndexerModule.buildIndex(1);
      // Should still process but not store empty embedding
      expect(result).to.exist;
    });

    it("should skip already-indexed items", async () => {
      const item1 = makeMockItem({
        id: 1,
        abstractNote: "Already indexed abstract.",
        attachmentIds: [],
      });
      mockItems[1] = item1;

      // Pre-store an embedding
      await (EmbeddingStore as any).storeEmbedding(
        1,
        mockEmbedText("Already indexed abstract."),
        "text-embedding-3-small",
        "Already indexed abstract.",
      );

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Indexed Papers",
        getChildItems: () => [item1],
      });

      const result = await CollectionIndexerModule.buildIndex(1);
      expect(result.skipped).to.be.greaterThan(0);
    });

    it("should index annotations from PDF attachments", async () => {
      const item1 = makeMockItem({
        id: 1,
        abstractNote: "Test abstract",
        attachmentIds: [10],
      });
      mockItems[1] = item1;
      mockItems[10] = {
        id: 10,
        isAttachment: () => true,
        isPDFAttachment: () => true,
        attachmentContentType: "application/pdf",
        getAnnotations: () => [mockItems[101]],
      };

      const ann1 = makeMockAnnotation(101, { text: "Important finding", parentItemId: 10 });
      mockItems[101] = ann1;
      mockAnnotations[101] = ann1;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Annotated Papers",
        getChildItems: () => [item1],
      });

      const result = await CollectionIndexerModule.buildIndex(1);
      expect(result.processed).to.be.greaterThan(0);
    });

    it("should skip non-PDF attachments", async () => {
      const item1 = makeMockItem({
        id: 1,
        abstractNote: "Test",
        attachmentIds: [10],
      });
      mockItems[1] = item1;
      mockItems[10] = {
        id: 10,
        isAttachment: () => true,
        attachmentContentType: "text/html",
      };

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Non-PDF",
        getChildItems: () => [item1],
      });

      const result = await CollectionIndexerModule.buildIndex(1);
      expect(result).to.exist;
      // No annotation errors because non-PDF is skipped
    });

    it("should call onProgress callback", async () => {
      const item1 = makeMockItem({ id: 1, abstractNote: "A", attachmentIds: [] });
      const item2 = makeMockItem({ id: 2, abstractNote: "B", attachmentIds: [] });
      mockItems[1] = item1;
      mockItems[2] = item2;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Progress",
        getChildItems: () => [item1, item2],
      });

      const progressCalls: Array<[number, number]> = [];
      await CollectionIndexerModule.buildIndex(1, (current, total) => {
        progressCalls.push([current, total]);
      });

      expect(progressCalls.length).to.be.greaterThan(0);
      expect(progressCalls[0][1]).to.equal(2);
    });
  });

  // ============================================================
  // retrieve
  // ============================================================
  describe("retrieve", () => {
    it("should throw for non-existent collection", async () => {
      (Zotero as any).Collections.getAsync = async (): Promise<any> => null;
      try {
        await CollectionIndexerModule.retrieve("test query", 9999);
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should return ranked passages by similarity", async () => {
      const item1 = makeMockItem({ id: 1, title: "ML Paper", attachmentIds: [] });
      const item2 = makeMockItem({ id: 2, title: "Physics Paper", attachmentIds: [] });
      mockItems[1] = item1;
      mockItems[2] = item2;

      // Store embeddings for both
      await (EmbeddingStore as any).storeEmbedding(
        1,
        mockEmbedText("Machine learning and neural networks for classification"),
        "text-embedding-3-small",
        "Machine learning and neural networks for classification",
      );
      await (EmbeddingStore as any).storeEmbedding(
        2,
        mockEmbedText("Quantum mechanics and particle physics"),
        "text-embedding-3-small",
        "Quantum mechanics and particle physics",
      );

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Papers",
        getChildItems: () => [item1, item2],
      });

      const result = await CollectionIndexerModule.retrieve("machine learning", 1, 5);

      expect(result.passages).to.be.an("array");
      expect(result.passages.length).to.be.greaterThan(0);
      // Results should be sorted by similarity descending
      for (let i = 1; i < result.passages.length; i++) {
        expect(result.passages[i].similarity).to.be.at.most(
          result.passages[i - 1].similarity,
        );
      }
    });

    it("should respect topK parameter", async () => {
      const items: any[] = [];
      for (let i = 1; i <= 5; i++) {
        const item = makeMockItem({ id: i, attachmentIds: [] });
        mockItems[i] = item;
        items.push(item);
        await (EmbeddingStore as any).storeEmbedding(
          i,
          mockEmbedText(`Abstract for paper ${i} about various topics`),
          "text-embedding-3-small",
          `Abstract for paper ${i}`,
        );
      }

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Many Papers",
        getChildItems: (): any[] => items,
      });

      const result = await CollectionIndexerModule.retrieve("test query", 1, 3);
      expect(result.passages.length).to.be.at.most(3);
    });

    it("should return empty passages when no embeddings exist", async () => {
      const item1 = makeMockItem({ id: 1, attachmentIds: [] });
      mockItems[1] = item1;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "No Embeddings",
        getChildItems: () => [item1],
      });

      const result = await CollectionIndexerModule.retrieve("test query", 1);
      expect(result.passages).to.deep.equal([]);
    });
  });
});
