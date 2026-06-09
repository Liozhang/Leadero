import { expect } from "chai";
import readerStateManager from "../../src/core/reader/ReaderState";

// ─── ReaderStateManager ──────────────────────────────────────────

describe("ReaderStateManager", () => {
  afterEach(() => {
    // Clean up singleton state
    for (const key of readerStateManager.getAllStates().keys()) {
      readerStateManager.clearAIState(key);
    }
  });

  it("should return null for unknown reader", async () => {
    expect(await readerStateManager.getReadingState("nonexistent")).to.be.null;
  });

  it("should save and retrieve reading state", async () => {
    const result = await readerStateManager.saveReadingState("reader-1", { itemID: 100 });
    expect(result).to.be.true;

    const state = await readerStateManager.getReadingState("reader-1");
    expect(state).to.not.be.null;
    expect(state!.itemID).to.equal(100);
  });

  it("should merge updates with existing state", async () => {
    await readerStateManager.saveReadingState("reader-1", { itemID: 100 });
    await readerStateManager.saveReadingState("reader-1", { key: "abc" });

    const state = await readerStateManager.getReadingState("reader-1");
    expect(state!.itemID).to.equal(100);
    expect(state!.key).to.equal("abc");
  });

  it("should update AI state", async () => {
    const result = await readerStateManager.updateAIState("reader-1", { aiProgress: 0.5 });
    expect(result).to.be.true;

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState).to.not.be.null;
    expect(aiState!.aiProgress).to.equal(0.5);
  });

  it("should merge AI state updates", async () => {
    await readerStateManager.updateAIState("reader-1", { aiProgress: 0.3, notesAdded: 2 });
    await readerStateManager.updateAIState("reader-1", { aiProgress: 0.7 });

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState!.aiProgress).to.equal(0.7);
    expect(aiState!.notesAdded).to.equal(2);
  });

  it("should return null AI state for unknown reader", async () => {
    expect(await readerStateManager.getAIState("nonexistent")).to.be.null;
  });

  it("should record highlight interaction", async () => {
    await readerStateManager.updateAIState("reader-1", { highlightedSections: [] });
    await readerStateManager.recordInteraction("reader-1", "highlight");

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState!.lastAIInteraction).to.be.a("number");
  });

  it("should increment notesAdded on note interaction", async () => {
    await readerStateManager.updateAIState("reader-1", { notesAdded: 3 });
    await readerStateManager.recordInteraction("reader-1", "note");

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState!.notesAdded).to.equal(4);
  });

  it("should increment questionsAsked on question interaction", async () => {
    await readerStateManager.updateAIState("reader-1", { questionsAsked: 1 });
    await readerStateManager.recordInteraction("reader-1", "question");

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState!.questionsAsked).to.equal(2);
  });

  it("should set analysis complete and calculate progress", async () => {
    await readerStateManager.updateAIState("reader-1", {
      highlightedSections: [{ page: 1, text: "test", timestamp: 1 }],
      notesAdded: 3,
      questionsAsked: 2,
    });
    await readerStateManager.recordInteraction("reader-1", "analysis");

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState!.aiAnalysisComplete).to.be.true;
    // progress = min(1, (1 + 3 + 2) / 10) = 0.6
    expect(aiState!.aiProgress).to.equal(0.6);
  });

  it("should add highlight to existing state", async () => {
    await readerStateManager.addHighlight("reader-1", 1, "highlighted text");
    await readerStateManager.addHighlight("reader-1", 2, "second highlight");

    const highlights = await readerStateManager.getHighlights("reader-1");
    expect(highlights).to.have.length(2);
    expect(highlights[0].text).to.equal("highlighted text");
    expect(highlights[1].page).to.equal(2);
  });

  it("should clamp progress to [0, 1]", async () => {
    await readerStateManager.setProgress("reader-1", 1.5);
    expect(await readerStateManager.getProgress("reader-1")).to.equal(1);

    await readerStateManager.setProgress("reader-1", -0.5);
    expect(await readerStateManager.getProgress("reader-1")).to.equal(0);
  });

  it("should export and import state (round-trip)", async () => {
    await readerStateManager.saveReadingState("reader-1", { itemID: 42 });

    const exported = readerStateManager.exportState("reader-1");
    expect(exported).to.be.a("string");

    // Import into a different key to verify round-trip
    const result = readerStateManager.importState("reader-2", exported!);
    expect(result).to.be.true;

    const state = await readerStateManager.getReadingState("reader-2");
    expect(state).to.not.be.null;
    expect(state!.itemID).to.equal(42);
  });

  it("should return null export for unknown reader", () => {
    expect(readerStateManager.exportState("nonexistent")).to.be.null;
  });

  it("should return false import for invalid JSON", () => {
    const result = readerStateManager.importState("reader-1", "not json");
    expect(result).to.be.false;
  });

  it("should clear AI state", async () => {
    await readerStateManager.updateAIState("reader-1", { aiProgress: 0.8 });
    await readerStateManager.clearAIState("reader-1");

    const aiState = await readerStateManager.getAIState("reader-1");
    expect(aiState).to.be.null;
  });

  it("should cleanup stale entries", async () => {
    await readerStateManager.updateAIState("reader-1", { lastAIInteraction: Date.now() - 8 * 24 * 60 * 60 * 1000 });
    readerStateManager.cleanup(7 * 24 * 60 * 60 * 1000);
    expect(await readerStateManager.getReadingState("reader-1")).to.be.null;
  });

  it("should preserve recent entries during cleanup", async () => {
    await readerStateManager.updateAIState("reader-1", { lastAIInteraction: Date.now() });
    readerStateManager.cleanup(7 * 24 * 60 * 60 * 1000);
    expect(await readerStateManager.getReadingState("reader-1")).to.not.be.null;
  });
});
