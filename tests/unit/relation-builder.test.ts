/**
 * Unit tests for RelationBuilder
 *
 * Tests: storeExtractedRelations (concept validation, self-ref skip, partial failure)
 *        expandNetwork (exact→prefix fallback, special char escaping)
 */

import { expect } from "chai";
import "../setup";
import type { ExtractedRelation } from "../../src/types/brain";

// ─── Minimal brain DB mock ────────────────────────────────────────

let knowledge = new Map<number, { id: number; concept: string; confidence: number }>();
let relations: any[] = [];
let nextId = 1;

function seed(name: string, conf = 0.8) {
  const id = nextId++;
  knowledge.set(id, { id, concept: name, confidence: conf });
  return id;
}

function installMock() {
  const z = (globalThis as any).Zotero;
  const orig = z.DB.query.bind(z.DB);

  function brain(sql: string, p?: any[]): any[] | undefined {
    // SELECT id FROM leadero_academic_knowledge WHERE concept = ? [ORDER BY confidence DESC ...] LIMIT 1
    if (sql.includes("leadero_academic_knowledge") && sql.includes("concept") && sql.includes("SELECT id")) {
      let rows = Array.from(knowledge.values());
      if (sql.includes("concept = ?")) {
        rows = rows.filter((r) => r.concept === p![0]);
      } else if (sql.includes("concept LIKE")) {
        let prefix = p![0];
        prefix = prefix.endsWith("%") ? prefix.slice(0, -1) : prefix;
        prefix = prefix.replace(/\\%/g, "%").replace(/\\_/g, "_").replace(/\\\\/g, "\\");
        rows = rows.filter((r) => r.concept.startsWith(prefix));
        if (sql.includes("ORDER BY confidence DESC")) rows.sort((a, b) => b.confidence - a.confidence);
      }
      return rows.slice(0, 1);
    }
    // INSERT INTO leadero_knowledge_relations
    if (sql.includes("INSERT INTO leadero_knowledge_relations")) {
      relations.push({ source_id: p![0], target_id: p![1], relation_type: p![2], strength: p![3] });
      return [];
    }
    // SELECT on relations
    if (sql.includes("leadero_knowledge_relations")) {
      let r = [...relations];
      if (sql.includes("source_id = ?") || sql.includes("target_id = ?"))
        r = r.filter((x) => x.source_id === p![0] || x.target_id === p![0]);
      if (sql.includes("source_id IN (") || sql.includes("target_id IN (")) {
        const h = Math.floor(p!.length / 2);
        const s = new Set(p!.slice(0, h)), t = new Set(p!.slice(h));
        r = r.filter((x) => s.has(x.source_id) || t.has(x.target_id));
      }
      if (sql.includes("COUNT(*)")) return [{ count: r.length }];
      return r;
    }
    // SELECT * FROM leadero_academic_knowledge WHERE id IN (...)
    if (sql.includes("SELECT *") && sql.includes("leadero_academic_knowledge")) {
      const ids = new Set(p || []);
      return Array.from(knowledge.values()).filter((r) => ids.has(r.id));
    }
    return undefined;
  }

  z.DB.query = (sql: string, p?: any[]) => brain(sql, p) ?? orig(sql, p);
  z.DB.queryAsync = async (sql: string, p?: any[]) => z.DB.query(sql, p);
}

let builder: any;
async function getBuilder() {
  if (!builder) builder = (await import("../../src/core/brain/RelationBuilder")).default;
  return builder;
}

// ─── Tests ────────────────────────────────────────────────────────

describe("RelationBuilder", () => {
  before(installMock);
  beforeEach(() => { knowledge.clear(); relations = []; nextId = 1; });

  describe("storeExtractedRelations()", () => {
    it("should store valid relations and return count", async () => {
      seed("Alpha"); seed("Beta");
      const b = await getBuilder();
      const stored = await b.storeExtractedRelations([{
        sourceConcept: "Alpha", targetConcept: "Beta",
        relationType: "extends", strength: 0.9,
      }]);
      expect(stored).to.equal(1);
      expect(relations).to.have.length(1);
    });

    it("should skip self-references (source === target)", async () => {
      seed("Same");
      const b = await getBuilder();
      const stored = await b.storeExtractedRelations([{
        sourceConcept: "Same", targetConcept: "Same",
        relationType: "related_to", strength: 0.5,
      }]);
      expect(stored).to.equal(0);
      expect(relations).to.have.length(0);
    });

    it("should skip when source or target concept does not exist", async () => {
      seed("Exists");
      const b = await getBuilder();
      const stored = await b.storeExtractedRelations([
        { sourceConcept: "Exists", targetConcept: "Missing", relationType: "uses", strength: 0.7 },
      ]);
      expect(stored).to.equal(0);
    });

    it("should continue on partial failure", async () => {
      seed("A"); seed("B");
      const b = await getBuilder();
      const stored = await b.storeExtractedRelations([
        { sourceConcept: "A", targetConcept: "B", relationType: "extends", strength: 0.8 },
        { sourceConcept: "A", targetConcept: "Ghost", relationType: "related_to", strength: 0.5 },
      ]);
      expect(stored).to.equal(1);
    });

    it("should handle empty array", async () => {
      const b = await getBuilder();
      expect(await b.storeExtractedRelations([])).to.equal(0);
    });
  });

  describe("expandNetwork()", () => {
    it("should resolve exact match to network with nodes and edges", async () => {
      const idA = seed("Transformer"), idB = seed("Attention");
      relations.push({ source_id: idA, target_id: idB, relation_type: "uses", strength: 0.9 });
      const b = await getBuilder();
      const g = await b.expandNetwork(["Transformer"], 2, 30);
      expect(g.nodes.length).to.be.at.least(1);
      expect(g.edges.length).to.be.at.least(1);
    });

    it("should fall back to prefix match for partial names", async () => {
      seed("Machine Learning Basics");
      const b = await getBuilder();
      const g = await b.expandNetwork(["Machine Learn"], 1, 30);
      expect(g.nodes.length).to.be.at.least(1);
    });

    it("should return empty graph for non-existent concepts", async () => {
      const b = await getBuilder();
      const g = await b.expandNetwork(["NoSuchConcept"], 2, 30);
      expect(g.nodes).to.have.length(0);
      expect(g.edges).to.have.length(0);
    });

    it("should escape LIKE special characters in concept names", async () => {
      seed("C++ Fundamentals");
      const b = await getBuilder();
      const g = await b.expandNetwork(["C++"], 1, 30);
      expect(g.nodes.length).to.be.at.least(1);
    });

    it("should handle multiple seed concepts", async () => {
      seed("Alpha"); seed("Beta");
      const b = await getBuilder();
      const g = await b.expandNetwork(["Alpha", "Beta"], 1, 30);
      expect(g.nodes.length).to.equal(2);
    });
  });
});
