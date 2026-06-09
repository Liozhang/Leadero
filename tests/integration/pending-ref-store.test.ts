/**
 * Integration tests for PendingRefStore — real SQLite.
 *
 * Covers: initialize, insert, batchInsert, matchByDOI, matchByDOIs,
 * matchByTitle, deleteMatched, deleteBySourceItemId, getBySourceItemId.
 */

import { expect } from "chai";
import sinon from "sinon";
import { installSqliteMock, resetTestDb } from "../helpers/sqlite-db";
import pendingRefStore from "../../src/core/citation/PendingRefStore";

describe("PendingRefStore (SQLite)", () => {
  beforeEach(async () => {
    resetTestDb();
    installSqliteMock();
    (pendingRefStore as any).initialized = false;
    await pendingRefStore.initialize();
  });

  afterEach(() => {
    sinon.restore();
  });

  // ── initialize ────────────────────────────────────────────────────

  describe("initialize()", () => {
    it("should be idempotent", async () => {
      (pendingRefStore as any).initialized = false;
      await pendingRefStore.initialize();
      await pendingRefStore.initialize();
      // No error = success
    });

    it("should set schema version pref", async () => {
      const version = Zotero.Prefs.get("leadero.pendingRefsSchemaVersion", true);
      expect(version).to.equal(1);
    });
  });

  // ── insert ────────────────────────────────────────────────────────

  describe("insert()", () => {
    it("should insert a pending ref", async () => {
      await pendingRefStore.insert(1001, {
        doi: "10.1234/test",
        title: "Test Paper Title",
        year: "2024",
        authors: "Smith J.",
        text: "Smith J. (2024) Test Paper Title",
      }, "pdf");

      const refs = await pendingRefStore.getBySourceItemId(1001);
      expect(refs).to.have.lengthOf(1);
      expect(refs[0].doi).to.equal("10.1234/test");
      expect(refs[0].title).to.equal("Test Paper Title");
      expect(refs[0].source).to.equal("pdf");
    });

    it("should deduplicate by source_item_id + raw_text (INSERT OR IGNORE)", async () => {
      const ref = { text: "Duplicate Reference Text" };
      await pendingRefStore.insert(1002, ref, "pdf");
      await pendingRefStore.insert(1002, ref, "pdf");

      const refs = await pendingRefStore.getBySourceItemId(1002);
      expect(refs).to.have.lengthOf(1);
    });

    it("should allow same raw_text from different source_item_ids", async () => {
      const ref = { text: "Shared Reference Text" };
      await pendingRefStore.insert(1003, ref, "pdf");
      await pendingRefStore.insert(1004, ref, "pdf");

      const refs1003 = await pendingRefStore.getBySourceItemId(1003);
      const refs1004 = await pendingRefStore.getBySourceItemId(1004);
      expect(refs1003).to.have.lengthOf(1);
      expect(refs1004).to.have.lengthOf(1);
    });

    it("should do nothing if not initialized", async () => {
      (pendingRefStore as any).initialized = false;
      // Should not throw
      await pendingRefStore.insert(1099, { text: "orphan" });
    });
  });

  // ── batchInsert ───────────────────────────────────────────────────

  describe("batchInsert()", () => {
    it("should insert multiple refs in a transaction and return count", async () => {
      const refs = [
        { doi: "10.1/a", title: "Paper A", text: "Ref A" },
        { doi: "10.1/b", title: "Paper B", text: "Ref B" },
        { doi: "10.1/c", title: "Paper C", text: "Ref C" },
      ];

      const count = await pendingRefStore.batchInsert(1100, refs, "s2");
      expect(count).to.equal(3);

      const stored = await pendingRefStore.getBySourceItemId(1100);
      expect(stored).to.have.lengthOf(3);
      expect(stored.every(r => r.source === "s2")).to.be.true;
    });

    it("should deduplicate within batch", async () => {
      const refs = [
        { text: "Same Ref" },
        { text: "Same Ref" },
      ];

      const count = await pendingRefStore.batchInsert(1101, refs, "pdf");
      expect(count).to.equal(2); // count includes attempts

      const stored = await pendingRefStore.getBySourceItemId(1101);
      expect(stored).to.have.lengthOf(1); // only 1 unique
    });

    it("should return 0 if not initialized", async () => {
      (pendingRefStore as any).initialized = false;
      const count = await pendingRefStore.batchInsert(1102, [{ text: "x" }]);
      expect(count).to.equal(0);
    });
  });

  // ── matchByDOI ────────────────────────────────────────────────────

  describe("matchByDOI()", () => {
    beforeEach(async () => {
      await pendingRefStore.insert(1200, {
        doi: "10.5678/case-insensitive",
        title: "Case Test",
        text: "Case test ref",
      }, "pdf");
    });

    it("should find by exact DOI match (case-insensitive)", async () => {
      const results = await pendingRefStore.matchByDOI("10.5678/CASE-INSENSITIVE");
      expect(results).to.have.lengthOf(1);
      expect(results[0].title).to.equal("Case Test");
    });

    it("should return empty for no match", async () => {
      const results = await pendingRefStore.matchByDOI("10.9999/no-such-doi");
      expect(results).to.have.lengthOf(0);
    });

    it("should return empty if not initialized", async () => {
      (pendingRefStore as any).initialized = false;
      const results = await pendingRefStore.matchByDOI("10.5678/case-insensitive");
      expect(results).to.have.lengthOf(0);
    });
  });

  // ── matchByDOIs ───────────────────────────────────────────────────

  describe("matchByDOIs()", () => {
    beforeEach(async () => {
      await pendingRefStore.insert(1300, {
        doi: "10.0/aaa",
        title: "Paper AAA",
        text: "Ref AAA",
      }, "pdf");
      await pendingRefStore.insert(1300, {
        doi: "10.0/bbb",
        title: "Paper BBB",
        text: "Ref BBB",
      }, "pdf");
      await pendingRefStore.insert(1301, {
        doi: "10.0/aaa",
        title: "Paper AAA again",
        text: "Ref AAA from 1301",
      }, "pdf");
    });

    it("should batch match DOIs and group results by DOI", async () => {
      const map = await pendingRefStore.matchByDOIs(["10.0/aaa", "10.0/bbb"]);
      expect(map).to.be.instanceOf(Map);
      expect(map.size).to.equal(2);
      expect(map.get("10.0/aaa")).to.have.lengthOf(2);
      expect(map.get("10.0/bbb")).to.have.lengthOf(1);
    });

    it("should return empty Map for empty input", async () => {
      const map = await pendingRefStore.matchByDOIs([]);
      expect(map.size).to.equal(0);
    });

    it("should respect 999 IN clause limit (chunked query)", async () => {
      // Insert one DOI we can query for
      await pendingRefStore.insert(1399, {
        doi: "10.0/target-doi",
        title: "Target",
        text: "Target ref",
      }, "pdf");

      // Build a list of 1000 DOIs where the last one is the target
      const dois: string[] = [];
      for (let i = 0; i < 999; i++) {
        dois.push(`10.0/fake-${i}`);
      }
      dois.push("10.0/target-doi");

      const map = await pendingRefStore.matchByDOIs(dois);
      expect(map.has("10.0/target-doi")).to.be.true;
      expect(map.get("10.0/target-doi")).to.have.lengthOf(1);
    });
  });

  // ── matchByTitle ──────────────────────────────────────────────────

  describe("matchByTitle()", () => {
    beforeEach(async () => {
      await pendingRefStore.insert(1400, {
        title: "Deep Learning for Natural Language Processing",
        text: "Ref NLP",
      }, "pdf");
      await pendingRefStore.insert(1400, {
        title: "Computer Vision with Convolutional Networks",
        text: "Ref CV",
      }, "pdf");
      await pendingRefStore.insert(1400, {
        title: "Short", // too short for word overlap
        text: "Ref short",
      }, "pdf");
    });

    it("should find refs by Jaccard word overlap", async () => {
      const results = await pendingRefStore.matchByTitle(
        "Deep Learning Natural Language Processing Survey",
        0.5,
      );
      expect(results.length).to.be.at.least(1);
      expect(results.some(r => r.title?.includes("Natural Language Processing"))).to.be.true;
    });

    it("should return empty for short titles (no words > 2 chars)", async () => {
      const results = await pendingRefStore.matchByTitle("a b c d", 0.5);
      expect(results).to.have.lengthOf(0);
    });

    it("should not match unrelated titles", async () => {
      const results = await pendingRefStore.matchByTitle(
        "Quantum Computing Algorithms",
        0.6,
      );
      expect(results).to.have.lengthOf(0);
    });

    it("should return empty if not initialized", async () => {
      (pendingRefStore as any).initialized = false;
      const results = await pendingRefStore.matchByTitle("Deep Learning NLP");
      expect(results).to.have.lengthOf(0);
    });
  });

  // ── deleteMatched ─────────────────────────────────────────────────

  describe("deleteMatched()", () => {
    it("should delete refs by IDs", async () => {
      await pendingRefStore.insert(1500, { doi: "10.0/del-a", text: "Ref Del A" });
      await pendingRefStore.insert(1500, { doi: "10.0/del-b", text: "Ref Del B" });
      await pendingRefStore.insert(1500, { doi: "10.0/del-c", text: "Ref Del C" });

      const refs = await pendingRefStore.getBySourceItemId(1500);
      expect(refs).to.have.lengthOf(3);

      const idsToDelete = [refs[0].id, refs[2].id];
      await pendingRefStore.deleteMatched(idsToDelete);

      const remaining = await pendingRefStore.getBySourceItemId(1500);
      expect(remaining).to.have.lengthOf(1);
      expect(remaining[0].doi).to.equal("10.0/del-b");
    });

    it("should handle empty IDs array", async () => {
      // Should not throw
      await pendingRefStore.deleteMatched([]);
    });
  });

  // ── deleteBySourceItemId ──────────────────────────────────────────

  describe("deleteBySourceItemId()", () => {
    it("should delete all refs for a source item", async () => {
      await pendingRefStore.insert(1600, { text: "Ref 1" });
      await pendingRefStore.insert(1600, { text: "Ref 2" });
      await pendingRefStore.insert(1601, { text: "Ref 3" });

      await pendingRefStore.deleteBySourceItemId(1600);

      const refs1600 = await pendingRefStore.getBySourceItemId(1600);
      const refs1601 = await pendingRefStore.getBySourceItemId(1601);
      expect(refs1600).to.have.lengthOf(0);
      expect(refs1601).to.have.lengthOf(1);
    });
  });

  // ── getBySourceItemId ─────────────────────────────────────────────

  describe("getBySourceItemId()", () => {
    it("should return entries ordered by id", async () => {
      await pendingRefStore.insert(1700, { text: "First" });
      await pendingRefStore.insert(1700, { text: "Second" });
      await pendingRefStore.insert(1700, { text: "Third" });

      const refs = await pendingRefStore.getBySourceItemId(1700);
      expect(refs).to.have.lengthOf(3);
      // IDs should be ascending
      expect(refs[0].id).to.be.lessThan(refs[1].id);
      expect(refs[1].id).to.be.lessThan(refs[2].id);
    });

    it("should return empty for unknown source item", async () => {
      const refs = await pendingRefStore.getBySourceItemId(99999);
      expect(refs).to.have.lengthOf(0);
    });
  });
});
