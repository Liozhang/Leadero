/**
 * Unit tests for BrainTriggers
 *
 * Tests the private helpers via (instance as any):
 *   - determineSourceType(item) — annotation/note/paper/attachment detection
 *   - isExcluded(item) — collection & tag exclusion logic
 *   - translateDiagnostic(diag) — diagnostic code to user-friendly string
 */

import "../setup";
import { expect } from "chai";
import brainTriggers from "../../src/core/brain/BrainTriggers";

// ─── determineSourceType ────────────────────────────────────────────

describe("BrainTriggers - determineSourceType", () => {
  const fn = (item: any) => (brainTriggers as any).determineSourceType(item);

  it("returns 'annotation' for annotation items", () => {
    const item = { isAnnotation: () => true, isNote: () => false, isAttachment: () => false };
    expect(fn(item)).to.equal("annotation");
  });

  it("returns 'note' for note items", () => {
    const item = { isAnnotation: () => false, isNote: () => true, isAttachment: () => false };
    expect(fn(item)).to.equal("note");
  });

  it("returns null for attachment items", () => {
    const item = { isAnnotation: () => false, isNote: () => false, isAttachment: () => true };
    expect(fn(item)).to.equal(null);
  });

  it("returns 'paper' for regular items (not annotation/note/attachment)", () => {
    const item = { isAnnotation: () => false, isNote: () => false, isAttachment: () => false, itemType: "journalArticle" };
    expect(fn(item)).to.equal("paper");
  });
});

// ─── isExcluded ────────────────────────────────────────────────────

describe("BrainTriggers - isExcluded", () => {
  const fn = (item: any) => (brainTriggers as any).isExcluded(item);

  let origCollectionsGet: any;

  beforeEach(() => {
    Zotero.Prefs.clear("extensions.zotero.leadero.brain.excludedCollections");
    Zotero.Prefs.clear("extensions.zotero.leadero.brain.excludedTags");
    origCollectionsGet = Zotero.Collections.get;
  });

  afterEach(() => {
    Zotero.Collections.get = origCollectionsGet;
  });

  it("returns false when no exclusion rules are set", () => {
    const item = { getCollections: () => [], getTags: () => [] };
    expect(fn(item)).to.equal(false);
  });

  it("excludes items in a collection named in excludedCollections", () => {
    Zotero.Prefs.set("extensions.zotero.leadero.brain.excludedCollections", "Trash\nJunk", true);
    Zotero.Collections.get = (id: number) => ({ name: "Trash" });
    const item = { getCollections: () => [99], getTags: () => [] };
    expect(fn(item)).to.equal(true);
  });

  it("does not exclude items in non-excluded collections", () => {
    Zotero.Prefs.set("extensions.zotero.leadero.brain.excludedCollections", "Trash", true);
    Zotero.Collections.get = (id: number) => ({ name: "My Papers" });
    const item = { getCollections: () => [10], getTags: () => [] };
    expect(fn(item)).to.equal(false);
  });

  it("excludes items with a tag in excludedTags (case-insensitive)", () => {
    Zotero.Prefs.set("extensions.zotero.leadero.brain.excludedTags", "_skip\n_noai", true);
    const item = { getCollections: () => [], getTags: () => [{ tag: "_SKIP" }, { tag: "important" }] };
    expect(fn(item)).to.equal(true);
  });

  it("does not exclude items without excluded tags", () => {
    Zotero.Prefs.set("extensions.zotero.leadero.brain.excludedTags", "_skip", true);
    const item = { getCollections: () => [], getTags: () => [{ tag: "todo" }] };
    expect(fn(item)).to.equal(false);
  });
});

// ─── translateDiagnostic ───────────────────────────────────────────

describe("BrainTriggers - translateDiagnostic", () => {
  const fn = (diag: string) => (brainTriggers as any).translateDiagnostic(diag);

  it("returns localized string for 'No PDF attachment found'", () => {
    const result = fn("No PDF attachment found for item 42");
    // getString returns the key id in test env; just verify non-empty
    expect(result).to.be.a("string").that.is.not.empty;
  });

  it("returns localized string for 'metadata:fail'", () => {
    const result = fn("Step metadata:fail on item 5");
    expect(result).to.be.a("string").that.is.not.empty;
  });

  it("returns localized string for multiple diagnostic parts", () => {
    const result = fn("pdf:fail and annotations:fail on extraction");
    expect(result).to.be.a("string").that.is.not.empty;
  });

  it("returns the raw diag string for unrecognized diagnostics", () => {
    const result = fn("something completely unknown");
    expect(result).to.equal("something completely unknown");
  });
});
