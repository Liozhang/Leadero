/**
 * Unit tests for ExperienceStore
 *
 * Tests CRUD operations for the experience_log table using
 * an in-memory mock DB (same pattern as brain-store.test.ts).
 */

import { expect } from "chai";
import type { ExperienceEntry } from "../../src/types/experience";

// ─── Experience mock DB ────────────────────────────────────────────

let experienceStore = new Map<string, any>();

function resetExperienceStores(): void {
  experienceStore.clear();
}

/**
 * Directly insert an entry into the mock store for predictable testing.
 */
function insertMockEntry(overrides: Partial<any> & { id: string }): void {
  experienceStore.set(overrides.id, {
    id: overrides.id,
    session_id: overrides.sessionId ?? "s-default",
    soul_id: overrides.soulId ?? "__global__",
    tool_id: overrides.toolId ?? "tool-default",
    input_summary: overrides.inputSummary ?? null,
    success: overrides.success === true ? 1 : 0,
    error_type: overrides.errorType ?? null,
    error_detail: overrides.errorDetail ?? null,
    duration_ms: overrides.durationMs ?? 0,
    tokens_used: overrides.tokensUsed ?? 0,
    result_size: overrides.resultSize ?? 0,
    created_at: overrides.createdAt ?? Date.now(),
  });
}

/**
 * Install experience_log SQL handlers into the Zotero mock.
 */
function installExperienceMock(): void {
  const zotero = (globalThis as any).Zotero;
  const originalQuery = zotero.DB.query.bind(zotero.DB);

  function handleExperienceQuery(sql: string, params?: any[]): any[] {
    // ── CREATE TABLE / CREATE INDEX / ALTER TABLE ──────────
    if (sql.includes("CREATE TABLE IF NOT EXISTS")) return [];
    if (sql.includes("CREATE INDEX IF NOT EXISTS")) return [];
    if (sql.includes("CREATE UNIQUE INDEX IF NOT EXISTS")) return [];
    if (sql.includes("ALTER TABLE")) return [];
    if (sql.includes("sqlite_master")) return [];

    // ── INSERT INTO leadero_experience_log ──────────────────
    if (sql.includes("INSERT INTO leadero_experience_log")) {
      const id = params![0];
      experienceStore.set(id, {
        id: params![0],
        session_id: params![1],
        soul_id: params![2],
        tool_id: params![3],
        input_summary: params![4],
        success: params![5],
        error_type: params![6],
        error_detail: params![7],
        duration_ms: params![8],
        tokens_used: params![9],
        result_size: params![10],
        created_at: params![11],
      });
      return [];
    }

    // ── DELETE FROM leadero_experience_log ──────────────────
    if (sql.includes("DELETE FROM leadero_experience_log")) {
      if (sql.includes("WHERE created_at < ?")) {
        const cutoff = params![0];
        for (const [id, row] of experienceStore.entries()) {
          if (row.created_at < cutoff) {
            experienceStore.delete(id);
          }
        }
      } else {
        experienceStore.clear();
      }
      return [];
    }

    // ── Aggregate stats: getToolStats ───────────────────────
    // "SELECT COUNT(*) as total ... FROM leadero_experience_log WHERE tool_id = ?"
    if (sql.includes("COUNT(*) as total") && sql.includes("leadero_experience_log")) {
      let results = Array.from(experienceStore.values());
      if (sql.includes("WHERE tool_id = ?") && params) {
        results = results.filter((r) => r.tool_id === params[0]);
      }
      const successes = results.filter((r) => r.success === 1).length;
      const failures = results.filter((r) => r.success === 0).length;
      const avgDur = results.length > 0
        ? results.reduce((s: number, r: any) => s + (r.duration_ms || 0), 0) / results.length
        : 0;
      return [{
        total: results.length,
        successes,
        failures,
        avg_dur: avgDur,
      }];
    }

    // ── COUNT(*) as cnt FROM leadero_experience_log ─────────
    if (sql.includes("COUNT(*)") && sql.includes("leadero_experience_log") && sql.includes("as cnt")) {
      let results = Array.from(experienceStore.values());
      let paramIdx = 0;
      if (sql.includes("WHERE")) {
        if (sql.includes("tool_id = ?")) {
          results = results.filter((r) => r.tool_id === params![paramIdx++]);
        }
        if (sql.includes("success = ?")) {
          results = results.filter((r) => r.success === params![paramIdx++]);
        }
        if (sql.includes("created_at >= ?")) {
          results = results.filter((r) => r.created_at >= params![paramIdx++]);
        }
      }
      return [{ cnt: results.length }];
    }

    // ── SELECT * FROM leadero_experience_log ────────────────
    if (sql.includes("SELECT * FROM leadero_experience_log")) {
      let results = Array.from(experienceStore.values());
      let paramIdx = 0;

      if (sql.includes("WHERE")) {
        // Apply filters in the order they appear in the WHERE clause
        // The source code builds conditions sequentially:
        // tool_id, session_id, soul_id, success, error_type, since
        if (sql.includes("tool_id = ?")) {
          const val = params![paramIdx++];
          results = results.filter((r) => r.tool_id === val);
        }
        if (sql.includes("session_id = ?")) {
          const val = params![paramIdx++];
          results = results.filter((r) => r.session_id === val);
        }
        if (sql.includes("soul_id = ?")) {
          const val = params![paramIdx++];
          results = results.filter((r) => r.soul_id === val);
        }
        if (sql.includes("success = ?")) {
          const val = params![paramIdx++];
          results = results.filter((r) => r.success === val);
        }
        if (sql.includes("error_type = ?")) {
          const val = params![paramIdx++];
          results = results.filter((r) => r.error_type === val);
        }
        if (sql.includes("created_at >= ?")) {
          const val = params![paramIdx++];
          results = results.filter((r) => r.created_at >= val);
        }
      }

      // ORDER BY created_at DESC
      if (sql.includes("ORDER BY created_at DESC")) {
        results.sort((a: any, b: any) => b.created_at - a.created_at);
      }

      // LIMIT
      if (sql.includes("LIMIT ?")) {
        const limit = params![paramIdx++];
        results = results.slice(0, limit);
      }

      // OFFSET
      if (sql.includes("OFFSET ?")) {
        const offset = params![paramIdx++];
        results = results.slice(offset);
      }

      return results;
    }

    // ── INSERT INTO leadero_reflections ─────────────────────
    if (sql.includes("INSERT INTO leadero_reflections")) {
      return [];
    }

    return undefined as any;
  }

  zotero.DB.query = (sql: string, params?: any[]): any[] => {
    const expResult = handleExperienceQuery(sql, params);
    if (expResult !== undefined) return expResult;
    return originalQuery(sql, params);
  };

  zotero.DB.queryAsync = async (sql: string, params?: any[]): Promise<any[]> => {
    return zotero.DB.query(sql, params);
  };
}

import experienceStoreModule from "../../src/core/experience/ExperienceStore";

// ─── Tests ─────────────────────────────────────────────────────────

describe("ExperienceStore", () => {
  before(() => {
    installExperienceMock();
  });

  // Re-install mock before each test to ensure it's the active handler
  // (other test files may have overwritten DB.query in their own before())
  beforeEach(() => {
    installExperienceMock();
    resetExperienceStores();
    (experienceStoreModule as any).initialized = false;
  });

  // ── initialize ───────────────────────────────────────────────

  describe("initialize()", () => {
    it("should resolve without error", async () => {
      await experienceStoreModule.initialize();
    });

    it("should be idempotent", async () => {
      await experienceStoreModule.initialize();
      await experienceStoreModule.initialize();
    });
  });

  // ── record + query round-trip ────────────────────────────────

  describe("record() + query()", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
    });

    it("should record and retrieve an entry", async () => {
      const id = await experienceStoreModule.record({
        sessionId: "sess-1",
        soulId: "__global__",
        toolId: "search-library",
        inputSummary: "searched for transformers",
        success: true,
        durationMs: 150,
        tokensUsed: 50,
        resultSize: 3,
      });

      expect(id).to.be.a("string");
      expect(id).to.match(/^exp_/);

      const entries = await experienceStoreModule.query({ sessionId: "sess-1" });
      expect(entries).to.have.length(1);
      expect(entries[0].toolId).to.equal("search-library");
      expect(entries[0].success).to.be.true;
      expect(entries[0].durationMs).to.equal(150);
    });

    it("should record a failure entry", async () => {
      await experienceStoreModule.record({
        sessionId: "sess-2",
        toolId: "get-pdf-text",
        success: false,
        errorType: "timeout",
        errorDetail: "PDF extraction timed out after 30s",
        durationMs: 30000,
      });

      const entries = await experienceStoreModule.query({ toolId: "get-pdf-text" });
      expect(entries).to.have.length(1);
      expect(entries[0].success).to.be.false;
      expect(entries[0].errorType).to.equal("timeout");
    });
  });

  // ── query filters ────────────────────────────────────────────

  describe("query() filters", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
      // Use direct insertion with distinct timestamps
      insertMockEntry({
        id: "exp-1",
        sessionId: "s1",
        toolId: "tool_a",
        success: true,
        durationMs: 100,
        createdAt: 1000,
      });
      insertMockEntry({
        id: "exp-2",
        sessionId: "s2",
        toolId: "tool_a",
        success: false,
        errorType: "timeout",
        durationMs: 30000,
        createdAt: 2000,
      });
      insertMockEntry({
        id: "exp-3",
        sessionId: "s3",
        toolId: "tool_b",
        success: true,
        durationMs: 200,
        createdAt: 3000,
      });
    });

    it("should filter by toolId", async () => {
      const entries = await experienceStoreModule.query({ toolId: "tool_a" });
      expect(entries).to.have.length(2);
      expect(entries.every((e) => e.toolId === "tool_a")).to.be.true;
    });

    it("should filter by success", async () => {
      const successes = await experienceStoreModule.query({ success: true });
      expect(successes).to.have.length(2);

      const failures = await experienceStoreModule.query({ success: false });
      expect(failures).to.have.length(1);
      expect(failures[0].errorType).to.equal("timeout");
    });

    it("should filter by since", async () => {
      const entries = await experienceStoreModule.query({ since: 2000 });
      expect(entries).to.have.length(2);
    });

    it("should combine filters", async () => {
      const entries = await experienceStoreModule.query({
        toolId: "tool_a",
        success: true,
      });
      expect(entries).to.have.length(1);
      expect(entries[0].sessionId).to.equal("s1");
    });

    it("should return empty for non-matching filter", async () => {
      const entries = await experienceStoreModule.query({ toolId: "nonexistent" });
      expect(entries).to.deep.equal([]);
    });
  });

  // ── getToolStats ─────────────────────────────────────────────

  describe("getToolStats()", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
      insertMockEntry({
        id: "stat-1",
        toolId: "my-tool",
        success: true,
        durationMs: 100,
        createdAt: 1000,
      });
      insertMockEntry({
        id: "stat-2",
        toolId: "my-tool",
        success: true,
        durationMs: 200,
        createdAt: 2000,
      });
      insertMockEntry({
        id: "stat-3",
        toolId: "my-tool",
        success: false,
        errorType: "api_error",
        durationMs: 50,
        createdAt: 3000,
      });
    });

    it("should return correct aggregate stats", async () => {
      const stats = await experienceStoreModule.getToolStats("my-tool");

      expect(stats.totalCalls).to.equal(3);
      expect(stats.successCount).to.equal(2);
      expect(stats.failCount).to.equal(1);
      expect(stats.avgDurationMs).to.equal(117); // (100+200+50)/3 ≈ 117
    });

    it("should return zeros for unknown tool", async () => {
      const stats = await experienceStoreModule.getToolStats("nonexistent");
      expect(stats.totalCalls).to.equal(0);
      expect(stats.successCount).to.equal(0);
      expect(stats.failCount).to.equal(0);
    });
  });

  // ── count ────────────────────────────────────────────────────

  describe("count()", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
      insertMockEntry({
        id: "cnt-1",
        toolId: "t1",
        success: true,
        durationMs: 100,
        createdAt: 1000,
      });
      insertMockEntry({
        id: "cnt-2",
        toolId: "t2",
        success: false,
        errorType: "validation",
        durationMs: 10,
        createdAt: 2000,
      });
    });

    it("should count all entries", async () => {
      const count = await experienceStoreModule.count();
      expect(count).to.equal(2);
    });

    it("should count with filter", async () => {
      const count = await experienceStoreModule.count({ success: true });
      expect(count).to.equal(1);
    });

    it("should count with toolId filter", async () => {
      const count = await experienceStoreModule.count({ toolId: "t1" });
      expect(count).to.equal(1);
    });

    it("should return 0 for non-matching filter", async () => {
      const count = await experienceStoreModule.count({ toolId: "nonexistent" });
      expect(count).to.equal(0);
    });
  });

  // ── cleanupOlderThan ─────────────────────────────────────────

  describe("cleanupOlderThan()", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
    });

    it("should remove entries older than specified days", async () => {
      const now = Date.now();
      const oldTime = now - 100 * 24 * 60 * 60 * 1000;
      const recentTime = now - 5 * 24 * 60 * 60 * 1000;

      insertMockEntry({ id: "old-entry", toolId: "t1", success: true, createdAt: oldTime });
      insertMockEntry({ id: "recent-entry", toolId: "t2", success: true, createdAt: recentTime });

      const deleted = await experienceStoreModule.cleanupOlderThan(30);

      expect(deleted).to.equal(1);
      expect(experienceStore.has("old-entry")).to.be.false;
      expect(experienceStore.has("recent-entry")).to.be.true;
    });

    it("should return 0 when nothing to clean", async () => {
      const deleted = await experienceStoreModule.cleanupOlderThan(999);
      expect(deleted).to.equal(0);
    });
  });

  // ── getRecentFailures / getRecentEntries ─────────────────────

  describe("getRecentFailures()", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
      insertMockEntry({
        id: "fail-1",
        toolId: "fail-tool",
        success: false,
        errorType: "api_error",
        durationMs: 100,
        createdAt: 1000,
      });
      insertMockEntry({
        id: "ok-1",
        toolId: "ok-tool",
        success: true,
        durationMs: 50,
        createdAt: 2000,
      });
      insertMockEntry({
        id: "fail-2",
        toolId: "fail-tool",
        success: false,
        errorType: "timeout",
        durationMs: 30000,
        createdAt: 3000,
      });
    });

    it("should return only failures", async () => {
      const failures = await experienceStoreModule.getRecentFailures();
      expect(failures).to.have.length(2);
      expect(failures.every((e) => e.success === false)).to.be.true;
    });

    it("should filter by toolId", async () => {
      const failures = await experienceStoreModule.getRecentFailures("fail-tool");
      expect(failures).to.have.length(2);
    });

    it("should return empty for tool with no failures", async () => {
      const failures = await experienceStoreModule.getRecentFailures("ok-tool");
      expect(failures).to.deep.equal([]);
    });
  });

  describe("getRecentEntries()", () => {
    beforeEach(async () => {
      await experienceStoreModule.initialize();
    });

    it("should return entries within the specified time window", async () => {
      const now = Date.now();

      insertMockEntry({ id: "recent", toolId: "t1", success: true, createdAt: now - 10 * 24 * 60 * 60 * 1000 });
      insertMockEntry({ id: "ancient", toolId: "t2", success: true, createdAt: now - 60 * 24 * 60 * 60 * 1000 });

      const entries = await experienceStoreModule.getRecentEntries(30);
      expect(entries).to.have.length(1);
      expect(entries[0].id).to.equal("recent");
    });

    it("should return empty for no entries", async () => {
      const entries = await experienceStoreModule.getRecentEntries(30);
      expect(entries).to.deep.equal([]);
    });
  });
});
