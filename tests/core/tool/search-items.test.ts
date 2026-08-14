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
});
