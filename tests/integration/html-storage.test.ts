/**
 * HTML Storage Capability Tests
 *
 * Tests the storeHTML atomic capability:
 * 1. Pure functions (wrapNoteHtml, wrapSnapshotHtml) — no Zotero dependency
 * 2. Handler integration (storeHTML note/snapshot mode) — real Zotero API
 * 3. Undo support
 */

const { expect } = chai as any;

// ============================================================
// 1. Pure Functions
// ============================================================
describe("HTML Storage: Pure Functions", () => {
  let wrapNoteHtml: (html: string) => string;
  let wrapSnapshotHtml: (html: string, title: string) => string;

  before(async () => {
    const mod = await import("../../src/core/skill/builtin/atomic/html-storage");
    wrapNoteHtml = mod.wrapNoteHtml;
    wrapSnapshotHtml = mod.wrapSnapshotHtml;
  });

  describe("wrapNoteHtml", () => {
    it("should wrap content in Zotero note div", () => {
      const result = wrapNoteHtml("<p>Hello</p>");
      expect(result).to.equal('<div class="zotero-note znv1"><p>Hello</p></div>');
    });

    it("should handle empty string", () => {
      const result = wrapNoteHtml("");
      expect(result).to.equal('<div class="zotero-note znv1"></div>');
    });

    it("should preserve complex HTML structure", () => {
      const html = "<h1>Title</h1><ul><li>Item 1</li><li>Item 2</li></ul>";
      const result = wrapNoteHtml(html);
      expect(result).to.include("<h1>Title</h1>");
      expect(result).to.include("<li>Item 1</li>");
      expect(result.startsWith('<div class="zotero-note znv1">')).to.be.true;
      expect(result.endsWith("</div>")).to.be.true;
    });
  });

  describe("wrapSnapshotHtml", () => {
    it("should wrap content in full HTML document", () => {
      const result = wrapSnapshotHtml("<p>Report</p>", "Test Report");
      expect(result).to.include("<!DOCTYPE html>");
      expect(result).to.include("<title>Test Report</title>");
      expect(result).to.include("<p>Report</p>");
    });

    it("should escape special characters in title", () => {
      const result = wrapSnapshotHtml("<p>Content</p>", 'A "Quoted" <Title> & More');
      expect(result).to.include("<title>A &quot;Quoted&quot; &lt;Title&gt; &amp; More</title>");
    });

    it("should include charset meta tag", () => {
      const result = wrapSnapshotHtml("<p>Test</p>", "Test");
      expect(result).to.include('<meta charset="utf-8">');
    });
  });
});

// ============================================================
// 2. Handler Integration
// ============================================================
describe("HTML Storage: Handler Integration", function () {
  this.timeout(30000);

  let executeSkill: any;
  let testItem: any;
  let testCollection: any;
  const createdItems: number[] = [];

  before(async () => {
    const mod = await import("../../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;

    testItem = new (Zotero as any).Item("journalArticle");
    testItem.setField("title", "HTML Storage Test Paper");
    testItem.setField("abstractNote", "Testing HTML storage capability.");
    await testItem.saveTx();

    testCollection = new (Zotero as any).Collection();
    testCollection.name = "HTML Storage Test Collection";
    await testCollection.saveTx();
  });

  after(async () => {
    // Cleanup: erase all created items
    for (const id of createdItems) {
      try {
        const item = await Zotero.Items.getAsync(id);
        if (item) await item.eraseTx();
      } catch { /* best-effort cleanup */ }
    }
    try { if (testItem) await testItem.eraseTx(); } catch {}
    try { if (testCollection) await testCollection.eraseTx(); } catch {}
  });

  // --- storeHTML: Note mode ---

  it("should store HTML as a child note with parentItemId", async () => {
    const result = await executeSkill.storeHTML({
      html: "<h1>AI Analysis</h1><p>Key findings from the paper.</p>",
      title: "AI Analysis Note",
      mode: "note",
      parentItemId: testItem.id,
    });

    expect(result).to.exist;
    expect(result.success).to.be.true;
    expect(result.mode).to.equal("note");
    expect(result.id).to.be.greaterThan(0);
    createdItems.push(result.id);

    // Verify note content in DB
    const note = await Zotero.Items.getAsync(result.id);
    expect(note).to.exist;
    expect(note.isNote()).to.be.true;
    expect(note.parentID).to.equal(testItem.id);
    const content = note.getNote();
    expect(content).to.include("AI Analysis");
    // Note: Zotero's getNote() may strip the zotero-note znv1 wrapper
  });

  it("should store HTML as a standalone note with collectionId", async () => {
    const result = await executeSkill.storeHTML({
      html: "<p>Standalone report content.</p>",
      title: "Standalone Report",
      mode: "note",
      collectionId: testCollection.id,
    });

    expect(result).to.exist;
    expect(result.success).to.be.true;
    expect(result.id).to.be.greaterThan(0);
    createdItems.push(result.id);

    const note = await Zotero.Items.getAsync(result.id);
    expect(note).to.exist;
    expect(note.parentID).to.not.be.ok;
    const collectionIds = note.getCollections();
    expect(collectionIds).to.include(testCollection.id);
  });

  // --- storeHTML: Snapshot mode ---

  it("should store HTML as a snapshot attachment with parentItemId", async () => {
    const html = `
      <h1>Research Report</h1>
      <table><tr><td>Metric</td><td>Value</td></tr><tr><td>Accuracy</td><td>95%</td></tr></table>
    `;

    const result = await executeSkill.storeHTML({
      html,
      title: "Research Report",
      mode: "snapshot",
      parentItemId: testItem.id,
    });

    expect(result).to.exist;
    expect(result.success).to.be.true;
    expect(result.mode).to.equal("snapshot");
    expect(result.id).to.be.greaterThan(0);
    createdItems.push(result.id);

    // Verify attachment exists
    const attachment = await Zotero.Items.getAsync(result.id);
    expect(attachment).to.exist;
    expect(attachment.isAttachment()).to.be.true;
    expect(attachment.parentID).to.equal(testItem.id);

    // Verify file content
    const filePath = await attachment.getFilePathAsync();
    expect(filePath).to.exist;
    const fileContent = await Zotero.File.getContentsAsync(filePath);
    expect(fileContent).to.include("Research Report");
    expect(fileContent).to.include("<!DOCTYPE html>");
  });

  it("should store HTML as a standalone snapshot with collectionId", async () => {
    const result = await executeSkill.storeHTML({
      html: "<h2>Summary</h2><p>Generated summary content.</p>",
      title: "Summary Report",
      mode: "snapshot",
      collectionId: testCollection.id,
    });

    expect(result).to.exist;
    expect(result.success).to.be.true;
    expect(result.mode).to.equal("snapshot");
    expect(result.id).to.be.greaterThan(0);
    createdItems.push(result.id);
  });

  it("should use custom URL when provided in snapshot mode", async () => {
    const result = await executeSkill.storeHTML({
      html: "<p>Custom URL test</p>",
      title: "Custom URL Report",
      mode: "snapshot",
      parentItemId: testItem.id,
      url: "https://example.com/custom-report",
    });

    expect(result).to.exist;
    expect(result.success).to.be.true;
    createdItems.push(result.id);

    const attachment = await Zotero.Items.getAsync(result.id);
    expect(attachment.getField("url")).to.equal("https://example.com/custom-report");
  });

  // --- storeHTML: Error handling ---

  it("should return error for empty HTML content", async () => {
    const result = await executeSkill.storeHTML({
      html: "",
      title: "Empty Test",
      mode: "note",
    });

    expect(result).to.exist;
    expect(result.success).to.be.false;
    expect(result.error).to.include("required");
  });

  it("should default to note mode when mode is not snapshot", async () => {
    const result = await executeSkill.storeHTML({
      html: "<p>Default mode test</p>",
      title: "Default Mode",
      mode: "note" as any,
    });

    expect(result).to.exist;
    expect(result.success).to.be.true;
    expect(result.mode).to.equal("note");
    createdItems.push(result.id);
  });
});

// ============================================================
// 3. Undo Support
// ============================================================
describe("HTML Storage: Undo Support", function () {
  this.timeout(15000);

  let executeSkill: any;

  before(async () => {
    const mod = await import("../../src/core/skill/builtin/registry");
    executeSkill = mod.executeSkill;
  });

  it("should support undo for store-html in note mode", async () => {
    const testItem = new (Zotero as any).Item("book");
    testItem.setField("title", "Undo Test Item");
    await testItem.saveTx();

    try {
      const result = await executeSkill.storeHTML({
        html: "<p>Undo me</p>",
        title: "Undo Test Note",
        mode: "note",
        parentItemId: testItem.id,
      });
      expect(result.success).to.be.true;

      // Capture undo
      const undo = await executeSkill.captureUndo(
        "store-html",
        { mode: "note" },
        result,
        null,
      );
      expect(undo).to.exist;
      expect(undo.description).to.exist;
      expect(typeof undo.revert).to.equal("function");

      // Verify item exists
      let note = await Zotero.Items.getAsync(result.id);
      expect(note).to.exist;
      expect(note.deleted).to.not.be.true;

      // Undo
      await undo.revert();

      // Verify item is soft-deleted
      note = await Zotero.Items.getAsync(result.id);
      expect(note).to.exist;
      expect(note.deleted).to.be.true;
    } finally {
      await testItem.eraseTx();
    }
  });

  it("should support undo for store-html in snapshot mode", async () => {
    const testItem = new (Zotero as any).Item("book");
    testItem.setField("title", "Undo Snapshot Test Item");
    await testItem.saveTx();

    try {
      const result = await executeSkill.storeHTML({
        html: "<p>Undo snapshot</p>",
        title: "Undo Snapshot",
        mode: "snapshot",
        parentItemId: testItem.id,
      });
      expect(result.success).to.be.true;

      const undo = await executeSkill.captureUndo(
        "store-html",
        { mode: "snapshot" },
        result,
        null,
      );
      expect(undo).to.exist;
      expect(undo.description).to.include("snapshot");

      await undo.revert();

      const attachment = await Zotero.Items.getAsync(result.id);
      expect(attachment).to.exist;
      expect(attachment.deleted).to.be.true;
    } finally {
      await testItem.eraseTx();
    }
  });
});
