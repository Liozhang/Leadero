/**
 * Unit tests for batch skill handlers.
 *
 * Covers: batchUpdateItemFields, batchNormalizeMetadata,
 * batchCheckAttachments, batchReplaceField.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/batch";
import {
  createMockItem,
  createMockCollection,
  setupHandlerTest,
} from "../helpers/handler-mock-factory";

describe("batch handler", () => {
  let sandbox: sinon.SinonSandbox;
  let mockItems: Map<number, any>;
  let mockCollections: Map<number, any>;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const setup = setupHandlerTest(sandbox);
    mockItems = setup.mockItems;
    mockCollections = setup.mockCollections;
  });

  afterEach(() => {
    sandbox.restore();
  });

  // ── batchUpdateItemFields ─────────────────────────────────────

  describe("batchUpdateItemFields", () => {
    it("should update valid fields on multiple items", async () => {
      mockItems.set(1, createMockItem({ id: 1, title: "Old Title" }));
      mockItems.set(2, createMockItem({ id: 2, title: "Another Title" }));

      const result = await handlers.batchUpdateItemFields({
        updates: [
          { itemId: 1, field: "title", value: "New Title" },
          { itemId: 2, field: "DOI", value: "10.1234/test" },
        ],
      });

      expect(result.total).to.equal(2);
      expect(result.succeeded).to.equal(2);
      expect(result.failed).to.equal(0);
      expect(result.results[0].success).to.be.true;
      expect(result.results[0].value).to.equal("New Title");
    });

    it("should reject invalid fields", async () => {
      mockItems.set(3, createMockItem({ id: 3 }));

      const result = await handlers.batchUpdateItemFields({
        updates: [
          { itemId: 3, field: "invalidField", value: "test" },
        ],
      });

      expect(result.succeeded).to.equal(0);
      expect(result.failed).to.equal(1);
      expect(result.results[0].error).to.include("Invalid field");
    });

    it("should report item not found", async () => {
      const result = await handlers.batchUpdateItemFields({
        updates: [
          { itemId: 999, field: "title", value: "test" },
        ],
      });

      expect(result.results[0].success).to.be.false;
      expect(result.results[0].error).to.include("not found");
    });
  });

  // ── batchNormalizeMetadata ────────────────────────────────────

  describe("batchNormalizeMetadata", () => {
    it("should apply default normalization rules", async () => {
      mockItems.set(10, createMockItem({
        id: 10,
        title: "  Whitespace Title  ",
        fields: { DOI: "https://doi.org/10.1234/test" },
      }));

      const result = await handlers.batchNormalizeMetadata({
        itemIds: [10],
      });

      expect(result.total).to.equal(1);
      expect(result.succeeded).to.equal(1);
      expect(result.results[0].success).to.be.true;
      expect(result.results[0].changes.length).to.be.at.least(1);
    });

    it("should apply custom rules", async () => {
      mockItems.set(11, createMockItem({
        id: 11,
        title: "  Trim me  ",
      }));

      const result = await handlers.batchNormalizeMetadata({
        itemIds: [11],
        rules: [{ field: "title", operation: "trim-whitespace" }],
      });

      expect(result.succeeded).to.equal(1);
      expect(result.results[0].changes).to.include("title: trim-whitespace");
    });

    it("should skip invalid fields in custom rules", async () => {
      mockItems.set(12, createMockItem({ id: 12 }));

      const result = await handlers.batchNormalizeMetadata({
        itemIds: [12],
        rules: [{ field: "nonexistentField", operation: "trim-whitespace" }],
      });

      expect(result.succeeded).to.equal(1);
      expect(result.results[0].changes).to.have.length(0);
    });

    it("should report item not found", async () => {
      const result = await handlers.batchNormalizeMetadata({
        itemIds: [888],
      });

      expect(result.results[0].success).to.be.false;
      expect(result.results[0].error).to.include("not found");
    });
  });

  // ── batchCheckAttachments ─────────────────────────────────────

  describe("batchCheckAttachments", () => {
    it("should scan items in a collection", async () => {
      const childItem = createMockItem({ id: 50, attachmentIds: [51] });
      mockItems.set(50, childItem);
      mockCollections.set(100, createMockCollection({
        id: 100,
        childItemIds: [50],
      }));

      const attItem = createMockItem({
        id: 51,
        itemType: "attachment",
        isPDF: true,
      });
      // Mock attachment-specific properties
      (attItem as any).attachmentContentType = "application/pdf";
      (attItem as any).getFilePathAsync = async () => "/path/to/file.pdf";
      mockItems.set(51, attItem);

      const result = await handlers.batchCheckAttachments({
        collectionId: 100,
      });

      expect(result).to.have.property("total");
      expect(result).to.have.property("issues");
      expect(result).to.have.property("problemItems");
    });

    it("should throw if collection not found", async () => {
      try {
        await handlers.batchCheckAttachments({ collectionId: 999 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });
  });

  // ── batchReplaceField ─────────────────────────────────────────

  describe("batchReplaceField", () => {
    it("should replace text in a field case-insensitively", async () => {
      mockItems.set(60, createMockItem({ id: 60, title: "Machine Learning Methods" }));

      const result = await handlers.batchReplaceField({
        itemIds: [60],
        field: "title",
        search: "machine",
        replace: "Deep",
      });

      expect(result.succeeded).to.equal(1);
      expect(result.changed).to.equal(1);
      expect(result.results[0].newValue).to.equal("Deep Learning Methods");
    });

    it("should replace text case-sensitively when specified", async () => {
      mockItems.set(61, createMockItem({ id: 61, title: "Machine learning Methods" }));

      const result = await handlers.batchReplaceField({
        itemIds: [61],
        field: "title",
        search: "Machine",
        replace: "Deep",
        caseSensitive: true,
      });

      expect(result.changed).to.equal(1);
    });

    it("should return unchanged for non-matching items", async () => {
      mockItems.set(62, createMockItem({ id: 62, title: "Physics Paper" }));

      const result = await handlers.batchReplaceField({
        itemIds: [62],
        field: "title",
        search: "chemistry",
        replace: "biology",
      });

      expect(result.results[0].changed).to.be.false;
    });

    it("should reject invalid field", async () => {
      const result = await handlers.batchReplaceField({
        itemIds: [63],
        field: "invalid",
        search: "a",
        replace: "b",
      });

      expect(result.error).to.include("Invalid field");
    });
  });
});
