/**
 * Unit tests for ReadingTimeStore.
 *
 * Covers: initialize, record, flush, getStats, cleanup, clearAll, destroy.
 */

import "mocha";
import { expect } from "chai";
import sinon from "sinon";

// Internal store for our reading time mock table
const readingTimeStore: any[] = [];

describe("ReadingTimeStore", () => {
  let sandbox: sinon.SinonSandbox;
  let store: any;

  beforeEach(() => {
    sandbox = sinon.createSandbox();
    readingTimeStore.length = 0;

    // Clear pref so initialize runs schema creation
    const zotero = (globalThis as any).Zotero;
    zotero.Prefs.clear("extensions.zotero.leadero.readingTimeSchemaVersion");

    // Add reading_time table support to DB mock
    const origQuery = zotero.DB.query;

    zotero.DB.query = (sql: string, params?: any[]) => {
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_reading_time")) return [];
      if (sql.includes("CREATE INDEX IF NOT EXISTS idx_rt_")) return [];
      if (sql.includes("INSERT INTO leadero_reading_time")) {
        if (params) {
          const COLS = 5;
          for (let i = 0; i < params.length; i += COLS) {
            readingTimeStore.push({
              item_id: params[i],
              collection_id: params[i + 1],
              duration_minutes: params[i + 2],
              started_at: params[i + 3],
              recorded_at: params[i + 4],
            });
          }
        }
        return [];
      }
      if (sql.includes("SELECT") && sql.includes("leadero_reading_time")) {
        let results = [...readingTimeStore];
        if (sql.includes("recorded_at >= ?") && params?.length > 0) {
          const from = params[0];
          results = results.filter(r => r.recorded_at >= from);
        }
        if (sql.includes("recorded_at <= ?")) {
          const toIdx = sql.indexOf("recorded_at <= ?") < sql.indexOf("recorded_at >= ?") ? 0 : 1;
          if (params?.length > toIdx) {
            results = results.filter(r => r.recorded_at <= params[toIdx]);
          }
        }
        if (sql.includes("recorded_at < ?") && params?.length > 0) {
          results = results.filter(r => r.recorded_at < params[0]);
        }
        if (sql.includes("GROUP BY item_id")) {
          const grouped = new Map<number, { item_id: number; total: number; cnt: number }>();
          for (const r of results) {
            const existing = grouped.get(r.item_id) || { item_id: r.item_id, total: 0, cnt: 0 };
            existing.total += r.duration_minutes;
            existing.cnt += 1;
            grouped.set(r.item_id, existing);
          }
          return Array.from(grouped.values())
            .sort((a, b) => b.total - a.total)
            .slice(0, 100)
            .map(r => ({ item_id: r.item_id, total: r.total, cnt: r.cnt }));
        }
        if (sql.includes("GROUP BY collection_id")) {
          const grouped = new Map<number, { collection_id: number; total: number; cnt: number }>();
          for (const r of results) {
            if (r.collection_id == null) continue;
            const existing = grouped.get(r.collection_id) || { collection_id: r.collection_id, total: 0, cnt: 0 };
            existing.total += r.duration_minutes;
            existing.cnt += 1;
            grouped.set(r.collection_id, existing);
          }
          return Array.from(grouped.values())
            .sort((a, b) => b.total - a.total)
            .slice(0, 100)
            .map(r => ({ collection_id: r.collection_id, total: r.total, cnt: r.cnt }));
        }
        if (sql.includes("COALESCE(SUM") && sql.includes("as total") && sql.includes("COUNT(*)") && sql.includes("as cnt")) {
          return [{
            total: results.reduce((s: number, r: any) => s + r.duration_minutes, 0),
            cnt: results.length,
          }];
        }
        if (sql.includes("COALESCE(SUM") && sql.includes("as total") && !sql.includes("cnt")) {
          return [{ total: results.reduce((s: number, r: any) => s + r.duration_minutes, 0) }];
        }
        return results;
      }
      if (sql.includes("DELETE FROM leadero_reading_time WHERE recorded_at < ?")) {
        const cutoff = params?.[0] || 0;
        for (let i = readingTimeStore.length - 1; i >= 0; i--) {
          if (readingTimeStore[i].recorded_at < cutoff) {
            readingTimeStore.splice(i, 1);
          }
        }
        return [];
      }
      if (sql.includes("DELETE FROM leadero_reading_time WHERE item_id IN")) {
        const ids = new Set(params || []);
        for (let i = readingTimeStore.length - 1; i >= 0; i--) {
          if (ids.has(readingTimeStore[i].item_id)) {
            readingTimeStore.splice(i, 1);
          }
        }
        return [];
      }
      if (sql.includes("DELETE FROM leadero_reading_time WHERE collection_id IN")) {
        const ids = new Set(params || []);
        for (let i = readingTimeStore.length - 1; i >= 0; i--) {
          if (ids.has(readingTimeStore[i].collection_id)) {
            readingTimeStore.splice(i, 1);
          }
        }
        return [];
      }
      if (sql.includes("DELETE FROM leadero_reading_time")) {
        readingTimeStore.length = 0;
        return [];
      }
      return origQuery.call(zotero.DB, sql, params);
    };

    zotero.DB.queryAsync = async (sql: string, params?: any[]) => {
      return zotero.DB.query(sql, params);
    };
  });

  afterEach(() => {
    if (store) {
      try { store.destroy(); } catch { /* ignore */ }
    }
    sandbox.restore();
  });

  async function createStore() {
    const mod = await import("../../src/core/reading/ReadingTimeStore");
    return mod.default;
  }

  // ── initialize ────────────────────────────────────────────────

  describe("initialize", () => {
    it("should initialize without error", async () => {
      store = await createStore();
      await store.initialize();
      // Second call should be no-op
      await store.initialize();
    });
  });

  // ── record + flush ────────────────────────────────────────────

  describe("record + flush", () => {
    it("should buffer records and flush to DB", async () => {
      store = await createStore();
      await store.initialize();

      store.record({
        itemId: 1,
        durationMinutes: 15,
        startedAt: Date.now() - 900000,
      });

      store.record({
        itemId: 2,
        collectionId: 100,
        durationMinutes: 10,
        startedAt: Date.now() - 600000,
      });

      await store.flush();

      expect(readingTimeStore.length).to.equal(2);
      expect(readingTimeStore[0].item_id).to.equal(1);
      expect(readingTimeStore[0].duration_minutes).to.equal(15);
      expect(readingTimeStore[1].collection_id).to.equal(100);
    });

    it("should handle NaN itemId gracefully", async () => {
      store = await createStore();
      await store.initialize();

      store.record({
        itemId: NaN,
        durationMinutes: 5,
        startedAt: Date.now(),
      });

      await store.flush();

      expect(readingTimeStore.length).to.equal(1);
      expect(readingTimeStore[0].item_id).to.equal(0);
    });

    it("should not record when not initialized", async () => {
      store = await createStore();

      store.record({
        itemId: 1,
        durationMinutes: 5,
        startedAt: Date.now(),
      });

      await store.flush();

      expect(readingTimeStore.length).to.equal(0);
    });
  });

  // ── getStats ──────────────────────────────────────────────────

  describe("getStats", () => {
    it("should return total minutes and sessions", async () => {
      store = await createStore();
      await store.initialize();

      store.record({ itemId: 1, durationMinutes: 20, startedAt: Date.now() - 600000 });
      store.record({ itemId: 2, durationMinutes: 30, startedAt: Date.now() - 300000 });

      const stats = await store.getStats();

      expect(stats.totalMinutes).to.equal(50);
      expect(stats.totalSessions).to.equal(2);
      expect(stats.byItem).to.be.an("array");
    });

    it("should return today minutes", async () => {
      store = await createStore();
      await store.initialize();

      store.record({ itemId: 1, durationMinutes: 10, startedAt: Date.now() });

      const stats = await store.getStats();

      expect(stats.todayMinutes).to.be.at.least(10);
    });
  });

  // ── cleanup ───────────────────────────────────────────────────

  describe("cleanup", () => {
    it("should remove records older than N days", async () => {
      store = await createStore();
      await store.initialize();

      // Insert an old record directly
      readingTimeStore.push({
        item_id: 99,
        collection_id: null,
        duration_minutes: 5,
        started_at: Date.now() - 200 * 24 * 60 * 60 * 1000,
        recorded_at: Date.now() - 200 * 24 * 60 * 60 * 1000,
      });

      // Insert a recent record
      store.record({ itemId: 1, durationMinutes: 10, startedAt: Date.now() });
      await store.flush();

      await store.cleanup(180);

      const hasOld = readingTimeStore.some(r => r.item_id === 99);
      expect(hasOld).to.be.false;
    });
  });

  // ── clearAll ──────────────────────────────────────────────────

  describe("clearAll", () => {
    it("should clear buffer and DB records", async () => {
      store = await createStore();
      await store.initialize();

      store.record({ itemId: 1, durationMinutes: 5, startedAt: Date.now() });
      await store.flush();
      expect(readingTimeStore.length).to.be.at.least(1);

      await store.clearAll();
      expect(readingTimeStore.length).to.equal(0);
    });
  });

  // ── deleteByItemIds ───────────────────────────────────────────

  describe("deleteByItemIds", () => {
    it("should delete records for specified items", async () => {
      store = await createStore();
      await store.initialize();

      store.record({ itemId: 1, durationMinutes: 5, startedAt: Date.now() });
      store.record({ itemId: 2, durationMinutes: 10, startedAt: Date.now() });
      await store.flush();

      await store.deleteByItemIds([1]);

      const remaining = readingTimeStore.filter(r => r.item_id === 1);
      expect(remaining).to.have.length(0);
    });

    it("should handle empty itemIds array", async () => {
      store = await createStore();
      await store.initialize();

      await store.deleteByItemIds([]);
      // No crash
    });
  });

  // ── deleteByCollectionIds ─────────────────────────────────────

  describe("deleteByCollectionIds", () => {
    it("should delete records for specified collections", async () => {
      store = await createStore();
      await store.initialize();

      store.record({ itemId: 1, collectionId: 50, durationMinutes: 5, startedAt: Date.now() });
      store.record({ itemId: 2, collectionId: 51, durationMinutes: 10, startedAt: Date.now() });
      await store.flush();

      await store.deleteByCollectionIds([50]);

      const remaining = readingTimeStore.filter(r => r.collection_id === 50);
      expect(remaining).to.have.length(0);
    });

    it("should handle empty collectionIds array", async () => {
      store = await createStore();
      await store.initialize();

      await store.deleteByCollectionIds([]);
      // No crash
    });
  });

  // ── destroy ───────────────────────────────────────────────────

  describe("destroy", () => {
    it("should stop flush timer and reset state", async () => {
      store = await createStore();
      await store.initialize();

      store.record({ itemId: 1, durationMinutes: 5, startedAt: Date.now() });

      await store.destroy();

      expect(readingTimeStore.length).to.be.at.least(1);
    });
  });
});
