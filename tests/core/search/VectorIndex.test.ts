/**
 * InMemoryMatrixIndex — top-K selection correctness test (P1 optimization).
 *
 * Validates that the min-heap top-K selection (replacing the former O(N log N)
 * full sort) returns the same results as a naive full-sort baseline:
 *   - correct length (min(topK, n))
 *   - descending score order
 *   - the exact set of expected ids
 *   - filter exclusion respected
 *
 * The index is a pure in-memory class (no Zotero.DB dependency), so it can be
 * unit-tested directly.
 */
import { describe, it, expect } from "vitest";
import { InMemoryMatrixIndex } from "../../../src/core/search/VectorIndex";

function makeIndex(dimension: number, vectors: Array<{ id: number; vec: number[] }>) {
  const idx = new InMemoryMatrixIndex(dimension);
  for (const { id, vec } of vectors) {
    idx.add(id, new Float32Array(vec), { itemId: id });
  }
  return idx;
}

describe("InMemoryMatrixIndex top-K selection", () => {
  it("returns fewer than topK when n is small", () => {
    const idx = makeIndex(2, [
      { id: 1, vec: [1, 0] },
      { id: 2, vec: [0, 1] },
    ]);
    const res = idx.search(new Float32Array([1, 0]), 10);
    expect(res).toHaveLength(2);
    expect(res[0].id).toBe(1);
    expect(res[1].id).toBe(2);
  });

  it("returns exactly topK in descending score order", () => {
    // Use 2-D vectors so cosine similarity is direction-sensitive (1-D vectors
    // all normalize to the same direction and are indistinguishable).
    const idx = makeIndex(2, [
      { id: 10, vec: [0.1, 0.99] }, // mostly +y
      { id: 20, vec: [0.99, 0.1] }, // mostly +x  ← closest to query [1,0]
      { id: 30, vec: [0.5, 0.5] }, // 45°
      { id: 40, vec: [0.95, 0.3] }, // near +x   ← 2nd closest
      { id: 50, vec: [0.2, 0.8] }, // mostly +y
    ]);
    const res = idx.search(new Float32Array([1, 0]), 3);
    expect(res).toHaveLength(3);
    // Closest to +x axis first: id 20, then 40, then 30
    expect(res[0].id).toBe(20);
    expect(res[1].id).toBe(40);
    expect(res[2].id).toBe(30);
    // Scores are non-increasing
    expect(res[0].score).toBeGreaterThanOrEqual(res[1].score);
    expect(res[1].score).toBeGreaterThanOrEqual(res[2].score);
  });

  it("matches a naive full-sort baseline on random data", () => {
    const dim = 8;
    const n = 200;
    const rng = mulberry32(42);
    const vectors: Array<{ id: number; vec: number[] }> = [];
    for (let i = 0; i < n; i++) {
      const vec: number[] = [];
      for (let d = 0; d < dim; d++) vec.push(rng() * 2 - 1);
      vectors.push({ id: i + 1, vec });
    }
    const idx = makeIndex(dim, vectors);

    const query: number[] = [];
    for (let d = 0; d < dim; d++) query.push(rng() * 2 - 1);
    const q = new Float32Array(query);

    const topK = 15;
    const res = idx.search(q, topK);

    // Naive baseline: compute all scores, sort desc, take topK ids
    const qNorm = Math.sqrt(query.reduce((s, v) => s + v * v, 0));
    const baseline = vectors.map(({ id, vec }) => {
      const dot = query.reduce((s, v, i) => s + v * vec[i], 0);
      const norm = Math.sqrt(vec.reduce((s, v) => s + v * v, 0));
      return { id, score: dot / (qNorm * norm + 1e-8) };
    });
    baseline.sort((a, b) => b.score - a.score);
    const expectedIds = baseline.slice(0, topK).map((b) => b.id);

    expect(res.map((r) => r.id)).toEqual(expectedIds);
  });

  it("respects the filter predicate (excluded entries never appear)", () => {
    const idx = makeIndex(2, [
      { id: 1, vec: [0.99, 0.1] },
      { id: 2, vec: [0.95, 0.2] },
      { id: 3, vec: [0.5, 0.5] },
    ]);
    const res = idx.search(new Float32Array([1, 0]), 3, (entry) => entry.itemId !== 1);
    const ids = res.map((r) => r.id);
    expect(ids).not.toContain(1);
    expect(ids).toEqual([2, 3]);
  });

  it("returns empty for topK <= 0", () => {
    const idx = makeIndex(2, [{ id: 1, vec: [1, 0] }]);
    expect(idx.search(new Float32Array([1, 0]), 0)).toEqual([]);
    expect(idx.search(new Float32Array([1, 0]), -1)).toEqual([]);
  });

  it("throws on dimension mismatch", () => {
    const idx = makeIndex(3, [{ id: 1, vec: [1, 0, 0] }]);
    expect(() => idx.search(new Float32Array([1, 0]), 5)).toThrow(/dimension mismatch/i);
  });
});

/** Deterministic PRNG for reproducible random tests. */
function mulberry32(seed: number) {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
