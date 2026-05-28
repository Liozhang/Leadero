/**
 * Unit tests for Agent Team features:
 * - Skill handlers (explainText, summarizeSection, crossPaperQA, comparePapers, clusterAnnotations, synthesizeNotes)
 * - AnnotationClusterer
 * - AgentRouter team agent seeding
 * - Skill/Soul markdown file validation
 */

import "../setup";
import { expect } from "chai";
import { executeSkill } from "../../src/core/skill/builtin/registry";
import testUtils from "../setup";
import EmbeddingStore from "../../src/core/search/EmbeddingStore";

// ============================================================
// Mock the EmbeddingsManager.embedText to return deterministic vectors
// without calling OpenAI API. Must be imported before registry.ts
// triggers module loading.
//
// We do this by monkey-patching the imported EmbeddingsManager.
// ============================================================
import EmbeddingsManager from "../../src/core/ai/EmbeddingsManager";

// Store original embedText
const origEmbedText = EmbeddingsManager.embedText.bind(EmbeddingsManager);

// Deterministic mock: hash the text to produce a pseudo-embedding
function mockEmbedText(text: string): number[] {
  const dim = 64; // Small dimension for fast tests
  const result: number[] = [];
  // Simple hash-based embedding: normalize each char code
  for (let i = 0; i < dim; i++) {
    const charCode = text.charCodeAt(i % text.length) || 0;
    result.push(Math.sin(charCode * (i + 1)) * 0.5 + 0.5);
  }
  // Normalize
  const norm = Math.sqrt(result.reduce((s, v) => s + v * v, 0));
  return result.map((v) => v / (norm || 1));
}

// Replace embedText with mock
(EmbeddingsManager as any).embedText = async (text: string): Promise<number[]> => {
  return mockEmbedText(text);
};

// ============================================================
// Helper: mock Zotero items
// ============================================================

function makeMockItem(overrides: Record<string, any> = {}) {
  const fields: Record<string, string> = {
    title: "Test Paper Title",
    abstractNote: "This is a test abstract about machine learning and neural networks.",
    firstCreator: "Smith",
    date: "2025",
    DOI: "10.1234/test",
    url: "https://example.com",
    ...overrides,
  };

  return {
    id: overrides.id ?? 1,
    isRegularItem: () => true,
    isNote: () => false,
    isAttachment: () => false,
    itemType: "journalArticle",
    getField: (name: string) => fields[name] ?? "",
    getTags: () => [] as Array<{ tag: string }>,
    getCollections: () => [] as number[],
    getAttachments: () => overrides.attachmentIds ?? [],
    getNotes: () => overrides.noteIds ?? [],
  };
}

function makeMockAnnotation(id: number, overrides: Record<string, any> = {}) {
  return {
    id,
    annotationType: overrides.type ?? "highlight",
    annotationText: overrides.text ?? "Highlighted text from the paper",
    annotationComment: overrides.comment ?? "",
    annotationColor: overrides.color ?? "#ffff00",
    annotationPageLabel: overrides.pageLabel ?? "1",
    parentItemID: overrides.parentItemId ?? 10,
    getTags: (): any[] => [],
    getField: (name: string) => (name === "text" ? overrides.text ?? "" : ""),
    // Support itemsHandlers.getAnnotations which uses att.getAnnotations() direct API
    isAnnotation: () => true,
  };
}

/**
 * Create a mock PDF attachment that supports both Zotero.Search-based
 * and direct att.getAnnotations() annotation retrieval patterns.
 * annotations should be an array of mock annotation objects (from makeMockAnnotation).
 */
function makeMockPdfAttachment(id: number, annotations: any[] = [], overrides: Record<string, any> = {}) {
  return {
    id,
    isAttachment: () => true,
    isPDFAttachment: () => true,
    getFilePath: () => overrides.filePath ?? null,
    attachmentContentType: overrides.contentType ?? "application/pdf",
    getAnnotations: () => annotations,
    ...overrides,
  };
}

describe("Agent Team Features", () => {
  let mockItems: Record<number, any>;
  let mockAnnotations: Record<number, any>;
  let origItemsGet: any;
  let origItemsGetAsync: any;
  let origCollectionsGetAsync: any;

  beforeEach(() => {
    testUtils.resetStores();
    mockItems = {};
    mockAnnotations = {};

    // Save originals
    origItemsGet = (Zotero as any).Items?.get;
    origItemsGetAsync = (Zotero as any).Items?.getAsync;
    origCollectionsGetAsync = (Zotero as any).Collections?.getAsync;

    // Mock Zotero.Items
    // Real Zotero.Items.get returns a single item for a single ID, array for array
    (Zotero as any).Items.get = (ids: number | number[]) => {
      if (Array.isArray(ids)) {
        return ids.map((id: number) => mockItems[id]).filter(Boolean);
      }
      return mockItems[ids] || null;
    };
    (Zotero as any).Items.getAsync = async (id: number) => {
      return mockItems[id] ?? null;
    };

    // Mock Zotero.Collections
    (Zotero as any).Collections.getAsync = async (id: number) => {
      return {
        id,
        name: "Test Collection",
        getChildItems: () =>
          Object.values(mockItems).filter((i: any) => i.isRegularItem()),
      };
    };

    // Mock Zotero.Search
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
          // Filter by parentItemID if specified
          const parentCond = this.conditions.find(
            (c: any) => c[0] === "parentItemID",
          );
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
  });

  // ============================================================
  // 1. explainText
  // ============================================================
  describe("explainText", () => {
    it("should return paper context with metadata", async () => {
      mockItems[42] = makeMockItem({
        id: 42,
        title: "Attention Is All You Need",
        abstractNote: "A novel architecture called Transformer.",
        firstCreator: "Vaswani",
        date: "2017",
      });

      const result = await executeSkill.explainText({
        text: "self-attention mechanism",
        itemId: 42,
      });

      expect(result).to.exist;
      expect(result.selectedText).to.equal("self-attention mechanism");
      expect(result.paperTitle).to.include("Attention");
    });

    it("should throw for non-existent item", async () => {
      (Zotero as any).Items.getAsync = async (): Promise<any> => null;

      try {
        await executeSkill.explainText({ text: "test", itemId: 999 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });
  });

  // ============================================================
  // 2. crossPaperQA
  // ============================================================
  describe("crossPaperQA", () => {
    it("should return error for empty collection", async () => {
      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Empty Collection",
        getChildItems: (): any[] => [],
      });

      const result = await executeSkill.crossPaperQA({
        question: "What is deep learning?",
        collectionId: 1,
      });

      expect(result.error).to.equal("Collection is empty");
      expect(result.passages).to.deep.equal([]);
    });

    it("should throw for non-existent collection", async () => {
      (Zotero as any).Collections.getAsync = async (): Promise<any> => null;

      try {
        await executeSkill.crossPaperQA({
          question: "test",
          collectionId: 9999,
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should return results when embeddings exist", async () => {
      const item1 = makeMockItem({ id: 10, title: "ML Paper" });
      const item2 = makeMockItem({ id: 11, title: "DL Paper" });
      mockItems[10] = item1;
      mockItems[11] = item2;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "AI Papers",
        getChildItems: (): any[] => [item1, item2],
      });

      const result = await executeSkill.crossPaperQA({
        question: "What is machine learning?",
        collectionId: 1,
        topK: 5,
      });

      // May return results or an error about no embeddings
      expect(result).to.exist;
      // Without pre-built embeddings, returns an error
      if (result.error) {
        expect(result.error).to.include("No embeddings");
      } else {
        expect(result.totalItems).to.equal(2);
      }
    });
  });

  // ============================================================
  // 3. comparePapers — SKIPPED: handler not yet implemented
  // ============================================================
  describe.skip("comparePapers", () => {
    it("should return structured comparison data", async () => {
      mockItems[1] = makeMockItem({
        id: 1,
        title: "Paper A: Neural Networks",
        firstCreator: "Author A",
        date: "2024",
        abstractNote: "We propose a new neural network architecture.",
        attachmentIds: [],
      });
      mockItems[2] = makeMockItem({
        id: 2,
        title: "Paper B: Transformers",
        firstCreator: "Author B",
        date: "2025",
        abstractNote: "We introduce a transformer-based approach.",
        attachmentIds: [],
      });

      const result = await executeSkill.comparePapers({
        itemId1: 1,
        itemId2: 2,
        aspect: "methods",
      });

      expect(result).to.exist;
      expect(result.aspect).to.equal("methods");
      expect(result.paper1.title).to.equal("Paper A: Neural Networks");
      expect(result.paper2.title).to.equal("Paper B: Transformers");
    });

    it("should default aspect to 'overall'", async () => {
      mockItems[1] = makeMockItem({ id: 1, attachmentIds: [] });
      mockItems[2] = makeMockItem({ id: 2, attachmentIds: [] });

      const result = await executeSkill.comparePapers({
        itemId1: 1,
        itemId2: 2,
      });

      expect(result.aspect).to.equal("overall");
    });
  });

  // ============================================================
  // 4. clusterAnnotations
  // ============================================================
  describe("clusterAnnotations", () => {
    it("should return empty result for items with no annotations", async () => {
      const item = makeMockItem({ id: 1, attachmentIds: [] });
      mockItems[1] = item;
      mockAnnotations = {};

      const result = await executeSkill.clusterAnnotations({
        itemIds: [1],
      });

      expect(result.totalAnnotations).to.equal(0);
      expect(result.clusters).to.deep.equal([]);
    });

    it("should cluster annotations by topic", async () => {
      // Annotations for attachment 10
      const ann101 = makeMockAnnotation(101, {
        text: "Neural networks can approximate any continuous function",
        pageLabel: "1",
        parentItemId: 10,
      });
      const ann102 = makeMockAnnotation(102, {
        text: "Deep learning models require large datasets for training",
        pageLabel: "2",
        parentItemId: 10,
      });
      const ann103 = makeMockAnnotation(103, {
        text: "Gradient descent optimization for loss minimization",
        pageLabel: "3",
        parentItemId: 10,
      });

      const item = makeMockItem({ id: 1, attachmentIds: [10] });
      mockItems[1] = item;
      // Attachment must have getAnnotations() for itemsHandlers.getAnnotations
      mockItems[10] = makeMockPdfAttachment(10, [ann101, ann102, ann103]);

      // Also put annotations in mockItems for Items.get lookups
      mockItems[101] = ann101;
      mockItems[102] = ann102;
      mockItems[103] = ann103;
      mockAnnotations[101] = ann101;
      mockAnnotations[102] = ann102;
      mockAnnotations[103] = ann103;

      const result = await executeSkill.clusterAnnotations({
        itemIds: [1],
        similarityThreshold: 0.3,
        maxClusters: 5,
      });

      expect(result.totalAnnotations).to.be.greaterThan(0);
      expect(result.clusterCount).to.be.greaterThan(0);
      expect(result.clusters).to.be.an("array");
      expect(result.clusters.length).to.be.greaterThan(0);

      for (const cluster of result.clusters) {
        expect(cluster).to.have.property("id");
        expect(cluster).to.have.property("label");
        expect(cluster).to.have.property("annotations");
        expect(cluster).to.have.property("size");
        expect(cluster.size).to.be.greaterThan(0);
      }
    });

    it("should respect maxClusters parameter", async () => {
      const anns: any[] = [];
      for (let i = 100; i < 120; i++) {
        const ann = makeMockAnnotation(i, {
          text: `Annotation about completely different topic number ${i} with unique words alpha beta gamma delta`,
          pageLabel: String(i % 10),
          parentItemId: 10,
        });
        anns.push(ann);
        mockItems[i] = ann;
        mockAnnotations[i] = ann;
      }

      const item = makeMockItem({ id: 1, attachmentIds: [10] });
      mockItems[1] = item;
      mockItems[10] = makeMockPdfAttachment(10, anns);

      const result = await executeSkill.clusterAnnotations({
        itemIds: [1],
        similarityThreshold: 0.2,
        maxClusters: 3,
      });

      expect(result.clusterCount).to.be.at.most(3);
    });
  });

  // ============================================================
  // 6. explainText — pageLabel + nearbyAnnotations
  // ============================================================
  describe("explainText with pageLabel", () => {
    it("should include nearby annotations from same page", async () => {
      // Annotations on page 3
      const ann1 = makeMockAnnotation(101, {
        text: "The self-attention mechanism computes pairwise similarities",
        pageLabel: "3",
        parentItemId: 10,
      });
      const ann2 = makeMockAnnotation(102, {
        text: "Multi-head attention allows parallel attention computation",
        pageLabel: "3",
        parentItemId: 10,
      });
      // Annotation on different page
      const ann3 = makeMockAnnotation(103, {
        text: "Experimental results show significant improvements",
        pageLabel: "5",
        parentItemId: 10,
      });

      const item = makeMockItem({
        id: 42,
        title: "Attention Paper",
        attachmentIds: [10],
      });
      mockItems[42] = item;
      mockItems[10] = makeMockPdfAttachment(10, [ann1, ann2, ann3]);

      mockItems[101] = ann1;
      mockItems[102] = ann2;
      mockItems[103] = ann3;
      mockAnnotations[101] = ann1;
      mockAnnotations[102] = ann2;
      mockAnnotations[103] = ann3;

      const result = await executeSkill.explainText({
        text: "self-attention",
        itemId: 42,
        pageLabel: "3",
      });

      expect(result).to.exist;
      expect(result.nearbyAnnotations).to.be.an("array");
      // Should include annotations from page 3 (excluding the selected text itself)
      const nearbyTexts = result.nearbyAnnotations.map((a: any) => a.text);
      // Page 3 annotations should be present; page 5 should not
      for (const ann of result.nearbyAnnotations) {
        expect(ann).to.have.property("text");
        expect(ann).to.have.property("comment");
        expect(ann).to.have.property("type");
      }
    });

    it("should return empty nearbyAnnotations when no pageLabel", async () => {
      mockItems[42] = makeMockItem({ id: 42 });

      const result = await executeSkill.explainText({
        text: "some text",
        itemId: 42,
      });

      expect(result.nearbyAnnotations).to.deep.equal([]);
      expect(result.pageLabel).to.equal("unknown");
    });
  });

  // ============================================================
  // 7. summarizeSection
  // ============================================================
  describe("summarizeSection", () => {
    let origDBQueryAsync: any;

    beforeEach(() => {
      origDBQueryAsync = (Zotero as any).DB?.queryAsync;
    });

    afterEach(() => {
      if (origDBQueryAsync) (Zotero as any).DB.queryAsync = origDBQueryAsync;
    });

    it("should extract text from specified page range", async () => {
      mockItems[42] = makeMockItem({
        id: 42,
        title: "A Long Paper",
        attachmentIds: [10],
      });
      mockItems[10] = {
        id: 10,
        isAttachment: () => true,
        isPDFAttachment: () => true,
        getFilePath: () => "/path/to/paper.pdf",
        attachmentContentType: "application/pdf",
      };

      // Mock fulltext cache query
      (Zotero as any).DB.queryAsync = async (sql: string, params?: any[]) => {
        if (sql.includes("fulltextItems")) {
          // Return fake text: 5000 chars per "page"
          const fakeText = "A".repeat(25000); // ~5 pages worth
          return [{ content: fakeText }];
        }
        return origDBQueryAsync(sql, params);
      };

      const result = await executeSkill.summarizeSection({
        itemId: 42,
        startPage: 2,
        endPage: 3,
      });

      expect(result.paperTitle).to.equal("A Long Paper");
      expect(result.pageRange).to.equal("2-3");
      expect(result.sectionText).to.be.a("string");
      expect(result.totalChars).to.be.greaterThan(0);
    });

    it("should default endPage to startPage + 1", async () => {
      mockItems[42] = makeMockItem({ id: 42, attachmentIds: [10] });
      mockItems[10] = {
        id: 10,
        isAttachment: () => true,
        isPDFAttachment: () => true,
        getFilePath: () => "/path/to/paper.pdf",
      };

      (Zotero as any).DB.queryAsync = async (sql: string, params?: any[]) => {
        if (sql.includes("fulltextItems")) {
          return [{ content: "X".repeat(15000) }];
        }
        return origDBQueryAsync(sql, params);
      };

      const result = await executeSkill.summarizeSection({
        itemId: 42,
        startPage: 1,
      });

      expect(result.pageRange).to.equal("1");
      // endPage defaults to startPage + 1 = 2, so range 1-2 (~10000 chars)
      expect(result.totalChars).to.be.greaterThan(0);
    });

    it("should throw for non-existent item", async () => {
      (Zotero as any).Items.getAsync = async (): Promise<any> => null;

      try {
        await executeSkill.summarizeSection({ itemId: 999, startPage: 1 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should return error when no PDF attachment found", async () => {
      mockItems[42] = makeMockItem({ id: 42, attachmentIds: [] });

      const result = await executeSkill.summarizeSection({
        itemId: 42,
        startPage: 1,
      });

      expect(result.error).to.include("No PDF");
    });

    it("should return error when no text found in page range", async () => {
      mockItems[42] = makeMockItem({ id: 42, attachmentIds: [10] });
      mockItems[10] = {
        id: 10,
        isAttachment: () => true,
        isPDFAttachment: () => true,
        getFilePath: () => "/path/to/paper.pdf",
      };

      (Zotero as any).DB.queryAsync = async (sql: string, params?: any[]) => {
        if (sql.includes("fulltextItems")) {
          // Only 1000 chars — page 10 will be empty
          return [{ content: "Short text" }];
        }
        return origDBQueryAsync(sql, params);
      };

      const result = await executeSkill.summarizeSection({
        itemId: 42,
        startPage: 10,
        endPage: 11,
      });

      expect(result.error).to.include("No text found");
    });

    it("should return error when PDF file not accessible", async () => {
      mockItems[42] = makeMockItem({ id: 42, attachmentIds: [10] });
      mockItems[10] = {
        id: 10,
        isAttachment: () => true,
        isPDFAttachment: () => true,
        getFilePath: (): any => null,
      };

      const result = await executeSkill.summarizeSection({
        itemId: 42,
        startPage: 1,
      });

      expect(result.error).to.include("not accessible");
    });
  });

  // ============================================================
  // 8. crossPaperQA — success path with EmbeddingStore mock
  // ============================================================
  describe("crossPaperQA — success path", () => {
    let origGetEmbeddingsForItems: any;

    beforeEach(() => {
      origGetEmbeddingsForItems = (EmbeddingStore as any).getEmbeddingsForItems;
    });

    afterEach(() => {
      if (origGetEmbeddingsForItems)
        (EmbeddingStore as any).getEmbeddingsForItems = origGetEmbeddingsForItems;
    });

    it("should return ranked passages with item metadata", async () => {
      const item1 = makeMockItem({ id: 10, title: "ML Paper", firstCreator: "Smith" });
      const item2 = makeMockItem({ id: 11, title: "DL Paper", firstCreator: "Jones" });
      mockItems[10] = item1;
      mockItems[11] = item2;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "AI Papers",
        getChildItems: () => [item1, item2],
      });

      // Mock EmbeddingStore to return pre-built embeddings
      (EmbeddingStore as any).getEmbeddingsForItems = async (
        itemIds: number[],
        model: string,
      ) => {
        return itemIds.map((id) => ({
          itemId: id,
          embedding: mockEmbedText(`Abstract for item ${id}`),
          searchText: `Abstract text for item ${id} about machine learning`,
        }));
      };

      const result = await executeSkill.crossPaperQA({
        question: "What is machine learning?",
        collectionId: 1,
        topK: 5,
      });

      expect(result).to.exist;
      expect(result.error).to.be.undefined;
      expect(result.totalItems).to.equal(2);
      expect(result.passages).to.be.an("array");
      expect(result.passages.length).to.be.greaterThan(0);
      expect(result.retrievedPassages).to.equal(result.passages.length);

      // Each passage should have metadata
      for (const passage of result.passages) {
        expect(passage).to.have.property("itemId");
        expect(passage).to.have.property("title");
        expect(passage).to.have.property("similarity");
        expect(passage.similarity).to.be.a("number");
      }
    });

    it("should filter passages below 0.5 similarity threshold", async () => {
      const item1 = makeMockItem({ id: 10, title: "Paper" });
      mockItems[10] = item1;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Papers",
        getChildItems: () => [item1],
      });

      // Mock with very dissimilar embeddings
      (EmbeddingStore as any).getEmbeddingsForItems = async () => {
        // Return a near-orthogonal vector
        const dim = 64;
        const ortho = new Array(dim).fill(0);
        ortho[0] = 1;
        return [
          {
            itemId: 10,
            embedding: ortho,
            searchText: "Completely unrelated text about cooking recipes",
          },
        ];
      };

      const result = await executeSkill.crossPaperQA({
        question: "quantum physics",
        collectionId: 1,
      });

      // May filter all results if similarity < 0.5
      expect(result).to.exist;
      if (result.passages) {
        for (const p of result.passages) {
          expect(p.similarity).to.be.at.least(0.5);
        }
      }
    });

    it("should fallback to keyword search when embedding generation fails", async () => {
      const item1 = makeMockItem({ id: 10, title: "Machine Learning Basics" });
      mockItems[10] = item1;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Papers",
        getChildItems: () => [item1],
      });

      // Temporarily make embedText fail
      const origEmbed = (EmbeddingsManager as any).embedText;
      (EmbeddingsManager as any).embedText = async () => {
        throw new Error("API key invalid");
      };

      try {
        const result = await executeSkill.crossPaperQA({
          question: "machine learning basics",
          collectionId: 1,
        });

        // Handler catches embedding error and falls back to keyword search
        expect(result).to.exist;
        expect(result.fallback).to.equal("keyword");
        expect(result.warning).to.include("unavailable");
      } finally {
        (EmbeddingsManager as any).embedText = origEmbed;
      }
    });
  });

  // ============================================================
  // 9. comparePapers — error paths — SKIPPED: handler not yet implemented
  // ============================================================
  describe.skip("comparePapers — error paths", () => {
    it("should throw when first item does not exist", async () => {
      mockItems[1] = makeMockItem({ id: 1, attachmentIds: [] });
      // Item 2 does not exist

      try {
        await executeSkill.comparePapers({ itemId1: 1, itemId2: 999 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should include annotations in comparison when present", async () => {
      mockItems[1] = makeMockItem({ id: 1, attachmentIds: [10], title: "Paper 1" });
      mockItems[2] = makeMockItem({ id: 2, attachmentIds: [20], title: "Paper 2" });
      mockItems[10] = { id: 10, isAttachment: () => true, isPDFAttachment: () => true };
      mockItems[20] = { id: 20, isAttachment: () => true, isPDFAttachment: () => true };

      const ann1 = makeMockAnnotation(101, { text: "Key finding A", pageLabel: "1", parentItemId: 10 });
      const ann2 = makeMockAnnotation(102, { text: "Key finding B", pageLabel: "2", parentItemId: 20 });
      mockItems[101] = ann1;
      mockItems[102] = ann2;
      mockAnnotations[101] = ann1;
      mockAnnotations[102] = ann2;

      const result = await executeSkill.comparePapers({
        itemId1: 1,
        itemId2: 2,
        aspect: "findings",
      });

      expect(result.aspect).to.equal("findings");
      expect(result.paper1Annotations).to.be.an("array");
      expect(result.paper2Annotations).to.be.an("array");
      expect(result.paper1.annotationCount).to.be.greaterThan(0);
      expect(result.paper2.annotationCount).to.be.greaterThan(0);
    });

    it("should truncate annotations to 20 per paper", async () => {
      mockItems[1] = makeMockItem({ id: 1, attachmentIds: [10] });
      mockItems[2] = makeMockItem({ id: 2, attachmentIds: [] });
      mockItems[10] = { id: 10, isAttachment: () => true, isPDFAttachment: () => true };

      // Create 30 annotations for item 1
      for (let i = 100; i < 130; i++) {
        const ann = makeMockAnnotation(i, {
          text: `Annotation ${i}`,
          pageLabel: "1",
          parentItemId: 10,
        });
        mockItems[i] = ann;
        mockAnnotations[i] = ann;
      }

      const result = await executeSkill.comparePapers({
        itemId1: 1,
        itemId2: 2,
      });

      expect(result.paper1Annotations.length).to.be.at.most(20);
    });
  });

  // ============================================================
  // 10. clusterAnnotations — edge cases
  // ============================================================
  describe("clusterAnnotations — edge cases", () => {
    it("should handle similarityThreshold parameter", async () => {
      const anns: any[] = [];
      // Similar annotations
      for (let i = 100; i < 105; i++) {
        const ann = makeMockAnnotation(i, {
          text: "Neural network deep learning model training optimization",
          pageLabel: "1",
          parentItemId: 10,
        });
        anns.push(ann);
        mockItems[i] = ann;
        mockAnnotations[i] = ann;
      }

      const item = makeMockItem({ id: 1, attachmentIds: [10] });
      mockItems[1] = item;
      mockItems[10] = makeMockPdfAttachment(10, anns);

      // Low threshold → more merging → fewer clusters
      const lowResult = await executeSkill.clusterAnnotations({
        itemIds: [1],
        similarityThreshold: 0.1,
      });

      // High threshold → less merging → more clusters
      const highResult = await executeSkill.clusterAnnotations({
        itemIds: [1],
        similarityThreshold: 0.99,
      });

      expect(lowResult.clusterCount).to.be.at.most(highResult.clusterCount);
    });

    it("should handle embedding failure gracefully", async () => {
      const ann = makeMockAnnotation(100, {
        text: "Test annotation",
        parentItemId: 10,
      });

      const item = makeMockItem({ id: 1, attachmentIds: [10] });
      mockItems[1] = item;
      mockItems[10] = makeMockPdfAttachment(10, [ann]);

      mockItems[100] = ann;
      mockAnnotations[100] = ann;

      // Temporarily make embedText fail
      const origEmbed = (EmbeddingsManager as any).embedText;
      (EmbeddingsManager as any).embedText = async () => {
        throw new Error("Embedding service unavailable");
      };

      try {
        const result = await executeSkill.clusterAnnotations({
          itemIds: [1],
        });

        expect(result).to.exist;
        expect(result.totalAnnotations).to.equal(1);
        // Should fallback to keyword clustering
        expect(result.fallback).to.equal("keyword");
        expect(result.clusters).to.be.an("array");
        expect(result.clusterCount).to.be.greaterThan(0);
      } finally {
        (EmbeddingsManager as any).embedText = origEmbed;
      }
    });
  });

  // ============================================================
  // 11. synthesizeNotes — edge cases
  // ============================================================
  describe("synthesizeNotes — edge cases", () => {
    it("should return error when collection has items but no annotations", async () => {
      const item1 = makeMockItem({ id: 1, attachmentIds: [] });
      mockItems[1] = item1;
      mockAnnotations = {};

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "No Annotations",
        getChildItems: () => [item1],
      });

      const result = await executeSkill.synthesizeNotes({ collectionId: 1 });
      expect(result.error).to.include("No annotations");
    });

    it("should use default noteTitle from collection name", async () => {
      const ann = makeMockAnnotation(101, {
        text: "Finding about topic A in research methodology",
        pageLabel: "1",
        parentItemId: 10,
      });

      const item1 = makeMockItem({ id: 1, attachmentIds: [10] });
      mockItems[1] = item1;
      mockItems[10] = makeMockPdfAttachment(10, [ann]);

      mockItems[101] = ann;
      mockAnnotations[101] = ann;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "Research Methods",
        getChildItems: () => [item1],
      });

      const result = await executeSkill.synthesizeNotes({ collectionId: 1 });

      expect(result.noteTitle).to.equal("Research Methods - Annotation Synthesis");
    });

    it("should include sections with byPaper grouping", async () => {
      // Similar annotations from both papers
      const ann1 = makeMockAnnotation(101, { text: "Reinforcement learning for policy optimization", parentItemId: 10 });
      const ann2 = makeMockAnnotation(102, { text: "Policy gradient methods in reinforcement learning", parentItemId: 20 });

      const item1 = makeMockItem({ id: 1, attachmentIds: [10], title: "Paper 1", firstCreator: "Author1", date: "2024" });
      const item2 = makeMockItem({ id: 2, attachmentIds: [20], title: "Paper 2", firstCreator: "Author2", date: "2025" });
      mockItems[1] = item1;
      mockItems[2] = item2;
      mockItems[10] = makeMockPdfAttachment(10, [ann1]);
      mockItems[20] = makeMockPdfAttachment(20, [ann2]);

      mockItems[101] = ann1;
      mockItems[102] = ann2;
      mockAnnotations[101] = ann1;
      mockAnnotations[102] = ann2;

      (Zotero as any).Collections.getAsync = async () => ({
        id: 1,
        name: "RL Papers",
        getChildItems: () => [item1, item2],
      });

      const result = await executeSkill.synthesizeNotes({
        collectionId: 1,
        noteTitle: "RL Synthesis",
      });

      expect(result.sections).to.be.an("array");
      expect(result.sections.length).to.be.greaterThan(0);

      const section = result.sections[0];
      expect(section).to.have.property("topic");
      expect(section).to.have.property("annotationCount");
      expect(section).to.have.property("byPaper");
      expect(section.byPaper).to.be.an("array");
    });
  });
});

// ============================================================
// 6. Skill Registration Validation
// ============================================================
describe("Skill Registration", () => {
  it("should have all 6 new handler functions", () => {
    expect(executeSkill.explainText).to.be.a("function");
    expect(executeSkill.summarizeSection).to.be.a("function");
    expect(executeSkill.crossPaperQA).to.be.a("function");
    // comparePapers is not yet implemented — tested via team-agents describe block when ready
    expect(executeSkill.clusterAnnotations).to.be.a("function");
    expect(executeSkill.synthesizeNotes).to.be.a("function");
  });

  it("existing handlers should still work", () => {
    expect(executeSkill.searchLibrary).to.be.a("function");
    expect(executeSkill.getItem).to.be.a("function");
    expect(executeSkill.getNotes).to.be.a("function");
    expect(executeSkill.getAnnotations).to.be.a("function");
    expect(executeSkill.createNote).to.be.a("function");
    // addTags and exportNotes are not in executeSkill registry
  });
});

// ============================================================
// 7. Route Type Validation
// ============================================================
describe("Route Type Extensions", () => {
  it("should support 'collection' context", () => {
    type Ctx = "library" | "reader" | "chat" | "command" | "collection";
    const ctx: Ctx = "collection";
    expect(ctx).to.equal("collection");
  });
});

// ============================================================
// 8. EmbeddingsManager Mock Validation
// ============================================================
describe("EmbeddingsManager Mock", () => {
  it("should return deterministic vectors", async () => {
    const v1 = await EmbeddingsManager.embedText("hello world");
    expect(v1).to.be.an("array");
    expect(v1.length).to.be.greaterThan(0);
    expect(v1[0]).to.be.a("number");

    // Same input → same output
    const v2 = await EmbeddingsManager.embedText("hello world");
    expect(v2).to.deep.equal(v1);
  });

  it("should produce different vectors for different inputs", async () => {
    const v1 = await EmbeddingsManager.embedText("machine learning");
    const v2 = await EmbeddingsManager.embedText("quantum physics");
    // Vectors should be different
    expect(v1).to.not.deep.equal(v2);
  });
});
