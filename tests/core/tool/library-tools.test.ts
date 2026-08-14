/**
 * Unit tests for the merged library tools (validation batch of the tool
 * consolidation):
 *   - trash            (handlers/library/manageTrash.ts)
 *   - manage-collections (handlers/collections/collections.ts manageCollections)
 *   - manage-feeds     (handlers/feedsForwarding/feeds-forwarding.ts manageFeeds)
 *
 * Zotero is stubbed at the global level (same pattern as MCPServer.test.ts):
 * Items/Collections stores are plain Maps; SQL goes through a settable
 * queryHandler so trash-membership queries can be scripted per test.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global Zotero stub (hoisted above module imports) ---- */
const Z = vi.hoisted(() => {
  const state = {
    items: new Map<number, any>(),
    collections: new Map<number, any>(),
    sqlLog: [] as string[],
    queryHandler: (_sql: string, _params?: any[]) => [] as any[],
  };

  class Collection {
    id: number;
    name = "";
    parentID: any = false;
    deleted = false;
    constructor() {
      this.id = 9000 + state.collections.size;
    }
    async saveTx() {
      state.collections.set(this.id, this);
    }
    async save() {
      state.collections.set(this.id, this);
    }
    async erase() {}
    async eraseTx() {}
    getChildItems() {
      return [];
    }
    getDescendents() {
      return [];
    }
  }

  (globalThis as any).Zotero = {
    debug: () => {},
    Collection,
    Items: {
      async getAsync(id: number) {
        return state.items.get(id) ?? false;
      },
    },
    Collections: {
      async getAsync(id: number) {
        return state.collections.get(id) ?? false;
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

/* ---- feed-side module mocks (manageFeeds delegates to these) ---- */
vi.mock("../../../src/core/tool/builtin/feedTools", () => ({
  default: {
    "rss-subscribe": vi.fn(async () => ({ success: true, data: { feed: { key: "fk1" } } })),
    "rss-list-feeds": vi.fn(async () => ({ success: true, data: { feeds: [] } })),
    "rss-update-feed": vi.fn(async () => ({ success: true, data: {} })),
    "rss-list-items": vi.fn(async () => ({ success: true, data: { items: [] } })),
  },
}));
vi.mock("../../../src/core/zotero/feedAdapter", () => ({
  default: {
    subscribe: vi.fn(async () => ({ success: true })),
    getAllFeeds: vi.fn(async () => [
      { key: "fk1", name: "Feed One", url: "https://example.com/rss", itemCount: 3, unreadCount: 1, lastUpdate: null, lastError: null },
    ]),
    deleteFeed: vi.fn(async () => true),
  },
}));
vi.mock("../../../src/core/tool/builtin/duplicateTools", () => ({ default: {} }));
vi.mock("../../../src/core/tool/builtin/retractionTools", () => ({ default: {} }));

import trashHandlers from "../../../src/core/tool/builtin/handlers/library/manageTrash";
import collectionHandlers from "../../../src/core/tool/builtin/handlers/collections/collections";
import feedForwarding from "../../../src/core/tool/builtin/handlers/feedsForwarding/feeds-forwarding";
import feedTools from "../../../src/core/tool/builtin/feedTools";
import FeedAdapter from "../../../src/core/zotero/feedAdapter";
import { buildUndoLibrary } from "../../../src/core/tool/builtin/handlers/undo/undoLibrary";

const manageTrash = trashHandlers.manageTrash.bind(trashHandlers);
const manageCollections = (collectionHandlers as any).manageCollections.bind(collectionHandlers);
const manageFeeds = (feedForwarding as any).manageFeeds.bind(feedForwarding);

function makeItem(
  id: number,
  opts: { note?: boolean; attachment?: boolean; title?: string; deleted?: boolean } = {},
) {
  return {
    id,
    deleted: opts.deleted ?? false,
    isNote: () => !!opts.note,
    isAttachment: () => !!opts.attachment,
    getField: (f: string) => (f === "title" ? opts.title ?? `Item ${id}` : ""),
    itemType: opts.note ? "note" : "journalArticle",
    async save() {},
    async erase() {},
  };
}

function makeCollection(id: number, name: string) {
  const coll = new (Zotero as any).Collection();
  coll.id = id;
  coll.name = name;
  Z.collections.set(id, coll);
  return coll;
}

beforeEach(() => {
  Z.items.clear();
  Z.collections.clear();
  Z.sqlLog.length = 0;
  Z.queryHandler = () => [];
  vi.clearAllMocks();
});

describe("trash", () => {
  it("delete: moves items to trash via deleted=true", async () => {
    const a = makeItem(1, { title: "Paper A" });
    const b = makeItem(2, { title: "Paper B" });
    Z.items.set(1, a);
    Z.items.set(2, b);

    const res = await manageTrash({ action: "delete", targetType: "item", ids: [1, 2] });

    expect(res.succeeded).toBe(2);
    expect(a.deleted).toBe(true);
    expect(b.deleted).toBe(true);
    expect(res.results[0]).toMatchObject({ id: 1, type: "item", title: "Paper A", success: true });
  });

  it("delete: rejects non-note ids when targetType=note", async () => {
    Z.items.set(1, makeItem(1));
    const res = await manageTrash({ action: "delete", targetType: "note", ids: [1] });
    expect(res.succeeded).toBe(0);
    expect(res.results[0].error).toMatch(/is not a note/i);
  });

  it("delete: collections report affected counts and stay reversible", async () => {
    const coll = makeCollection(5, "My Collection");
    const res = await manageTrash({ action: "delete", targetType: "collection", ids: [5] });
    expect(res.succeeded).toBe(1);
    expect(coll.deleted).toBe(true);
    expect(res.results[0]).toMatchObject({ id: 5, type: "collection", name: "My Collection" });
  });

  it("delete: requires ids", async () => {
    await expect(manageTrash({ action: "delete", targetType: "item" })).rejects.toThrow(/ids is required/);
  });

  it("list: reports trashed items and collections, excluding non-matching targetType", async () => {
    Z.items.set(1, makeItem(1, { title: "Trashed Paper" }));
    Z.items.set(2, makeItem(2, { note: true, title: "Trashed Note" }));
    makeCollection(7, "Trashed Collection");
    Z.queryHandler = (sql: string) => {
      if (sql.includes("FROM deletedItems")) {
        return [{ itemID: 1, dateDeleted: "2026-08-14" }, { itemID: 2, dateDeleted: "2026-08-14" }];
      }
      if (sql.includes("FROM deletedCollections")) {
        return [{ collectionID: 7, dateDeleted: "2026-08-14" }];
      }
      return [];
    };

    const res = await manageTrash({ action: "list" });
    expect(res.items).toHaveLength(2);
    expect(res.collections).toHaveLength(1);
    expect(res.collections[0]).toMatchObject({ id: 7, name: "Trashed Collection" });

    const notesOnly = await manageTrash({ action: "list", targetType: "note" });
    expect(notesOnly.items).toHaveLength(1);
    expect(notesOnly.items[0].kind).toBe("note");
  });

  it("restore: auto-detects items vs collections from trash membership", async () => {
    const item = makeItem(1, { title: "Paper" });
    const note = makeItem(2, { note: true });
    Z.items.set(1, item);
    Z.items.set(2, note);
    const coll = makeCollection(9, "Collection");
    coll.deleted = true;

    Z.queryHandler = (sql: string, params?: any[]) => {
      if (sql.includes("FROM deletedItems WHERE itemID IN")) {
        const wanted = new Set(params as number[]);
        return [1, 2].filter((id) => wanted.has(id)).map((itemID) => ({ itemID }));
      }
      if (sql.includes("FROM deletedCollections WHERE collectionID IN")) {
        return params?.includes(9) ? [{ collectionID: 9 }] : [];
      }
      return [];
    };

    const res = await manageTrash({ action: "restore", ids: [1, 2, 9, 100] });
    expect(res.succeeded).toBe(3);
    expect(item.deleted).toBe(false);
    expect(note.deleted).toBe(false);
    expect(coll.deleted).toBe(false);
    expect(res.results.find((r: any) => r.id === 100)).toMatchObject({ success: false });
  });

  it("empty: refuses without confirm, erases with confirm=true", async () => {
    await expect(manageTrash({ action: "empty" })).rejects.toThrow(/confirm=true/);

    const item = makeItem(1);
    Z.items.set(1, item);
    const coll = makeCollection(3, "C");
    const erased: number[] = [];
    item.erase = async () => { erased.push(item.id); };
    (coll as any).erase = async () => { erased.push(coll.id); };

    Z.queryHandler = (sql: string) => {
      if (sql.includes("FROM deletedItems di JOIN items")) return [{ itemID: 1 }];
      if (sql.includes("FROM deletedCollections dc JOIN collections")) return [{ collectionID: 3 }];
      return [];
    };

    const res = await manageTrash({ action: "empty", confirm: true });
    expect(res.success).toBe(true);
    expect(res.erasedItems).toBe(1);
    expect(res.erasedCollections).toBe(1);
    expect(erased.sort()).toEqual([1, 3]);
  });
});

describe("manage-collections", () => {
  it("create: builds a collection (with optional parent)", async () => {
    makeCollection(10, "Parent");
    const res = await manageCollections({ action: "create", name: "Child", parentCollectionId: 10 });
    expect(res.success).toBe(true);
    expect(res.name).toBe("Child");
    const created = Z.collections.get(res.id);
    expect(created.parentID).toBe(10);
  });

  it("create: requires name", async () => {
    await expect(manageCollections({ action: "create" })).rejects.toThrow(/name is required/);
  });

  it("rename: sets the new name and reports the old one", async () => {
    makeCollection(11, "Old Name");
    const res = await manageCollections({ action: "rename", collectionId: 11, name: "New Name" });
    expect(res).toMatchObject({ id: 11, oldName: "Old Name", newName: "New Name", success: true });
    expect(Z.collections.get(11).name).toBe("New Name");
  });

  it("move: reparents and supports moving to top level", async () => {
    const parent = makeCollection(20, "Parent");
    const child = makeCollection(21, "Child");
    child.parentID = 20;

    await manageCollections({ action: "move", collectionId: 21, parentCollectionId: null as any });
    expect(child.parentID).toBe(false);

    await manageCollections({ action: "move", collectionId: 21, parentCollectionId: 20 });
    expect(child.parentID).toBe(20);
  });

  it("move: rejects cycles (moving under own descendant or itself)", async () => {
    const a = makeCollection(30, "A");
    const b = makeCollection(31, "B");
    a.getDescendents = () => [{ id: 31 }];
    await expect(
      manageCollections({ action: "move", collectionId: 30, parentCollectionId: 31 }),
    ).rejects.toThrow(/cycle/);
    await expect(
      manageCollections({ action: "move", collectionId: 30, parentCollectionId: 30 }),
    ).rejects.toThrow(/cycle/);
    expect(b).toBeDefined();
  });

  it("list: delegates to the listing query path", async () => {
    makeCollection(40, "Listed");
    Z.queryHandler = (sql: string) => {
      if (sql.startsWith("SELECT collectionID FROM collections")) return [{ collectionID: 40 }];
      return [];
    };
    const res = await manageCollections({ action: "list" });
    expect(res.total).toBe(1);
    expect(res.collections[0]).toMatchObject({ id: 40, name: "Listed" });
  });

  it("search: uses escaped LIKE matching on collectionName", async () => {
    makeCollection(50, "Deep_Learning 2024");
    Z.queryHandler = (sql: string, params?: any[]) => {
      if (sql.includes("collectionName LIKE")) {
        expect(params?.[0]).toBe("%Deep\\_Learning%");
        return [{ collectionID: 50 }];
      }
      return [];
    };
    const res = await manageCollections({ action: "search", query: "Deep_Learning" });
    expect(res.total).toBe(1);
    expect(res.collections[0]).toMatchObject({ id: 50 });
  });
});

describe("manage-feeds", () => {
  it("subscribe: forwards url/name/refreshHours to feedTools", async () => {
    const res = await manageFeeds({ action: "subscribe", url: "https://example.com/rss", feedName: "Example", refreshHours: 12 });
    expect(res.success).toBe(true);
    expect(feedTools["rss-subscribe"]).toHaveBeenCalledWith(
      { url: "https://example.com/rss", name: "Example", refreshHours: 12 },
      null,
    );
  });

  it("subscribe: requires url", async () => {
    await expect(manageFeeds({ action: "subscribe" })).rejects.toThrow(/url is required/);
  });

  it("read: forwards filters (feedKey optional)", async () => {
    await manageFeeds({ action: "read", unreadOnly: true, limit: 10 });
    expect(feedTools["rss-list-items"]).toHaveBeenCalledWith(
      { feedKey: undefined, unreadOnly: true, limit: 10 },
      null,
    );
  });

  it("delete: calls FeedAdapter.deleteFeed and reports feed identity", async () => {
    const res = await manageFeeds({ action: "delete", feedKey: "fk1" });
    expect(res.success).toBe(true);
    expect(res.deletedFeedKey).toBe("fk1");
    expect(res.name).toBe("Feed One");
    expect(FeedAdapter.deleteFeed).toHaveBeenCalledWith("fk1");
  });

  it("delete: requires feedKey", async () => {
    await expect(manageFeeds({ action: "delete" })).rejects.toThrow(/feedKey is required/);
  });

  it("update: requires feedKey and forwards", async () => {
    await manageFeeds({ action: "update", feedKey: "fk1" });
    expect(feedTools["rss-update-feed"]).toHaveBeenCalledWith({ feedKey: "fk1" }, null);
    await expect(manageFeeds({ action: "update" })).rejects.toThrow(/feedKey is required/);
  });
});

describe("undoLibrary (merged-tool undo arms)", () => {
  const builders = buildUndoLibrary();

  it("trash delete: revert un-trashes items and collections", async () => {
    const item = makeItem(1);
    const coll = makeCollection(2, "C");
    item.deleted = true;
    coll.deleted = true;
    Z.items.set(1, item);

    const entry = builders["trash"]({
      toolName: "trash",
      args: { action: "delete", targetType: "item" },
      result: { results: [{ id: 1, type: "item", success: true }, { id: 2, type: "collection", success: true }] },
      preState: null,
    });
    expect(entry).not.toBeNull();
    await entry!.revert();
    expect(item.deleted).toBe(false);
    expect(coll.deleted).toBe(false);
  });

  it("trash empty: no undo entry (irreversible)", async () => {
    const entry = builders["trash"]({ toolName: "trash", args: { action: "empty", confirm: true }, result: {}, preState: null });
    expect(entry).toBeNull();
  });

  it("manage-collections rename: revert restores the preState name", async () => {
    const coll = makeCollection(5, "New Name");
    const entry = builders["manage-collections"]({
      toolName: "manage-collections",
      args: { action: "rename", collectionId: 5, name: "New Name" },
      result: { id: 5 },
      preState: { name: "Old Name", parentID: false },
    });
    await entry!.revert();
    expect(coll.name).toBe("Old Name");
  });

  it("manage-feeds delete: revert re-subscribes with preState url/name", async () => {
    const entry = builders["manage-feeds"]({
      toolName: "manage-feeds",
      args: { action: "delete", feedKey: "fk1" },
      result: { success: true, name: "Feed One", url: "https://example.com/rss" },
      preState: { key: "fk1", name: "Feed One", url: "https://example.com/rss" },
    });
    await entry!.revert();
    expect(FeedAdapter.subscribe).toHaveBeenCalledWith("https://example.com/rss", "Feed One", undefined);
  });
});
