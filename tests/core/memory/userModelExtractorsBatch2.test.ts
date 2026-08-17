/**
 * Batch-2 extractors — unit tests for the pure compute halves.
 * (libraryOrganization / toolUsage / researchFocus / languagePreference)
 * Same conventions as userModelExtractors.test.ts: feed the compute
 * functions the exact shapes the SQL collectors emit; no Zotero globals.
 */
import { describe, it, expect } from "vitest";
import {
  computeLibraryOrganization,
  computeTagEntropy,
  computeMaxCollectionDepth,
} from "../../../src/core/memory/profile/extractors/libraryOrganization";
import {
  computeToolUsage,
} from "../../../src/core/memory/profile/extractors/toolUsage";
import {
  computeResearchFocus,
} from "../../../src/core/memory/profile/extractors/researchFocus";
import {
  computeLanguagePreference,
} from "../../../src/core/memory/profile/extractors/languagePreference";

describe("computeLibraryOrganization", () => {
  it("empty library yields zeros", () => {
    const f = computeLibraryOrganization({
      itemsTotal: 0,
      itemsInCollections: 0,
      collections: [],
      tagFrequencies: [],
      itemTypeCounts: [],
      relationEdges: 0,
    });
    expect(f.sampleSize).toBe(0);
    expect(f.maxCollectionDepth).toBe(0);
    expect(f.collectionCoverage).toBe(0);
    expect(f.tagEntropy).toBe(0);
  });

  it("computes coverage, entropy, depth and top types", () => {
    const f = computeLibraryOrganization({
      itemsTotal: 100,
      itemsInCollections: 25,
      collections: [
        { id: 1, parentId: null },
        { id: 2, parentId: 1 },
        { id: 3, parentId: 2 },
        { id: 4, parentId: null },
      ],
      tagFrequencies: [
        { name: "ml", count: 50 },
        { name: "nlp", count: 50 },
      ],
      itemTypeCounts: [
        { type: "journalArticle", count: 60 },
        { type: "book", count: 30 },
        { type: "report", count: 10 },
      ],
      relationEdges: 7,
    });
    expect(f.collectionCoverage).toBe(0.25);
    expect(f.maxCollectionDepth).toBe(3); // 1 → 2 → 3
    expect(f.collectionCount).toBe(4);
    // two equally frequent tags: H = -2 * 0.5 * ln(0.5) = ln(2)
    expect(f.tagEntropy).toBe(Math.round(Math.log(2) * 100) / 100);
    expect(f.distinctTags).toBe(2);
    expect(f.itemTypeTop[0]).toEqual({ type: "journalArticle", count: 60 });
    expect(f.relationEdges).toBe(7);
  });

  it("survives a collection cycle without hanging", () => {
    const f = computeLibraryOrganization({
      itemsTotal: 1,
      itemsInCollections: 0,
      collections: [
        { id: 1, parentId: 2 },
        { id: 2, parentId: 1 },
      ],
      tagFrequencies: [],
      itemTypeCounts: [],
      relationEdges: 0,
    });
    expect(f.collectionCount).toBe(2);
    expect(f.maxCollectionDepth).toBe(0); // no root reachable
  });
});

describe("computeTagEntropy", () => {
  it("single tag or empty → 0", () => {
    expect(computeTagEntropy([])).toBe(0);
    expect(computeTagEntropy([10])).toBe(0);
  });
});

describe("computeMaxCollectionDepth", () => {
  it("flat roots have depth 1", () => {
    expect(computeMaxCollectionDepth([
      { id: 1, parentId: null },
      { id: 2, parentId: null },
    ])).toBe(1);
  });
});

describe("computeToolUsage", () => {
  it("aggregates per-tool calls and success rates", () => {
    const f = computeToolUsage({
      scannedMessages: 10,
      toolCalls: [
        { name: "search-items", success: true },
        { name: "search-items", success: false },
        { name: "search-items", success: null },
        { name: "read-document", success: true },
      ],
      usageRows: [
        { feature: "chat", model: "gpt-x", calls: 30 },
        { feature: "chat", model: "claude-y", calls: 10 },
        { feature: "translate", model: "gpt-x", calls: 5 },
      ],
      aiCallCount: 45,
    });
    expect(f.sampleSize).toBe(10);
    expect(f.totalToolCalls).toBe(4);
    expect(f.topTools[0]).toEqual({ name: "search-items", calls: 3, successRate: 0.5 });
    expect(f.byFeature).toEqual([
      { feature: "chat", calls: 40 },
      { feature: "translate", calls: 5 },
    ]);
    expect(f.topModels[0]).toEqual({ model: "gpt-x", calls: 35 });
    expect(f.aiCallCount).toBe(45);
  });

  it("empty input yields zeros", () => {
    const f = computeToolUsage({ scannedMessages: 0, toolCalls: [], usageRows: [], aiCallCount: 0 });
    expect(f.totalToolCalls).toBe(0);
    expect(f.topTools).toEqual([]);
    expect(f.byFeature).toEqual([]);
  });
});

describe("computeResearchFocus", () => {
  const baseInput = {
    itemsTotal: 100,
    collectionSizes: [
      { name: "NLP", items: 40 },
      { name: "CV", items: 60 },
    ],
    tagFrequencies: [{ name: "transformers", count: 12 }],
    metricsRows: 20,
    quartileCounts: {} as Record<string, number>,
  };

  it("quartile mix null below the coverage threshold", () => {
    const f = computeResearchFocus({ ...baseInput, quartileCounts: { Q1: 4, Q2: 3 } });
    expect(f.quartileMix).toBeNull();
    expect(f.metricsCoverage).toBe(0.2);
  });

  it("quartile mix normalizes case-insensitive keys once sample suffices", () => {
    const f = computeResearchFocus({ ...baseInput, quartileCounts: { q1: 6, "Q1": 4, Q2: 10 } });
    expect(f.quartileMix).toEqual({ q1: 0.5, q2: 0.5, q3: 0, q4: 0 });
  });

  it("ranks top collections and tags", () => {
    const f = computeResearchFocus(baseInput);
    expect(f.topCollections[0]).toEqual({ name: "CV", items: 60 });
    expect(f.topTags).toEqual([{ name: "transformers", count: 12 }]);
    expect(f.sampleSize).toBe(100);
  });
});

describe("computeLanguagePreference", () => {
  it("classifies CJK vs Latin, ignoring punctuation/digits/emoji", () => {
    const f = computeLanguagePreference({
      samples: ["这是中文测试 😊 123 https://example.com", "Plain English text!"],
      uiLocale: "zh-CN",
    });
    // CJK: 6 chars. Latin: "PlainEnglishtext" (16) + URL letters "httpsexamplecom"
    // (15) — URL letters count as Latin by design; digits/emoji/punct excluded.
    expect(f.scriptShares.cjk).toBe(0.16);
    expect(f.scriptShares.latin).toBe(0.84);
    expect(f.scriptShares.other).toBe(0);
    expect(f.primaryScript).toBe("latin");
    expect(f.sampleSize).toBe(2);
    expect(f.uiLocale).toBe("zh-CN");
  });

  it("empty samples yield null primary and zero shares", () => {
    const f = computeLanguagePreference({ samples: [], uiLocale: null });
    expect(f.sampleSize).toBe(0);
    expect(f.primaryScript).toBeNull();
    expect(f.scriptShares).toEqual({ cjk: 0, latin: 0, other: 0 });
  });

  it("other scripts (e.g. Cyrillic) count in the other bucket", () => {
    const f = computeLanguagePreference({ samples: ["привет мир"], uiLocale: null });
    expect(f.scriptShares.other).toBe(1);
    expect(f.primaryScript).toBe("other");
  });
});
