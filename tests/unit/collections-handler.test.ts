/**
 * Unit tests for collections skill handler
 *
 * Covers: createCollection, addToCollection, getCollections,
 * removeFromCollection, deleteCollection.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";
import handlers from "../../src/core/skill/builtin/handlers/collections";
import { createMockCollection, setupHandlerTest } from "../helpers/handler-mock-factory";

describe("collections handler", () => {
  let sandbox: sinon.SinonSandbox;
  let mockCollections: Map<number, any>;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    const setup = setupHandlerTest(sandbox);
    mockCollections = setup.mockCollections;
  });

  afterEach(() => {
    sandbox.restore();
  });

  describe("createCollection", () => {
    it("should create a collection with name", async () => {
      const result = await handlers.createCollection({ name: "My Papers" });

      expect(result.success).to.be.true;
      expect(result.name).to.equal("My Papers");
      expect(result.id).to.be.a("number");
    });

    it("should set parentID when parentCollectionId provided", async () => {
      const parent = createMockCollection({ id: 50, name: "Parent" });
      mockCollections.set(50, parent);

      const result = await handlers.createCollection({
        name: "Child",
        parentCollectionId: 50,
      });

      expect(result.success).to.be.true;
      expect(result.name).to.equal("Child");
    });
  });

  describe("addToCollection", () => {
    it("should add items to a collection", async () => {
      const collection = createMockCollection({ id: 1, name: "Test" });
      mockCollections.set(1, collection);

      const result = await handlers.addToCollection({
        itemIds: [10, 20],
        collectionId: 1,
      });

      expect(result.success).to.be.true;
      expect(result.total).to.equal(2);
    });

    it("should throw for nonexistent collection", async () => {
      try {
        await handlers.addToCollection({
          itemIds: [10],
          collectionId: 9999,
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });
  });

  describe("getCollections", () => {
    it("should return all collections", async () => {
      const c1 = createMockCollection({ id: 1, name: "Papers" });
      const c2 = createMockCollection({ id: 2, name: "Books" });
      mockCollections.set(1, c1);
      mockCollections.set(2, c2);

      // getCollections queries `SELECT collectionID FROM collections WHERE deleted = 0`
      // We need to mock the DB.queryAsync response for this query
      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;
      try {
        zotero.DB.queryAsync = async (sql: string) => {
          if (sql.includes("collections")) {
            return [{ collectionID: 1 }, { collectionID: 2 }];
          }
          return [];
        };

        const result = await handlers.getCollections({});

        expect(result.total).to.equal(2);
        expect(result.collections[0].name).to.equal("Papers");
        expect(result.collections[1].name).to.equal("Books");
      } finally {
        zotero.DB.queryAsync = origQueryAsync;
      }
    });

    it("should include item count when requested", async () => {
      const collection = createMockCollection({
        id: 1,
        name: "Papers",
        childItemIds: [10, 20, 30],
      });
      mockCollections.set(1, collection);

      const zotero = (globalThis as any).Zotero;
      const origQueryAsync = zotero.DB.queryAsync;
      try {
        zotero.DB.queryAsync = async (sql: string) => {
          if (sql.includes("collections")) {
            return [{ collectionID: 1 }];
          }
          return [];
        };

        const result = await handlers.getCollections({ includeItemCount: true });

        expect(result.total).to.equal(1);
        expect(result.collections[0].itemCount).to.equal(3);
      } finally {
        zotero.DB.queryAsync = origQueryAsync;
      }
    });
  });

  describe("removeFromCollection", () => {
    it("should remove items from a collection", async () => {
      const collection = createMockCollection({
        id: 1,
        name: "Test",
        childItemIds: [10, 20],
      });
      mockCollections.set(1, collection);

      const result = await handlers.removeFromCollection({
        itemIds: [10],
        collectionId: 1,
      });

      expect(result.success).to.be.true;
      expect(result.total).to.equal(1);
    });

    it("should throw for nonexistent collection", async () => {
      try {
        await handlers.removeFromCollection({
          itemIds: [10],
          collectionId: 9999,
        });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });
  });

  describe("deleteCollection", () => {
    it("should delete a collection", async () => {
      const collection = createMockCollection({
        id: 1,
        name: "To Delete",
        childItemIds: [10],
      });
      mockCollections.set(1, collection);

      const result = await handlers.deleteCollection({ collectionId: 1 });

      expect(result.success).to.be.true;
      expect(result.name).to.equal("To Delete");
      expect(result.affectedItemCount).to.equal(1);
    });

    it("should throw for nonexistent collection", async () => {
      try {
        await handlers.deleteCollection({ collectionId: 9999 });
        expect.fail("Should have thrown");
      } catch (e: any) {
        expect(e.message).to.include("not found");
      }
    });
  });
});
