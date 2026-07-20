/**
 * MetadataVerifier — unit tests for the only mechanism that detects fabricated
 * titles/years near [[itemId:N]] citations.
 *
 * The verifier is a pure synchronous reader of Zotero.Items.get(); we stub
 * globalThis.Zotero with a minimal in-memory item cache. No LLM, no DB, no async.
 *
 * Coverage goals:
 *   - happy path: no citations / all-correct → no mismatches
 *   - fabricated title in 0.1–0.7 trigram band → flagged (both ASCII and Unicode quotes)
 *   - exact title (similarity 1.0) → NOT flagged (above band)
 *   - totally unrelated quoted title (<0.1) → NOT flagged (below band)
 *   - fabricated year (diff > 1) → flagged; off-by-one (diff === 1) → NOT flagged
 *   - note/attachment items skipped
 *   - same itemId cited multiple times → checked once (dedup)
 */
import { describe, it, expect, beforeEach } from "vitest";
import { MetadataVerifier } from "../../../src/core/verification/MetadataVerifier";

/**
 * Build a minimal Zotero stub whose Items.get(id) returns a fake item with
 * getField()/isNote()/isAttachment() helpers. Tests register items via seed().
 */
function stubZotero(items: Record<number, any>): void {
  const itemById = (id: number) => items[id] ?? null;
  (globalThis as any).Zotero = {
    Items: {
      get: (id: number) => itemById(id),
    },
  };
}

function makeItem(opts: {
  title?: string;
  date?: string;
  isNote?: boolean;
  isAttachment?: boolean;
}): any {
  return {
    getField: (field: string) =>
      field === "title" ? (opts.title ?? "") : field === "date" ? (opts.date ?? "") : "",
    isNote: () => opts.isNote ?? false,
    isAttachment: () => opts.isAttachment ?? false,
  };
}

describe("MetadataVerifier.verify", () => {
  beforeEach(() => {
    // Reset to a safe empty stub between tests so leftover state from a prior
    // test's item cache cannot leak in.
    stubZotero({});
  });

  it("returns zero mismatches when content has no citations", () => {
    stubZotero({ 42: makeItem({ title: "Any Title", date: "2020" }) });
    const r = MetadataVerifier.verify("Some text with no citations at all.");
    expect(r.mismatches).toEqual([]);
    expect(r.checkedItems).toBe(0);
  });

  it("returns zero mismatches when cited title is exact and year matches", () => {
    stubZotero({
      42: makeItem({ title: "Attention Is All You Need", date: "2017-06-12" }),
    });
    // Exact title in quotes, year 2017 matches → no flags.
    const content = `As shown in "Attention Is All You Need" [[itemId:42]] (2017), the model...`;
    const r = MetadataVerifier.verify(content);
    expect(r.mismatches).toEqual([]);
    expect(r.checkedItems).toBe(1);
  });

  it("flags a fabricated title in the 0.1–0.7 trigram band (ASCII quotes)", () => {
    stubZotero({
      42: makeItem({ title: "Attention Is All You Need", date: "2017" }),
    });
    // Trigram similarity for this fabrication is ~0.65 (computed) — comfortably
    // inside the 0.1–0.7 flag band. A near-identical title (sim > 0.7) would
    // be treated as a match and NOT flagged; see the exact-title test below.
    const content = `The paper "Atention Is Al You Ned" [[itemId:42]] introduced transformers.`;
    const r = MetadataVerifier.verify(content);
    expect(r.mismatches.length).toBeGreaterThanOrEqual(1);
    const titleMismatch = r.mismatches.find(m => m.field === "title");
    expect(titleMismatch).toBeDefined();
    expect(titleMismatch!.itemId).toBe(42);
    expect(titleMismatch!.aiSaid).toBe("Atention Is Al You Ned");
    expect(titleMismatch!.zoteroSays).toBe("Attention Is All You Need");
    // Sanity: similarity falls inside the flag band.
    expect(titleMismatch!.similarity!).toBeGreaterThan(0.1);
    expect(titleMismatch!.similarity!).toBeLessThan(0.7);
  });

  it("flags a fabricated title using Unicode curly quotes", () => {
    stubZotero({
      7: makeItem({ title: "Deep Learning for Image Classification", date: "2020" }),
    });
    // "Deep Lerning Survey" vs real title — trigram similarity ~0.21 (computed),
    // inside the 0.1–0.7 band, wrapped in Unicode curly quotes.
    const content = `As in \u201CDeep Lerning Survey\u201D [[itemId:7]] ...`;
    const r = MetadataVerifier.verify(content);
    const titleMismatch = r.mismatches.find(m => m.field === "title" && m.itemId === 7);
    expect(titleMismatch).toBeDefined();
    expect(titleMismatch!.aiSaid).toBe("Deep Lerning Survey");
  });

  it("does NOT flag an exact-match quoted title (similarity === 1.0, above band)", () => {
    stubZotero({
      42: makeItem({ title: "Attention Is All You Need", date: "2017" }),
    });
    const content = `"Attention Is All You Need" [[itemId:42]] is seminal.`;
    const r = MetadataVerifier.verify(content);
    expect(r.mismatches.find(m => m.field === "title")).toBeUndefined();
  });

  it("does NOT flag a totally unrelated quoted title (similarity < 0.1, below band)", () => {
    stubZotero({
      42: makeItem({ title: "Attention Is All You Need", date: "2017" }),
    });
    // A quoted string about something entirely different should not be flagged.
    const content = `See also "Quantum Computing Advances" [[itemId:42]] for context.`;
    const r = MetadataVerifier.verify(content);
    expect(r.mismatches.find(m => m.field === "title")).toBeUndefined();
  });

  it("flags a fabricated year when difference > 1", () => {
    stubZotero({
      42: makeItem({ title: "Some Paper Title Here", date: "2020" }),
    });
    // Real year 2020, AI claims 2015 → diff 5 > 1 → flagged.
    const content = `The 2015 study [[itemId:42]] showed...`;
    const r = MetadataVerifier.verify(content);
    const yearMismatch = r.mismatches.find(m => m.field === "year");
    expect(yearMismatch).toBeDefined();
    expect(yearMismatch!.itemId).toBe(42);
    expect(yearMismatch!.aiSaid).toBe("2015");
    expect(yearMismatch!.zoteroSays).toBe("2020");
  });

  it("does NOT flag a year off-by-one (diff === 1, e.g. conference vs. journal year)", () => {
    stubZotero({
      42: makeItem({ title: "Some Paper Title Here", date: "2020" }),
    });
    const content = `The 2021 follow-up [[itemId:42]] extended...`;
    const r = MetadataVerifier.verify(content);
    expect(r.mismatches.find(m => m.field === "year")).toBeUndefined();
  });

  it("skips note and attachment items (only real library items are verified)", () => {
    stubZotero({
      1: makeItem({ title: "Note Title", date: "2020", isNote: true }),
      2: makeItem({ title: "Attachment Title", date: "2020", isAttachment: true }),
    });
    const content = `"Note Title" [[itemId:1]] and "Attachment Title" [[itemId:2]] (1999).`;
    const r = MetadataVerifier.verify(content);
    // Titles would be in-band and year would mismatch, but note/attachment
    // items are skipped → no mismatches emitted.
    expect(r.mismatches).toEqual([]);
    // NOTE: checkedItems counts distinct cited itemIds (the dedup set),
    // populated BEFORE the isNote/isAttachment skip. So it reflects "items the
    // verifier saw", not "items it actually ran checks against". This is the
    // documented behavior at MetadataVerifier.ts:47-52.
    expect(r.checkedItems).toBe(2);
  });

  it("deduplicates by itemId — same item cited many times is visited once", () => {
    stubZotero({
      42: makeItem({ title: "Some Real Title Here", date: "2020" }),
    });
    // Cite itemId:42 three times with a fabricated year; checkedItems should
    // still be 1 (the dedup set collapses repeat citations of the same item).
    const content = `2015 a [[itemId:42]], 2015 b [[itemId:42]], 2015 c [[itemId:42]].`;
    const r = MetadataVerifier.verify(content);
    expect(r.checkedItems).toBe(1);
    const yearMismatches = r.mismatches.filter(m => m.field === "year");
    // Year check scans the full ±300 char context window once per item; the
    // three "2015" mentions may collapse to one or produce multiple entries
    // depending on overlap. The contract that matters: every mismatch points
    // back to itemId 42, and that item was checked exactly once.
    expect(yearMismatches.length).toBeGreaterThanOrEqual(1);
    expect(yearMismatches.every(m => m.itemId === 42)).toBe(true);
  });

  it("swallows errors from Zotero.Items.get (item not loaded) without throwing", () => {
    // Stub that throws when called — verifier must not propagate.
    (globalThis as any).Zotero = {
      Items: { get: () => { throw new Error("not loaded"); } },
    };
    const content = `"Whatever Title" [[itemId:999]] (2020).`;
    expect(() => MetadataVerifier.verify(content)).not.toThrow();
    const r = MetadataVerifier.verify(content);
    expect(r.mismatches).toEqual([]);
    // checkedItems counts items that were pushed onto the dedup set; the throw
    // happens after the add, so the count reflects the attempted check.
  });

  it("handles items with empty title or date fields gracefully", () => {
    stubZotero({
      42: makeItem({ title: "", date: "" }),
    });
    const content = `"Some Fabricated Title" [[itemId:42]] (1999).`;
    const r = MetadataVerifier.verify(content);
    // No real title/year to compare against → no mismatches.
    expect(r.mismatches).toEqual([]);
  });
});
