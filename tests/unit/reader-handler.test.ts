/**
 * Unit tests for reader skill handlers.
 *
 * Covers: explainText, summarizeSection, getReadingProgress, updateReadingStatus.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/reader";
import { createMockItem, setupHandlerTest } from "../helpers/handler-mock-factory";

describe("reader handler", () => {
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

  // ── explainText ───────────────────────────────────────────────

  describe("explainText", () => {
    it("should return context with paper metadata and selected text", async () => {
      mockItems.set(1, createMockItem({
        id: 1,
        title: "Deep Learning Paper",
        abstractNote: "Abstract about deep learning",
        firstCreator: "Smith",
        date: "2024",
      }));

      const result = await handlers.explainText({
        text: "convolutional neural networks",
        itemId: 1,
        pageLabel: "5",
      });

      expect(result.paperTitle).to.equal("Deep Learning Paper");
      expect(result.abstractNote).to.equal("Abstract about deep learning");
      expect(result.selectedText).to.equal("convolutional neural networks");
      expect(result.pageLabel).to.equal("5");
      expect(result.nearbyAnnotations).to.be.an("array");
    });

    it("should throw if item not found", async () => {
      try {
        await handlers.explainText({ text: "test", itemId: 999 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should use 'unknown' pageLabel when not provided", async () => {
      mockItems.set(2, createMockItem({ id: 2, title: "Paper" }));

      const result = await handlers.explainText({ text: "some text", itemId: 2 });

      expect(result.pageLabel).to.equal("unknown");
    });
  });

  // ── summarizeSection ──────────────────────────────────────────

  describe("summarizeSection", () => {
    it("should throw if item not found", async () => {
      try {
        await handlers.summarizeSection({ itemId: 999, startPage: 1 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });

    it("should return error when extractPageRange fails", async () => {
      mockItems.set(3, createMockItem({ id: 3, title: "Test Paper" }));

      // Mock the dynamic import to return a failing extractPageRange
      const origImport = handlers.summarizeSection;
      // The handler uses dynamic import for extractPageRange, which will fail in test env
      // Just verify the handler doesn't crash
      const result = await handlers.summarizeSection({ itemId: 3, startPage: 1 });
      // Result will contain error since pdf-text-extractor is not available
      expect(result).to.have.property("error");
    });
  });

  // ── getReadingProgress ────────────────────────────────────────

  describe("getReadingProgress", () => {
    it("should return unread status for item without entry", async () => {
      mockItems.set(10, createMockItem({ id: 10, title: "Unread Paper" }));

      const result = await handlers.getReadingProgress({ itemId: 10 });

      expect(result.itemId).to.equal(10);
      expect(result.status).to.equal("unread");
      expect(result.progress).to.equal(0);
      expect(result.title).to.equal("Unread Paper");
    });

    it("should return library stats when no itemId provided", async () => {
      const result = await handlers.getReadingProgress({});

      expect(result).to.have.property("entries");
      expect(result.entries).to.be.an("array");
    });
  });

  // ── updateReadingStatus ───────────────────────────────────────

  describe("updateReadingStatus", () => {
    it("should return updated confirmation", async () => {
      const result = await handlers.updateReadingStatus({
        itemId: 20,
        status: "reading",
        currentPage: 5,
      });

      expect(result.itemId).to.equal(20);
      expect(result.updated).to.be.true;
    });

    it("should handle status-only update", async () => {
      const result = await handlers.updateReadingStatus({
        itemId: 21,
        status: "completed",
      });

      expect(result.updated).to.be.true;
    });

    it("should handle priority update", async () => {
      const result = await handlers.updateReadingStatus({
        itemId: 22,
        priority: 3,
      });

      expect(result.updated).to.be.true;
    });
  });
});
