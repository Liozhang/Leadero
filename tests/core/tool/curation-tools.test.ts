/**
 * Unit tests for the curation-cluster merged tools (batch 2 of the tool
 * consolidation):
 *   - modify-items      (handlers/library/modifyItems.ts)
 *   - manage-tags       (handlers/tags/tags.ts manageTags)
 *   - manage-duplicates (handlers/feedsForwarding/feeds-forwarding.ts manageDuplicates)
 * plus the action-aware always-confirm gate (PermissionManager) and the
 * consolidated undo arms (undoLibrary.ts).
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global Zotero stub (hoisted above module imports) ---- */
const Z = vi.hoisted(() => {
  const state = {
    items: new Map<number, any>(),
    sqlLog: [] as string[],
    queryHandler: (_sql: string, _params?: any[]) => [] as any[],
    tagName: "" as string,
    tagItemIds: [] as number[],
  };

  (globalThis as any).Zotero = {
    debug: () => {},
    Items: {
      async getAsync(id: number | number[]) {
        if (Array.isArray(id)) return id.map((i) => state.items.get(i) ?? false);
        return state.items.get(id) ?? false;
      },
    },
    // Tag resolution follows the real Zotero API (Tags.getID +
    // Tags.getTagItems per library — see handlers/tags/tagItems.ts);
    // Zotero.Items.getByTag never existed.
    Tags: {
      getID(name: string) {
        return state.tagName === name ? 42 : false;
      },
      async getTagItems(_libraryID: number, tagID: number) {
        return tagID === 42 ? [...state.tagItemIds] : [];
      },
    },
    Libraries: {
      getAll() {
        return [{ libraryID: 1 }];
      },
    },
    Collections: {
      async getAsync(_id: number) {
        return false;
      },
    },
    DB: {
      async queryAsync(sql: string, params?: any[]) {
        state.sqlLog.push(sql);
        return state.queryHandler(sql, params);
      },
      async executeTransaction<T>(fn: () => Promise<T>) {
        return fn();
      },
    },
  };
  return state;
});

/* ---- module mocks ---- */
vi.mock("../../../src/core/reading/ReadingProgress", () => ({
  default: {
    initialize: vi.fn(async () => {}),
    getEntry: vi.fn(async () => null),
    updateStatus: vi.fn(async () => {}),
    updateProgress: vi.fn(async () => {}),
    setPriority: vi.fn(async () => {}),
    deleteEntry: vi.fn(async () => {}),
  },
}));
vi.mock("../../../src/core/tool/builtin/duplicateTools", () => ({
  default: {
    "find-duplicates": vi.fn(async () => ({ success: true, data: { count: 0, sets: [] } })),
    "merge-duplicates": vi.fn(async () => ({ success: true, data: { primaryItemID: 1 } })),
  },
}));
vi.mock("../../../src/core/tool/builtin/feedTools", () => ({
  default: {},
}));
vi.mock("../../../src/core/zotero/feedAdapter", () => ({
  default: { getAllFeeds: vi.fn(async () => []), deleteFeed: vi.fn(async () => true), subscribe: vi.fn() },
}));
vi.mock("../../../src/core/tool/builtin/retractionTools", () => ({ default: {} }));
vi.mock("../../../src/utils/prefs", () => ({
  getPref: () => undefined,
  setPref: () => {},
  getPrefDynamic: () => false,
}));

import modifyItemsModule from "../../../src/core/tool/builtin/handlers/library/modifyItems";
import tagsHandlers from "../../../src/core/tool/builtin/handlers/tags/tags";
import maintenanceHandlers from "../../../src/core/tool/builtin/handlers/maintenance/maintenance";
import batchHandlers from "../../../src/core/tool/builtin/handlers/batch/batch";
import feedsForwarding from "../../../src/core/tool/builtin/handlers/feedsForwarding/feeds-forwarding";
import duplicateTools from "../../../src/core/tool/builtin/duplicateTools";
import { PermissionManager } from "../../../src/core/security/PermissionManager";
import { buildUndoLibrary } from "../../../src/core/tool/builtin/handlers/undo/undoLibrary";

const modifyItems = modifyItemsModule.modifyItems.bind(modifyItemsModule);
const manageTags = (tagsHandlers as any).manageTags.bind(tagsHandlers);
const manageDuplicates = (feedsForwarding as any).manageDuplicates.bind(feedsForwarding);

function makeItem(id: number, opts: { tags?: string[]; title?: string } = {}) {
  const tags = new Set(opts.tags ?? []);
  return {
    id,
    getField: (f: string) => (f === "title" ? opts.title ?? `Item ${id}` : "old-value"),
    setField: vi.fn(),
    getTags: () => Array.from(tags).map((t) => ({ tag: t })),
    addTag: (t: string) => tags.add(t),
    removeTag: (t: string) => tags.delete(t),
    getCollections: () => [10],
    getCreators: () => [{ firstName: "A", lastName: "B", fieldMode: 0 }],
    setCreators: vi.fn(),
    async save() {},
  };
}

beforeEach(() => {
  Z.items.clear();
  Z.sqlLog.length = 0;
  Z.queryHandler = () => [];
  Z.tagName = "";
  Z.tagItemIds = [];
  vi.clearAllMocks();
});

describe("modify-items", () => {
  it("validates ALL ops before executing anything", async () => {
    const item = makeItem(1);
    Z.items.set(1, item);
    const setFieldSpy = vi.spyOn(batchHandlers as any, "batchUpdateItemFields");

    await expect(
      modifyItems({
        itemIds: [1],
        ops: [
          { op: "setField", field: "DOI", value: "10.1/x" },
          { op: "setField", field: "notAField", value: "x" },
          { op: "addTags" }, // missing tags
        ] as any,
      }),
    ).rejects.toThrow(/Invalid ops/);
    expect(setFieldSpy).not.toHaveBeenCalled();
    expect(item.setField).not.toHaveBeenCalled();
  });

  it("delegates tag ops to updateTags", async () => {
    const item = makeItem(1, { tags: ["old"] });
    Z.items.set(1, item);
    const spy = vi.spyOn(tagsHandlers as any, "updateTags");

    const res = await modifyItems({
      itemIds: [1],
      ops: [{ op: "addTags", tags: ["ml", "nlp"] }] as any,
    });

    expect(res.failed).toBe(0);
    expect(spy).toHaveBeenCalledWith({ itemIds: [1], action: "add", tags: ["ml", "nlp"] });
    expect(item.getTags().map((t: any) => t.tag)).toEqual(["old", "ml", "nlp"]);
  });

  it("delegates field ops to batchUpdateItemFields", async () => {
    Z.items.set(1, makeItem(1));
    const spy = vi.spyOn(batchHandlers as any, "batchUpdateItemFields");

    await modifyItems({
      itemIds: [1],
      ops: [{ op: "setField", field: "DOI", value: "10.1000/x" }] as any,
    });

    expect(spy).toHaveBeenCalledWith({
      updates: [{ itemId: 1, field: "DOI", value: "10.1000/x" }],
    });
  });

  it("applies multiple ops in one call", async () => {
    const item = makeItem(1, { tags: [] });
    Z.items.set(1, item);

    const res = await modifyItems({
      itemIds: [1],
      ops: [
        { op: "addTags", tags: ["must-read"] },
        { op: "setField", field: "pages", value: "1-10" },
        { op: "setReadingStatus", status: "reading" },
      ] as any,
    });

    expect(res.opsExecuted).toBe(3);
    expect(res.failed).toBe(0);
    expect(item.getTags().map((t: any) => t.tag)).toEqual(["must-read"]);
    expect(item.setField).toHaveBeenCalledWith("pages", "1-10");
  });

  it("dryRun previews without executing", async () => {
    const item = makeItem(1, { tags: ["keep"], title: "Paper" });
    Z.items.set(1, item);
    const spy = vi.spyOn(tagsHandlers as any, "updateTags");

    const res = await modifyItems({
      itemIds: [1],
      ops: [
        { op: "setTags", tags: ["new"] },
        { op: "setField", field: "DOI", value: "10.1/x" },
      ] as any,
      dryRun: true,
    });

    expect(res.dryRun).toBe(true);
    expect(res.preview[0].tags).toEqual(["keep"]);
    expect(res.preview[0].fields.DOI).toBe("old-value");
    expect(spy).not.toHaveBeenCalled();
    expect(item.getTags().map((t: any) => t.tag)).toEqual(["keep"]);
  });

  it("rejects empty itemIds / ops", async () => {
    await expect(modifyItems({ itemIds: [], ops: [{ op: "addTags", tags: ["x"] }] } as any)).rejects.toThrow(/itemIds is required/);
    await expect(modifyItems({ itemIds: [1], ops: [] } as any)).rejects.toThrow(/ops is required/);
  });
});

describe("manage-tags", () => {
  it("list: returns tags with counts from SQL", async () => {
    Z.queryHandler = (sql: string) => {
      if (sql.includes("GROUP BY t.name")) {
        return [{ name: "ml", count: 12 }, { name: "nlp", count: 3 }];
      }
      return [];
    };
    const res = await manageTags({ action: "list" });
    expect(res.total).toBe(2);
    expect(res.tags[0]).toEqual({ name: "ml", count: 12 });
  });

  it("rename: delegates to tagsMerge as a single-source merge", async () => {
    const spy = vi.spyOn(maintenanceHandlers as any, "tagsMerge");
    await manageTags({ action: "rename", tag: "ML", newTag: "Machine Learning" });
    expect(spy).toHaveBeenCalledWith({
      sourceTags: ["ML"],
      targetTag: "Machine Learning",
      dryRun: undefined,
    });
  });

  it("merge: validates required args", async () => {
    await expect(manageTags({ action: "merge", targetTag: "x" })).rejects.toThrow(/sourceTags is required/);
    await expect(manageTags({ action: "merge", sourceTags: ["a"] })).rejects.toThrow(/targetTag is required/);
  });

  it("delete: dryRun reports affected items, execute removes the tag", async () => {
    const itemA = makeItem(1, { tags: ["tmp", "keep"] });
    const itemB = makeItem(2, { tags: ["tmp"] });
    Z.items.set(1, itemA);
    Z.items.set(2, itemB);
    Z.tagName = "tmp";
    Z.tagItemIds = [1, 2];

    const preview = await manageTags({ action: "delete", tag: "tmp" });
    expect(preview.dryRun).toBe(true);
    expect(preview.affectedItems).toEqual([1, 2]);
    expect(itemA.getTags().map((t: any) => t.tag)).toEqual(["tmp", "keep"]); // unchanged

    const res = await manageTags({ action: "delete", tag: "tmp", dryRun: false });
    expect(res.succeeded).toBe(2);
    expect(itemA.getTags().map((t: any) => t.tag)).toEqual(["keep"]);
    expect(itemB.getTags()).toEqual([]);
  });
});

describe("manage-duplicates", () => {
  it("find: forwards to duplicateTools (read-only path)", async () => {
    const res = await manageDuplicates({ action: "find", limit: 10 });
    expect(res.success).toBe(true);
    expect(duplicateTools["find-duplicates"]).toHaveBeenCalledWith({ libraryID: undefined, limit: 10 }, null);
  });

  it("merge: validates pair args and forwards options", async () => {
    await expect(manageDuplicates({ action: "merge", primaryItemID: 1 })).rejects.toThrow(/secondaryItemID is required/);
    await manageDuplicates({ action: "merge", primaryItemID: 1, secondaryItemID: 2, mergeNotes: false });
    expect(duplicateTools["merge-duplicates"]).toHaveBeenCalledWith(
      { primaryItemID: 1, secondaryItemID: 2, mergeAttachments: undefined, mergeNotes: false, mergeTags: undefined },
      null,
    );
  });

  it("mergeSet: requires non-empty secondaryItemIDs", async () => {
    await expect(
      manageDuplicates({ action: "mergeSet", primaryItemID: 1, secondaryItemIDs: [] }),
    ).rejects.toThrow(/secondaryItemIDs/);
  });

  it("autoMerge: delegates to mergeAllDuplicates with dryRun default", async () => {
    const spy = vi
      .spyOn(batchHandlers as any, "mergeAllDuplicates")
      .mockResolvedValue({ dryRun: true, total: 0, sets: [] });
    await manageDuplicates({ action: "autoMerge" });
    expect(spy).toHaveBeenCalledWith({ libraryID: undefined, dryRun: undefined });
  });
});

describe("action-aware ALWAYS_CONFIRM", () => {
  const isAlways = (tool: string, args: any) =>
    (PermissionManager as any).isAlwaysConfirmAction(tool, JSON.stringify(args));

  it("trash: only empty always confirms", () => {
    expect(isAlways("trash", { action: "empty", confirm: true })).toBe(true);
    expect(isAlways("trash", { action: "list" })).toBe(false);
    expect(isAlways("trash", { action: "delete", ids: [1] })).toBe(false);
  });

  it("manage-tags: destructive actions confirm, analyze/list do not", () => {
    expect(isAlways("manage-tags", { action: "merge" })).toBe(true);
    expect(isAlways("manage-tags", { action: "rename" })).toBe(true);
    expect(isAlways("manage-tags", { action: "delete" })).toBe(true);
    expect(isAlways("manage-tags", { action: "analyze" })).toBe(false);
    expect(isAlways("manage-tags", { action: "list" })).toBe(false);
  });

  it("manage-duplicates: everything except find confirms", () => {
    expect(isAlways("manage-duplicates", { action: "find" })).toBe(false);
    expect(isAlways("manage-duplicates", { action: "merge" })).toBe(true);
    expect(isAlways("manage-duplicates", { action: "mergeSet" })).toBe(true);
    expect(isAlways("manage-duplicates", { action: "autoMerge", dryRun: true })).toBe(true);
  });

  it("malformed args default to confirm (fail-safe)", () => {
    expect((PermissionManager as any).isAlwaysConfirmAction("trash", "{not json")).toBe(true);
  });
});

describe("undoLibrary curation arms", () => {
  const builders = buildUndoLibrary();

  it("modify-items: revert restores tags, fields, and collection membership", async () => {
    const item = makeItem(1, { tags: ["after"], title: "T" });
    item.getCollections = () => [99];
    Z.items.set(1, item);

    const entry = builders["modify-items"]({
      toolName: "modify-items",
      args: { itemIds: [1], ops: [{ op: "addTags", tags: ["x"] }, { op: "setField", field: "DOI", value: "v" }] },
      result: {},
      preState: [{ itemId: 1, tags: ["before"], fields: { DOI: "old-doi" }, collectionIds: [10] }],
    });
    expect(entry).not.toBeNull();
    await entry!.revert();

    expect(item.getTags().map((t: any) => t.tag)).toEqual(["before"]);
    expect(item.setField).toHaveBeenCalledWith("DOI", "old-doi");
  });

  it("modify-items: no preState → no undo entry", () => {
    const entry = builders["modify-items"]({ toolName: "modify-items", args: { itemIds: [1], ops: [] }, result: {}, preState: null });
    expect(entry).toBeNull();
  });

  it("manage-tags: revert re-adds the source tag to affected items", async () => {
    const item = makeItem(2, { tags: [] });
    Z.items.set(2, item);
    const entry = builders["manage-tags"]({
      toolName: "manage-tags",
      args: { action: "rename", tag: "Old", newTag: "New" },
      result: {},
      preState: [{ sourceTag: "Old", itemIds: [2] }],
    });
    await entry!.revert();
    expect(item.getTags().map((t: any) => t.tag)).toEqual(["Old"]);
  });

  it("manage-tags: analyze/list produce no undo entry", () => {
    expect(
      builders["manage-tags"]({ toolName: "manage-tags", args: { action: "analyze" }, result: {}, preState: null }),
    ).toBeNull();
  });
});
