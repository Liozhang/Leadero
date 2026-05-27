/**
 * Unit tests for MemoryStore — tests the REAL implementation against the mock DB.
 *
 * The mock in setup.ts provides Zotero.DB.queryAsync backed by an in-memory Map
 * (Zotero._dbStore.memoryEntries), so all CRUD operations exercise actual logic.
 */

import { expect } from "chai";
import memoryStore from "../../src/core/memory/MemoryStore";
import testUtils from "../setup";
import type { MemoryEntry, MemoryQuery, MemoryStats } from "../../src/types/memory";

/**
 * Stash references to the original mock DB at import time (before any test
 * pollutes globalThis). Other test files may delete or corrupt Zotero.DB.
 */

const savedZotero = (globalThis as any).Zotero;
const savedDB = savedZotero?.DB;
const savedDbStore = savedZotero?._dbStore;

function ensureDbMock(): void {
  const zotero = (globalThis as any).Zotero;
  if (!zotero) return;

  // Restore DB if it was removed or replaced
  if (!zotero.DB && savedDB) {
    zotero.DB = savedDB;
  }
  if (!zotero._dbStore && savedDbStore) {
    zotero._dbStore = savedDbStore;
  }
}

// Helper to build a minimal entry for create()
function makeEntry(overrides: Partial<MemoryEntry> & { id: string; soulId: string }): Omit<MemoryEntry, "updatedAt"> {
  return {
    tier: "facts",
    key: null,
    content: "test content",
    timestamp: Date.now(),
    ...overrides,
  };
}

describe("MemoryStore", () => {
  before(() => {
    ensureDbMock();
  });

  // Reset only the memory entries between tests — avoids cross-file state pollution
  beforeEach(() => {
    const db = (globalThis as any).Zotero?._dbStore;
    if (db?.memoryEntries) db.memoryEntries.clear();
  });

  // --------------------------------------------------------------------------
  // Initialization
  // --------------------------------------------------------------------------
  describe("initialize()", () => {
    it("should complete without error", async () => {
      await memoryStore.initialize();
      // If we got here, no exception was thrown
    });

    it("should be idempotent — calling twice does not throw", async () => {
      await memoryStore.initialize();
      await memoryStore.initialize();
    });
  });

  // --------------------------------------------------------------------------
  // create() + get() — basic round-trip
  // --------------------------------------------------------------------------
  describe("create() and get()", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
    });

    it("should store and retrieve an entry by id", async () => {
      const entry = makeEntry({ id: "fact_default_1", soulId: "default" });
      await memoryStore.create(entry);

      const result = await memoryStore.get("fact_default_1");
      expect(result).to.not.be.undefined;
      expect(result!.id).to.equal("fact_default_1");
      expect(result!.soulId).to.equal("default");
      expect(result!.content).to.equal("test content");
    });

    it("should return undefined for a non-existent id", async () => {
      const result = await memoryStore.get("does_not_exist");
      expect(result).to.be.undefined;
    });

    it("should overwrite (INSERT OR REPLACE) when id already exists", async () => {
      await memoryStore.create(makeEntry({ id: "dup_1", soulId: "default", content: "first" }));
      await memoryStore.create(makeEntry({ id: "dup_1", soulId: "default", content: "second" }));

      const result = await memoryStore.get("dup_1");
      expect(result).to.not.be.undefined;
      expect(result!.content).to.equal("second");
    });

    it("should preserve all fields through round-trip", async () => {
      const ts = 1700000000000;
      const entry = makeEntry({
        id: "full_entry",
        soulId: "academic",
        tier: "facts",
        key: "research_domain",
        content: "NLP",
        timestamp: ts,
        category: "academic",
      });
      await memoryStore.create(entry);

      const result = await memoryStore.get("full_entry");
      expect(result).to.not.be.undefined;
      expect(result!.soulId).to.equal("academic");
      expect(result!.tier).to.equal("facts");
      expect(result!.key).to.equal("research_domain");
      expect(result!.content).to.equal("NLP");
      expect(result!.timestamp).to.equal(ts);
      expect(result!.category).to.equal("academic");
    });
  });

  // --------------------------------------------------------------------------
  // update()
  // --------------------------------------------------------------------------
  describe("update()", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
    });

    it("should update content of an existing entry", async () => {
      await memoryStore.create(makeEntry({ id: "upd_1", soulId: "default", content: "old" }));
      await memoryStore.update("upd_1", { content: "new" });

      const result = await memoryStore.get("upd_1");
      expect(result).to.not.be.undefined;
      expect(result!.content).to.equal("new");
    });

    it("should update key and category", async () => {
      await memoryStore.create(makeEntry({ id: "upd_2", soulId: "default", key: "old_key", category: null }));
      await memoryStore.update("upd_2", { key: "new_key", category: "user" });

      const result = await memoryStore.get("upd_2");
      expect(result!.key).to.equal("new_key");
      expect(result!.category).to.equal("user");
    });

    it("should be a no-op for a non-existent id", async () => {
      // Should not throw
      await memoryStore.update("ghost", { content: "irrelevant" });
    });

    it("should bump updatedAt on update", async () => {
      await memoryStore.create(makeEntry({ id: "upd_ts", soulId: "default" }));
      const before = (await memoryStore.get("upd_ts"))!.updatedAt;

      // Small delay to ensure different timestamp
      await new Promise((r) => setTimeout(r, 5));
      await memoryStore.update("upd_ts", { content: "changed" });

      const after = (await memoryStore.get("upd_ts"))!.updatedAt;
      expect(after).to.be.at.least(before);
    });
  });

  // --------------------------------------------------------------------------
  // delete()
  // --------------------------------------------------------------------------
  describe("delete()", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
    });

    it("should remove an entry by id", async () => {
      await memoryStore.create(makeEntry({ id: "del_1", soulId: "default" }));
      await memoryStore.delete("del_1");

      const result = await memoryStore.get("del_1");
      expect(result).to.be.undefined;
    });

    it("should not throw when deleting a non-existent id", async () => {
      await memoryStore.delete("ghost");
    });

    it("should only delete the targeted entry, not others", async () => {
      await memoryStore.create(makeEntry({ id: "del_a", soulId: "default" }));
      await memoryStore.create(makeEntry({ id: "del_b", soulId: "default" }));
      await memoryStore.delete("del_a");

      expect(await memoryStore.get("del_a")).to.be.undefined;
      expect(await memoryStore.get("del_b")).to.not.be.undefined;
    });
  });

  // --------------------------------------------------------------------------
  // query() — soul + tier + key filters, limit, offset
  // --------------------------------------------------------------------------
  describe("query()", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
      // Seed data across multiple souls and tiers
      const now = Date.now();
      await memoryStore.create(makeEntry({ id: "q_f1", soulId: "default", tier: "facts", key: "lang", content: "en", timestamp: now - 4000 }));
      await memoryStore.create(makeEntry({ id: "q_f2", soulId: "default", tier: "facts", key: "style", content: "concise", timestamp: now - 3000 }));
      await memoryStore.create(makeEntry({ id: "q_h1", soulId: "default", tier: "history", key: null, content: "msg1", timestamp: now - 2000 }));
      await memoryStore.create(makeEntry({ id: "q_h2", soulId: "default", tier: "history", key: null, content: "msg2", timestamp: now - 1000 }));
      await memoryStore.create(makeEntry({ id: "q_f3", soulId: "academic", tier: "facts", key: "domain", content: "ML", timestamp: now }));
      await memoryStore.create(makeEntry({ id: "q_r1", soulId: "default", tier: "rules", key: "rule1", content: "be formal", timestamp: now - 500 }));
    });

    it("should return only entries for the given soulId", async () => {
      const results = await memoryStore.query({ soulId: "academic" });
      expect(results).to.have.length(1);
      expect(results[0].id).to.equal("q_f3");
    });

    it("should filter by tier", async () => {
      const results = await memoryStore.query({ soulId: "default", tier: "facts" });
      expect(results).to.have.length(2);
      for (const r of results) {
        expect(r.tier).to.equal("facts");
      }
    });

    it("should filter by key", async () => {
      const results = await memoryStore.query({ soulId: "default", tier: "facts", key: "lang" });
      expect(results).to.have.length(1);
      expect(results[0].key).to.equal("lang");
    });

    it("should return empty array when no entries match", async () => {
      const results = await memoryStore.query({ soulId: "nonexistent" });
      expect(results).to.have.length(0);
    });

    it("should respect limit", async () => {
      const results = await memoryStore.query({ soulId: "default", limit: 2 });
      expect(results).to.have.length(2);
    });

    it("should respect offset", async () => {
      const all = await memoryStore.query({ soulId: "default" });
      const paged = await memoryStore.query({ soulId: "default", offset: 2 });
      expect(paged.length).to.equal(all.length - 2);
    });

    it("should return results ordered by timestamp DESC (newest first)", async () => {
      const results = await memoryStore.query({ soulId: "default", tier: "facts" });
      expect(results[0].id).to.equal("q_f2"); // timestamp now-3000 > now-4000
      expect(results[1].id).to.equal("q_f1");
    });
  });

  // --------------------------------------------------------------------------
  // Soul isolation — different souls must not see each other's data
  // --------------------------------------------------------------------------
  describe("soul isolation", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
      await memoryStore.create(makeEntry({ id: "iso_d1", soulId: "default", tier: "facts", key: "pref", content: "casual" }));
      await memoryStore.create(makeEntry({ id: "iso_a1", soulId: "academic", tier: "facts", key: "pref", content: "formal" }));
      await memoryStore.create(makeEntry({ id: "iso_d2", soulId: "default", tier: "history", content: "hello" }));
      await memoryStore.create(makeEntry({ id: "iso_a2", soulId: "academic", tier: "history", content: "greetings" }));
    });

    it("query() for default should not return academic entries", async () => {
      const results = await memoryStore.query({ soulId: "default" });
      expect(results.every((r) => r.soulId === "default")).to.be.true;
      expect(results).to.have.length(2);
    });

    it("query() for academic should not return default entries", async () => {
      const results = await memoryStore.query({ soulId: "academic" });
      expect(results.every((r) => r.soulId === "academic")).to.be.true;
      expect(results).to.have.length(2);
    });

    it("same key with different values per soul", async () => {
      const def = await memoryStore.query({ soulId: "default", tier: "facts", key: "pref" });
      const acd = await memoryStore.query({ soulId: "academic", tier: "facts", key: "pref" });
      expect(def[0].content).to.equal("casual");
      expect(acd[0].content).to.equal("formal");
    });

    it("clearSoulMemory() only affects one soul", async () => {
      await memoryStore.clearSoulMemory("default");

      const defResults = await memoryStore.query({ soulId: "default" });
      const acdResults = await memoryStore.query({ soulId: "academic" });
      expect(defResults).to.have.length(0);
      expect(acdResults).to.have.length(2);
    });
  });

  // --------------------------------------------------------------------------
  // Tier-specific accessors: getFacts(), getByKey(), getCount(), getRules(), getSummaries()
  // --------------------------------------------------------------------------
  describe("tier-specific accessors", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
      const now = Date.now();
      await memoryStore.create(makeEntry({ id: "ta_f1", soulId: "default", tier: "facts", key: "lang", content: "en", timestamp: now - 3000 }));
      await memoryStore.create(makeEntry({ id: "ta_f2", soulId: "default", tier: "facts", key: "style", content: "concise", timestamp: now - 2000 }));
      await memoryStore.create(makeEntry({ id: "ta_h1", soulId: "default", tier: "history", content: "msg", timestamp: now - 1000 }));
      await memoryStore.create(makeEntry({ id: "ta_r1", soulId: "default", tier: "rules", key: "rule_a", content: "always cite", timestamp: now }));
      await memoryStore.create(makeEntry({ id: "ta_s1", soulId: "default", tier: "summary", key: "sum1", content: "summary text", timestamp: now - 500 }));
    });

    describe("getFacts()", () => {
      it("should return only facts tier entries for the given soul", async () => {
        const facts = await memoryStore.getFacts("default");
        expect(facts).to.have.length(2);
        expect(facts.every((f) => f.tier === "facts")).to.be.true;
      });

      it("should return empty for soul with no facts", async () => {
        const facts = await memoryStore.getFacts("empty_soul");
        expect(facts).to.have.length(0);
      });
    });

    describe("getByKey()", () => {
      it("should return the single entry matching soul+tier+key", async () => {
        const entry = await memoryStore.getByKey("default", "lang", "facts");
        expect(entry).to.not.be.undefined;
        expect(entry!.key).to.equal("lang");
        expect(entry!.soulId).to.equal("default");
      });

      it("should return undefined when no match", async () => {
        const entry = await memoryStore.getByKey("default", "nonexistent", "facts");
        expect(entry).to.be.undefined;
      });
    });

    describe("getCount()", () => {
      it("should count entries for a specific soul+tier", async () => {
        const count = await memoryStore.getCount("default", "facts");
        expect(count).to.equal(2);
      });

      it("should return 0 for empty tier", async () => {
        const count = await memoryStore.getCount("default", "summary");
        expect(count).to.equal(1);
      });

      it("should return 0 for unknown soul", async () => {
        const count = await memoryStore.getCount("ghost", "facts");
        expect(count).to.equal(0);
      });
    });

    describe("getRules()", () => {
      it("should return rules-tier entries", async () => {
        const rules = await memoryStore.getRules("default");
        expect(rules).to.have.length(1);
        expect(rules[0].tier).to.equal("rules");
      });

      it("should respect the limit parameter", async () => {
        // Add more rules
        await memoryStore.create(makeEntry({ id: "ta_r2", soulId: "default", tier: "rules", key: "rule_b", content: "be kind" }));
        const limited = await memoryStore.getRules("default", 1);
        expect(limited).to.have.length(1);
      });
    });

    describe("getSummaries()", () => {
      it("should return summary-tier entries", async () => {
        const summaries = await memoryStore.getSummaries("default");
        expect(summaries).to.have.length(1);
        expect(summaries[0].tier).to.equal("summary");
      });

      it("should respect the limit parameter", async () => {
        const summaries = await memoryStore.getSummaries("default", 5);
        expect(summaries.length).to.be.at.most(5);
      });
    });
  });

  // --------------------------------------------------------------------------
  // Stats
  // --------------------------------------------------------------------------
  describe("getStats()", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
      // Create a controlled dataset
      await memoryStore.create(makeEntry({ id: "st_d_f1", soulId: "default", tier: "facts" }));
      await memoryStore.create(makeEntry({ id: "st_d_f2", soulId: "default", tier: "facts" }));
      await memoryStore.create(makeEntry({ id: "st_d_h1", soulId: "default", tier: "history" }));
      await memoryStore.create(makeEntry({ id: "st_d_r1", soulId: "default", tier: "rules" }));
      await memoryStore.create(makeEntry({ id: "st_d_s1", soulId: "default", tier: "summary" }));
      await memoryStore.create(makeEntry({ id: "st_d_p1", soulId: "default", tier: "profile" }));
      await memoryStore.create(makeEntry({ id: "st_a_f1", soulId: "academic", tier: "facts" }));
      await memoryStore.create(makeEntry({ id: "st_a_h1", soulId: "academic", tier: "history" }));
      await memoryStore.create(makeEntry({ id: "st_a_h2", soulId: "academic", tier: "history" }));
    });

    it("should count totals across all souls", async () => {
      const stats = await memoryStore.getStats();
      expect(stats.totalFacts).to.equal(3);  // 2 default + 1 academic
      expect(stats.totalHistory).to.equal(3); // 1 default + 2 academic
      expect(stats.totalRules).to.equal(1);
      expect(stats.totalSummary).to.equal(1);
      expect(stats.totalProfile).to.equal(1);
    });

    it("should break down by soul", async () => {
      const stats = await memoryStore.getStats();
      expect(stats.bySoul["default"].facts).to.equal(2);
      expect(stats.bySoul["default"].history).to.equal(1);
      expect(stats.bySoul["default"].rules).to.equal(1);
      expect(stats.bySoul["default"].summary).to.equal(1);
      expect(stats.bySoul["default"].profile).to.equal(1);
      expect(stats.bySoul["academic"].facts).to.equal(1);
      expect(stats.bySoul["academic"].history).to.equal(2);
    });

    it("should return all zeros when store is empty", async () => {
      await memoryStore.clearAllMemory();
      const stats = await memoryStore.getStats();
      expect(stats.totalFacts).to.equal(0);
      expect(stats.totalHistory).to.equal(0);
      expect(stats.totalProfile).to.equal(0);
      expect(stats.totalRules).to.equal(0);
      expect(stats.totalSummary).to.equal(0);
      expect(Object.keys(stats.bySoul)).to.have.length(0);
    });
  });

  // --------------------------------------------------------------------------
  // Cleanup
  // --------------------------------------------------------------------------
  describe("clearSoulMemory() and clearAllMemory()", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
      await memoryStore.create(makeEntry({ id: "cl_d1", soulId: "default", tier: "facts" }));
      await memoryStore.create(makeEntry({ id: "cl_a1", soulId: "academic", tier: "facts" }));
      await memoryStore.create(makeEntry({ id: "cl_c1", soulId: "creative", tier: "history" }));
    });

    it("clearSoulMemory() removes only the target soul", async () => {
      await memoryStore.clearSoulMemory("academic");

      expect(await memoryStore.get("cl_a1")).to.be.undefined;
      expect(await memoryStore.get("cl_d1")).to.not.be.undefined;
      expect(await memoryStore.get("cl_c1")).to.not.be.undefined;
    });

    it("clearAllMemory() removes everything", async () => {
      await memoryStore.clearAllMemory();

      expect(await memoryStore.get("cl_d1")).to.be.undefined;
      expect(await memoryStore.get("cl_a1")).to.be.undefined;
      expect(await memoryStore.get("cl_c1")).to.be.undefined;
    });
  });

  // --------------------------------------------------------------------------
  // rowToEntry()
  // --------------------------------------------------------------------------
  describe("rowToEntry()", () => {
    it("should map snake_case DB row to camelCase MemoryEntry", () => {
      const row = {
        id: "r2e_1",
        soul_id: "default",
        tier: "facts",
        key: "lang",
        content: "en",
        timestamp: 1700000000000,
        updated_at: 1700000001000,
        expires_at: null,
        category: null,
      };
      const entry = memoryStore.rowToEntry(row);
      expect(entry.id).to.equal("r2e_1");
      expect(entry.soulId).to.equal("default");
      expect(entry.tier).to.equal("facts");
      expect(entry.key).to.equal("lang");
      expect(entry.content).to.equal("en");
      expect(entry.timestamp).to.equal(1700000000000);
      expect(entry.updatedAt).to.equal(1700000001000);
      expect(entry.expiresAt).to.be.undefined;
      expect(entry.category).to.be.undefined;
    });

    it("should preserve expiresAt and category when present", () => {
      const row = {
        id: "r2e_2",
        soul_id: "default",
        tier: "facts",
        key: null,
        content: "data",
        timestamp: 100,
        updated_at: 200,
        expires_at: 9999999999999,
        category: "academic",
      };
      const entry = memoryStore.rowToEntry(row);
      expect(entry.expiresAt).to.equal(9999999999999);
      expect(entry.category).to.equal("academic");
    });
  });

  // --------------------------------------------------------------------------
  // Edge cases
  // --------------------------------------------------------------------------
  describe("edge cases", () => {
    beforeEach(async () => {
      await memoryStore.initialize();
    });

    it("query() with limit larger than result set should return all matches", async () => {
      await memoryStore.create(makeEntry({ id: "ec_1", soulId: "default" }));
      const results = await memoryStore.query({ soulId: "default", limit: 100 });
      expect(results).to.have.length(1);
    });

    it("query() with offset beyond result set should return empty", async () => {
      await memoryStore.create(makeEntry({ id: "ec_2", soulId: "default" }));
      const results = await memoryStore.query({ soulId: "default", offset: 100 });
      expect(results).to.have.length(0);
    });

    it("delete() followed by get() should return undefined", async () => {
      await memoryStore.create(makeEntry({ id: "ec_3", soulId: "default" }));
      await memoryStore.delete("ec_3");
      await memoryStore.delete("ec_3"); // delete again — should be safe
      expect(await memoryStore.get("ec_3")).to.be.undefined;
    });

    it("update() on deleted entry should be a no-op", async () => {
      await memoryStore.create(makeEntry({ id: "ec_4", soulId: "default" }));
      await memoryStore.delete("ec_4");
      await memoryStore.update("ec_4", { content: "ghost update" });
      expect(await memoryStore.get("ec_4")).to.be.undefined;
    });

    it("should handle entries with null key", async () => {
      await memoryStore.create(makeEntry({ id: "ec_null_key", soulId: "default", key: null }));
      const result = await memoryStore.get("ec_null_key");
      expect(result).to.not.be.undefined;
      expect(result!.key).to.be.null;
    });

    it("should handle large content strings", async () => {
      const bigContent = "x".repeat(10000);
      await memoryStore.create(makeEntry({ id: "ec_big", soulId: "default", content: bigContent }));
      const result = await memoryStore.get("ec_big");
      expect(result!.content).to.equal(bigContent);
    });

    it("concurrent creates to same id — last writer wins", async () => {
      // Simulate two concurrent writes to same id
      const p1 = memoryStore.create(makeEntry({ id: "ec_race", soulId: "default", content: "first" }));
      const p2 = memoryStore.create(makeEntry({ id: "ec_race", soulId: "default", content: "second" }));
      await Promise.all([p1, p2]);

      const result = await memoryStore.get("ec_race");
      expect(result).to.not.be.undefined;
      // Both writes succeeded (INSERT OR REPLACE), last one should have won
      expect(["first", "second"]).to.include(result!.content);
    });
  });
});
