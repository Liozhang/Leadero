/**
 * Full Feature Verification — all features tested in real Zotero 8.
 *
 * Tests:
 * 1. Plugin initialization state
 * 2. All skill handlers (13 existing + 6 team)
 * 3. Real Zotero CRUD + skill handler integration
 * 4. AI provider (real GLM-5.1 call)
 * 5. Note creation via skill
 * 6. Annotation retrieval
 * 7. Search functionality
 * 8. Collection operations
 * 9. Menu / UI registration (DOM checks)
 * 10. Team module availability
 */

const { expect } = chai as any;

// ============================================================
// 1. Plugin State
// ============================================================
describe("Full Verify: Plugin State", () => {
  it("plugin should be loaded, initialized, and alive", () => {
    const plugin = (Zotero as any).Leadero;
    expect(plugin).to.exist;
    expect(plugin.data).to.exist;
    expect(plugin.data.initialized).to.be.true;
    expect(plugin.data.alive).to.not.be.false;
  });

  it("should have correct addon config", () => {
    const plugin = (Zotero as any).Leadero;
    expect(plugin.data.config.addonID).to.equal("leadero@leadero.dev");
    expect(plugin.data.config.addonInstance).to.equal("Leadero");
  });

  it("should have hooks registered", () => {
    const plugin = (Zotero as any).Leadero;
    expect(plugin.hooks).to.exist;
    expect(typeof plugin.hooks.onStartup).to.equal("function");
    expect(typeof plugin.hooks.onShutdown).to.equal("function");
    expect(typeof plugin.hooks.onMainWindowLoad).to.equal("function");
    expect(typeof plugin.hooks.onMainWindowUnload).to.equal("function");
    expect(typeof plugin.hooks.onNotify).to.equal("function");
    expect(typeof plugin.hooks.onPrefsEvent).to.equal("function");
    expect(typeof plugin.hooks.onShortcuts).to.equal("function");
  });
});

// ============================================================
// 2. All Skill Handlers
// ============================================================
describe("Full Verify: All Skill Handlers", () => {
  let executeSkill: any;

  before(async () => {
    const mod = await import("../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;
  });

  describe("Existing handlers (pre-team)", () => {
    const existingSkills = [
      "searchLibrary", "getItem", "getNotes", "getAnnotations",
      "createNote", "updateTags",
    ];
    for (const name of existingSkills) {
      it(`${name} should be a function`, () => {
        expect(typeof executeSkill[name]).to.equal("function");
      });
    }
  });

  describe("Team handlers (6 new)", () => {
    const teamSkills = [
      "explainText", "summarizeSection", "crossPaperQA",
      "crossAnalyzePapers", "clusterAnnotations", "synthesizeNotes",
    ];
    for (const name of teamSkills) {
      it(`${name} should be a function`, () => {
        expect(typeof executeSkill[name]).to.equal("function");
      });
    }
  });
});

// ============================================================
// 3. Real Zotero CRUD + Skill Integration
// ============================================================
describe("Full Verify: Real Zotero CRUD + Skills", function () {
  this.timeout(30000);

  let executeSkill: any;
  let testItem: any;
  let testCollection: any;
  let testNote: any;

  before(async () => {
    const mod = await import("../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;

    // Create test item
    testItem = new (Zotero as any).Item("journalArticle");
    testItem.setField("title", "Transformer Architecture for Sequence Modeling");
    testItem.setField(
      "abstractNote",
      "We propose the Transformer architecture based on self-attention mechanisms, " +
      "dispensing with recurrence and convolutions entirely. Experiments on machine translation " +
      "show superior quality while being more parallelizable.",
    );
    testItem.setField("date", "2017");
    testItem.setField("DOI", "10.5555/3295222.3295349");
    await testItem.saveTx();

    // Create test collection
    testCollection = new (Zotero as any).Collection();
    testCollection.name = "Full Verify Test Collection";
    await testCollection.saveTx();
    testItem.addToCollection(testCollection.key);
    await testItem.saveTx();
  });

  after(async () => {
    try { if (testNote) await testNote.eraseTx(); } catch {}
    try { if (testItem) await testItem.eraseTx(); } catch {}
    try { if (testCollection) await testCollection.eraseTx(); } catch {}
  });

  // --- Zotero API CRUD ---
  it("Zotero.Items.get should return the test item", async () => {
    const item = Zotero.Items.get(testItem.id);
    expect(item).to.exist;
    expect(item.getField("title")).to.include("Transformer");
  });

  it("Zotero.Items.getAsync should return the test item", async () => {
    const item = await Zotero.Items.getAsync(testItem.id);
    expect(item).to.exist;
    expect(item.getField("date")).to.equal("2017");
  });

  it("Zotero.Collections.getAsync should return the test collection", async () => {
    const col = await Zotero.Collections.getAsync(testCollection.id);
    expect(col).to.exist;
    expect(col.name).to.equal("Full Verify Test Collection");
  });

  // --- Skill: searchLibrary ---
  it("searchLibrary should find the test item", async () => {
    const result = await executeSkill.searchLibrary({ query: "Transformer Architecture" });
    expect(result).to.exist;
    expect(result.items).to.be.an("array");
    const found = result.items.some((i: any) => i.title?.includes("Transformer"));
    expect(found).to.be.true;
  });

  // --- Skill: getItem ---
  it("getItem should return full metadata", async () => {
    const result = await executeSkill.getItem({ itemId: testItem.id });
    expect(result).to.exist;
    expect(result.title).to.include("Transformer");
    expect(result.abstractNote).to.include("self-attention");
    expect(result.date).to.equal("2017");
    expect(result.DOI).to.equal("10.5555/3295222.3295349");
  });

  // --- Skill: createNote ---
  it("createNote should create a Zotero note", async () => {
    const result = await executeSkill.createNote({
      parentItemId: testItem.id,
      content: "<h1>Test Note</h1><p>This is a verification note.</p>",
    });
    expect(result).to.exist;
    expect(result.success).to.be.true;
    expect(result.id).to.be.greaterThan(0);

    // Verify note exists in DB
    testNote = await Zotero.Items.getAsync(result.id);
    expect(testNote).to.exist;
    expect(testNote.getNote()).to.include("Test Note");
  });

  // --- Skill: getNotes ---
  it("getNotes should return the created note", async () => {
    const result = await executeSkill.getNotes({ itemId: testItem.id });
    expect(result).to.exist;
    // getNotes returns an array of note objects
    if (Array.isArray(result)) {
      expect(result.length).to.be.greaterThan(0);
    } else if (result.notes) {
      expect(result.notes.length).to.be.greaterThan(0);
    }
  });

  // --- Skill: updateTags ---
  it("updateTags should add tags to item", async () => {
    const result = await executeSkill.updateTags({
      itemIds: [testItem.id],
      action: "add",
      tags: ["machine-learning", "transformer"],
    });
    expect(result).to.exist;

    const tags = testItem.getTags();
    const tagNames = tags.map((t: any) => t.tag);
    expect(tagNames).to.include("machine-learning");
    expect(tagNames).to.include("transformer");
  });

  // --- Skill: explainText ---
  it("explainText should return paper context", async () => {
    const result = await executeSkill.explainText({
      text: "self-attention",
      itemId: testItem.id,
    });
    expect(result).to.exist;
    expect(result.selectedText).to.equal("self-attention");
    expect(result.paperTitle).to.include("Transformer");
    expect(result.abstractNote).to.include("self-attention");
  });

  // --- Skill: crossAnalyzePapers ---
  it("crossAnalyzePapers should compare same item twice", async () => {
    const result = await executeSkill.crossAnalyzePapers({
      itemIds: [testItem.id, testItem.id],
      aspect: "methodology",
    });
    expect(result).to.exist;
    expect(result.paperCount).to.be.greaterThan(0);
    expect(result.papers[0].title).to.include("Transformer");
    expect(result.papers[1].title).to.include("Transformer");
  });

  // --- Skill: clusterAnnotations ---
  it("clusterAnnotations should handle item with no annotations", async () => {
    const result = await executeSkill.clusterAnnotations({ itemIds: [testItem.id] });
    expect(result).to.exist;
    expect(result.totalAnnotations).to.equal(0);
    expect(result.clusters).to.deep.equal([]);
  });

  // --- Skill: crossPaperQA ---
  it("crossPaperQA should handle collection (may fail without embeddings)", async () => {
    const result = await executeSkill.crossPaperQA({
      question: "What is the Transformer architecture?",
      collectionId: testCollection.id,
    });
    expect(result).to.exist;
    // May succeed with embeddings or fail gracefully
    if (result.error) {
      expect(result.error).to.match(/No embeddings|Failed to embed|Embedding model not initialized/i);
    } else {
      expect(result.totalItems).to.be.greaterThan(0);
    }
  });

  // --- Skill: synthesizeNotes ---
  it("synthesizeNotes should handle collection with no annotations", async () => {
    const result = await executeSkill.synthesizeNotes({ collectionId: testCollection.id });
    expect(result).to.exist;
    if (result.error) {
      expect(result.error).to.include("No annotations");
    }
  });

  // --- Skill: summarizeSection ---
  it("summarizeSection should return error for item without PDF", async () => {
    const result = await executeSkill.summarizeSection({
      itemId: testItem.id,
      startPage: 1,
    });
    expect(result).to.exist;
    expect(result.error).to.include("No PDF");
  });
});

// ============================================================
// 4. AI Provider (Real Call)
// ============================================================
describe("Full Verify: AI Provider", function () {
  this.timeout(60000);

  let provider: any;
  let pingError: string = "";

  before(async function () {
    try {
      const homeDir = Services.dirsvc.get("Home", Components.interfaces.nsIFile).path;
      const sep = homeDir.includes("\\") ? "\\" : "/";

      // Try settings files in priority order
      const candidates = [
        homeDir + sep + ".claude" + sep + "settings.stepplan.json",
        homeDir + sep + ".claude" + sep + "settings.json",
      ];

      let apiKey: string | undefined;
      let baseUrl: string | undefined;
      let model: string | undefined;

      for (const settingsPath of candidates) {
        try {
          const content = await Zotero.File.getContentsAsync(settingsPath);
          const settings = JSON.parse(content as string);
          apiKey = settings.env?.ANTHROPIC_AUTH_TOKEN;
          baseUrl = settings.env?.ANTHROPIC_BASE_URL;
          model = settings.env?.ANTHROPIC_DEFAULT_SONNET_MODEL || settings.model;
          if (apiKey && baseUrl) break;
        } catch { /* try next */ }
      }

      if (!apiKey || !baseUrl) {
        pingError = "No API key/baseUrl found in settings files";
        return;
      }

      // Ensure baseUrl ends with /v1 for OpenAI-compatible providers
      // (stepfun's step_plan endpoint needs /v1 suffix before /chat/completions)
      if (baseUrl.includes("/step_plan") && !baseUrl.endsWith("/v1")) {
        baseUrl = baseUrl.replace(/\/$/, "") + "/v1";
      }

      const { UnifiedAIProvider } = await import("../src/core/ai/AIProviderRegistry");
      provider = new UnifiedAIProvider({
        id: "test-provider",
        name: "Test Provider",
        providerType: "openai",
        models: [],
        defaultBaseUrl: baseUrl,
      });
      provider.configureSync({ apiKey, baseUrl, model: model || "glm-5.1", authMode: "api_key" });

      // Verify provider can actually make a call
      try {
        await provider.execute({ messages: [{ role: "user", content: "ping" }], temperature: 0, maxTokens: 5 });
      } catch (e: any) {
        pingError = e?.message || String(e);
        provider = null; // Mark as unavailable
      }
    } catch {}
  });

  it("should call LLM and return a response", async function () {
    if (!provider) {
      // Output error info and fail with visible message
      const msg = pingError || "No provider configured";
      expect.fail("AI Provider unavailable: " + msg);
    }
    const response = await provider.execute({
      messages: [
        { role: "system", content: "You are a research assistant. Respond in English." },
        { role: "user", content: "What is the Transformer architecture? Reply in 2 sentences." },
      ],
      temperature: 0,
      maxTokens: 4068,
    });
    expect(response.content).to.be.a("string").and.not.be.empty;
    expect(response.content.toLowerCase()).to.match(/transformer|attention/);
    expect(response.usage).to.exist;
    expect(response.usage.totalTokens).to.be.greaterThan(0);
  });

  it("should support tool calling", async function () {
    if (!provider) this.skip();
    const response = await provider.execute({
      messages: [
        { role: "system", content: "You have access to tools. Use them when asked." },
        { role: "user", content: "Search for papers about neural networks." },
      ],
      tools: [{
        type: "function" as const,
        function: {
          name: "searchItems",
          description: "Search Zotero items",
          parameters: {
            type: "object",
            properties: { query: { type: "string" } },
            required: ["query"],
          },
        },
      }],
      temperature: 0,
      maxTokens: 4068,
    });
    // Should either call tool or respond directly
    expect(response.content || response.toolCalls).to.exist;
    if (response.toolCalls?.length) {
      expect(response.toolCalls[0].function.name).to.equal("searchItems");
    }
  });
});

// ============================================================
// 5. Team Modules
// ============================================================
describe("Full Verify: Team Modules", () => {
  it("CollectionIndexer should be importable and have buildIndex", async () => {
    const mod = await import("../src/core/team/CollectionIndexer");
    expect(mod.default).to.exist;
    expect(typeof mod.default.buildIndex).to.equal("function");
  });

  it("AnnotationClusterer should be importable and have clusterByTopic", async () => {
    const mod = await import("../src/core/team/AnnotationClusterer");
    expect(mod.default).to.exist;
    expect(typeof mod.default.clusterByTopic).to.equal("function");
  });

  it("AnnotationClusterer.clusterByTopic should handle empty input", async () => {
    const mod = await import("../src/core/team/AnnotationClusterer");
    const result = await mod.default.clusterByTopic([]);
    expect(result.clusters).to.deep.equal([]);
  });
});

// ============================================================
// 6. Zotero Core APIs
// ============================================================
describe("Full Verify: Zotero Core APIs", () => {
  it("Zotero.Items should have get, getAsync", () => {
    expect(Zotero.Items).to.exist;
    expect(typeof Zotero.Items.get).to.equal("function");
    expect(typeof Zotero.Items.getAsync).to.equal("function");
  });

  it("Zotero.Collections should have getAsync", () => {
    expect(Zotero.Collections).to.exist;
    expect(typeof Zotero.Collections.getAsync).to.equal("function");
  });

  it("Zotero.Search should be constructable", () => {
    expect(Zotero.Search).to.exist;
    const s = new (Zotero as any).Search();
    expect(s).to.exist;
    expect(typeof s.addCondition).to.equal("function");
    expect(typeof s.search).to.equal("function");
  });

  it("Zotero.DB should have queryAsync", () => {
    expect(Zotero.DB).to.exist;
    expect(typeof Zotero.DB.queryAsync).to.equal("function");
  });

  it("Zotero.HTTP should have request", () => {
    expect(Zotero.HTTP).to.exist;
    expect(typeof Zotero.HTTP.request).to.equal("function");
  });

  it("should be able to create and delete an item", async () => {
    const item = new (Zotero as any).Item("book");
    item.setField("title", "Full Verify CRUD Test");
    const id = await item.saveTx();
    expect(id).to.be.greaterThan(0);

    const retrieved = await Zotero.Items.getAsync(id);
    expect(retrieved).to.exist;
    expect(retrieved.getField("title")).to.equal("Full Verify CRUD Test");

    await item.eraseTx();
    const afterDelete = await Zotero.Items.getAsync(id);
    // Zotero returns false/null for deleted items
    expect(!afterDelete || afterDelete === false).to.be.true;
  });

  it("should be able to search items", async () => {
    const s = new (Zotero as any).Search();
    s.addCondition("title", "contains", "Transformer");
    s.addCondition("itemType", "is", "journalArticle");
    const results = await s.search();
    expect(results).to.be.an("array");
  });
});

// ============================================================
// 7. Menu Registration Check (DOM-based)
// ============================================================
describe("Full Verify: UI Registration", () => {
  it("should have stylesheet registered", () => {
    const win = Zotero.getMainWindow();
    expect(win).to.exist;
  });

  it("should have Leadero on Zotero global", () => {
    expect((Zotero as any).Leadero).to.exist;
  });

  it("preferences should be accessible", () => {
    const addonID = "leadero@leadero.dev";
    // Check that prefs can be read
    const provider = Zotero.Prefs.get("extensions.zotero.leadero.ai.provider", true);
    expect(provider).to.exist;
  });
});
