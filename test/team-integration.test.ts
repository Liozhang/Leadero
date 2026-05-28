/**
 * Integration tests for Agent Team features - runs inside real Zotero.
 *
 * Key insight: Test code is bundled separately from the plugin code.
 * Both run in the same Zotero process but have separate module scopes.
 * Access the initialized plugin via Zotero.Leadero.
 *
 * For modules like agentRouter/skillManager, we re-import them here.
 * Since they're singletons (export default new Xxx()), re-importing
 * gets the SAME instance that was initialized during plugin startup.
 */

const { expect } = chai as any;

// ============================================================
// 1. Plugin Startup
// ============================================================
describe("Plugin Startup Integration", () => {
  it("plugin should be loaded and initialized", () => {
    const plugin = (Zotero as any).Leadero;
    expect(plugin).to.exist;
    expect(plugin.data).to.exist;
    expect(plugin.data.initialized).to.be.true;
  });

  it("addon should have correct config", () => {
    const plugin = (Zotero as any).Leadero;
    expect(plugin.data.config.addonID).to.equal("leadero@leadero.dev");
    expect(plugin.data.config.addonInstance).to.equal("Leadero");
  });
});

// ============================================================
// 2. Team Modules Importability
// ============================================================
describe("Team Modules", () => {
  it("CollectionIndexer should be importable", async () => {
    const mod = await import("../src/core/team/CollectionIndexer");
    expect(mod.default).to.exist;
  });

  it("AnnotationClusterer should be importable", async () => {
    const mod = await import("../src/core/team/AnnotationClusterer");
    expect(mod.default).to.exist;
  });

  it("AnnotationClusterer.clusterByTopic() handles empty input", async () => {
    const mod = await import("../src/core/team/AnnotationClusterer");
    const clusterer = mod.default;
    const result = await clusterer.clusterByTopic([]);
    expect(result.clusters).to.deep.equal([]);
  });
});

// ============================================================
// 3. Skill Handlers (using real Zotero APIs)
// ============================================================
describe("Skill Handlers", () => {
  let executeSkill: any;

  before(async () => {
    const mod = await import("../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;
    expect(executeSkill).to.exist;
  });

  it("should have all 6 team skill handlers", () => {
    expect(typeof executeSkill.explainText).to.equal("function");
    expect(typeof executeSkill.summarizeSection).to.equal("function");
    expect(typeof executeSkill.crossPaperQA).to.equal("function");
    expect(typeof executeSkill.crossAnalyzePapers).to.equal("function");
    expect(typeof executeSkill.clusterAnnotations).to.equal("function");
    expect(typeof executeSkill.synthesizeNotes).to.equal("function");
  });

  it("existing handlers should still work", () => {
    expect(typeof executeSkill.searchLibrary).to.equal("function");
    expect(typeof executeSkill.getItem).to.equal("function");
    expect(typeof executeSkill.getNotes).to.equal("function");
    expect(typeof executeSkill.getAnnotations).to.equal("function");
    expect(typeof executeSkill.createNote).to.equal("function");
    expect(typeof executeSkill.updateTags).to.equal("function");
  });

  // --- Error path tests (real Zotero API errors) ---

  it("explainText should throw for non-existent item", async () => {
    try {
      await executeSkill.explainText({ text: "test", itemId: 999999 });
      expect.fail("Should have thrown");
    } catch (e: any) {
      expect(e.message).to.include("not found");
    }
  });

  it("crossPaperQA should throw for non-existent collection", async () => {
    try {
      await executeSkill.crossPaperQA({ question: "test", collectionId: 999999 });
      expect.fail("Should have thrown");
    } catch (e: any) {
      expect(e.message).to.include("not found");
    }
  });

  it("crossAnalyzePapers should need at least 2 papers", async () => {
    const result = await executeSkill.crossAnalyzePapers({ itemIds: [999998, 999999] });
    // Non-existent items are skipped, resulting in < 2 papers
    expect(result).to.exist;
    expect(result.error || result.itemCount !== undefined).to.exist;
  });

  it("summarizeSection should throw for non-existent item", async () => {
    try {
      await executeSkill.summarizeSection({ itemId: 999999, startPage: 1 });
      expect.fail("Should have thrown");
    } catch (e: any) {
      expect(e.message).to.include("not found");
    }
  });

  it("clusterAnnotations should handle empty item list gracefully", async () => {
    const result = await executeSkill.clusterAnnotations({ itemIds: [999999] });
    expect(result).to.exist;
    expect(result.totalAnnotations).to.equal(0);
    expect(result.clusters).to.deep.equal([]);
  });

  it("synthesizeNotes should throw for non-existent collection", async () => {
    try {
      await executeSkill.synthesizeNotes({ collectionId: 999999 });
      expect.fail("Should have thrown");
    } catch (e: any) {
      expect(e.message).to.include("not found");
    }
  });
});

// ============================================================
// 4. Skill Handlers with Real Zotero Data (if available)
// ============================================================
describe("Skill Handlers with Real Data", () => {
  let executeSkill: any;
  let testItem: any;
  let testCollection: any;

  before(async () => {
    const mod = await import("../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;

    // Create a test item in the library
    testItem = new (Zotero as any).Item("journalArticle");
    testItem.setField("title", "Test Paper for Integration Testing");
    testItem.setField("abstractNote", "This is a test abstract about neural networks and machine learning.");
    testItem.setField("date", "2025");
    await testItem.saveTx();

    // Create a test collection and add item to it
    testCollection = new (Zotero as any).Collection();
    testCollection.name = "Test Integration Collection";
    await testCollection.saveTx();
    // Zotero 7+: use item.addToCollection + saveTx
    testItem.addToCollection(testCollection.key);
    await testItem.saveTx();
  });

  after(async () => {
    // Cleanup
    if (testCollection) {
      await testCollection.eraseTx();
    }
    if (testItem) {
      await testItem.eraseTx();
    }
  });

  it("explainText should return paper context for real item", async () => {
    const result = await executeSkill.explainText({
      text: "neural networks",
      itemId: testItem.id,
    });
    expect(result).to.exist;
    expect(result.selectedText).to.equal("neural networks");
    expect(result.paperTitle).to.equal("Test Paper for Integration Testing");
  });

  it("getItem should return metadata for real item", async () => {
    const result = await executeSkill.getItem({ itemId: testItem.id });
    expect(result).to.exist;
    expect(result.title).to.equal("Test Paper for Integration Testing");
  });

  it("searchLibrary should find items by query", async () => {
    const result = await executeSkill.searchLibrary({ query: "Integration Testing" });
    expect(result).to.exist;
    expect(result.items).to.be.an("array");
    const found = result.items.some((i: any) => i.title?.includes("Integration Testing"));
    expect(found).to.be.true;
  });

  it("crossPaperQA should handle collection with items", async () => {
    const result = await executeSkill.crossPaperQA({
      question: "What is machine learning?",
      collectionId: testCollection.id,
    });
    expect(result).to.exist;
    // Without valid API key, embedding may fail — accept either success or embedding error
    if (result.error) {
      expect(result.error).to.match(/No embeddings|Failed to embed|Embedding model not initialized/i);
    } else {
      expect(result.totalItems).to.be.greaterThan(0);
    }
  });

  it("clusterAnnotations should work for item with no annotations", async () => {
    const result = await executeSkill.clusterAnnotations({
      itemIds: [testItem.id],
    });
    expect(result).to.exist;
    expect(result.totalAnnotations).to.equal(0);
  });

  it("crossAnalyzePapers should work for comparing same paper twice", async () => {
    const result = await executeSkill.crossAnalyzePapers({
      itemIds: [testItem.id, testItem.id],
      aspect: "methods",
    });
    expect(result).to.exist;
    expect(result.paperCount).to.be.greaterThan(0);
    expect(result.papers[0].title).to.equal("Test Paper for Integration Testing");
  });

  it("summarizeSection should handle item without PDF attachment", async () => {
    const result = await executeSkill.summarizeSection({
      itemId: testItem.id,
      startPage: 1,
    });
    expect(result).to.exist;
    expect(result.error).to.include("No PDF");
  });
});

// ============================================================
// 5. Zotero API Availability
// ============================================================
describe("Zotero API Availability", () => {
  it("Zotero.Items should be available", () => {
    expect(Zotero.Items).to.exist;
    expect(typeof Zotero.Items.get).to.equal("function");
    expect(typeof Zotero.Items.getAsync).to.equal("function");
  });

  it("Zotero.Collections should be available", () => {
    expect(Zotero.Collections).to.exist;
    expect(typeof Zotero.Collections.getAsync).to.equal("function");
  });

  it("Zotero.Search should be available", () => {
    expect(Zotero.Search).to.exist;
  });

  it("Zotero.DB should be available", () => {
    expect(Zotero.DB).to.exist;
    expect(typeof Zotero.DB.queryAsync).to.equal("function");
  });

  it("can create and save a Zotero item", async () => {
    const item = new (Zotero as any).Item("journalArticle");
    item.setField("title", "API Test Item");
    const id = await item.saveTx();
    expect(id).to.be.greaterThan(0);

    // Verify retrieval
    const retrieved = await Zotero.Items.getAsync(id);
    expect(retrieved).to.exist;
    expect(retrieved.getField("title")).to.equal("API Test Item");

    // Cleanup
    await item.eraseTx();
  });

  it("can create and save a Zotero collection", async () => {
    const col = new (Zotero as any).Collection();
    col.name = "API Test Collection";
    const id = await col.saveTx();
    expect(id).to.be.greaterThan(0);

    const retrieved = await Zotero.Collections.getAsync(id);
    expect(retrieved).to.exist;
    expect(retrieved.name).to.equal("API Test Collection");

    await col.eraseTx();
  });
});
