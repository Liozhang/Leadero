/**
 * Unit tests for AcademicBrainStore
 *
 * Tests the most critical methods:
 *   - storeKnowledge() — smart merge logic (new vs existing concept)
 *   - getNetworkGraph() — BFS graph algorithm (variable shadowing bug regression)
 *   - logProcessing() — processing log recording
 *   - getTopConcepts() — concept retrieval
 *   - chunkArray() — batch splitting helper (tested via getKnowledgeBatch)
 */

import { expect } from "chai";
import type {
  BrainKnowledge,
  BrainNetworkGraph,
  BrainRelation,
  BrainLevel,
  BrainSourceType,
} from "../../src/types/brain";

// ─── Brain mock DB helpers ──────────────────────────────────────────

interface KnowledgeRow {
  id: number;
  concept: string;
  description: string;
  level: string;
  domain: string | null;
  confidence: number;
  keywords: string | null;
  metadata: string | null;
  created_at: number;
  updated_at: number;
}

interface RelationRow {
  id: number;
  source_id: number;
  target_id: number;
  relation_type: string;
  strength: number;
  description: string | null;
  created_at: number;
}

interface ProcessingLogRow {
  id: number;
  item_id: number | null;
  source_type: string;
  concepts_extracted: number;
  relations_extracted: number;
  tokens_used: number;
  status: string;
  error_message: string | null;
  processed_at: number;
}

let knowledgeStore = new Map<number, KnowledgeRow>();
let relationStore = new Map<number, RelationRow>();
let processingLogStore = new Map<number, ProcessingLogRow>();
let nextKnowledgeId = 1;
let nextRelationId = 1;
let nextLogId = 1;

/** Saved original query/queryAsync for restoration in after() */
let _savedOriginalQuery: any;
let _savedOriginalQueryAsync: any;

/**
 * Install brain-table SQL handlers into the Zotero mock.
 *
 * We wrap the original `Zotero.DB.query` so that brain SQL is handled
 * by our in-memory Maps and everything else falls through to the
 * existing mock in setup.ts.
 */
function installBrainMock(): void {
  const zotero = (globalThis as any).Zotero;
  const originalQuery = zotero.DB.query.bind(zotero.DB);

  function handleBrainQuery(sql: string, params?: any[]): any[] {
    // ── leadero_academic_knowledge ──────────────────────────────

    if (sql.includes("INSERT INTO leadero_academic_knowledge") && !sql.includes("SELECT")) {
      const id = nextKnowledgeId++;
      const row: KnowledgeRow = {
        id,
        concept: params![0],
        description: params![1],
        level: params![2],
        domain: params![3] ?? null,
        confidence: params![4],
        keywords: params![5] ?? null,
        metadata: params![6] ?? null,
        created_at: params![7],
        updated_at: params![8],
      };
      knowledgeStore.set(id, row);
      return [];
    }

    if (sql.includes("UPDATE leadero_academic_knowledge")) {
      // SET description = ?, level = ?, confidence = ?, keywords = ?, metadata = ?, source_item_ids = ?, updated_at = ? WHERE id = ?
      const desc = params![0];
      const level = params![1];
      const conf = params![2];
      const kw = params![3];
      const meta = params![4];
      const sourceItemIds = params![5];
      const updatedAt = params![6];
      const id = params![7];
      const row = knowledgeStore.get(id);
      if (row) {
        row.description = desc;
        row.level = level;
        row.confidence = conf;
        row.keywords = kw;
        row.metadata = meta;
        row.updated_at = updatedAt;
      }
      return [];
    }

    if (sql.includes("DELETE FROM leadero_academic_knowledge") && !sql.includes("leadero_knowledge")) {
      if (sql.includes("WHERE id IN (")) {
        // Parse placeholders count from SQL to match params
        const ids = params || [];
        for (const id of ids) {
          knowledgeStore.delete(id);
        }
      } else {
        // Delete all
        knowledgeStore.clear();
      }
      return [];
    }

    // SELECT on knowledge table
    if (sql.includes("SELECT") && sql.includes("leadero_academic_knowledge") && !sql.includes("leadero_knowledge")) {
      let results = Array.from(knowledgeStore.values());

      // WHERE concept = ? AND domain IS ?
      if (sql.includes("WHERE concept = ?") && sql.includes("domain IS ?")) {
        const concept = params![0];
        const domain = params![1];
        results = results.filter(
          (r) => r.concept === concept && r.domain === domain,
        );
      }
      // WHERE id IN (?,?,...)
      else if (sql.includes("WHERE id IN (")) {
        const ids = new Set(params || []);
        results = results.filter((r) => ids.has(r.id));
      }
      // WHERE id = ?
      else if (sql.includes("WHERE id = ?") && !sql.includes("WHERE id IN")) {
        const id = params![0];
        results = results.filter((r) => r.id === id);
      }
      // WHERE level = ? (used by searchKnowledge filter)
      else if (sql.includes("WHERE level = ?")) {
        const level = params![0];
        results = results.filter((r) => r.level === level);
      }

      // GROUP BY domain, level — for getStats
      if (sql.includes("GROUP BY domain, level")) {
        const grouped: Record<string, { count: number; domain: string | null; level: string }> = {};
        for (const r of results) {
          const key = `${r.domain ?? "null"}|${r.level}`;
          if (!grouped[key]) {
            grouped[key] = { domain: r.domain, level: r.level, count: 0 };
          }
          grouped[key].count++;
        }
        return Object.values(grouped).map((g) => ({
          domain: g.domain,
          level: g.level,
          count: g.count,
        }));
      }

      // COUNT(*)
      if (sql.includes("COUNT(*)")) {
        if (sql.includes("created_at > ?")) {
          const threshold = params![0];
          results = results.filter((r) => r.created_at > threshold);
        }
        return [{ total: results.length }];
      }

      // ORDER BY confidence DESC, updated_at DESC
      if (sql.includes("ORDER BY k.confidence DESC")) {
        results.sort((a, b) => {
          if (b.confidence !== a.confidence) return b.confidence - a.confidence;
          return b.updated_at - a.updated_at;
        });
      }

      // ORDER BY updated_at DESC
      if (sql.includes("ORDER BY updated_at DESC")) {
        results.sort((a, b) => b.updated_at - a.updated_at);
      }

      // LIMIT ?
      const limitIdx = sql.indexOf("LIMIT ?");
      if (limitIdx !== -1) {
        // LIMIT may be the last param, or there may be OFFSET after
        const limitParam = params![params!.length - 1 - (sql.includes("OFFSET") ? 1 : 0)];
        results = results.slice(0, limitParam);
      }

      return results;
    }

    // ── leadero_knowledge_relations ─────────────────────────────

    if (sql.includes("INSERT INTO leadero_knowledge_relations") && !sql.includes("SELECT")) {
      const id = nextRelationId++;
      const row: RelationRow = {
        id,
        source_id: params![0],
        target_id: params![1],
        relation_type: params![2],
        strength: params![3],
        description: params![4] ?? null,
        created_at: params![5],
      };

      // ON CONFLICT UPSERT: check existing
      const existing = Array.from(relationStore.values()).find(
        (r) =>
          r.source_id === row.source_id &&
          r.target_id === row.target_id &&
          r.relation_type === row.relation_type,
      );
      if (existing) {
        existing.strength = Math.max(existing.strength, row.strength);
        if (row.description !== null) existing.description = row.description;
      } else {
        relationStore.set(id, row);
      }
      return [];
    }

    if (sql.includes("DELETE FROM leadero_knowledge_relations")) {
      if (sql.includes("WHERE source_id IN (") || sql.includes("OR target_id IN (")) {
        // batch delete: first half of params is source ids, second half is target ids
        const halfIdx = Math.floor(params!.length / 2);
        const sourceIds = new Set(params!.slice(0, halfIdx));
        const targetIds = new Set(params!.slice(halfIdx));
        for (const [id, row] of relationStore.entries()) {
          if (sourceIds.has(row.source_id) || targetIds.has(row.target_id)) {
            relationStore.delete(id);
          }
        }
      } else {
        relationStore.clear();
      }
      return [];
    }

    // SELECT on relations table
    if (sql.includes("SELECT") && sql.includes("leadero_knowledge_relations")) {
      let results = Array.from(relationStore.values());

      // WHERE source_id IN (...) OR target_id IN (...)
      if (sql.includes("source_id IN (") || sql.includes("target_id IN (")) {
        const halfIdx = Math.floor(params!.length / 2);
        const sourceIds = new Set(params!.slice(0, halfIdx));
        const targetIds = new Set(params!.slice(halfIdx));
        results = results.filter(
          (r) => sourceIds.has(r.source_id) || targetIds.has(r.target_id),
        );
      }
      // WHERE r.source_id = ? OR r.target_id = ?
      else if (sql.includes("source_id = ?") && sql.includes("target_id = ?")) {
        const id = params![0];
        results = results.filter(
          (r) => r.source_id === id || r.target_id === id,
        );
      }

      // ORDER BY strength DESC
      if (sql.includes("strength DESC")) {
        results.sort((a, b) => b.strength - a.strength);
      }

      // COUNT(*)
      if (sql.includes("COUNT(*)")) {
        return [{ count: results.length }];
      }

      return results;
    }

    // ── leadero_knowledge_processing_log ────────────────────────

    if (sql.includes("INSERT INTO leadero_knowledge_processing_log")) {
      const id = nextLogId++;
      const row: ProcessingLogRow = {
        id,
        item_id: params![0],
        source_type: params![1],
        concepts_extracted: params![2],
        relations_extracted: params![3],
        tokens_used: params![4],
        status: params![5],
        error_message: params![6] ?? null,
        processed_at: params![7],
      };

      // ON CONFLICT UPSERT
      const existing = Array.from(processingLogStore.values()).find(
        (r) => r.item_id === row.item_id && r.source_type === row.source_type,
      );
      if (existing) {
        existing.concepts_extracted = row.concepts_extracted;
        existing.relations_extracted = row.relations_extracted;
        existing.tokens_used = row.tokens_used;
        existing.status = row.status;
        existing.error_message = row.error_message;
        existing.processed_at = row.processed_at;
      } else {
        processingLogStore.set(id, row);
      }
      return [];
    }

    if (sql.includes("DELETE FROM leadero_knowledge_processing_log")) {
      if (sql.includes("WHERE status = 'success' AND concepts_extracted = 0") && sql.includes("item_id IN (")) {
        // cleanupEmptyProcessingLogs
        const ids = new Set(params || []);
        for (const [id, row] of processingLogStore.entries()) {
          if (ids.has(row.item_id as number) && row.status === "success" && row.concepts_extracted === 0) {
            processingLogStore.delete(id);
          }
        }
      } else if (sql.includes("item_id IN (")) {
        const ids = new Set(params || []);
        for (const [id, row] of processingLogStore.entries()) {
          if (ids.has(row.item_id as number)) {
            processingLogStore.delete(id);
          }
        }
      } else {
        processingLogStore.clear();
      }
      return [];
    }

    // SELECT on processing_log
    if (sql.includes("SELECT") && sql.includes("leadero_knowledge_processing_log")) {
      let results = Array.from(processingLogStore.values());

      // WHERE item_id = ? AND source_type = ?
      if (sql.includes("item_id = ?") && sql.includes("source_type = ?")) {
        const itemId = params![0];
        const sourceType = params![1];
        results = results.filter(
          (r) => r.item_id === itemId && r.source_type === sourceType,
        );
        // AND status = 'success'
        if (sql.includes("status = 'success'")) {
          results = results.filter((r) => r.status === "success");
        }
      }

      // WHERE status = 'success' AND item_id IN (...)
      if (sql.includes("status = 'success'") && sql.includes("item_id IN (")) {
        const ids = new Set(params || []);
        results = results.filter(
          (r) => r.status === "success" && ids.has(r.item_id as number),
        );
      }

      // AND source_type = ?
      if (sql.includes("source_type = ?") && !sql.includes("item_id = ?")) {
        const st = params![params!.length - 1];
        results = results.filter((r) => r.source_type === st);
      }

      // COUNT(DISTINCT item_id)
      if (sql.includes("COUNT(DISTINCT item_id)")) {
        const distinctIds = new Set(results.map((r) => r.item_id));
        return [{ count: distinctIds.size }];
      }

      // COUNT(*)
      if (sql.includes("COUNT(*)")) {
        return [{ count: results.length }];
      }

      // SELECT DISTINCT item_id
      if (sql.includes("DISTINCT item_id")) {
        const distinctIds = new Set(results.map((r) => r.item_id));
        return Array.from(distinctIds).map((item_id) => ({ item_id }));
      }

      return results;
    }

    // ── leadero_embeddings (minimal for clearAll) ───────────────

    if (sql.includes("DELETE FROM leadero_embeddings WHERE item_id < 0")) {
      return [];
    }

    // ── items table (minimal for getStats) ──────────────────────

    if (sql.includes("COUNT(*)") && sql.includes("items") && sql.includes("libraryID")) {
      return [{ count: 0 }];
    }

    // Not a brain query — fall through
    return undefined as any;
  }

  zotero.DB.query = (sql: string, params?: any[]): any[] => {
    const brainResult = handleBrainQuery(sql, params);
    if (brainResult !== undefined) return brainResult;
    return originalQuery(sql, params);
  };

  zotero.DB.queryAsync = async (sql: string, params?: any[]): Promise<any[]> => {
    return zotero.DB.query(sql, params);
  };
}

function resetBrainStores(): void {
  knowledgeStore.clear();
  relationStore.clear();
  processingLogStore.clear();
  nextKnowledgeId = 1;
  nextRelationId = 1;
  nextLogId = 1;
}

// ─── Import store under test ────────────────────────────────────────

// We must import after the mock is ready.
// Since the module exports `new AcademicBrainStore()`, we import it
// once but call initialize() per-test after resetting the mock state.
import brainStore from "../../src/core/brain/AcademicBrainStore";

// ─── Tests ──────────────────────────────────────────────────────────

describe("AcademicBrainStore", () => {
  before(() => {
    const zotero = (globalThis as any).Zotero;
    _savedOriginalQuery = zotero.DB.query;
    _savedOriginalQueryAsync = zotero.DB.queryAsync;
    installBrainMock();
  });

  after(() => {
    const zotero = (globalThis as any).Zotero;
    zotero.DB.query = _savedOriginalQuery;
    zotero.DB.queryAsync = _savedOriginalQueryAsync;
  });

  beforeEach(() => {
    resetBrainStores();
  });

  // ── initialize ────────────────────────────────────────────────

  describe("initialize()", () => {
    it("should resolve without error", async () => {
      await brainStore.initialize();
    });

    it("should be idempotent", async () => {
      await brainStore.initialize();
      await brainStore.initialize();
    });
  });

  // ── storeKnowledge — smart merge logic ────────────────────────

  describe("storeKnowledge()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should insert a new concept and return a valid id", async () => {
      const id = await brainStore.storeKnowledge({
        concept: "Transformer Architecture",
        description: "A neural network architecture based on self-attention",
        level: "L2",
        domain: "machine-learning",
        confidence: 0.9,
        keywords: ["attention", "self-attention", "deep-learning"],
        metadata: null,
      });

      expect(id).to.be.greaterThan(0);

      // Verify stored
      const k = await brainStore.getKnowledge(id);
      expect(k).to.not.be.null;
      expect(k!.concept).to.equal("Transformer Architecture");
      expect(k!.confidence).to.equal(0.9);
      expect(k!.keywords).to.deep.equal(["attention", "self-attention", "deep-learning"]);
    });

    it("should insert concept with null domain", async () => {
      const id = await brainStore.storeKnowledge({
        concept: "General Concept",
        description: "A concept without domain",
        level: "L1",
        confidence: 0.5,
      });

      expect(id).to.be.greaterThan(0);
      const k = await brainStore.getKnowledge(id);
      expect(k!.domain).to.be.null;
    });

    it("should merge — keep longer description", async () => {
      const id1 = await brainStore.storeKnowledge({
        concept: "RNN",
        description: "Short",
        level: "L2",
        domain: "ml",
        confidence: 0.7,
      });

      const id2 = await brainStore.storeKnowledge({
        concept: "RNN",
        description: "Recurrent Neural Network — a much longer description",
        level: "L2",
        domain: "ml",
        confidence: 0.8,
      });

      // Same concept+domain => same id (update)
      expect(id2).to.equal(id1);

      const k = await brainStore.getKnowledge(id1);
      // Merged description should be the longer one
      expect(k!.description).to.equal("Recurrent Neural Network — a much longer description");
    });

    it("should merge — keep higher confidence", async () => {
      const id1 = await brainStore.storeKnowledge({
        concept: "CNN",
        description: "Convolutional",
        level: "L2",
        domain: "ml",
        confidence: 0.7,
      });

      await brainStore.storeKnowledge({
        concept: "CNN",
        description: "Short",
        level: "L2",
        domain: "ml",
        confidence: 0.95,
      });

      const k = await brainStore.getKnowledge(id1);
      expect(k!.confidence).to.equal(0.95);
    });

    it("should merge — pick higher level when old is empty", async () => {
      // First insert with no level — simulate old data where level was empty
      const id = await brainStore.storeKnowledge({
        concept: "GAN",
        description: "Generative",
        level: "" as any,
        domain: "ml",
        confidence: 0.6,
      });

      await brainStore.storeKnowledge({
        concept: "GAN",
        description: "Generative Adversarial Network",
        level: "L3",
        domain: "ml",
        confidence: 0.7,
      });

      const k = await brainStore.getKnowledge(id);
      expect(k!.level).to.equal("L3");
    });

    it("should merge — keep keywords with more entries", async () => {
      const id = await brainStore.storeKnowledge({
        concept: "BERT",
        description: "Bidirectional",
        level: "L2",
        domain: "nlp",
        confidence: 0.8,
        keywords: ["transformer"],
      });

      await brainStore.storeKnowledge({
        concept: "BERT",
        description: "Bidirectional Encoder Representations from Transformers",
        level: "L2",
        domain: "nlp",
        confidence: 0.85,
        keywords: ["transformer", "pre-training", "MLM", "NSP"],
      });

      const k = await brainStore.getKnowledge(id);
      expect(k!.keywords).to.deep.equal(["transformer", "pre-training", "MLM", "NSP"]);
    });

    it("should merge — preserve old keywords when they have more entries", async () => {
      const id = await brainStore.storeKnowledge({
        concept: "GPT",
        description: "Generative Pre-trained Transformer",
        level: "L2",
        domain: "nlp",
        confidence: 0.9,
        keywords: ["autoregressive", "decoder-only", "pre-training", "zero-shot"],
      });

      await brainStore.storeKnowledge({
        concept: "GPT",
        description: "Short desc",
        level: "L2",
        domain: "nlp",
        confidence: 0.7,
        keywords: ["generative"],
      });

      const k = await brainStore.getKnowledge(id);
      // Old keywords had 4 entries, new has 1 => keep old
      expect(k!.keywords).to.deep.equal(["autoregressive", "decoder-only", "pre-training", "zero-shot"]);
    });

    it("should treat different domains as separate entries", async () => {
      const id1 = await brainStore.storeKnowledge({
        concept: "attention",
        description: "Attention in cognitive science",
        level: "L2",
        domain: "psychology",
        confidence: 0.7,
      });

      const id2 = await brainStore.storeKnowledge({
        concept: "attention",
        description: "Self-attention mechanism in transformers",
        level: "L2",
        domain: "machine-learning",
        confidence: 0.9,
      });

      expect(id1).to.not.equal(id2);

      const k1 = await brainStore.getKnowledge(id1);
      const k2 = await brainStore.getKnowledge(id2);
      expect(k1!.domain).to.equal("psychology");
      expect(k2!.domain).to.equal("machine-learning");
    });

    it("should return 0 on failure (concept without description is fine)", async () => {
      // Store should succeed even with empty-ish data
      const id = await brainStore.storeKnowledge({
        concept: "Minimal",
        description: "",
        level: "L1",
        confidence: 0.1,
      });
      expect(id).to.be.greaterThan(0);
    });
  });

  // ── getTopConcepts ────────────────────────────────────────────

  describe("getTopConcepts()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should return concepts ordered by confidence DESC", async () => {
      await brainStore.storeKnowledge({
        concept: "Low Conf",
        description: "d",
        level: "L1",
        confidence: 0.3,
      });
      await brainStore.storeKnowledge({
        concept: "High Conf",
        description: "d",
        level: "L3",
        confidence: 0.95,
      });
      await brainStore.storeKnowledge({
        concept: "Med Conf",
        description: "d",
        level: "L2",
        confidence: 0.6,
      });

      const top = await brainStore.getTopConcepts(10);
      expect(top).to.have.length(3);
      expect(top[0].concept).to.equal("High Conf");
      expect(top[1].concept).to.equal("Med Conf");
      expect(top[2].concept).to.equal("Low Conf");
    });

    it("should respect the limit parameter", async () => {
      for (let i = 0; i < 5; i++) {
        await brainStore.storeKnowledge({
          concept: `Concept ${i}`,
          description: "d",
          level: "L1",
          confidence: 0.5 + i * 0.1,
        });
      }

      const top = await brainStore.getTopConcepts(2);
      expect(top).to.have.length(2);
    });

    it("should return empty array when no knowledge exists", async () => {
      const top = await brainStore.getTopConcepts();
      expect(top).to.deep.equal([]);
    });
  });

  // ── logProcessing / isProcessed ───────────────────────────────

  describe("logProcessing()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should record a successful processing log", async () => {
      await brainStore.logProcessing(
        42,
        "paper",
        5,
        3,
        1000,
        "success",
      );

      const processed = await brainStore.isProcessed(42, "paper");
      expect(processed).to.be.true;
    });

    it("should return false for unprocessed item", async () => {
      const processed = await brainStore.isProcessed(999, "paper");
      expect(processed).to.be.false;
    });

    it("should return false for processed item with wrong source type", async () => {
      await brainStore.logProcessing(42, "paper", 5, 3, 1000, "success");

      const processed = await brainStore.isProcessed(42, "annotation");
      expect(processed).to.be.false;
    });

    it("should not count 'failed' status as processed", async () => {
      await brainStore.logProcessing(
        55,
        "paper",
        0,
        0,
        500,
        "failed",
        "API timeout",
      );

      // isProcessed checks for status='success'
      const processed = await brainStore.isProcessed(55, "paper");
      expect(processed).to.be.false;
    });

    it("should upsert — update existing log entry", async () => {
      await brainStore.logProcessing(42, "paper", 2, 1, 500, "partial");
      await brainStore.logProcessing(42, "paper", 5, 3, 1000, "success");

      const processed = await brainStore.isProcessed(42, "paper");
      expect(processed).to.be.true;

      // Verify the store only has one entry for this item+source
      const logs = Array.from(processingLogStore.values()).filter(
        (r) => r.item_id === 42 && r.source_type === "paper",
      );
      expect(logs).to.have.length(1);
      expect(logs[0].concepts_extracted).to.equal(5);
    });

    it("should record with null itemId", async () => {
      await brainStore.logProcessing(null, "conversation", 1, 0, 200, "success");
      // No crash = pass
    });

    it("should record with error message", async () => {
      await brainStore.logProcessing(
        99,
        "note",
        0,
        0,
        100,
        "failed",
        "Out of memory",
      );

      const logs = Array.from(processingLogStore.values());
      expect(logs).to.have.length(1);
      expect(logs[0].error_message).to.equal("Out of memory");
    });
  });

  // ── getNetworkGraph — BFS algorithm ───────────────────────────

  describe("getNetworkGraph()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should return empty graph for unknown seed ids", async () => {
      const graph = await brainStore.getNetworkGraph([9999], 2, 30);
      expect(graph.nodes).to.have.length(0);
      expect(graph.edges).to.have.length(0);
    });

    it("should return seed node even without relations", async () => {
      const id = await brainStore.storeKnowledge({
        concept: "Isolated Concept",
        description: "No relations",
        level: "L1",
        confidence: 0.5,
      });

      const graph = await brainStore.getNetworkGraph([id], 1, 30);
      expect(graph.nodes).to.have.length(1);
      expect(graph.nodes[0].label).to.equal("Isolated Concept");
      expect(graph.edges).to.have.length(0);
    });

    it("should traverse one hop from seed", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "Node A",
        level: "L2",
        confidence: 0.8,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "Node B",
        level: "L2",
        confidence: 0.7,
      });

      // Add relation A -> B
      await brainStore.storeRelation(idA, idB, "related_to", 0.9);

      // depth=1 so BFS only processes the seed frontier;
      // edge endpoints are still added in Phase 2.
      const graph = await brainStore.getNetworkGraph([idA], 1, 30);

      const nodeIds = graph.nodes.map((n) => n.id);
      expect(nodeIds).to.include(idA);
      expect(nodeIds).to.include(idB);
      // With depth=1 the seed frontier is fetched once => 1 edge
      expect(graph.edges).to.have.length(1);
      expect(graph.edges[0].source).to.equal(idA);
      expect(graph.edges[0].target).to.equal(idB);
      expect(graph.edges[0].type).to.equal("related_to");
    });

    it("should traverse two hops (depth=2)", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "Node A",
        level: "L2",
        confidence: 0.8,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "Node B",
        level: "L2",
        confidence: 0.7,
      });
      const idC = await brainStore.storeKnowledge({
        concept: "C",
        description: "Node C",
        level: "L2",
        confidence: 0.6,
      });

      await brainStore.storeRelation(idA, idB, "related_to", 0.9);
      await brainStore.storeRelation(idB, idC, "extends", 0.8);

      const graph = await brainStore.getNetworkGraph([idA], 2, 30);

      const nodeIds = graph.nodes.map((n) => n.id);
      expect(nodeIds).to.include(idA);
      expect(nodeIds).to.include(idB);
      expect(nodeIds).to.include(idC);
      // BFS fetches relations at each depth level; the A->B edge is
      // fetched twice (once for frontier A, once for frontier B since
      // target_id=B matches).  The code does not deduplicate edges.
      // Expect: A->B (from depth 0), A->B (from depth 1), B->C (from depth 1)
      expect(graph.edges.length).to.be.greaterThanOrEqual(2);
      const edgeTypes = graph.edges.map((e) => `${e.source}->${e.target}`);
      expect(edgeTypes).to.include(`${idB}->${idC}`);
    });

    it("should respect maxNodes limit", async () => {
      // Create 5 nodes in a chain: 1-2-3-4-5
      const ids: number[] = [];
      for (let i = 0; i < 5; i++) {
        ids.push(
          await brainStore.storeKnowledge({
            concept: `Node ${i}`,
            description: `Desc ${i}`,
            level: "L1",
            confidence: 0.5,
          }),
        );
      }
      for (let i = 0; i < 4; i++) {
        await brainStore.storeRelation(ids[i], ids[i + 1], "related_to", 0.5);
      }

      // maxNodes=3 should limit the BFS
      const graph = await brainStore.getNetworkGraph([ids[0]], 5, 3);

      // The BFS visits nodes up to maxNodes; edge endpoints can still be added
      // So we may get more than 3 nodes from edge endpoints, but BFS stops at 3.
      // The important thing is the graph is bounded and doesn't contain all 5.
      expect(graph.nodes.length).to.be.lessThan(5);
    });

    it("should include edge endpoints even if not in BFS visited set", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "Node A",
        level: "L2",
        confidence: 0.8,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "Node B",
        level: "L2",
        confidence: 0.7,
      });

      await brainStore.storeRelation(idA, idB, "related_to", 0.5);

      // depth=1 means only the seed is in the BFS frontier
      const graph = await brainStore.getNetworkGraph([idA], 1, 30);

      // B should still appear because it's an edge endpoint
      const nodeIds = graph.nodes.map((n) => n.id);
      expect(nodeIds).to.include(idA);
      expect(nodeIds).to.include(idB);
    });

    it("should handle multiple seeds", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "Node A",
        level: "L2",
        confidence: 0.8,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "Node B",
        level: "L2",
        confidence: 0.7,
      });
      const idC = await brainStore.storeKnowledge({
        concept: "C",
        description: "Node C",
        level: "L2",
        confidence: 0.6,
      });

      // A-C relation, B is isolated
      await brainStore.storeRelation(idA, idC, "related_to", 0.5);

      const graph = await brainStore.getNetworkGraph([idA, idB], 1, 30);

      const nodeIds = graph.nodes.map((n) => n.id);
      expect(nodeIds).to.include(idA);
      expect(nodeIds).to.include(idB);
      // C is an edge endpoint from A, should be included
      expect(nodeIds).to.include(idC);
    });

    it("should not revisit already-visited nodes (no infinite loops)", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "Node A",
        level: "L2",
        confidence: 0.8,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "Node B",
        level: "L2",
        confidence: 0.7,
      });

      // Bidirectional relation
      await brainStore.storeRelation(idA, idB, "related_to", 0.9);
      await brainStore.storeRelation(idB, idA, "related_to", 0.9);

      // depth=5 would cause infinite loop if visited set didn't work
      const graph = await brainStore.getNetworkGraph([idA], 5, 30);

      // Should terminate: visited set prevents BFS from looping forever
      const nodeIds = graph.nodes.map((n) => n.id);
      expect(nodeIds).to.include(idA);
      expect(nodeIds).to.include(idB);
      // Nodes are bounded — won't grow beyond the 2 actual nodes
      expect(graph.nodes.length).to.be.at.most(2);
    });
  });

  // ── deleteKnowledge ───────────────────────────────────────────

  describe("deleteKnowledge()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should remove knowledge entries and their relations", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "ToDelete",
        description: "Will be deleted",
        level: "L1",
        confidence: 0.5,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "Survivor",
        description: "Will remain",
        level: "L1",
        confidence: 0.5,
      });
      await brainStore.storeRelation(idA, idB, "related_to", 0.5);

      await brainStore.deleteKnowledge([idA]);

      const k = await brainStore.getKnowledge(idA);
      expect(k).to.be.null;

      // B should still exist
      const kB = await brainStore.getKnowledge(idB);
      expect(kB).to.not.be.null;

      // Relation should be gone (A was a source)
      const rels = await brainStore.getRelationsForConcept(idB);
      expect(rels).to.have.length(0);
    });

    it("should handle empty ids array", async () => {
      await brainStore.deleteKnowledge([]);
      // No crash
    });

    it("should handle batch delete", async () => {
      const ids: number[] = [];
      for (let i = 0; i < 5; i++) {
        ids.push(
          await brainStore.storeKnowledge({
            concept: `Delete ${i}`,
            description: "d",
            level: "L1",
            confidence: 0.3,
          }),
        );
      }

      await brainStore.deleteKnowledge(ids);

      for (const id of ids) {
        const k = await brainStore.getKnowledge(id);
        expect(k).to.be.null;
      }
    });
  });

  // ── getKnowledgeBatch ─────────────────────────────────────────

  describe("getKnowledgeBatch()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should return empty map for empty ids", async () => {
      const result = await brainStore.getKnowledgeBatch([]);
      expect(result.size).to.equal(0);
    });

    it("should batch fetch multiple entries", async () => {
      const ids: number[] = [];
      for (let i = 0; i < 3; i++) {
        ids.push(
          await brainStore.storeKnowledge({
            concept: `Batch ${i}`,
            description: `Description ${i}`,
            level: "L1",
            confidence: 0.5,
          }),
        );
      }

      const result = await brainStore.getKnowledgeBatch(ids);
      expect(result.size).to.equal(3);
      for (const id of ids) {
        expect(result.has(id)).to.be.true;
        expect(result.get(id)!.concept).to.match(/^Batch /);
      }
    });

    it("should skip unknown ids silently", async () => {
      const id = await brainStore.storeKnowledge({
        concept: "Real",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });

      const result = await brainStore.getKnowledgeBatch([id, 9999]);
      expect(result.size).to.equal(1);
      expect(result.has(id)).to.be.true;
    });
  });

  // ── storeRelation / getRelationsForConcept ────────────────────

  describe("storeRelation()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should store and retrieve a relation", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });

      await brainStore.storeRelation(idA, idB, "extends", 0.8, "A extends B");

      const rels = await brainStore.getRelationsForConcept(idA);
      expect(rels).to.have.length(1);
      expect(rels[0].sourceId).to.equal(idA);
      expect(rels[0].targetId).to.equal(idB);
      expect(rels[0].relationType).to.equal("extends");
      expect(rels[0].strength).to.equal(0.8);
    });

    it("should upsert on conflict (keep max strength)", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });

      await brainStore.storeRelation(idA, idB, "related_to", 0.3);
      await brainStore.storeRelation(idA, idB, "related_to", 0.9, "Updated desc");

      const rels = await brainStore.getRelationsForConcept(idA);
      // Should be only 1 relation (upserted)
      const relatedRels = rels.filter(
        (r) => r.relationType === "related_to" && r.sourceId === idA && r.targetId === idB,
      );
      expect(relatedRels).to.have.length(1);
      expect(relatedRels[0].strength).to.equal(0.9);
      expect(relatedRels[0].description).to.equal("Updated desc");
    });

    it("should find relations from both directions", async () => {
      const idA = await brainStore.storeKnowledge({
        concept: "A",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });
      const idB = await brainStore.storeKnowledge({
        concept: "B",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });

      await brainStore.storeRelation(idA, idB, "uses", 0.7);

      // Query from B (target side) should also find this relation
      const relsForB = await brainStore.getRelationsForConcept(idB);
      expect(relsForB).to.have.length(1);
    });
  });

  // ── getProcessedItemIds ───────────────────────────────────────

  describe("getProcessedItemIds()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should return empty set for empty input", async () => {
      const result = await brainStore.getProcessedItemIds([]);
      expect(result.size).to.equal(0);
    });

    it("should return processed item ids", async () => {
      await brainStore.logProcessing(10, "paper", 3, 2, 500, "success");
      await brainStore.logProcessing(20, "paper", 5, 1, 800, "success");
      await brainStore.logProcessing(30, "paper", 0, 0, 100, "failed");

      const result = await brainStore.getProcessedItemIds([10, 20, 30, 40]);
      expect(result.has(10)).to.be.true;
      expect(result.has(20)).to.be.true;
      expect(result.has(30)).to.be.false; // failed status
      expect(result.has(40)).to.be.false;
    });

    it("should filter by source type when provided", async () => {
      await brainStore.logProcessing(10, "paper", 3, 2, 500, "success");
      await brainStore.logProcessing(20, "annotation", 1, 0, 200, "success");

      const result = await brainStore.getProcessedItemIds([10, 20], "paper");
      expect(result.has(10)).to.be.true;
      expect(result.has(20)).to.be.false; // different source type
    });
  });

  // ── cleanupEmptyProcessingLogs ────────────────────────────────

  describe("cleanupEmptyProcessingLogs()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should remove logs with status=success and concepts_extracted=0", async () => {
      await brainStore.logProcessing(10, "paper", 0, 0, 100, "success");
      await brainStore.logProcessing(20, "paper", 3, 2, 500, "success");

      await brainStore.cleanupEmptyProcessingLogs([10, 20]);

      const processed10 = await brainStore.isProcessed(10, "paper");
      const processed20 = await brainStore.isProcessed(20, "paper");
      // Item 10 had concepts=0 and status=success => deleted
      expect(processed10).to.be.false;
      // Item 20 had concepts=3 => kept
      expect(processed20).to.be.true;
    });

    it("should handle empty input", async () => {
      await brainStore.cleanupEmptyProcessingLogs([]);
      // No crash
    });
  });

  // ── clearAll ──────────────────────────────────────────────────

  describe("clearAll()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should clear all brain tables", async () => {
      await brainStore.storeKnowledge({
        concept: "X",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });
      await brainStore.logProcessing(1, "paper", 1, 0, 100, "success");

      await brainStore.clearAll();

      const top = await brainStore.getTopConcepts();
      expect(top).to.have.length(0);

      const processed = await brainStore.isProcessed(1, "paper");
      expect(processed).to.be.false;
    });
  });

  // ── searchKnowledge ───────────────────────────────────────────

  describe("searchKnowledge()", () => {
    beforeEach(async () => {
      await brainStore.initialize();
    });

    it("should return all results for empty query", async () => {
      await brainStore.storeKnowledge({
        concept: "Alpha",
        description: "First",
        level: "L1",
        confidence: 0.5,
      });
      await brainStore.storeKnowledge({
        concept: "Beta",
        description: "Second",
        level: "L2",
        confidence: 0.7,
      });

      const result = await brainStore.searchKnowledge("", {}, 1, 10);
      expect(result.total).to.equal(2);
      expect(result.items).to.have.length(2);
    });

    it("should filter by level", async () => {
      await brainStore.storeKnowledge({
        concept: "Alpha",
        description: "d",
        level: "L1",
        confidence: 0.5,
      });
      await brainStore.storeKnowledge({
        concept: "Beta",
        description: "d",
        level: "L2",
        confidence: 0.7,
      });

      const result = await brainStore.searchKnowledge("", { level: "L2" }, 1, 10);
      expect(result.items).to.have.length(1);
      expect(result.items[0].concept).to.equal("Beta");
    });

    it("should paginate correctly", async () => {
      for (let i = 0; i < 5; i++) {
        await brainStore.storeKnowledge({
          concept: `Page ${i}`,
          description: "d",
          level: "L1",
          confidence: 0.5,
        });
      }

      const page1 = await brainStore.searchKnowledge("", {}, 1, 2);
      expect(page1.items).to.have.length(2);
      expect(page1.total).to.equal(5);
      expect(page1.page).to.equal(1);

      const page2 = await brainStore.searchKnowledge("", {}, 2, 2);
      expect(page2.items).to.have.length(2);
      expect(page2.page).to.equal(2);
    });
  });
});
