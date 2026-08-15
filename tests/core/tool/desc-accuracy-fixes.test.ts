/**
 * Unit tests for the 2026-08-15 description-accuracy audit fixes:
 *   - P0 get-journal-metrics: handler finally exported into the registry
 *   - P0 check-retractions: new identifier action absorbs retractions-lookup
 *   - P0 sync-annotation-tags: remove mode strips ANNOTATION-originated tags
 *     (the old implementation removed the inverse set — every manual tag)
 *   - P0 delete-annotation: trashes (reversible) instead of erase()
 *   - P0 search-items: keyword branch forwards collectionId
 *   - P1 export-annotations-plain: includeMetadata emits per-annotation
 *     page/color/type lines in markdown/txt output
 *   - P1 suggest-tags: source param is orthogonal (keyword|similar|both)
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global Zotero stub (hoisted above module imports) ---- */
const Z = vi.hoisted(() => {
  const state = {
    items: new Map<number, any>(),
  };
  (globalThis as any).Zotero = {
    debug: () => {},
    Items: {
      async getAsync(id: number) {
        return state.items.get(id) ?? false;
      },
      get(id: number) {
        return state.items.get(id) ?? false;
      },
    },
    Collections: { async getAsync() { return false; } },
    DB: {
      async queryAsync() { return []; },
      async executeTransaction<T>(fn: () => Promise<T>) { return fn(); },
    },
  };
  return state;
});

/* ---- module mocks ---- */
vi.mock("../../../src/core/tool/builtin/handlers/annotations/annotationsShared", () => ({
  ANNOTATION_COLOR_LABEL: {
    "#ffd400": "Yellow",
    "#ff6666": "Red",
  },
  listAnnotationsByItem: vi.fn(() => []),
  getPdfAttachmentIds: vi.fn(() => []),
  resolveAnnotationId: vi.fn(),
  getAnnotationTypeNumber: vi.fn(),
  escapeCsvCell: vi.fn((s: string) => s),
  escapeMarkdownCell: vi.fn((s: string) => s),
}));
vi.mock("../../../src/core/search/FulltextSearch", () => ({
  default: { findSimilar: vi.fn(async () => []) },
}));

import analysisHandlers from "../../../src/core/tool/builtin/handlers/analysis";
import feedsForwarding from "../../../src/core/tool/builtin/handlers/feedsForwarding/feeds-forwarding";
import annotationsWorkflow from "../../../src/core/tool/builtin/handlers/annotationsWorkflow/annotationsWorkflow";
import annotationsCrud from "../../../src/core/tool/builtin/handlers/annotations/annotationsCrud";
import annotationsExport from "../../../src/core/tool/builtin/handlers/annotationsExport/annotationsExport";
import itemsHandlers from "../../../src/core/tool/builtin/handlers/items";
import searchItemsModule from "../../../src/core/tool/builtin/handlers/library/searchItems";
import { listAnnotationsByItem } from "../../../src/core/tool/builtin/handlers/annotations/annotationsShared";

beforeEach(() => {
  vi.clearAllMocks();
  Z.items.clear();
});

/* ══════════════ P0-1: get-journal-metrics is dispatchable ══════════════ */

describe("get-journal-metrics export fix", () => {
  it("getJournalMetrics is present on the analysis handlers barrel (registry dispatch target)", () => {
    expect(typeof (analysisHandlers as any).getJournalMetrics).toBe("function");
  });

  it("rejects calls without journalName or issn", async () => {
    const result = await (analysisHandlers as any).getJournalMetrics({});
    expect(result.error).toBe("journalName or issn is required");
  });
});

/* ══════════════ P0-2: check-retractions identifier action ══════════════ */

describe("check-retractions identifier action", () => {
  it("dispatches action=identifier to retractionsLookup", async () => {
    const spy = vi.spyOn(feedsForwarding as any, "retractionsLookup")
      .mockResolvedValue({ success: true, retracted: false });
    const result = await (feedsForwarding as any).checkRetractions({
      action: "identifier",
      identifier: "10.1234/test",
    });
    expect(spy).toHaveBeenCalledWith({ identifier: "10.1234/test" });
    expect(result.retracted).toBe(false);
  });

  it("identifier action requires the identifier param", async () => {
    await expect(
      (feedsForwarding as any).checkRetractions({ action: "identifier" }),
    ).rejects.toThrow(/identifier.*required/);
  });
});

/* ══════════════ P0-5: sync-annotation-tags remove semantics ══════════════ */

describe("sync-annotation-tags remove mode", () => {
  function makeItem(tags: string[]) {
    const removed: string[] = [];
    const item = {
      id: 1,
      getTags: () => tags.map((t) => ({ tag: t })),
      addTag: vi.fn(),
      removeTag: (t: string) => removed.push(t),
      saveTx: vi.fn(async () => {}),
    };
    return { item, removed };
  }

  it("removes parent tags that appear on annotations and KEEPS manual tags", async () => {
    const { item, removed } = makeItem(["from-annotation", "manual-tag", "also-from-annotation"]);
    Z.items.set(1, item);
    vi.mocked(listAnnotationsByItem).mockReturnValue([
      { tags: ["from-annotation", "also-from-annotation"] } as any,
    ]);

    const result = await annotationsWorkflow.syncAnnotationTagsToParent({
      itemIds: [1],
      mode: "remove",
    });

    expect(removed.sort()).toEqual(["also-from-annotation", "from-annotation"]);
    expect(removed).not.toContain("manual-tag");
    expect(result.results[0].removed.sort()).toEqual(["also-from-annotation", "from-annotation"]);
    expect(item.saveTx).toHaveBeenCalled();
  });

  it("remove mode with no overlapping tags touches nothing", async () => {
    const { item, removed } = makeItem(["only-manual"]);
    Z.items.set(1, item);
    vi.mocked(listAnnotationsByItem).mockReturnValue([{ tags: ["other"] } as any]);

    const result = await annotationsWorkflow.syncAnnotationTagsToParent({
      itemIds: [1],
      mode: "remove",
    });

    expect(removed).toEqual([]);
    expect(item.saveTx).not.toHaveBeenCalled();
    expect(result.results[0].removed).toEqual([]);
  });
});

/* ══════════════ P0-6: delete-annotation trashes instead of erasing ══════════════ */

describe("delete-annotation reversibility", () => {
  it("sets deleted=true and saves — does NOT erase", async () => {
    const item = {
      id: 42,
      isAnnotation: () => true,
      deleted: false as boolean,
      save: vi.fn(async () => {}),
      erase: vi.fn(async () => {}),
    };
    Z.items.set(42, item);

    const result = await annotationsCrud.deleteAnnotation({ annotationIds: [42] });

    expect(item.deleted).toBe(true);
    expect(item.save).toHaveBeenCalledWith({ tx: false });
    expect(item.erase).not.toHaveBeenCalled();
    expect(result.deleted).toBe(1);
  });
});

/* ══════════════ P0-7: search-items keyword collectionId forwarding ══════════════ */

describe("search-items keyword branch collection scoping", () => {
  it("forwards collectionId as a collectionID condition in keyword mode", async () => {
    const spy = vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({ items: [] });
    await searchItemsModule.searchItems({ query: "deep learning", collectionId: 7 });
    const call = spy.mock.calls[0][0];
    // collectionID (numeric-ID condition), NOT `collection` (expects a key —
    // a numeric value makes the whole search return zero results)
    expect(call.conditions).toContainEqual({
      condition: "collectionID",
      operator: "is",
      value: "7",
    });
  });

  it("keyword mode without collectionId keeps conditions untouched", async () => {
    const spy = vi.spyOn(itemsHandlers as any, "searchLibrary").mockResolvedValue({ items: [] });
    await searchItemsModule.searchItems({
      query: "deep learning",
      conditions: [{ condition: "year", operator: "is", value: "2024" }],
    });
    expect(spy.mock.calls[0][0].conditions).toEqual([
      { condition: "year", operator: "is", value: "2024" },
    ]);
  });
});

/* ══════════════ P1: export-annotations-plain includeMetadata ══════════════ */

describe("export-annotations-plain includeMetadata", () => {
  it("emits per-annotation page/color/type lines in markdown output", async () => {
    vi.mocked(listAnnotationsByItem).mockReturnValue([
      {
        itemTitle: "Paper A",
        type: "highlight",
        color: "#ffd400",
        pageLabel: "12",
        text: "key sentence",
        comment: "",
        tags: [],
      } as any,
    ]);

    const result = await annotationsExport.exportAnnotationsPlain({
      itemIds: [1],
      includeMetadata: true,
      format: "markdown",
    });

    expect(result.content).toContain("(p.12 · Yellow · highlight)");
    expect(result.content).toContain("## Paper A");
  });

  it("without includeMetadata, no per-annotation metadata lines appear", async () => {
    vi.mocked(listAnnotationsByItem).mockReturnValue([
      {
        itemTitle: "Paper A",
        type: "highlight",
        color: "#ffd400",
        pageLabel: "12",
        text: "key sentence",
        comment: "",
        tags: [],
      } as any,
    ]);

    const result = await annotationsExport.exportAnnotationsPlain({
      itemIds: [1],
      format: "markdown",
    });

    expect(result.content).not.toContain("p.12");
  });
});

/* ══════════════ P1: suggest-tags orthogonal source param ══════════════ */

describe("suggest-tags source semantics", () => {
  it("source=keyword runs ONLY keyword extraction (similar items untouched)", async () => {
    Z.items.set(5, {
      id: 5,
      getField: (f: string) => (f === "title" ? "Attention Is All You Need" : ""),
      getTags: () => [],
    });
    const findSimilar = (await import("../../../src/core/search/FulltextSearch")).default
      .findSimilar as any;
    vi.mocked(findSimilar).mockResolvedValue([]);

    await (analysisHandlers as any).suggestTags({ itemId: 5, source: "keyword", maxTags: 3 });

    expect(findSimilar).not.toHaveBeenCalled();
  });
});
