/**
 * Smoke tests for preferences initialization functions.
 *
 * Verifies that pref init functions:
 * 1. Do not throw ReferenceError (undefined variables)
 * 2. Gracefully handle missing DOM elements
 * 3. Export all expected public functions
 *
 * These tests use a minimal Document mock — no Zotero runtime required.
 */

import { expect } from "chai";

// ── Minimal Document mock ──

function createMockDoc(knownIds: string[] = []): Document {
  const store = new Map<string, HTMLElement>();
  for (const id of knownIds) {
    const el = { id, style: {}, addEventListener: () => {}, value: "", textContent: "", classList: { add: () => {}, remove: () => {} }, querySelector: () => null, appendChild: () => {}, removeChild: () => {}, children: [], setAttribute: () => {}, getAttribute: () => null } as unknown as HTMLElement;
    store.set(id, el);
  }

  return {
    getElementById(id: string) { return store.get(id) || null; },
    querySelector(sel: string) { return null; },
    createElementNS(_ns: string, _tag: string) { return document.createElement("div"); },
    createElement(_tag: string) { return document.createElement("div"); },
    querySelectorAll(_sel: string) { return []; },
  } as unknown as Document;
}

// ── Test: prefEmbedding exports ──

describe("prefEmbedding smoke", () => {
  it("should export initEmbeddingConfigUI", async () => {
    const mod = await import("../../src/modules/prefs/prefEmbedding");
    expect(mod.initEmbeddingConfigUI).to.be.a("function");
  });

  it("should export syncEmbeddingConfigUI", async () => {
    const mod = await import("../../src/modules/prefs/prefEmbedding");
    expect(mod.syncEmbeddingConfigUI).to.be.a("function");
  });

  it("should export refreshEmbeddingStatus", async () => {
    const mod = await import("../../src/modules/prefs/prefEmbedding");
    expect(mod.refreshEmbeddingStatus).to.be.a("function");
  });

  it("should not throw on init with empty document", async () => {
    const { initEmbeddingConfigUI } = await import("../../src/modules/prefs/prefEmbedding");
    const doc = createMockDoc();
    // Function should return early (no modeMenulist) without throwing
    expect(() => initEmbeddingConfigUI(doc)).to.not.throw();
  });

  it("should not throw on init with minimal elements", async () => {
    const { initEmbeddingConfigUI } = await import("../../src/modules/prefs/prefEmbedding");
    const doc = createMockDoc([
      "zotero-prefpane-__addonRef__-embedding-mode",
    ]);
    expect(() => initEmbeddingConfigUI(doc)).to.not.throw();
  });
});

// ── Test: prefProvider exports ──

describe("prefProvider smoke", () => {
  it("should export initProviderModelUI", async () => {
    const mod = await import("../../src/modules/prefs/prefProvider");
    expect(mod.initProviderModelUI).to.be.a("function");
  });
});

// ── Test: prefEvents exports ──

describe("prefEvents smoke", () => {
  it("should export initCollapsiblePanels", async () => {
    const mod = await import("../../src/modules/prefs/prefEvents");
    expect(mod.initCollapsiblePanels).to.be.a("function");
  });
});

// ── Test: prefBackup exports ──

describe("prefBackup smoke", () => {
  it("should export initBackupUI", async () => {
    const mod = await import("../../src/modules/prefs/prefBackup");
    expect(mod.initBackupUI).to.be.a("function");
  });
});
