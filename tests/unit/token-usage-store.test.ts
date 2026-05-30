/**
 * Unit tests for TokenUsageStore
 *
 * Tests record/flush cycle, getStats aggregation, cleanup, and pricing model.
 * Uses in-memory mock DB with local SQL handlers for the token_usage table.
 */

import { expect } from "chai";
import tokenUsageStore from "../../src/core/ai/TokenUsageStore";
import { getPricing, estimateCostSimple } from "../../src/core/ai/modelPricing";

// ─── Token usage mock DB ──────────────────────────────────────────

let usageStore = new Map<string, any>();

function resetUsageStore(): void {
  usageStore.clear();
}

function insertMockRecord(overrides: Partial<any> & { id: string }): void {
  usageStore.set(overrides.id, {
    id: overrides.id,
    feature: overrides.feature ?? "chat",
    model_id: overrides.modelId ?? "gpt-4o",
    prompt_tokens: overrides.promptTokens ?? 0,
    completion_tokens: overrides.completionTokens ?? 0,
    total_tokens: overrides.totalTokens ?? 0,
    cache_read_tokens: overrides.cacheReadTokens ?? 0,
    cache_write_tokens: overrides.cacheWriteTokens ?? 0,
    reasoning_tokens: overrides.reasoningTokens ?? 0,
    is_estimated: overrides.isEstimated ?? 0,
    session_id: overrides.sessionId ?? null,
    soul_id: overrides.soulId ?? null,
    created_at: overrides.createdAt ?? Date.now(),
  });
}

/**
 * Install token_usage SQL handlers into the Zotero mock.
 */
function installUsageMock(): void {
  const zotero = (globalThis as any).Zotero;
  const originalQuery = zotero.DB.query.bind(zotero.DB);

  function handleUsageQuery(sql: string, params?: any[]): any[] {
    // DDL passthrough
    if (sql.includes("CREATE TABLE") || sql.includes("CREATE INDEX") || sql.includes("ALTER TABLE")) return [];

    // INSERT
    if (sql.includes("INSERT INTO leadero_token_usage")) {
      const id = String(Date.now()) + "_" + Math.random().toString(36).slice(2);
      usageStore.set(id, {
        id,
        feature: params![0], model_id: params![1],
        prompt_tokens: params![2], completion_tokens: params![3], total_tokens: params![4],
        cache_read_tokens: params![5], cache_write_tokens: params![6], reasoning_tokens: params![7],
        is_estimated: params![8], session_id: params![9], soul_id: params![10], created_at: params![11],
      });
      return [];
    }

    // DELETE (cleanup)
    if (sql.includes("DELETE FROM leadero_token_usage") && sql.includes("created_at < ?")) {
      const cutoff = params![0];
      for (const [id, entry] of usageStore.entries()) {
        if (entry.created_at < cutoff) usageStore.delete(id);
      }
      return [];
    }

    // Heatmap: SELECT created_at, total_tokens, 1 as cnt WHERE created_at >= ?
    if (sql.includes("1 as cnt") && sql.includes("created_at >= ?") && !sql.includes("COUNT")) {
      return Array.from(usageStore.values())
        .filter((e: any) => e.created_at >= params![0])
        .map((e: any) => ({ created_at: e.created_at, total_tokens: e.total_tokens, cnt: 1 }));
    }

    // SUM / COUNT aggregation (overall totals)
    if (sql.includes("COALESCE(SUM(total_tokens),0)") && sql.includes("COUNT(*) as cnt")) {
      let results = filterBySql(sql, params || []);
      const agg = results.reduce((s: any, e: any) => {
        s.total += e.total_tokens || 0;
        s.cnt++;
        s.pt += e.prompt_tokens || 0;
        s.ct += e.completion_tokens || 0;
        s.crt += e.cache_read_tokens || 0;
        s.rt += e.reasoning_tokens || 0;
        return s;
      }, { total: 0, cnt: 0, pt: 0, ct: 0, crt: 0, rt: 0 });
      return [agg];
    }

    // Today's total (no COUNT, has created_at >= ?)
    if (sql.includes("COALESCE(SUM(total_tokens),0)") && !sql.includes("COUNT")) {
      const todayMs = params![params!.length - 1];
      let results = Array.from(usageStore.values()).filter((e: any) => e.created_at >= todayMs);
      if (params!.length > 1) {
        results = filterBySql(sql, params!.slice(0, -1), results);
      }
      return [{ total: results.reduce((s: number, e: any) => s + (e.total_tokens || 0), 0) }];
    }

    // GROUP BY model_id, feature, or soul_id
    const groupKey = sql.includes("GROUP BY model_id") ? "model_id"
      : sql.includes("GROUP BY feature") ? "feature"
      : sql.includes("GROUP BY soul_id") ? "soul_id" : null;
    if (groupKey) {
      let results = filterBySql(sql, params || []);
      if (sql.includes("soul_id IS NOT NULL")) results = results.filter((e: any) => e.soul_id != null);
      const grouped = new Map<string, any>();
      for (const r of results) {
        const key = r[groupKey];
        if (key == null) continue;
        const acc = grouped.get(key) || { [groupKey]: key, cnt: 0, total: 0, pt: 0, ct: 0, crt: 0, rt: 0 };
        acc.cnt++; acc.total += r.total_tokens || 0;
        acc.pt += r.prompt_tokens || 0; acc.ct += r.completion_tokens || 0;
        acc.crt += r.cache_read_tokens || 0; acc.rt += r.reasoning_tokens || 0;
        grouped.set(key, acc);
      }
      return Array.from(grouped.values()).sort((a, b) => b.total - a.total);
    }

    return originalQuery(sql, params);
  }

  zotero.DB.query = handleUsageQuery;
  zotero.DB.queryAsync = async (sql: string, params?: any[]) => handleUsageQuery(sql, params);
}

function filterBySql(sql: string, params: any[], source?: any[]): any[] {
  let results = source || Array.from(usageStore.values());
  if (sql.includes("created_at >= ?") && sql.includes("created_at <= ?")) {
    results = results.filter((e: any) => e.created_at >= params[0] && e.created_at <= params[1]);
  }
  for (const [col, field] of [["feature = ?", "feature"], ["model_id = ?", "model_id"]] as const) {
    if (sql.includes(col)) {
      const idx = (sql.substring(0, sql.indexOf(col)).match(/\?/g) || []).length;
      results = results.filter((e: any) => e[field] === params[idx]);
    }
  }
  return results;
}

// ─── Tests ────────────────────────────────────────────────────────

describe("TokenUsageStore", () => {
  beforeEach(async () => {
    resetUsageStore();
    installUsageMock();
    await tokenUsageStore.destroy();
    resetUsageStore();
    installUsageMock();
    await tokenUsageStore.initialize();
  });

  after(async () => { await tokenUsageStore.destroy(); });

  describe("record + flush cycle", () => {
    it("should buffer records and flush them to the store", async () => {
      tokenUsageStore.record({ feature: "chat", modelId: "gpt-4o", promptTokens: 100, completionTokens: 50, totalTokens: 150 });
      expect(usageStore.size).to.equal(0); // still buffered
      await tokenUsageStore.flush();
      expect(usageStore.size).to.equal(1);
    });

    it("should ignore record calls before initialize", async () => {
      await tokenUsageStore.destroy();
      tokenUsageStore.record({ feature: "chat", modelId: "gpt-4o", promptTokens: 10, completionTokens: 5, totalTokens: 15 });
      expect(usageStore.size).to.equal(0);
    });
  });

  describe("getStats", () => {
    it("should aggregate totals across multiple records", async () => {
      tokenUsageStore.record({ feature: "chat", modelId: "gpt-4o", promptTokens: 200, completionTokens: 100, totalTokens: 300 });
      tokenUsageStore.record({ feature: "agent", modelId: "gpt-4o", promptTokens: 300, completionTokens: 150, totalTokens: 450 });
      await tokenUsageStore.flush();
      const stats = await tokenUsageStore.getStats();
      expect(stats.totalTokens).to.equal(750);
      expect(stats.totalCalls).to.equal(2);
      expect(stats.totalInputTokens).to.equal(500);
      expect(stats.totalOutputTokens).to.equal(250);
    });

    it("should filter by feature", async () => {
      tokenUsageStore.record({ feature: "chat", modelId: "gpt-4o", promptTokens: 100, completionTokens: 50, totalTokens: 150 });
      tokenUsageStore.record({ feature: "agent", modelId: "gpt-4o", promptTokens: 200, completionTokens: 100, totalTokens: 300 });
      await tokenUsageStore.flush();
      const stats = await tokenUsageStore.getStats({ feature: "chat" });
      expect(stats.totalCalls).to.equal(1);
      expect(stats.totalTokens).to.equal(150);
    });

    it("should calculate estimated cost from pricing model", async () => {
      tokenUsageStore.record({ feature: "chat", modelId: "gpt-4o", promptTokens: 1000, completionTokens: 500, totalTokens: 1500 });
      await tokenUsageStore.flush();
      const stats = await tokenUsageStore.getStats();
      expect(stats.estimatedCost).to.be.closeTo(estimateCostSimple(1000, 500, "gpt-4o"), 0.0001);
      expect(stats.costCurrency).to.equal("USD");
    });

    it("should group by model in byModel array", async () => {
      tokenUsageStore.record({ feature: "chat", modelId: "gpt-4o", promptTokens: 100, completionTokens: 50, totalTokens: 150 });
      tokenUsageStore.record({ feature: "chat", modelId: "claude-sonnet-4-20250514", promptTokens: 200, completionTokens: 100, totalTokens: 300 });
      await tokenUsageStore.flush();
      const stats = await tokenUsageStore.getStats();
      expect(stats.byModel.length).to.equal(2);
      expect(stats.byModel[0].modelId).to.equal("claude-sonnet-4-20250514"); // higher tokens first
    });
  });

  describe("cleanup", () => {
    it("should remove records older than maxAge days", async () => {
      const now = Date.now();
      insertMockRecord({ id: "old", createdAt: now - 200 * 86400000, totalTokens: 100 });
      insertMockRecord({ id: "recent", createdAt: now, totalTokens: 200 });
      expect(usageStore.size).to.equal(2);
      await tokenUsageStore.cleanup(180);
      expect(usageStore.size).to.equal(1);
      expect(usageStore.has("recent")).to.be.true;
    });
  });

  describe("pricing model", () => {
    it("should match prefix for known models", () => {
      const p = getPricing("gpt-4o-mini");
      expect(p.currency).to.equal("USD");
      expect(p.inputPer1K).to.equal(0.0025);
    });

    it("should return default pricing for unknown models", () => {
      const p = getPricing("unknown-model-x");
      expect(p.currency).to.equal("USD");
      expect(p.inputPer1K).to.equal(0.005);
    });

    it("should match specific prefix before generic fallback", () => {
      expect(getPricing("gemini-2.5-pro").inputPer1K).to.equal(0.00125);
      expect(getPricing("gemini-1.5-flash").inputPer1K).to.equal(0.000075);
    });

    it("should handle CNY currency for glm models", () => {
      expect(getPricing("glm-4-plus").currency).to.equal("CNY");
    });
  });
});
