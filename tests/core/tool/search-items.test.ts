/**
 * Unit tests for the unified `search-items` tool (batch 3 of the tool
 * consolidation) — verifies the five routing shapes delegate to the correct
 * underlying handlers, plus validation errors for malformed shapes.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global Zotero stub (hoisted above module imports) ---- */
vi.hoisted(() => {
  (globalThis as any).Zotero = {
    debug: () => {},
    Items: { async getAsync() { return false; } },
    Collections: { async getAsync() { return false; } },
    DB: {
      async queryAsync() { return []; },
      async executeTransaction<T>(fn: () => Promise<T>) { return fn(); },
    },
  };
});

import searchItemsModule from "../../../src/core/tool/builtin/handlers/library/searchItems";
import itemsHandlers from "../../../src/core/tool/builtin/handlers/items";
import semanticHandlers from "../../../src/core/tool/builtin/handlers/semantic";
import researchHandlers from "../../../src/core/tool/builtin/handlers/research";

const searchItems = searchItemsModule.searchItems.bind(searchItemsModule);

beforeEach(() => {
  vi.clearAllMocks();
});

describe("search-items routing", () => {
  it("keyword shape (default): delegates to searchLibrary with conditions + limit", async () => {
    const spy = vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({ items: [] });
    await searchItems({
      query: "contrastive learning",
      conditions: [{ condition: "year", operator: "is", value: "2024" }],
      limit: 5,
    });
    expect(spy).toHaveBeenCalledWith({
      query: "contrastive learning",
      maxResults: 5,
      conditions: [{ condition: "year", operator: "is", value: "2024" }],
    });
  });

  it("semantic shape: delegates to semanticSearchLibrary with scope/threshold", async () => {
    const spy = vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockResolvedValue({ results: [] });
    await searchItems({
      query: "papers on entity linking",
      mode: "semantic",
      scope: "fulltext",
      threshold: 0.65,
      collectionId: 7,
      limit: 15,
    });
    expect(spy).toHaveBeenCalledWith({
      query: "papers on entity linking",
      scope: "fulltext",
      sectionCategory: undefined,
      topK: 15,
      threshold: 0.65,
      collectionId: 7,
    });
  });

  it("rank shape: itemIds + query delegates to sortItemsByRelevance", async () => {
    const spy = vi.spyOn(researchHandlers as any, "sortItemsByRelevance").mockResolvedValue({ ranked: [] });
    await searchItems({ query: "most relevant to X", itemIds: [1, 2, 3], limit: 2 });
    expect(spy).toHaveBeenCalledWith({
      question: "most relevant to X",
      itemIds: [1, 2, 3],
      topK: 2,
    });
  });

  it("list shape: explicit mode or bare itemType delegates to listAllItems", async () => {
    const spy = vi.spyOn(itemsHandlers as any, "listAllItems").mockResolvedValue({ itemIds: [] });
    await searchItems({ mode: "list", libraryID: 0, itemType: "journalArticle" });
    expect(spy).toHaveBeenCalledWith({ libraryID: 0, itemType: "journalArticle" });

    await searchItems({}); // no query, no itemIds → implicit list
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("missingPdfOnly shape: delegates to listMissingPdfs with year filters", async () => {
    const spy = vi.spyOn(itemsHandlers as any, "listMissingPdfs").mockResolvedValue({ items: [] });
    await searchItems({
      missingPdfOnly: true,
      collectionId: 3,
      fromYear: 2022,
      toYear: 2024,
      itemType: "journalArticle",
      limit: 25,
    });
    expect(spy).toHaveBeenCalledWith({
      collectionId: 3,
      fromYear: 2022,
      toYear: 2024,
      itemType: "journalArticle",
      maxResults: 25,
    });
  });

  it("validates malformed shapes", async () => {
    // semantic without query
    await expect(searchItems({ mode: "semantic" })).rejects.toThrow(/query is required/);
    // explicit keyword mode without query
    await expect(searchItems({ mode: "keyword" })).rejects.toThrow(/query is required/);
  });

  it("rank beats mode: itemIds + query routes to rank even without mode=semantic", async () => {
    const rankSpy = vi.spyOn(researchHandlers as any, "sortItemsByRelevance").mockResolvedValue({ ranked: [] });
    const semSpy = vi.spyOn(semanticHandlers as any, "semanticSearchLibrary");
    await searchItems({ query: "Q", itemIds: [9] });
    expect(rankSpy).toHaveBeenCalled();
    expect(semSpy).not.toHaveBeenCalled();
  });

  it("hybrid shape: fans out to searchLibrary + semanticSearchLibrary in parallel", async () => {
    const kwSpy = vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({
      total: 3,
      returned: 3,
      items: [
        { id: 101, title: "A" },
        { id: 102, title: "B" },
        { id: 103, title: "C" },
      ],
    });
    const semSpy = vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockResolvedValue({
      scope: "metadata",
      total: 2,
      results: [
        { id: 201, title: "D", similarity: 0.9 },
        { id: 202, title: "E", similarity: 0.8 },
      ],
    });

    const result = await searchItems({
      query: "transformer attention",
      mode: "hybrid",
      limit: 5,
    });

    expect(kwSpy).toHaveBeenCalledWith({
      query: "transformer attention",
      maxResults: 10, // limit * 2
      conditions: [],
    });
    expect(semSpy).toHaveBeenCalledWith({
      query: "transformer attention",
      scope: "metadata",
      sectionCategory: undefined,
      topK: 5,
      threshold: 0.7,
      collectionId: undefined,
    });

    expect(result.mode).toBe("hybrid");
    expect(result.fusedBy).toBe("rrf");
    expect(result.channels).toHaveLength(2);
    expect(result.channels[0]).toEqual({
      label: "keyword",
      weight: 0.5,
      hitCount: 3,
    });
    expect(result.channels[1]).toEqual({
      label: "semantic",
      weight: 1.0,
      hitCount: 2,
    });
    expect(result.degraded).toBeUndefined();
    expect(result.failedChannel).toBeUndefined();
  });

  it("hybrid shape: degrades to single channel when one leg fails", async () => {
    vi.spyOn(itemsHandlers as any, "searchLibrary").mockRejectedValue(new Error("db down"));
    const semSpy = vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockResolvedValue({
      scope: "metadata",
      total: 1,
      results: [{ id: 301, title: "F", similarity: 0.85 }],
    });

    const result = await searchItems({
      query: "contrastive learning",
      mode: "hybrid",
      limit: 3,
    });

    expect(result.degraded).toBe(true);
    expect(result.failedChannel).toBe("keyword");
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.fusedBy).toBe("rrf");
  });

  it("hybrid shape: throws when both legs fail", async () => {
    vi.spyOn(itemsHandlers as any, "searchLibrary").mockRejectedValue(new Error("db down"));
    vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockRejectedValue(new Error("no model"));

    await expect(searchItems({ query: "x", mode: "hybrid" })).rejects.toThrow(/both channels failed/);
  });

  it("hybrid shape: degrades to keyword channel when semantic leg fails", async () => {
    vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({
      total: 2,
      returned: 2,
      items: [{ id: 401, title: "G" }, { id: 402, title: "H" }],
    });
    const semSpy = vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockRejectedValue(new Error("no embedding model"));

    const result = await searchItems({
      query: "graph embeddings",
      mode: "hybrid",
      limit: 5,
    });

    expect(semSpy).toHaveBeenCalled();
    expect(result.degraded).toBe(true);
    expect(result.failedChannel).toBe("semantic");
    expect(result.results).toHaveLength(2);
    expect(result.results.every((r: any) => r.sources.includes("keyword"))).toBe(true);
    expect(result.fusedBy).toBe("rrf");
  });

  it("hybrid shape: respects custom weights", async () => {
    const kwSpy = vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({
      total: 2,
      returned: 2,
      items: [{ id: 1, title: "A" }, { id: 2, title: "B" }],
    });
    vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockResolvedValue({
      scope: "metadata",
      total: 2,
      results: [{ id: 2, title: "B", similarity: 0.9 }, { id: 3, title: "C", similarity: 0.8 }],
    });

    const result = await searchItems({
      query: "q",
      mode: "hybrid",
      keywordWeight: 2.0,
      semanticWeight: 0.5,
      limit: 10,
    });

    expect(kwSpy).toHaveBeenCalled();
    expect(result.channels[0].weight).toBe(2.0);
    expect(result.channels[1].weight).toBe(0.5);
  });

  it("hybrid fulltext: surfaces indexed=false hint without crashing fusion", async () => {
    vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({
      total: 1,
      returned: 1,
      items: [{ id: 1, title: "A" }],
    });
    vi.spyOn(semanticHandlers as any, "semanticSearchLibrary").mockResolvedValue({
      scope: "fulltext",
      total: 0,
      indexed: false,
      hint: "Run Build Full-Text Index",
      results: [],
    });

    const result = await searchItems({
      query: "q",
      mode: "hybrid",
      scope: "fulltext",
    });

    expect(result.indexed).toBe(false);
    expect(result.hint).toContain("Build Full-Text Index");
    expect(result.degraded).toBe(true);
    expect(result.fusedBy).toBe("rrf");
  });
});
