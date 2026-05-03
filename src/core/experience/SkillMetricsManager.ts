/**
 * SkillMetricsManager — Maintains the materialized skill_metrics table.
 *
 * Uses incremental moving-average updates after each tool call to keep
 * per-skill effectiveness stats current without scanning the full log.
 *
 * The skill_metrics table is a materialized view of experience_log,
 * providing O(1) lookups for strategy decisions in the critical path.
 */

import type { SkillMetric, ErrorType } from "../../types/experience";

const GLOBAL_SOUL_ID = "__global__";

class SkillMetricsManager {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    // Table creation is handled by ExperienceStore.initialize()
    const { default: experienceStore } = await import("./ExperienceStore");
    await experienceStore.initialize();
    this.initialized = true;
  }

  // ── Incremental update after a tool call ─────────────
  //
  // 重要: 整个 read-modify-write 包裹在 executeTransaction 中，
  // 防止 runToolCallsConcurrently 中同一 tool 并发调用时的竞争条件。
  // 两个并发调用会串行化：第二个在第一个 COMMIT 后才能读到更新后的值。

  async recordCall(params: {
    toolId: string;
    success: boolean;
    durationMs: number;
    errorType?: ErrorType;
    tokensUsed?: number;
    resultSize?: number;
    contextKey?: string;
  }): Promise<void> {
    if (!this.initialized) await this.initialize();

    const now = Date.now();

    await Zotero.DB.executeTransaction(async () => {
      // Read existing metric INSIDE the transaction — serialized by SQLite lock
      const rows = (await Zotero.DB.queryAsync(
        "SELECT * FROM skill_metrics WHERE tool_id = ?",
        [params.toolId],
      )) as Array<any>;

      const row = rows?.[0] || null;
      const existing = row ? this.rowToMetric(row) : null;

      if (!existing) {
        const errorPatterns = params.errorType
          ? JSON.stringify([{ errorType: params.errorType, count: 1 }])
          : "[]";
        const contextProfile = params.contextKey
          ? JSON.stringify({ [params.contextKey]: { calls: 1, successRate: params.success ? 1 : 0 } })
          : "{}";

        await Zotero.DB.queryAsync(
          `INSERT INTO skill_metrics
            (tool_id, total_calls, success_count, fail_count, avg_duration_ms,
             avg_result_size, total_tokens, last_called_at, last_error_at,
             dominant_error, error_patterns, context_profile, updated_at)
           VALUES (?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            params.toolId,
            params.success ? 1 : 0,
            params.success ? 0 : 1,
            params.durationMs,
            params.resultSize ?? 0,
            params.tokensUsed ?? 0,
            now,
            params.success ? null : now,
            params.errorType ?? null,
            errorPatterns,
            contextProfile,
            now,
          ],
        );
      } else {
        const newTotal = existing.totalCalls + 1;
        const newSuccessCount = existing.successCount + (params.success ? 1 : 0);
        const newFailCount = existing.failCount + (params.success ? 0 : 1);
        // Welford's online mean update
        const newAvgDuration = existing.avgDurationMs +
          (params.durationMs - existing.avgDurationMs) / newTotal;
        const newAvgResultSize = existing.avgResultSize +
          ((params.resultSize || 0) - existing.avgResultSize) / newTotal;

        // Update error patterns
        const errorPatterns = this.updateErrorPatterns(
          existing.errorPatterns,
          params.errorType,
        );
        const contextProfile = this.updateContextProfile(
          existing.contextProfile,
          params.contextKey,
          params.success,
        );
        const dominantError = this.findDominantError(errorPatterns);

        await Zotero.DB.queryAsync(
          `UPDATE skill_metrics SET
            total_calls = ?, success_count = ?, fail_count = ?,
            avg_duration_ms = ?, avg_result_size = ?, total_tokens = total_tokens + ?,
            last_called_at = ?, last_error_at = ?,
            dominant_error = ?, error_patterns = ?, context_profile = ?,
            updated_at = ?
           WHERE tool_id = ?`,
          [
            newTotal, newSuccessCount, newFailCount,
            Math.round(newAvgDuration), Math.round(newAvgResultSize),
            params.tokensUsed ?? 0,
            now,
            params.success ? (existing.lastErrorAt ?? null) : now,
            dominantError ?? null,
            JSON.stringify(errorPatterns),
            JSON.stringify(contextProfile),
            now,
            params.toolId,
          ],
        );
      }
    });
  }

  // ── Get a single tool's metrics ──────────────────────

  async getMetric(toolId: string): Promise<SkillMetric | null> {
    if (!this.initialized) await this.initialize();

    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM skill_metrics WHERE tool_id = ?",
      [toolId],
    )) as Array<any>;

    if (!rows || rows.length === 0) return null;
    return this.rowToMetric(rows[0]);
  }

  // ── Get all metrics ──────────────────────────────────

  async getAllMetrics(): Promise<SkillMetric[]> {
    if (!this.initialized) await this.initialize();

    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM skill_metrics ORDER BY total_calls DESC",
    )) as Array<any>;

    return (rows || []).map((r) => this.rowToMetric(r));
  }

  // ── Get effectiveness summary ────────────────────────

  async getEffectiveness(toolId: string): Promise<{
    successRate: number;
    avgDurationMs: number;
    totalCalls: number;
  } | null> {
    const metric = await this.getMetric(toolId);
    if (!metric || metric.totalCalls === 0) return null;

    return {
      successRate: metric.totalCalls > 0
        ? metric.successCount / metric.totalCalls
        : 0,
      avgDurationMs: metric.avgDurationMs,
      totalCalls: metric.totalCalls,
    };
  }

  // ── Ranking helpers ──────────────────────────────────

  async getTopTools(n: number = 10): Promise<Array<{ toolId: string; successRate: number; totalCalls: number }>> {
    const all = await this.getAllMetrics();
    return all
      .filter((m) => m.totalCalls >= 3)
      .sort((a, b) => {
        const rateA = a.totalCalls > 0 ? a.successCount / a.totalCalls : 0;
        const rateB = b.totalCalls > 0 ? b.successCount / b.totalCalls : 0;
        return rateB - rateA;
      })
      .slice(0, n)
      .map((m) => ({
        toolId: m.toolId,
        successRate: m.totalCalls > 0 ? m.successCount / m.totalCalls : 0,
        totalCalls: m.totalCalls,
      }));
  }

  async getWorstTools(n: number = 10): Promise<Array<{ toolId: string; successRate: number; totalCalls: number; dominantError?: string }>> {
    const all = await this.getAllMetrics();
    return all
      .filter((m) => m.totalCalls >= 3 && m.failCount > 0)
      .sort((a, b) => {
        const rateA = a.totalCalls > 0 ? a.successCount / a.totalCalls : 0;
        const rateB = b.totalCalls > 0 ? b.successCount / b.totalCalls : 0;
        return rateA - rateB;
      })
      .slice(0, n)
      .map((m) => ({
        toolId: m.toolId,
        successRate: m.totalCalls > 0 ? m.successCount / m.totalCalls : 0,
        totalCalls: m.totalCalls,
        dominantError: m.dominantError,
      }));
  }

  // ── Rebuild all metrics from experience_log (for repair) ─

  async rebuildAll(): Promise<void> {
    if (!this.initialized) await this.initialize();

    const { default: experienceStore } = await import("./ExperienceStore");
    const entries = await experienceStore.query({ limit: 10000 });

    // Clear and rebuild
    await Zotero.DB.queryAsync("DELETE FROM skill_metrics");

    for (const entry of entries) {
      await this.recordCall({
        toolId: entry.toolId,
        success: entry.success,
        durationMs: entry.durationMs,
        errorType: entry.errorType,
        tokensUsed: entry.tokensUsed,
        resultSize: entry.resultSize,
      });
    }
  }

  // ── Private helpers ──────────────────────────────────

  private updateErrorPatterns(
    existing: Array<{ errorType: string; count: number }>,
    newErrorType?: string,
  ): Array<{ errorType: string; count: number }> {
    if (!newErrorType) return existing;

    const patterns = [...existing];
    const idx = patterns.findIndex((p) => p.errorType === newErrorType);
    if (idx >= 0) {
      patterns[idx] = { ...patterns[idx], count: patterns[idx].count + 1 };
    } else {
      patterns.push({ errorType: newErrorType, count: 1 });
    }
    return patterns;
  }

  private updateContextProfile(
    existing: Record<string, { calls: number; successRate: number }> = {},
    contextKey?: string,
    success?: boolean,
  ): Record<string, { calls: number; successRate: number }> {
    if (!contextKey) return existing;

    const profile = { ...existing };
    const entry = profile[contextKey] || { calls: 0, successRate: 0 };
    const newCalls = entry.calls + 1;
    const newSuccesses = (entry.successRate * entry.calls) + (success ? 1 : 0);
    profile[contextKey] = {
      calls: newCalls,
      successRate: newCalls > 0 ? Math.round((newSuccesses / newCalls) * 100) / 100 : 0,
    };
    return profile;
  }

  private findDominantError(
    patterns: Array<{ errorType: string; count: number }>,
  ): string | undefined {
    if (patterns.length === 0) return undefined;
    return patterns.reduce((a, b) => (a.count >= b.count ? a : b)).errorType;
  }

  private rowToMetric(row: any): SkillMetric {
    let errorPatterns: Array<{ errorType: string; count: number }> = [];
    try { errorPatterns = JSON.parse(row.error_patterns || "[]"); } catch { /* ignore */ }

    let contextProfile: Record<string, { calls: number; successRate: number }> = {};
    try { contextProfile = JSON.parse(row.context_profile || "{}"); } catch { /* ignore */ }

    return {
      toolId: row.tool_id,
      totalCalls: row.total_calls || 0,
      successCount: row.success_count || 0,
      failCount: row.fail_count || 0,
      avgDurationMs: row.avg_duration_ms || 0,
      avgResultSize: row.avg_result_size || 0,
      totalTokens: row.total_tokens || 0,
      lastCalledAt: row.last_called_at ?? null,
      lastErrorAt: row.last_error_at ?? null,
      dominantError: row.dominant_error ?? null,
      errorPatterns,
      contextProfile,
      updatedAt: row.updated_at,
    };
  }
}

export default new SkillMetricsManager();
