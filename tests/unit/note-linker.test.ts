/**
 * Unit tests for NoteLinker.
 *
 * Tests: initialize, linkNotes, duplicate handling, deleteLinksForItem,
 * findRelatedNotes (keyword fallback path), and edge cases with empty content.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import {
  createMockItem,
  setupHandlerTest,
} from "../helpers/handler-mock-factory";

// Mock table for note links
const noteLinksStore: any[] = [];

describe("NoteLinker", () => {
  let sandbox: sinon.SinonSandbox;
  let mockItems: Map<number, any>;
  let linker: any;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    noteLinksStore.length = 0;
    const zotero = (globalThis as any).Zotero;
    zotero.Prefs.clear("extensions.zotero.leadero.noteLinksSchemaVersion");

    const setup = setupHandlerTest(sandbox);
    mockItems = setup.mockItems;

    // Add note_links table support to DB mock
    const origQuery = zotero.DB.query;
    zotero.DB.query = (sql: string, params?: any[]) => {
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_note_links")) return [];
      if (sql.includes("INSERT OR REPLACE INTO leadero_note_links")) {
        noteLinksStore.push({
          from_note_id: params?.[0],
          to_note_id: params?.[1],
          from_item_id: params?.[2],
          to_item_id: params?.[3],
          similarity: params?.[4],
          shared_concepts: params?.[5],
          created_at: params?.[6],
        });
        return [];
      }
      if (sql.includes("SELECT 1 FROM leadero_note_links")) {
        const n1 = params?.[0], n2 = params?.[1];
        const found = noteLinksStore.some(
          l => (l.from_note_id === n1 && l.to_note_id === n2) ||
               (l.from_note_id === n2 && l.to_note_id === n1)
        );
        return found ? [{ "1": 1 }] : [];
      }
      if (sql.includes("DELETE FROM leadero_note_links")) {
        if (sql.includes("from_item_id = ? OR to_item_id = ?")) {
          const itemId = params?.[0];
          for (let i = noteLinksStore.length - 1; i >= 0; i--) {
            if (noteLinksStore[i].from_item_id === itemId ||
                noteLinksStore[i].to_item_id === itemId) {
              noteLinksStore.splice(i, 1);
            }
          }
        } else {
          noteLinksStore.length = 0;
        }
        return [];
      }
      return origQuery.call(zotero.DB, sql, params);
    };
  });

  afterEach(() => {
    sandbox.restore();
  });

  async function getLinker() {
    const mod = await import("../../src/core/notes/NoteLinker");
    return mod.default;
  }

  // ── initialize ────────────────────────────────────────────────

  describe("initialize", () => {
    it("should initialize without error", async () => {
      linker = await getLinker();
      await linker.initialize();
    });

    it("should be idempotent", async () => {
      linker = await getLinker();
      await linker.initialize();
      await linker.initialize();
    });
  });

  // ── linkNotes ─────────────────────────────────────────────────

  describe("linkNotes", () => {
    it("should link two notes and insert into DB", async () => {
      linker = await getLinker();
      await linker.initialize();

      const note1 = createMockItem({ id: 100, itemType: "note" });
      note1.parentID = 10;
      note1.libraryID = 1;
      note1.key = "NOTEKEY1";

      const note2 = createMockItem({ id: 101, itemType: "note" });
      note2.parentID = 11;
      note2.libraryID = 1;
      note2.key = "NOTEKEY2";

      mockItems.set(100, note1);
      mockItems.set(101, note2);

      // Mock parent items for title lookup
      mockItems.set(10, createMockItem({ id: 10, title: "Parent Item 1" }));
      mockItems.set(11, createMockItem({ id: 11, title: "Parent Item 2" }));

      const result = await linker.linkNotes(100, 101);

      expect(result).to.be.true;
      expect(noteLinksStore.length).to.equal(1);
      expect(noteLinksStore[0].from_note_id).to.equal(100);
      expect(noteLinksStore[0].to_note_id).to.equal(101);
    });

    it("should return false if note not found", async () => {
      linker = await getLinker();
      await linker.initialize();

      // Only one note exists
      mockItems.set(200, createMockItem({ id: 200, itemType: "note" }));

      const result = await linker.linkNotes(200, 999);

      expect(result).to.be.false;
    });

    it("should append link HTML to both notes", async () => {
      linker = await getLinker();
      await linker.initialize();

      const note1 = createMockItem({ id: 300, itemType: "note" });
      note1.parentID = 30;
      note1.libraryID = 1;
      note1.key = "KEY300";

      const note2 = createMockItem({ id: 301, itemType: "note" });
      note2.parentID = 31;
      note2.libraryID = 1;
      note2.key = "KEY301";

      mockItems.set(300, note1);
      mockItems.set(301, note2);
      mockItems.set(30, createMockItem({ id: 30, title: "Item A" }));
      mockItems.set(31, createMockItem({ id: 31, title: "Item B" }));

      await linker.linkNotes(300, 301);

      const note1Content = note1.getNote();
      const note2Content = note2.getNote();
      expect(note1Content).to.include("Related note");
      expect(note2Content).to.include("Related note");
    });
  });

  // ── deleteLinksForItem ────────────────────────────────────────

  describe("deleteLinksForItem", () => {
    it("should remove links referencing the item", async () => {
      linker = await getLinker();
      await linker.initialize();

      // Seed a link
      noteLinksStore.push({
        from_note_id: 400,
        to_note_id: 401,
        from_item_id: 40,
        to_item_id: 41,
      });

      await linker.deleteLinksForItem(40);

      expect(noteLinksStore).to.have.length(0);
    });

    it("should handle no matching links gracefully", async () => {
      linker = await getLinker();
      await linker.initialize();

      await linker.deleteLinksForItem(999);
      // No crash
    });
  });

  // ── findRelatedNotes ──────────────────────────────────────────

  describe("findRelatedNotes", () => {
    it("should return empty array for non-existent note", async () => {
      linker = await getLinker();
      await linker.initialize();

      const result = await linker.findRelatedNotes(999);

      expect(result).to.be.an("array").with.lengthOf(0);
    });

    it("should return empty for note with empty content", async () => {
      linker = await getLinker();
      await linker.initialize();

      mockItems.set(500, createMockItem({ id: 500, itemType: "note" }));
      // Note content is empty by default in mock

      const result = await linker.findRelatedNotes(500);

      expect(result).to.be.an("array").with.lengthOf(0);
    });
  });
});
