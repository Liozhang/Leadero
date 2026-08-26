import { describe, it, expect } from "vitest";
import { weightedRRF, type FusionChannel, type RankedHit } from "../../../src/core/search/rrf-fusion";

describe("weightedRRF", () => {
  it("returns empty map for empty channels", () => {
    const result = weightedRRF([]);
    expect(result.size).toBe(0);
  });

  it("returns empty map for channels with empty results", () => {
    const result = weightedRRF([
      { results: [], weight: 1 },
      { results: [], weight: 1 },
    ]);
    expect(result.size).toBe(0);
  });

  it("standard RRF (equal weights) — single channel", () => {
    const channel: FusionChannel<number> = {
      results: [
        { id: 1, rank: 1 },
        { id: 2, rank: 2 },
        { id: 3, rank: 3 },
      ],
      weight: 1.0,
    };

    const result = weightedRRF([channel]);
    expect(result.size).toBe(3);

    // rank 1 → 1/61 ≈ 0.01639
    expect(result.get(1)!.score).toBeCloseTo(1 / 61, 4);
    // rank 2 → 1/62 ≈ 0.01613
    expect(result.get(2)!.score).toBeCloseTo(1 / 62, 4);
    // rank 3 → 1/63 ≈ 0.01587
    expect(result.get(3)!.score).toBeCloseTo(1 / 63, 4);
  });

  it("weighted RRF — different weights per channel", () => {
    const keyword: FusionChannel<number> = {
      label: "keyword",
      results: [
        { id: 1, rank: 1 },
        { id: 2, rank: 2 },
      ],
      weight: 0.5,
    };

    const semantic: FusionChannel<number> = {
      label: "semantic",
      results: [
        { id: 2, rank: 1 },
        { id: 3, rank: 2 },
      ],
      weight: 1.0,
    };

    const result = weightedRRF([keyword, semantic], 60);

    // id=1: only in keyword at rank 1 → 0.5 / 61
    expect(result.get(1)!.score).toBeCloseTo(0.5 / 61, 4);
    expect(result.get(1)!.sources).toEqual(["keyword"]);

    // id=2: keyword rank 2 (0.5/62) + semantic rank 1 (1.0/61)
    expect(result.get(2)!.score).toBeCloseTo(0.5 / 62 + 1.0 / 61, 4);
    expect(result.get(2)!.sources).toEqual(["keyword", "semantic"]);

    // id=3: only in semantic at rank 2 → 1.0 / 62
    expect(result.get(3)!.score).toBeCloseTo(1.0 / 62, 4);
    expect(result.get(3)!.sources).toEqual(["semantic"]);
  });

  it("default weight is 1.0 when omitted", () => {
    const channel: FusionChannel<number> = {
      results: [{ id: 1, rank: 1 }],
    };

    const result = weightedRRF([channel]);
    expect(result.get(1)!.score).toBeCloseTo(1 / 61, 4);
  });

  it("k parameter changes decay speed", () => {
    const channel: FusionChannel<number> = {
      results: [{ id: 1, rank: 1 }],
      weight: 1.0,
    };

    const k10 = weightedRRF([channel], 10).get(1)!.score;
    const k60 = weightedRRF([channel], 60).get(1)!.score;
    const k100 = weightedRRF([channel], 100).get(1)!.score;

    expect(k10).toBeGreaterThan(k60);
    expect(k60).toBeGreaterThan(k100);
  });

  it("result order is descending by score", () => {
    const channels: FusionChannel<number>[] = [
      {
        results: [{ id: 1, rank: 3 }],
        weight: 1.0,
      },
      {
        results: [{ id: 2, rank: 1 }],
        weight: 1.0,
      },
    ];

    const result = weightedRRF(channels);
    const ids = Array.from(result.keys());
    expect(ids).toEqual([2, 1]);
  });

  it("handles string IDs (Zotero item keys)", () => {
    const channels: FusionChannel<string>[] = [
      {
        results: [
          { id: "ABC123", rank: 1 },
          { id: "DEF456", rank: 2 },
        ],
        weight: 1.0,
      },
    ];

    const result = weightedRRF(channels);
    expect(result.size).toBe(2);
    expect(result.get("ABC123")!.score).toBeCloseTo(1 / 61, 4);
  });

  it("deduplicates repeated IDs within the same channel", () => {
    const channel: FusionChannel<number> = {
      results: [
        { id: 1, rank: 1 },
        { id: 1, rank: 2 }, // duplicate
      ],
      weight: 1.0,
    };

    const result = weightedRRF([channel]);
    expect(result.size).toBe(1);
    // Both contributions accumulate
    expect(result.get(1)!.score).toBeCloseTo(1 / 61 + 1 / 62, 4);
  });
});
