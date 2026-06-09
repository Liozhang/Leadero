/**
 * Unit tests for export skill handlers.
 *
 * Covers: exportDocx, exportFormattedDocx, exportNotes, exportBibtex,
 *         generateBibliography, formatCitation.
 * Tests handler structure, input validation, and error handling.
 * For exportNotes, tests delegation to items handler.
 * For exportBibtex, tests manual fallback generation.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import {
  createMockItem,
  setupHandlerTest,
} from "../helpers/handler-mock-factory";

describe("export handler", () => {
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

  // Helper: import handlers fresh
  async function getHandlers() {
    return (await import("../../src/core/skill/builtin/handlers/export")).default;
  }

  // ── Handler structure ────────────────────────────────────────

  describe("handler structure", () => {
    it("should export default handlers object", async () => {
      const handlers = await getHandlers();
      expect(handlers).to.be.an("object");
    });

    it("should have expected handler methods", async () => {
      const handlers = await getHandlers();
      const expectedMethods = [
        "exportDocx",
        "exportFormattedDocx",
        "exportNotes",
        "exportBibtex",
        "generateBibliography",
        "formatCitation",
      ];
      for (const method of expectedMethods) {
        expect(handlers).to.have.property(method);
        expect(typeof (handlers as any)[method]).to.equal("function");
      }
    });

    it("all handler methods should return promises", async () => {
      const handlers = await getHandlers();
      for (const [name, fn] of Object.entries(handlers)) {
        if (typeof fn === "function") {
          const result = (fn as Function)();
          expect(result).to.be.an.instanceOf(Promise);
          // Prevent unhandled rejection
          result.catch(() => {});
        }
      }
    });
  });

  // ── exportDocx ────────────────────────────────────────────────

  describe("exportDocx", () => {
    it("should return error when MarkdownToDocConverter fails", async () => {
      const handlers = await getHandlers();
      // Dynamic import will fail because the converter module doesn't exist
      const result = await handlers.exportDocx({
        content: "test content",
      });

      // Either success: false with error, or a thrown error caught internally
      expect(result.success).to.be.false;
      expect(result.error).to.be.a("string");
    });
  });

  // ── exportFormattedDocx ──────────────────────────────────────

  describe("exportFormattedDocx", () => {
    it("should return error when AcademicDocConverter fails", async () => {
      const handlers = await getHandlers();
      const result = await handlers.exportFormattedDocx({
        content: "test content",
      });

      expect(result.success).to.be.false;
      expect(result.error).to.be.a("string");
    });
  });

  // ── exportNotes ───────────────────────────────────────────────

  describe("exportNotes", () => {
    it("should export notes for an item in markdown format", async () => {
      // Create parent item with child note
      const noteItem = createMockItem({
        id: 20,
        itemType: "note",
      });
      noteItem.setNote("<h1>Test Note</h1><p>Some content</p>");
      noteItem.parentID = 10;

      const parentItem = createMockItem({ id: 10, title: "Test Paper" });
      parentItem.getNotes = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, noteItem);

      const handlers = await getHandlers();
      const result = await handlers.exportNotes({
        itemId: 10,
        format: "markdown",
      });

      expect(result.format).to.equal("markdown");
      expect(result.count).to.be.at.least(0);
      expect(result).to.have.property("data");
    });

    it("should export notes in json format", async () => {
      const noteItem = createMockItem({
        id: 20,
        itemType: "note",
      });
      noteItem.setNote("<p>JSON note</p>");
      noteItem.parentID = 10;

      const parentItem = createMockItem({ id: 10, title: "Paper" });
      parentItem.getNotes = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, noteItem);

      const handlers = await getHandlers();
      const result = await handlers.exportNotes({
        itemId: 10,
        format: "json",
      });

      expect(result.format).to.equal("json");
      expect(result).to.have.property("data");
    });

    it("should export notes in default text format", async () => {
      const noteItem = createMockItem({
        id: 20,
        itemType: "note",
      });
      noteItem.setNote("<p>Plain text note</p>");
      noteItem.parentID = 10;

      const parentItem = createMockItem({ id: 10, title: "Paper" });
      parentItem.getNotes = () => [20];
      mockItems.set(10, parentItem);
      mockItems.set(20, noteItem);

      const handlers = await getHandlers();
      const result = await handlers.exportNotes({
        itemId: 10,
      });

      expect(result.format).to.equal("text");
      expect(result).to.have.property("data");
    });
  });

  // ── exportBibtex ──────────────────────────────────────────

  describe("exportBibtex", () => {
    it("should generate BibTeX from item metadata", async () => {
      const item = createMockItem({
        id: 10,
        title: "Test Paper Title",
        date: "2024",
        fields: {
          publicationTitle: "Nature",
          volume: "100",
          issue: "1",
          pages: "1-10",
          DOI: "10.1234/test",
        },
      });
      // Add creator support — createMockItem does not have getCreators
      (item as any).getCreators = () => [
        {
          creatorTypeID: 0,
          firstName: "John",
          lastName: "Smith",
        },
      ];
      mockItems.set(10, item);

      // Stub CreatorTypes.getID (used by exportBibtex to filter authors)
      (globalThis as any).Zotero.CreatorTypes = {
        getID: (name: string) => {
          if (name === "author") return 1;
          if (name === "editor") return 2;
          return 0;
        },
      };

      const handlers = await getHandlers();
      const result = await handlers.exportBibtex({
        itemIds: [10],
      });

      // QuickCopy may not be available; check fallback generation
      expect(result.success).to.be.true;
      expect(result.bibtex).to.include("@article");
      expect(result.bibtex).to.include("Test Paper Title");
    });

    it("should return error for empty item IDs", async () => {
      const handlers = await getHandlers();
      const result = await handlers.exportBibtex({
        itemIds: [],
      });

      expect(result.success).to.be.false;
      expect(result.error).to.include("No valid item IDs");
    });

    it("should parse comma-separated string itemIds", async () => {
      const item = createMockItem({ id: 10, title: "Paper A", date: "2024" });
      (item as any).getCreators = () => [
        { creatorTypeID: 1, firstName: "Alice", lastName: "Lee" },
      ];
      mockItems.set(10, item);

      const handlers = await getHandlers();
      const result = await handlers.exportBibtex({
        itemIds: "10",
      });

      expect(result.success).to.be.true;
      expect(result.bibtex).to.include("@article");
    });
  });

  // ── generateBibliography ───────────────────────────────────

  describe("generateBibliography", () => {
    it("should return error for empty item IDs", async () => {
      const handlers = await getHandlers();
      const result = await handlers.generateBibliography({
        itemIds: [],
      });

      expect(result.success).to.be.false;
    });
  });

  // ── formatCitation ──────────────────────────────────────────

  describe("formatCitation", () => {
    it("should return error when CiteManager fails", async () => {
      const handlers = await getHandlers();
      const result = await handlers.formatCitation({
        itemId: 10,
      });

      // CiteManager module may not exist, so it returns success: false
      expect(result.success).to.be.false;
    });
  });
});
