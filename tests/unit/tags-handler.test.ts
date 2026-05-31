/**
 * Unit tests for tags skill handler
 *
 * Covers: updateTags with add/remove/set actions, single vs batch items,
 * nonexistent item handling, return format validation.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/tags";
import { createMockItem, setupHandlerTest } from "../helpers/handler-mock-factory";

describe("tags handler", () => {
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

  describe("add action", () => {
    it("should add tags to a single item", async () => {
      const item = createMockItem({ id: 1, tags: ["existing"] });
      mockItems.set(1, item);

      const result = await handlers.updateTags({
        itemIds: [1],
        action: "add",
        tags: ["new-tag", "another"],
      });

      expect(result.success).to.be.true;
      expect(result.allTags).to.include("existing");
      expect(result.allTags).to.include("new-tag");
      expect(result.allTags).to.include("another");
    });

    it("should not duplicate existing tags", async () => {
      const item = createMockItem({ id: 1, tags: ["existing"] });
      mockItems.set(1, item);

      await handlers.updateTags({
        itemIds: [1],
        action: "add",
        tags: ["existing"],
      });

      const tags = item.getTags();
      expect(tags).to.have.length(1);
    });
  });

  describe("remove action", () => {
    it("should remove tags from a single item", async () => {
      const item = createMockItem({ id: 1, tags: ["keep", "remove-me"] });
      mockItems.set(1, item);

      await handlers.updateTags({
        itemIds: [1],
        action: "remove",
        tags: ["remove-me"],
      });

      const tags = item.getTags().map((t: any) => t.tag);
      expect(tags).to.include("keep");
      expect(tags).to.not.include("remove-me");
    });

    it("should not error when removing non-existent tag", async () => {
      const item = createMockItem({ id: 1, tags: ["existing"] });
      mockItems.set(1, item);

      const result = await handlers.updateTags({
        itemIds: [1],
        action: "remove",
        tags: ["nonexistent"],
      });

      expect(result.success).to.be.true;
    });
  });

  describe("set action", () => {
    it("should replace all tags", async () => {
      const item = createMockItem({ id: 1, tags: ["old-1", "old-2", "old-3"] });
      mockItems.set(1, item);

      await handlers.updateTags({
        itemIds: [1],
        action: "set",
        tags: ["new-1", "new-2"],
      });

      const tags = item.getTags().map((t: any) => t.tag);
      // Source code removes all existing then adds new ones
      expect(tags).to.have.members(["new-1", "new-2"]);
    });

    it("should handle set with empty tags", async () => {
      const item = createMockItem({ id: 1, tags: ["tag1"] });
      mockItems.set(1, item);

      await handlers.updateTags({
        itemIds: [1],
        action: "set",
        tags: [],
      });

      const tags = item.getTags();
      expect(tags).to.have.length(0);
    });
  });

  describe("nonexistent item", () => {
    it("should return error for nonexistent item", async () => {
      const result = await handlers.updateTags({
        itemIds: [999],
        action: "add",
        tags: ["tag"],
      });

      expect(result.total).to.equal(1);
      expect(result.failed).to.equal(1);
      expect(result.results[0].error).to.equal("Item not found");
    });
  });

  describe("batch operations", () => {
    it("should handle multiple items", async () => {
      mockItems.set(1, createMockItem({ id: 1 }));
      mockItems.set(2, createMockItem({ id: 2 }));
      mockItems.set(3, createMockItem({ id: 3 }));

      const result = await handlers.updateTags({
        itemIds: [1, 2, 3],
        action: "add",
        tags: ["common"],
      });

      expect(result.total).to.equal(3);
      expect(result.succeeded).to.equal(3);
      expect(result.failed).to.equal(0);
    });

    it("should report partial failures in batch", async () => {
      mockItems.set(1, createMockItem({ id: 1 }));
      // 999 is not in mockItems

      const result = await handlers.updateTags({
        itemIds: [1, 999],
        action: "add",
        tags: ["tag"],
      });

      expect(result.total).to.equal(2);
      expect(result.succeeded).to.equal(1);
      expect(result.failed).to.equal(1);
    });
  });

  describe("return format", () => {
    it("should return single-item format for one item", async () => {
      mockItems.set(1, createMockItem({ id: 1, tags: ["existing"] }));

      const result = await handlers.updateTags({
        itemIds: [1],
        action: "add",
        tags: ["new"],
      });

      expect(result.id).to.equal(1);
      expect(result.success).to.be.true;
      expect(result.allTags).to.include("existing");
      expect(result.allTags).to.include("new");
    });

    it("should return batch format for multiple items", async () => {
      mockItems.set(1, createMockItem({ id: 1 }));
      mockItems.set(2, createMockItem({ id: 2 }));

      const result = await handlers.updateTags({
        itemIds: [1, 2],
        action: "add",
        tags: ["tag"],
      });

      expect(result.total).to.equal(2);
      expect(result.succeeded).to.equal(2);
      expect(result.results).to.be.an("array").with.length(2);
    });
  });
});
