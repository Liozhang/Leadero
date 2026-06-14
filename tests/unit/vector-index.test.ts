/**
 * InMemoryMatrixIndex tests — vector index for semantic search.
 *
 * Covers add/remove/search basics, filter edge cases, cosine consistency
 * with utils/cosineSimilarity.ts, and serialize/deserialize round-trip +
 * corrupted-file safety (must not leave index half-initialized).
 *
 * IOUtils is mocked in-memory so tests run under plain node/mocha.
 */

import { expect } from "chai";
import { InMemoryMatrixIndex } from "../../src/core/search/VectorIndex";
import { cosineSimilarity } from "../../src/utils/cosineSimilarity";

// ── Mock IOUtils (Zotero global) with an in-memory store ──
const mockStore = new Map<string, Uint8Array>();
before(() => {
  (globalThis as any).IOUtils = {
    write: async (path: string, data: Uint8Array) => {
      mockStore.set(path, data);
      return data.byteLength;
    },
    read: async (path: string) => {
      const d = mockStore.get(path);
      if (!d) throw new Error(`File not found: ${path}`);
      return d;
    },
    exists: async (path: string) => mockStore.has(path),
  };
});
beforeEach(() => mockStore.clear());

describe("InMemoryMatrixIndex", () => {
  const DIM = 8;

  /** Deterministic pseudo-random vector from a seed. */
  function makeVec(seed: number): Float32Array {
    const v = new Float32Array(DIM);
    for (let i = 0; i < DIM; i++) v[i] = Math.sin(seed * (i + 1) * 0.7) * 0.5 + 0.5;
    return v;
  }

  // ── add / remove / clear / size ──

  describe("add / remove / clear / size", () => {
    it("add increments size", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      expect(idx.size()).to.equal(0);
      idx.add(1, makeVec(1), { itemId: 100 });
      idx.add(2, makeVec(2), { itemId: 200 });
      expect(idx.size()).to.equal(2);
    });

    it("remove decrements size", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 100 });
      idx.remove(1);
      expect(idx.size()).to.equal(0);
    });

    it("remove unknown id is no-op", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 100 });
      idx.remove(999);
      expect(idx.size()).to.equal(1);
    });

    it("clear resets to empty", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 100 });
      idx.clear();
      expect(idx.size()).to.equal(0);
      expect(idx.search(makeVec(1), 5)).to.deep.equal([]);
    });

    it("add dimension mismatch throws", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      expect(() => idx.add(1, new Float32Array(DIM - 1), { itemId: 1 }))
        .to.throw(/dimension mismatch/);
    });
  });

  // ── search ──

  describe("search", () => {
    it("returns empty for empty index", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      expect(idx.search(makeVec(1), 5)).to.deep.equal([]);
    });

    it("respects topK limit", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      for (let i = 1; i <= 10; i++) idx.add(i, makeVec(i), { itemId: i * 10 });
      const results = idx.search(makeVec(1), 3);
      expect(results).to.have.length(3);
    });

    it("scores are sorted descending", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      for (let i = 1; i <= 5; i++) idx.add(i, makeVec(i), { itemId: i * 10 });
      const results = idx.search(makeVec(3), 5);
      for (let i = 1; i < results.length; i++) {
        expect(results[i].score).to.be.at.most(results[i - 1].score);
      }
    });

    it("first result for identical query is the matching id", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 10 });
      idx.add(2, makeVec(2), { itemId: 20 });
      idx.add(3, makeVec(3), { itemId: 30 });
      const results = idx.search(makeVec(2), 3);
      expect(results[0].id).to.equal(2);
    });

    it("query dimension mismatch throws", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 10 });
      expect(() => idx.search(new Float32Array(DIM - 1), 5))
        .to.throw(/dimension mismatch/);
    });

    it("scores match utils/cosineSimilarity exactly", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      const ids = [1, 2, 3, 4, 5];
      const vecs = ids.map((i) => makeVec(i));
      ids.forEach((id, i) => idx.add(id, vecs[i], { itemId: id * 10 }));
      const query = makeVec(2);
      const results = idx.search(query, 5);
      // Every result score must equal cosineSimilarity(query, vector)
      for (const r of results) {
        const v = vecs[ids.indexOf(r.id)];
        const expected = cosineSimilarity(Array.from(query), Array.from(v));
        expect(r.score).to.be.closeTo(expected, 1e-6);
      }
    });
  });

  // ── filter ──

  describe("search filter", () => {
    it("filter excludes non-matching entries", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 10, sectionCategory: "method" });
      idx.add(2, makeVec(2), { itemId: 20, sectionCategory: "intro" });
      idx.add(3, makeVec(3), { itemId: 30, sectionCategory: "method" });
      const results = idx.search(makeVec(1), 5, (meta) => meta.sectionCategory === "method");
      expect(results).to.have.length(2);
      expect(results.every((r) => r.meta.sectionCategory === "method")).to.be.true;
    });

    it("filter excluding all returns empty", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 10 });
      idx.add(2, makeVec(2), { itemId: 20 });
      const results = idx.search(makeVec(1), 5, () => false);
      expect(results).to.deep.equal([]);
    });

    it("filter with topK smaller than matches returns top matches", () => {
      const idx = new InMemoryMatrixIndex(DIM);
      for (let i = 1; i <= 6; i++) {
        idx.add(i, makeVec(i), { itemId: i * 10, sectionCategory: i <= 3 ? "method" : "intro" });
      }
      const results = idx.search(makeVec(1), 2, (m) => m.sectionCategory === "method");
      expect(results).to.have.length(2);
      expect(results.every((r) => r.meta.sectionCategory === "method")).to.be.true;
    });
  });

  // ── serialize / deserialize ──

  describe("serialize / deserialize", () => {
    it("round-trips entries and search results", async () => {
      const original = new InMemoryMatrixIndex(DIM);
      const ids = [1, 2, 3, 4, 5];
      ids.forEach((id, i) => {
        original.add(id, makeVec(id), {
          itemId: id * 10,
          sectionCategory: i % 2 === 0 ? "method" : undefined,
        });
      });
      const path = "/tmp/test-index.bin";
      await original.serialize(path);

      const restored = new InMemoryMatrixIndex(DIM);
      await restored.deserialize(path);

      expect(restored.size()).to.equal(5);
      const query = makeVec(3);
      const a = original.search(query, 5);
      const b = restored.search(query, 5);
      expect(a.map((r) => r.id)).to.deep.equal(b.map((r) => r.id));
      for (let i = 0; i < a.length; i++) {
        expect(b[i].score).to.be.closeTo(a[i].score, 1e-6);
      }
    });

    it("preserves sectionCategory through round-trip", async () => {
      const original = new InMemoryMatrixIndex(DIM);
      original.add(1, makeVec(1), { itemId: 10, sectionCategory: "method" });
      original.add(2, makeVec(2), { itemId: 20 }); // undefined category
      await original.serialize("/tmp/cat.bin");
      const restored = new InMemoryMatrixIndex(DIM);
      await restored.deserialize("/tmp/cat.bin");
      const all = restored.search(makeVec(1), 5);
      const e1 = all.find((r) => r.id === 1);
      const e2 = all.find((r) => r.id === 2);
      expect(e1?.meta.sectionCategory).to.equal("method");
      expect(e2?.meta.sectionCategory).to.be.undefined;
    });

    it("deserialize non-existent file is silent no-op", async () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 10 });
      await idx.deserialize("/tmp/does-not-exist.bin");
      expect(idx.size()).to.equal(1);
    });

    it("deserialize truncated file throws and preserves existing entries", async () => {
      const idx = new InMemoryMatrixIndex(DIM);
      idx.add(1, makeVec(1), { itemId: 10 });
      // Header says n=1000 but only 4 bytes of body — must detect and abort
      const truncated = new ArrayBuffer(8);
      new DataView(truncated).setUint32(0, DIM, true);
      new DataView(truncated).setUint32(4, 1000, true); // lies about count
      mockStore.set("/tmp/corrupt.bin", new Uint8Array(truncated));

      try {
        await idx.deserialize("/tmp/corrupt.bin");
        expect.fail("should have thrown");
      } catch (e) {
        expect((e as Error).message).to.match(/Corrupted index file|too short/);
      }
      // Pre-existing entry must survive the failed deserialize
      expect(idx.size()).to.equal(1);
      expect(idx.search(makeVec(1), 5)[0].id).to.equal(1);
    });

    it("deserialize dimension mismatch throws", async () => {
      const original = new InMemoryMatrixIndex(DIM);
      original.add(1, makeVec(1), { itemId: 10 });
      await original.serialize("/tmp/dim.bin");
      const wrong = new InMemoryMatrixIndex(DIM + 1);
      try {
        await wrong.deserialize("/tmp/dim.bin");
        expect.fail("should have thrown");
      } catch (e) {
        expect((e as Error).message).to.match(/dimension mismatch/);
      }
    });
  });
});
