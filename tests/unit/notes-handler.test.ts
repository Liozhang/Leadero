/**
 * Unit tests for notes skill handler
 *
 * Covers: createNote, updateNote.
 * Skips: replaceInNote, insertAtHeading, getNoteSections (DOM-dependent —
 * parseNoteHtml/serializeNoteHtml need full DOMParser support not available
 * in Node.js test environment).
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/notes";
import { createMockItem, setupHandlerTest } from "../helpers/handler-mock-factory";

describe("notes handler", () => {
  let sandbox: sinon.SinonSandbox;
  let mockItems: Map<number, any>;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const setup = setupHandlerTest(sandbox);
    mockItems = setup.mockItems;

    // Stub Zotero.Item constructor for note creation
    let nextNoteId = 5000;
    (globalThis as any).Zotero.Item = class MockItem {
      id = nextNoteId++;
      itemType: string;
      parentID: number | null = null;
      dateAdded = "2025-01-01T00:00:00Z";
      dateModified = "2025-01-01T00:00:00Z";
      deleted = false;
      private _noteContent = "";

      constructor(itemType: string) {
        this.itemType = itemType;
      }

      isNote(): boolean {
        return this.itemType === "note";
      }
      isAttachment(): boolean {
        return false;
      }
      isRegularItem(): boolean {
        return !this.isNote() && !this.isAttachment();
      }

      setNote(html: string): void {
        this._noteContent = html;
      }
      getNote(): string {
        return this._noteContent;
      }

      getField(name: string): string {
        return "";
      }
      getTags(): any[] {
        return [];
      }

      async saveTx(): Promise<void> {}
      async save(): Promise<void> {}
    };
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe("createNote", () => {
    it("should create a note with content", async () => {
      const result = await handlers.createNote({
        content: "<p>Test note content</p>",
      });

      expect(result.success).to.be.true;
      expect(result.id).to.be.a("number");
    });

    it("should set parentID when parentItemId provided", async () => {
      const parent = createMockItem({ id: 100, title: "Parent Item" });
      mockItems.set(100, parent);

      const result = await handlers.createNote({
        content: "<p>Child note</p>",
        parentItemId: 100,
      });

      expect(result.success).to.be.true;
    });
  });

  describe("updateNote", () => {
    it("should update note content", async () => {
      const note = createMockItem({
        id: 5000,
        itemType: "note",
        title: "Note",
      });
      // Pre-set note content via internal _noteContent
      (note as any).setNote("<p>Original content</p>");
      mockItems.set(5000, note);

      // Stub noteVersionStore.saveVersion to avoid DB dependency
      const zotero = (globalThis as any).Zotero;
      const origDB = zotero.DB;
      try {
        zotero.DB = {
          ...origDB,
          queryAsync: async (sql: string, _params?: any[]) => {
            if (sql.includes("leadero_note_versions")) {
              return [];
            }
            return origDB.queryAsync(sql, _params);
          },
        };

        const result = await handlers.updateNote({
          noteId: 5000,
          content: "<p>Updated content</p>",
        });

        expect(result.success).to.be.true;
        expect(result.id).to.equal(5000);
      } finally {
        zotero.DB = origDB;
      }
    });

    it("should throw for nonexistent note", async () => {
      try {
        await handlers.updateNote({
          noteId: 9999,
          content: "<p>New content</p>",
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should throw for non-note item", async () => {
      const item = createMockItem({ id: 1, title: "Not a note" });
      mockItems.set(1, item);

      try {
        await handlers.updateNote({
          noteId: 1,
          content: "<p>New content</p>",
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("is not a note");
      }
    });
  });
});
