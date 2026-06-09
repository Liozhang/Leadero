/**
 * Unit tests for items skill handler
 *
 * Covers: searchLibrary, deleteItem, getItem, updateItemField.
 * Skips: listMissingPdfs (pdfFinder dependency), getPdfText (PdfTextProvider),
 * parsePdfToMarkdown (async import), getNotes/getAnnotations (Zotero.Items.get sync array).
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/items";
import { createMockItem, setupHandlerTest } from "../helpers/handler-mock-factory";

describe("items handler", () => {
  let sandbox: sinon.SinonSandbox;
  let mockItems: Map<number, any>;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const setup = setupHandlerTest(sandbox);
    mockItems = setup.mockItems;
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe("searchLibrary", () => {
    it("should search items by query", async () => {
      mockItems.set(1, createMockItem({
        id: 1,
        title: "Machine Learning Paper",
        firstCreator: "Smith",
        date: "2025",
      }));
      mockItems.set(2, createMockItem({
        id: 2,
        title: "Physics Discovery",
        firstCreator: "Jones",
        date: "2024",
      }));

      // Mock Zotero.Search to return both items
      const zotero = (globalThis as any).Zotero;
      const origSearch = zotero.Search;
      try {
        zotero.Search = class {
          conditions: Array<[string, string, string]> = [];
          addCondition(condition: string, operator: string, value: string) {
            this.conditions.push([condition, operator, value]);
          }
          async search(): Promise<number[]> {
            return [1, 2];
          }
        };

        const result = await handlers.searchLibrary({ query: "Machine" });

        expect(result.total).to.be.at.least(1);
        expect(result.returned).to.be.at.least(1);
        expect(result.items[0].title).to.be.a("string");
      } finally {
        zotero.Search = origSearch;
      }
    });

    it("should exclude notes and attachments", async () => {
      mockItems.set(1, createMockItem({ id: 1, title: "Note item", itemType: "note" }));
      mockItems.set(2, createMockItem({ id: 2, title: "Real item" }));

      const zotero = (globalThis as any).Zotero;
      const origSearch = zotero.Search;
      try {
        zotero.Search = class {
          conditions: Array<[string, string, string]> = [];
          addCondition() {}
          async search(): Promise<number[]> {
            return [1, 2];
          }
        };

        const result = await handlers.searchLibrary({ query: "test" });

        // Note items should be filtered out
        const hasNote = result.items.some((i: any) => i.itemType === "note");
        expect(hasNote).to.be.false;
      } finally {
        zotero.Search = origSearch;
      }
    });
  });

  describe("deleteItem", () => {
    it("should delete an item", async () => {
      mockItems.set(1, createMockItem({ id: 1, title: "To Delete" }));

      const result = await handlers.deleteItem({ itemIds: [1] });

      expect(result.succeeded).to.equal(1);
      expect(result.failed).to.equal(0);
      expect(result.results[0].success).to.be.true;
      expect(result.results[0].deleted).to.be.true;
    });

    it("should report error for nonexistent item", async () => {
      const result = await handlers.deleteItem({ itemIds: [9999] });

      expect(result.failed).to.equal(1);
      expect(result.results[0].error).to.equal("Item not found");
    });

    it("should handle batch with partial failures", async () => {
      mockItems.set(1, createMockItem({ id: 1, title: "Exists" }));

      const result = await handlers.deleteItem({ itemIds: [1, 9999] });

      expect(result.total).to.equal(2);
      expect(result.succeeded).to.equal(1);
      expect(result.failed).to.equal(1);
    });
  });

  describe("getItem", () => {
    it("should return item details", async () => {
      mockItems.set(1, createMockItem({
        id: 1,
        title: "Test Paper",
        abstractNote: "Abstract here",
        firstCreator: "Smith",
        date: "2025",
        tags: ["ml", "ai"],
      }));

      const result = await handlers.getItem({ itemId: 1 });

      expect(result.id).to.equal(1);
      expect(result.title).to.equal("Test Paper");
      expect(result.abstractNote).to.equal("Abstract here");
      expect(result.firstCreator).to.equal("Smith");
      expect(result.tags).to.include("ml");
    });

    it("should throw for nonexistent item", async () => {
      try {
        await handlers.getItem({ itemId: 9999 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });
  });

  describe("updateItemField", () => {
    it("should update a valid field", async () => {
      const item = createMockItem({ id: 1, title: "Original Title" });
      mockItems.set(1, item);

      const result = await handlers.updateItemField({
        itemId: 1,
        field: "title",
        value: "Updated Title",
      });

      expect(result.success).to.be.true;
      expect(result.field).to.equal("title");
      expect(result.value).to.equal("Updated Title");
    });

    it("should throw for nonexistent item", async () => {
      try {
        await handlers.updateItemField({
          itemId: 9999,
          field: "title",
          value: "Test",
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should throw for invalid field name", async () => {
      mockItems.set(1, createMockItem({ id: 1 }));

      try {
        await handlers.updateItemField({
          itemId: 1,
          field: "nonexistentField",
          value: "Test",
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("Invalid field");
      }
    });
  });
});
