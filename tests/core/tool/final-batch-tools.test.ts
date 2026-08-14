/**
 * Unit tests for the FINAL batch of merged tools:
 *   - manage-attachments (incl. AttachmentConverter wiring)
 *   - export-citations / export-notes (action-extended)
 *   - inspect-library / manage-saved-searches / relate-items (new tools)
 *   - read-document (three modes)
 * plus the extended action-aware always-confirm gate.
 */
import { describe, it, expect, beforeEach, vi } from "vitest";

/* ---- global Zotero stub ---- */
const Z = vi.hoisted(() => {
  const state = {
    items: new Map<number, any>(),
    savedSearches: new Map<number, any>(),
    searchCtorCalls: [] as any[],
    libraries: [
      { libraryID: 1, name: "My Library", libraryType: "user", editable: true, filesEditable: true },
      { libraryID: 2, name: "Group Lab", libraryType: "group", editable: true, filesEditable: false },
    ],
  };

  class FakeSearch {
    id: number;
    name: string;
    libraryID: number;
    conditions: any[] = [];
    constructor(params: any = {}) {
      this.name = params.name ?? "";
      this.libraryID = params.libraryID ?? 1;
      this.id = 7000 + state.savedSearches.size;
      state.searchCtorCalls.push(params);
    }
    addCondition(c: string, o: string, v: any) {
      this.conditions.push({ condition: c, operator: o, value: v });
    }
    getConditions() {
      return Object.fromEntries(this.conditions.map((c, i) => [i, c]));
    }
    async search() {
      return [1, 2];
    }
    async saveTx() {
      state.savedSearches.set(this.id, this);
    }
    async eraseTx() {
      state.savedSearches.delete(this.id);
    }
  }

  (globalThis as any).Zotero = {
    debug: () => {},
    Search: FakeSearch,
    Libraries: {
      userLibraryID: 1,
      getAll: () => state.libraries,
      getType: (id: number) => state.libraries.find((l) => l.libraryID === id)?.libraryType,
    },
    Searches: {
      async getAllIDs(_lib: number) {
        return Array.from(state.savedSearches.keys());
      },
      async getAsync(id: number) {
        return state.savedSearches.get(id) ?? false;
      },
    },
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
vi.mock("../../../src/core/attachments/AttachmentConverter", () => ({
  default: {
    convertBatch: vi.fn(async (ids: number[]) => ({
      total: ids.length, converted: ids.length, skipped: 0, failed: 0, results: [],
    })),
    findEmbeddedPDFs: vi.fn(async () => []),
  },
}));
vi.mock("../../../src/core/reading/ReadingProgress", () => ({
  default: { initialize: vi.fn(), getEntry: vi.fn(async () => null) },
}));
vi.mock("../../../src/utils/prefs", () => ({
  getPref: () => undefined,
  setPref: () => {},
  getPrefDynamic: () => false,
}));

import libraryHandlers from "../../../src/core/tool/builtin/handlers/library";
import exportHandlers from "../../../src/core/tool/builtin/handlers/export/export";
import batchHandlers from "../../../src/core/tool/builtin/handlers/batch/batch";
import pdfHandlers from "../../../src/core/tool/builtin/handlers/pdf/pdf";
import itemsHandlers from "../../../src/core/tool/builtin/handlers/items";
import attachmentConverter from "../../../src/core/attachments/AttachmentConverter";
import maintenanceHandlers from "../../../src/core/tool/builtin/handlers/maintenance/maintenance";
import { PermissionManager } from "../../../src/core/security/PermissionManager";
import { buildUndoLibrary } from "../../../src/core/tool/builtin/handlers/undo/undoLibrary";

const manageAttachments = (libraryHandlers as any).manageAttachments.bind(libraryHandlers);
const inspectLibrary = (libraryHandlers as any).inspectLibrary.bind(libraryHandlers);
const manageSavedSearches = (libraryHandlers as any).manageSavedSearches.bind(libraryHandlers);
const relateItems = (libraryHandlers as any).relateItems.bind(libraryHandlers);
const readDocument = (libraryHandlers as any).readDocument.bind(libraryHandlers);
const exportCitations = (exportHandlers as any).exportCitations.bind(exportHandlers);
const exportNotes = (exportHandlers as any).exportNotes.bind(exportHandlers);

function makeItem(id: number, opts: { attachments?: any[]; related?: string[] } = {}) {
  return {
    id,
    getField: (f: string) => (f === "title" ? `Item ${id}` : ""),
    itemType: "journalArticle",
    isNote: () => false,
    isAttachment: () => false,
    getAttachments: () => opts.attachments?.map((a) => a.id) ?? [],
    relatedItems: opts.related ?? [],
    addRelatedItem: vi.fn(() => true),
    removeRelatedItem: vi.fn(async () => true),
    async save() {},
  };
}

beforeEach(() => {
  Z.items.clear();
  Z.savedSearches.clear();
  Z.searchCtorCalls.length = 0;
  vi.clearAllMocks();
});

describe("manage-attachments", () => {
  it("check delegates to batchCheckAttachments", async () => {
    const spy = vi.spyOn(batchHandlers as any, "batchCheckAttachments").mockResolvedValue({ scanned: 0 });
    await manageAttachments({ action: "check", collectionId: 5 });
    expect(spy).toHaveBeenCalledWith({ collectionId: 5, maxResults: undefined });
  });

  it("download delegates to downloadPdfFromUrl with validation", async () => {
    await expect(manageAttachments({ action: "download", itemId: 1 })).rejects.toThrow(/url is required/);
    const spy = vi.spyOn(pdfHandlers as any, "downloadPdfFromUrl").mockResolvedValue({ success: true });
    await manageAttachments({ action: "download", itemId: 1, url: "https://x/p.pdf" });
    expect(spy).toHaveBeenCalledWith({ itemId: 1, url: "https://x/p.pdf", title: undefined });
  });

  it("convert to-linked resolves embedded PDFs and calls AttachmentConverter.convertBatch", async () => {
    Z.items.set(1, makeItem(1, {
      attachments: [
        { id: 11, linkMode: 0, contentType: "application/pdf" },
        { id: 12, linkMode: 2, contentType: "application/pdf" }, // linked → skipped
      ],
    }));
    Z.items.set(11, { id: 11, attachmentLinkMode: 0, attachmentContentType: "application/pdf" });
    Z.items.set(12, { id: 12, attachmentLinkMode: 2, attachmentContentType: "application/pdf" });

    const res = await manageAttachments({ action: "convert", itemIds: [1], direction: "to-linked", createBackup: true });
    expect(attachmentConverter.convertBatch).toHaveBeenCalledWith([11], { createBackup: true });
    expect(res.converted).toBe(1);
  });

  it("convert validates itemIds", async () => {
    await expect(manageAttachments({ action: "convert", itemIds: [] })).rejects.toThrow(/itemIds is required/);
  });
});

describe("export merges", () => {
  it("export-citations quick with itemId delegates to formatCitation", async () => {
    const spy = vi.spyOn(exportHandlers as any, "formatCitation").mockResolvedValue({ success: true, citation: "X (2024)" });
    const res = await exportCitations({ action: "quick", itemId: 3, style: "ieee" });
    expect(spy).toHaveBeenCalledWith({ itemId: 3, style: "ieee" });
    expect(res.citation).toBe("X (2024)");
  });

  it("export-citations bibliography delegates to generateBibliography", async () => {
    const spy = vi.spyOn(exportHandlers as any, "generateBibliography").mockResolvedValue({ success: true });
    await exportCitations({ action: "bibliography", itemIds: [1, 2] });
    expect(spy).toHaveBeenCalledWith({ itemIds: [1, 2], style: undefined });
  });

  it("export-citations bibtex accepts single itemId", async () => {
    const spy = vi.spyOn(exportHandlers as any, "exportBibtex").mockResolvedValue({ success: true, bibtex: "@x" });
    await exportCitations({ action: "bibtex", itemId: 7 });
    expect(spy).toHaveBeenCalledWith({ itemIds: [7] });
  });

  it("export-notes docx/formatted delegate with content validation", async () => {
    await expect(exportNotes({ action: "docx" })).rejects.toThrow(/content.*required/i);
    const spy = vi.spyOn(exportHandlers as any, "exportDocx").mockResolvedValue({ success: true, filePath: "C:/x.docx" });
    await exportNotes({ action: "docx", content: "# Hi", filename: "test" });
    expect(spy).toHaveBeenCalledWith({ content: "# Hi", filename: "test" });
  });

  it("export-notes default action returns notes", async () => {
    const spy = vi.spyOn(itemsHandlers as any, "getItemNotes").mockResolvedValue([]);
    const res = await exportNotes({ itemId: 1, format: "json" });
    expect(res.action).toBe("notes");
    expect(spy).toHaveBeenCalledWith({ itemId: 1 });
  });
});

describe("inspect-library", () => {
  it("libraries lists personal + group with type info", async () => {
    const res = await inspectLibrary({ action: "libraries" });
    expect(res.total).toBe(2);
    expect(res.libraries[1]).toMatchObject({ libraryID: 2, name: "Group Lab", type: "group", filesEditable: false });
  });

  it("overview/health delegate to maintenance handlers", async () => {
    const s1 = vi.spyOn(maintenanceHandlers as any, "libraryGetStats").mockResolvedValue({ totalItems: 0 });
    const s2 = vi.spyOn(maintenanceHandlers as any, "libraryHealthReport").mockResolvedValue({ scores: {} });
    await inspectLibrary({ action: "overview" });
    await inspectLibrary({ action: "health", libraryID: 2 });
    expect(s1).toHaveBeenCalledWith({ libraryID: undefined });
    expect(s2).toHaveBeenCalledWith({ libraryID: 2 });
  });
});

describe("manage-saved-searches", () => {
  it("create builds a search with conditions and persists it", async () => {
    const res = await manageSavedSearches({
      action: "create",
      name: "Recent",
      conditions: [{ condition: "dateAdded", operator: "isInTheLast", value: "30 days" }],
    });
    expect(res.success).toBe(true);
    expect(Z.searchCtorCalls[0]).toMatchObject({ name: "Recent", libraryID: 1 });
    expect(Z.savedSearches.get(res.id).conditions).toHaveLength(1);
  });

  it("create validates name and conditions", async () => {
    await expect(manageSavedSearches({ action: "create", name: "x", conditions: [] })).rejects.toThrow(/conditions/);
    await expect(manageSavedSearches({ action: "create", conditions: [{ condition: "a", operator: "is", value: "b" }] })).rejects.toThrow(/name/);
  });

  it("list + run roundtrip", async () => {
    const created = await manageSavedSearches({
      action: "create", name: "S",
      conditions: [{ condition: "tag", operator: "is", value: "t" }],
    });
    const list = await manageSavedSearches({ action: "list" });
    expect(list.total).toBe(1);
    const run = await manageSavedSearches({ action: "run", searchId: created.id });
    expect(run.itemIds).toEqual([1, 2]);
  });

  it("rename and delete", async () => {
    const created = await manageSavedSearches({
      action: "create", name: "Old",
      conditions: [{ condition: "tag", operator: "is", value: "t" }],
    });
    const renamed = await manageSavedSearches({ action: "rename", searchId: created.id, newName: "New" });
    expect(renamed).toMatchObject({ oldName: "Old", newName: "New" });
    const del = await manageSavedSearches({ action: "delete", searchId: created.id });
    expect(del.deleted).toBe(true);
    expect(Z.savedSearches.size).toBe(0);
  });
});

describe("relate-items", () => {
  it("add links items and rejects self-reference", async () => {
    Z.items.set(1, makeItem(1));
    Z.items.set(2, makeItem(2));
    await expect(relateItems({ action: "add", itemId: 1, relatedItemIds: [1] })).rejects.toThrow(/must not include itemId/);
    const res = await relateItems({ action: "add", itemId: 1, relatedItemIds: [2] });
    expect(res.succeeded).toBe(1);
    expect(Z.items.get(1).addRelatedItem).toHaveBeenCalled();
  });

  it("list returns related items", async () => {
    Z.items.set(1, makeItem(1, { related: ["ABC_KEY"] }));
    Z.items.set(2, makeItem(2));
    // stub the key resolver path — relateItems list uses getAsyncFromLibraryAndKey when present
    (Zotero.Items as any).getAsyncFromLibraryKey = vi.fn(async () => Z.items.get(2));
    const res = await relateItems({ action: "list", itemId: 1 });
    expect(res.total).toBe(1);
    expect(res.related[0].id).toBe(2);
    delete (Zotero.Items as any).getAsyncFromLibraryKey;
  });
});

describe("read-document", () => {
  it("routes the three modes", async () => {
    const pdfSpy = vi.spyOn(itemsHandlers as any, "getPdfText").mockResolvedValue({ text: "t" });
    const secSpy = vi.spyOn(itemsHandlers as any, "readSection").mockResolvedValue({ text: "s" });
    const mdSpy = vi.spyOn(itemsHandlers as any, "parsePdfToMarkdown").mockResolvedValue({ markdown: "m" });

    await readDocument({ itemId: 1, mode: "text", maxPages: 5, goal: "methods" });
    expect(pdfSpy).toHaveBeenCalledWith({ itemId: 1, maxPages: 5, goal: "methods" });

    await expect(readDocument({ itemId: 1, mode: "section" })).rejects.toThrow(/sectionHeading/);
    await readDocument({ itemId: 1, mode: "section", sectionHeading: "Results" });
    expect(secSpy).toHaveBeenCalledWith({ itemId: 1, sectionHeading: "Results" });

    await readDocument({ itemId: 1, mode: "markdown", startPage: 2, endPage: 4 });
    expect(mdSpy).toHaveBeenCalledWith({ itemId: 1, startPage: 2, endPage: 4 });

    // default mode = text
    await readDocument({ itemId: 1 });
    expect(pdfSpy).toHaveBeenCalledTimes(2);
  });
});

describe("extended action-aware ALWAYS_CONFIRM", () => {
  const isAlways = (tool: string, args: any) =>
    (PermissionManager as any).isAlwaysConfirmAction(tool, JSON.stringify(args));

  it("manage-attachments: convert always, deduplicate only when executed, check never", () => {
    expect(isAlways("manage-attachments", { action: "convert" })).toBe(true);
    expect(isAlways("manage-attachments", { action: "deduplicate", dryRun: false })).toBe(true);
    expect(isAlways("manage-attachments", { action: "deduplicate" })).toBe(false);
    expect(isAlways("manage-attachments", { action: "check" })).toBe(false);
    expect(isAlways("manage-attachments", { action: "rename" })).toBe(false);
  });
});

describe("undoLibrary final-batch arms", () => {
  const builders = buildUndoLibrary();

  it("manage-attachments download revert trashes the new attachment", async () => {
    const att = makeItem(99);
    Z.items.set(99, { ...att, deleted: false, saveTx: vi.fn(async () => {}) });
    const entry = builders["manage-attachments"]({
      toolName: "manage-attachments",
      args: { action: "download", itemId: 1, url: "u" },
      result: { success: true, attachmentId: 99 },
      preState: { itemId: 1 },
    });
    await entry!.revert();
    expect(Z.items.get(99).deleted).toBe(true);
  });

  it("manage-saved-searches create revert erases it", async () => {
    await manageSavedSearches({ action: "create", name: "Tmp", conditions: [{ condition: "tag", operator: "is", value: "x" }] });
    const id = Array.from(Z.savedSearches.keys())[0];
    const entry = builders["manage-saved-searches"]({
      toolName: "manage-saved-searches",
      args: { action: "create" },
      result: { id, name: "Tmp" },
      preState: null,
    });
    await entry!.revert();
    expect(Z.savedSearches.size).toBe(0);
  });

  it("relate-items revert restores the original key set", async () => {
    const item = makeItem(1, { related: ["A"] });
    Z.items.set(1, item);
    (Zotero.Items as any).getAsyncByLibraryAndKey = vi.fn(async (key: string) => Z.items.get(key === "B" ? 2 : 3));
    Z.items.set(2, makeItem(2));
    Z.items.set(3, makeItem(3));
    item.relatedItems = ["A", "B"]; // after add
    const entry = builders["relate-items"]({
      toolName: "relate-items",
      args: { action: "add", itemId: 1, relatedItemIds: [2] },
      result: {},
      preState: { id: 1, relatedKeys: ["A"] },
    });
    await entry!.revert();
    expect(item.removeRelatedItem).toHaveBeenCalled();
    delete (Zotero.Items as any).getAsyncByLibraryAndKey;
  });
});
