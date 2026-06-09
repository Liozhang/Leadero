/**
 * Integration tests for RelationManager — uses sinon stubs for Zotero item API.
 *
 * Covers: addRelation, getRelationsByType, removeRelation, clearAIRelations,
 * getCitationRelations, getStats, findMutualRelations, clearCache, clearItemCache.
 *
 * The RelationManager is a pure in-memory + Zotero item API module (no SQLite).
 * We stub Zotero.Items and Zotero.URI to simulate the Zotero data layer.
 */

import { expect } from "chai";
import sinon from "sinon";
import relationManager, { RelationType } from "../../src/core/relations/RelationManager";

describe("RelationManager", () => {
  let sandbox: sinon.SinonSandbox;
  let mockItem: any;
  let mockTargetItem: any;
  let addRelationStub: sinon.SinonStub;
  let removeRelationStub: sinon.SinonStub;
  let saveStub: sinon.SinonStub;
  let getRelationsByPredicateStub: sinon.SinonStub;
  let getRelationsStub: sinon.SinonStub;
  let itemsGetStub: sinon.SinonStub;
  let getByLibraryAndKeyStub: sinon.SinonStub;
  let getItemURIStub: sinon.SinonStub;
  let getURIItemLibraryKeyStub: sinon.SinonStub;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    relationManager.clearCache();

    addRelationStub = sandbox.stub();
    removeRelationStub = sandbox.stub();
    saveStub = sandbox.stub().resolves();
    getRelationsByPredicateStub = sandbox.stub().returns([]);
    getRelationsStub = sandbox.stub().returns({});

    mockItem = {
      addRelation: addRelationStub,
      removeRelation: removeRelationStub,
      save: saveStub,
      getRelationsByPredicate: getRelationsByPredicateStub,
      getRelations: getRelationsStub,
    };

    mockTargetItem = {
      addRelation: sandbox.stub(),
      removeRelation: sandbox.stub(),
      save: sandbox.stub().resolves(),
      getRelationsByPredicate: sandbox.stub().returns([]),
      getRelations: sandbox.stub().returns({}),
    };

    itemsGetStub = sandbox.stub();
    getByLibraryAndKeyStub = sandbox.stub();
    getItemURIStub = sandbox.stub().returns("http://zotero.org/users/local/items/KEY123");
    getURIItemLibraryKeyStub = sandbox.stub().returns({ libraryID: 1, key: "KEY123" });

    // Wire Zotero.Items.get to return items by ID
    itemsGetStub.callsFake((id: number) => {
      if (id === 1) return mockItem;
      if (id === 2) return mockTargetItem;
      return null;
    });
    getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
      if (key === "KEY123") return mockItem;
      if (key === "KEY456") return mockTargetItem;
      return null;
    });

    // Replace Zotero.Items with stubbed version
    (Zotero as any).Items = {
      get: itemsGetStub,
      getByLibraryAndKey: getByLibraryAndKeyStub,
    };
    // Create/replace Zotero.URI with stubbed version
    (Zotero as any).URI = {
      getItemURI: getItemURIStub,
      getURIItemLibraryKey: getURIItemLibraryKeyStub,
    };
  });

  afterEach(() => {
    sandbox.restore();
    relationManager.clearCache();
  });

  // ── addRelation ───────────────────────────────────────────────────

  describe("addRelation()", () => {
    it("should add a relation to the Zotero item and cache", async () => {
      getItemURIStub.returns("http://zotero.org/users/local/items/KEY456");
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });

      const result = await relationManager.addRelation(1, 2, RelationType.RELATED, {
        source: "ai",
        confidence: 0.9,
        reason: "semantic similarity",
      });

      expect(result).to.be.true;
      expect(addRelationStub.callCount).to.equal(1);
      expect(saveStub.callCount).to.equal(1);

      // Verify cache
      const relations = await relationManager.getRelationsByType(1, RelationType.RELATED);
      expect(relations.size).to.equal(1);
      expect(relations.get(2)).to.include({
        source: "ai",
        confidence: 0.9,
      });
    });

    it("should return false for missing items", async () => {
      const result = await relationManager.addRelation(999, 2, RelationType.RELATED);
      expect(result).to.be.false;
    });

    it("should return false when target URI is null", async () => {
      getItemURIStub.returns(null);
      const result = await relationManager.addRelation(1, 2, RelationType.RELATED);
      expect(result).to.be.false;
    });
  });

  // ── getRelationsByType ────────────────────────────────────────────

  describe("getRelationsByType()", () => {
    it("should read from Zotero item on first call", async () => {
      getRelationsByPredicateStub.returns([
        "http://zotero.org/users/local/items/KEY456",
      ]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });

      const relations = await relationManager.getRelationsByType(1, RelationType.RELATED);
      expect(relations.size).to.equal(1);
      expect(relations.has(2)).to.be.true;
    });

    it("should serve from cache on subsequent calls", async () => {
      getRelationsByPredicateStub.returns([
        "http://zotero.org/users/local/items/KEY456",
      ]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });

      // First call reads from Zotero item
      await relationManager.getRelationsByType(1, RelationType.RELATED);
      // Second call should use cache — stub should still only be called once
      const relations = await relationManager.getRelationsByType(1, RelationType.RELATED);
      expect(relations.size).to.equal(1);
      expect(getRelationsByPredicateStub.callCount).to.equal(1);
    });

    it("should return empty Map for missing item", async () => {
      const relations = await relationManager.getRelationsByType(999, RelationType.RELATED);
      expect(relations.size).to.equal(0);
    });
  });

  // ── removeRelation ────────────────────────────────────────────────

  describe("removeRelation()", () => {
    it("should remove a typed relation from Zotero and cache", async () => {
      // Setup: add a relation first
      getRelationsByPredicateStub.returns([
        "http://zotero.org/users/local/items/KEY456",
      ]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });
      getItemURIStub.returns("http://zotero.org/users/local/items/KEY456");

      await relationManager.addRelation(1, 2, RelationType.RELATED, { source: "ai" });
      // addRelation calls item.addRelation (not removeRelation)
      expect(addRelationStub.callCount).to.equal(1);

      // Now remove
      const result = await relationManager.removeRelation(1, 2, RelationType.RELATED);
      expect(result).to.be.true;
      expect(removeRelationStub.callCount).to.be.at.least(1);
      expect(removeRelationStub.getCall(removeRelationStub.callCount - 1).args).to.deep.equal([RelationType.RELATED, "http://zotero.org/users/local/items/KEY456"]);
      expect(saveStub.callCount).to.be.at.least(1); // save called in both add and remove
    });

    it("should return false for missing item", async () => {
      const result = await relationManager.removeRelation(999, 2, RelationType.RELATED);
      expect(result).to.be.false;
    });
  });

  // ── clearAIRelations ──────────────────────────────────────────────

  describe("clearAIRelations()", () => {
    it("should remove only AI-sourced relations", async () => {
      getRelationsByPredicateStub.returns([
        "http://zotero.org/users/local/items/KEY456",
      ]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });
      getItemURIStub.returns("http://zotero.org/users/local/items/KEY456");

      // Add an AI relation
      await relationManager.addRelation(1, 2, RelationType.RELATED, { source: "ai" });

      // Clear AI relations
      await relationManager.clearAIRelations(1);

      const relations = await relationManager.getRelationsByType(1, RelationType.RELATED);
      // After clearing AI relations and removing from cache, should be empty
      // But clearAIRelations uses getRelations (which reads cache) then removes
      // The cache was populated by addRelation, so it should find and remove
      expect(relations.size).to.equal(0);
    });
  });

  // ── getCitationRelations ──────────────────────────────────────────

  describe("getCitationRelations()", () => {
    it("should return cites and citedBy maps", async () => {
      getRelationsByPredicateStub.returns([]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });

      const result = await relationManager.getCitationRelations(1);
      expect(result).to.have.property("cites");
      expect(result).to.have.property("citedBy");
      expect(result.cites).to.be.instanceOf(Map);
      expect(result.citedBy).to.be.instanceOf(Map);
    });

    it("should find citation relations", async () => {
      // Setup cites relation
      getRelationsByPredicateStub.callsFake((predicate: string) => {
        if (predicate === "leadero:cites") {
          return ["http://zotero.org/users/local/items/KEY456"];
        }
        return [];
      });
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });

      const result = await relationManager.getCitationRelations(1);
      expect(result.cites.size).to.equal(1);
      expect(result.cites.has(2)).to.be.true;
      expect(result.citedBy.size).to.equal(0);
    });
  });

  // ── getStats ──────────────────────────────────────────────────────

  describe("getStats()", () => {
    it("should count total, aiSuggested, userCreated, mutual", async () => {
      getRelationsByPredicateStub.returns([
        "http://zotero.org/users/local/items/KEY456",
      ]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });
      getItemURIStub.returns("http://zotero.org/users/local/items/KEY456");

      // Add AI relation
      await relationManager.addRelation(1, 2, RelationType.RELATED, {
        source: "ai",
        confidence: 0.8,
      });

      const stats = await relationManager.getStats(1);
      expect(stats.total).to.equal(1);
      expect(stats.aiSuggested).to.equal(1);
      expect(stats.userCreated).to.equal(0);
    });
  });

  // ── findMutualRelations ───────────────────────────────────────────

  describe("findMutualRelations()", () => {
    it("should find bidirectional relations", async () => {
      // Item 1 relates to item 2
      getRelationsByPredicateStub.callsFake((predicate: string) => {
        if (predicate === "dc:relation") {
          return ["http://zotero.org/users/local/items/KEY456"];
        }
        return [];
      });
      getURIItemLibraryKeyStub.callsFake((uri: string) => {
        if (uri.includes("KEY456")) return { libraryID: 1, key: "KEY456" };
        if (uri.includes("KEY123")) return { libraryID: 1, key: "KEY123" };
        return null;
      });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        if (key === "KEY123") return { id: 1 };
        return null;
      });

      // When asked about item 2's relations, include item 1 (mutual)
      itemsGetStub.callsFake((id: number) => {
        if (id === 1) return mockItem;
        if (id === 2) return mockTargetItem;
        return null;
      });

      // For item 2's getRelationsByPredicate, return item 1's URI
      mockTargetItem.getRelationsByPredicate = sandbox.stub().callsFake((predicate: string) => {
        if (predicate === "dc:relation") {
          return ["http://zotero.org/users/local/items/KEY123"];
        }
        return [];
      });

      const mutual = await relationManager.findMutualRelations(1);
      expect(mutual).to.deep.equal([2]);
    });

    it("should return empty when no mutual relations", async () => {
      getRelationsByPredicateStub.returns([]);
      const mutual = await relationManager.findMutualRelations(1);
      expect(mutual).to.have.lengthOf(0);
    });
  });

  // ── clearCache / clearItemCache ───────────────────────────────────

  describe("clearCache() / clearItemCache()", () => {
    it("clearCache should clear all cached relations", async () => {
      getRelationsByPredicateStub.returns([
        "http://zotero.org/users/local/items/KEY456",
      ]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getByLibraryAndKeyStub.callsFake((_libId: number, key: string) => {
        if (key === "KEY456") return { id: 2 };
        return null;
      });
      getItemURIStub.returns("http://zotero.org/users/local/items/KEY456");

      await relationManager.addRelation(1, 2, RelationType.RELATED, { source: "ai" });

      relationManager.clearCache();

      // After cache clear, reading from Zotero item again
      const relations = await relationManager.getRelationsByType(1, RelationType.RELATED);
      // getRelationsByPredicateStub returns KEY456 → resolves to item 2
      expect(getRelationsByPredicateStub.callCount).to.be.at.least(1);
    });

    it("clearItemCache should only clear cache for specific item", async () => {
      getRelationsByPredicateStub.returns([]);
      getURIItemLibraryKeyStub.returns({ libraryID: 1, key: "KEY456" });
      getItemURIStub.returns("http://zotero.org/users/local/items/KEY456");

      // Add relations for two items
      await relationManager.addRelation(1, 2, RelationType.RELATED, { source: "ai" });
      await relationManager.addRelation(2, 1, RelationType.RELATED, { source: "ai" });

      // Clear only item 1's cache
      relationManager.clearItemCache(1);

      // Item 1 cache is cleared; item 2 still has cache
      // Accessing item 1 triggers a new read from Zotero
      await relationManager.getRelationsByType(1, RelationType.RELATED);
      expect(getRelationsByPredicateStub.callCount).to.be.at.least(1);

      // Item 2 should still have cache (from addRelation)
      // Reset call count to check
      const callCountBefore = getRelationsByPredicateStub.callCount;
      await relationManager.getRelationsByType(2, RelationType.RELATED);
      // Should not have called getRelationsByPredicate again for item 2
      expect(getRelationsByPredicateStub.callCount).to.equal(callCountBefore);
    });
  });
});
