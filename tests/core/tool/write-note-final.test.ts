/**
 * Unit tests for the completion batch (original 18-tool map fully landed):
 *   - write-note     (six actions, delegation + versioning passthrough)
 *   - get-item       (includeNotes embedding)
 *   - create-item    (import delegation + manual creation)
 *   - check-retractions (item/library dispatch)
 *   - merged undo arms (write-note / create-item)
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global Zotero stub ---- */
const Z = vi.hoisted(() => {
  const state = { items: new Map<number, any>(), createdItems: [] as any[] };

  class FakeItem {
    id = 5000 + state.createdItems.length;
    itemType: string;
    fields = new Map<string, any>();
    creatorsArr: any[] = [];
    tags: string[] = [];
    collections: number[] = [];
    deleted = false;
    constructor(itemType: string) {
      this.itemType = itemType;
      state.createdItems.push(this);
    }
    setField(f: string, v: any) {
      if (f === "invalidField") throw new Error("Invalid field");
      this.fields.set(f, v);
    }
    getField(f: string) { return this.fields.get(f) ?? ""; }
    setCreator(i: number, c: any) { this.creatorsArr[i] = c; }
    getCreators() { return this.creatorsArr; }
    addTag(t: string) { this.tags.push(t); }
    getTags() { return this.tags.map((t) => ({ tag: t })); }
    setCollections(c: number[]) { this.collections = c; }
    getCollections() { return this.collections; }
    getAttachments() { return []; }
    getNotes() { return []; }
    relatedItems: string[] = [];
    isNote() { return this.itemType === "note"; }
    isAttachment() { return false; }
    async saveTx() { state.items.set(this.id, this); }
    async save() { state.items.set(this.id, this); }
  }

  (globalThis as any).Zotero = {
    debug: () => {},
    Item: FakeItem,
    Items: {
      async getAsync(id: number) { return state.items.get(id) ?? false; },
      get(id: number) { return state.items.get(id) ?? false; },
      getByLibraryAndKey() { return false; },
    },
    Collections: { async getAsync() { return false; } },
    Searches: { async getAsync() { return false; } },
    Libraries: { userLibraryID: 1 },
    DB: {
      async queryAsync() { return []; },
      async executeTransaction<T>(fn: () => Promise<T>) { return fn(); },
    },
  };
  return state;
});

/* ---- module mocks ---- */
vi.mock("../../../src/utils/prefs", () => ({
  getPref: () => undefined,
  setPref: () => {},
  getPrefDynamic: () => false,
}));
vi.mock("../../../src/core/reading/ReadingProgress", () => ({
  default: { initialize: vi.fn(), getEntry: vi.fn(async () => null) },
}));

import notesHandlers from "../../../src/core/tool/builtin/handlers/notes/notes";
import crudHandlers from "../../../src/core/tool/builtin/handlers/items/crud";
import libraryHandlers from "../../../src/core/tool/builtin/handlers/library";
import feedsForwarding from "../../../src/core/tool/builtin/handlers/feedsForwarding/feeds-forwarding";
import academicSearchHandlers from "../../../src/core/tool/builtin/handlers/academic-search";
import { buildUndoLibrary } from "../../../src/core/tool/builtin/handlers/undo/undoLibrary";

const writeNote = (notesHandlers as any).writeNote.bind(notesHandlers);
const getItem = (crudHandlers as any).getItem.bind(crudHandlers);
const createItem = (libraryHandlers as any).createItem.bind(libraryHandlers);
const checkRetractions = (feedsForwarding as any).checkRetractions.bind(feedsForwarding);

beforeEach(() => {
  Z.items.clear();
  Z.createdItems.length = 0;
  vi.clearAllMocks();
});

describe("write-note", () => {
  it("delegates replace with context passthrough", async () => {
    const spy = vi.spyOn(notesHandlers as any, "replaceNoteContent").mockResolvedValue({ success: true });
    await writeNote({ action: "replace", noteId: 5, content: "new" }, { sessionId: "s1" } as any);
    expect(spy).toHaveBeenCalledWith({ noteId: 5, content: "new" }, { sessionId: "s1" });
  });

  it("delegates all six actions with validation", async () => {
    const spies = {
      create: vi.spyOn(notesHandlers as any, "createNote").mockResolvedValue({ id: 1 }),
      append: vi.spyOn(notesHandlers as any, "appendToNote").mockResolvedValue({ id: 1 }),
      replaceIn: vi.spyOn(notesHandlers as any, "replaceInNote").mockResolvedValue({ replacements: 1 }),
      insert: vi.spyOn(notesHandlers as any, "insertAtHeading").mockResolvedValue({ success: true }),
      cite: vi.spyOn(notesHandlers as any, "addCitationToNote").mockResolvedValue({ success: true }),
    };
    await writeNote({ action: "create", content: "n", parentItemId: 2 } as any);
    expect(spies.create).toHaveBeenCalledWith({ content: "n", parentItemId: 2 });
    await writeNote({ action: "append", noteId: 5, content: "x" } as any);
    expect(spies.append).toHaveBeenCalledWith({ noteId: 5, content: "x" }, undefined);
    await writeNote({ action: "replaceIn", noteId: 5, search: "a", replace: "b", occurrence: "all" } as any);
    expect(spies.replaceIn).toHaveBeenCalledWith({ noteId: 5, search: "a", replace: "b", replaceFormat: undefined, occurrence: "all" }, undefined);
    await writeNote({ action: "insertAtHeading", noteId: 5, afterHeading: "Intro", content: "x" } as any);
    expect(spies.insert).toHaveBeenCalled();
    await writeNote({ action: "cite", noteId: 5, itemId: 9, locator: "p. 3" } as any);
    expect(spies.cite).toHaveBeenCalled();

    await expect(writeNote({ action: "replace", noteId: 5 } as any)).rejects.toThrow(/content is required/);
    await expect(writeNote({ action: "replaceIn", noteId: 5 } as any)).rejects.toThrow(/search is required/);
  });
});

describe("get-item includeNotes", () => {
  it("embeds notes when requested", async () => {
    const noteSpy = vi.spyOn(crudHandlers as any, "getItemNotes").mockResolvedValue([{ id: 77, note: "hello" }]);
    const item = {
      id: 3,
      getField: (f: string) => (f === "title" ? "Paper" : ""),
      itemType: "journalArticle",
      getTags: () => [],
      getCollections: () => [],
      getAttachments: () => [],
      relatedItems: [],
      libraryID: 1,
    };
    Z.items.set(3, item);

    const plain = await getItem({ itemId: 3 });
    expect(plain.notes).toBeUndefined();
    expect(noteSpy).not.toHaveBeenCalled();

    const withNotes = await getItem({ itemId: 3, includeNotes: true });
    expect(withNotes.notes).toEqual([{ id: 77, note: "hello" }]);
    expect(noteSpy).toHaveBeenCalledWith({ itemId: 3 });
  });
});

describe("create-item", () => {
  it("import delegates to importArticle", async () => {
    const spy = vi.spyOn(academicSearchHandlers as any, "importArticle").mockResolvedValue({ total: 1 });
    await createItem({ action: "import", identifiers: ["10.1000/x"], collectionId: 4 });
    expect(spy).toHaveBeenCalledWith({ identifiers: ["10.1000/x"], type: undefined, collectionId: 4 });
    await expect(createItem({ action: "import" })).rejects.toThrow(/identifiers/);
  });

  it("manual creates an item with fields, creators, tags and skips invalid fields", async () => {
    const res = await createItem({
      action: "manual",
      itemType: "thesis",
      title: "My Thesis",
      creators: [{ firstName: "Ada", lastName: "Lovelace" }, { name: "Inst" }],
      fields: { date: "2026", invalidField: "x" },
      tags: ["phd"],
      collectionId: 9,
    });
    expect(res.success).toBe(true);
    const created = Z.items.get(res.id);
    expect(created.itemType).toBe("thesis");
    expect(created.getField("title")).toBe("My Thesis");
    expect(created.getField("date")).toBe("2026");
    expect(created.creatorsArr).toHaveLength(2);
    expect(created.getTags().map((t: any) => t.tag)).toEqual(["phd"]);
    expect(created.getCollections()).toEqual([9]);
    expect(res.skippedFields).toEqual(["invalidField"]);
  });

  it("manual validates itemType and title", async () => {
    await expect(createItem({ action: "manual", title: "x" })).rejects.toThrow(/itemType/);
    await expect(createItem({ action: "manual", itemType: "book" })).rejects.toThrow(/title/);
  });
});

describe("check-retractions", () => {
  it("dispatches item and library actions with validation", async () => {
    const itemSpy = vi.spyOn(feedsForwarding as any, "retractionsCheck").mockResolvedValue({ success: true });
    const libSpy = vi.spyOn(feedsForwarding as any, "retractionsScanLibrary").mockResolvedValue({ success: true });

    await expect(checkRetractions({ action: "item" })).rejects.toThrow(/itemId is required/);
    await checkRetractions({ itemId: 5 });
    expect(itemSpy).toHaveBeenCalledWith({ itemId: 5 });

    await checkRetractions({ action: "library", collectionId: 3 });
    expect(libSpy).toHaveBeenCalledWith({ libraryID: undefined, collectionId: 3 });
  });
});

describe("merged undo arms", () => {
  const builders = buildUndoLibrary();

  it("write-note create reverts by trashing the created note", async () => {
    const note = { id: 42, deleted: false, saveTx: vi.fn(async () => {}) };
    Z.items.set(42, note);
    const entry = builders["write-note"]({
      toolName: "write-note", args: { action: "create", content: "x" },
      result: { id: 42 }, preState: null,
    });
    await entry!.revert();
    expect(note.deleted).toBe(true);
  });

  it("write-note update reverts to the preState content", async () => {
    const note = { id: 43, setNote: vi.fn(), saveTx: vi.fn(async () => {}) };
    Z.items.set(43, note);
    const entry = builders["write-note"]({
      toolName: "write-note", args: { action: "append", noteId: 43, content: "x" },
      result: {}, preState: "<p>original</p>",
    });
    await entry!.revert();
    expect(note.setNote).toHaveBeenCalledWith("<p>original</p>");
  });

  it("create-item reverts both manual and imported ids", async () => {
    const a = { id: 60, deleted: false, save: vi.fn(async () => {}) };
    const b = { id: 61, deleted: false, save: vi.fn(async () => {}) };
    Z.items.set(60, a); Z.items.set(61, b);
    const entry = builders["create-item"]({
      toolName: "create-item", args: { action: "import", identifiers: ["10.1/x"] },
      result: { results: [{ itemId: 60, success: true }, { itemId: 61, success: true }] },
      preState: null,
    });
    await entry!.revert();
    expect(a.deleted).toBe(true);
    expect(b.deleted).toBe(true);
  });
});
