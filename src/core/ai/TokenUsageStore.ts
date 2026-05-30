/**
 * TokenUsageStore — Persistent token usage tracking with memory buffer.
 *
 * Records every AI API call's token consumption to SQLite.
 * Uses an in-memory buffer with periodic flush to avoid blocking AI calls.
 * Provides aggregated queries for the Usage Dashboard.
 *
 * @module core/ai/TokenUsageStore
 */

const SCHEMA_VERSION = 2;
const SCHEMA_PREF_KEY = "extensions.zotero.leadero.tokenUsageSchemaVersion";

/** Flush every N records */
const FLUSH_THRESHOLD = 30;
/** Flush every N milliseconds */
const FLUSH_INTERVAL_MS = 5000;
/** Default retention in days */
const DEFAULT_RETENTION_DAYS = 180;

interface TokenRecord {
  feature: string;
  modelId: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  reasoningTokens: number;
  isEstimated: boolean;
  sessionId?: string;
  soulId?: string;
  createdAt: number;
}

export interface TokenUsageStats {
  totalTokens: number;
  totalCalls: number;
  todayTokens: number;
  estimatedCost: number;
  costCurrency: string;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheReadTokens: number;
  totalReasoningTokens: number;
  byModel: Array<{ modelId: string; calls: number; tokens: number; cost: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number }>;
  byFeature: Array<{ feature: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number }>;
  bySoul: Array<{ soulId: string; calls: number; tokens: number; inputTokens: number; outputTokens: number; cacheReadTokens: number; reasoningTokens: number }>;
}

export interface HeatmapDay {
  date: string;
  totalTokens: number;
  count: number;
}

/** Pricing per 1K tokens (input / output). Shared with CostTracker. */
const MODEL_PRICING: Array<{
  prefix: string;
  inputPer1K: number;
  outputPer1K: number;
  currency: string;
}> = [
  { prefix: "glm-4", inputPer1K: 0.01, outputPer1K: 0.01, currency: "CNY" },
  { prefix: "gpt-4o", inputPer1K: 0.0025, outputPer1K: 0.01, currency: "USD" },
  { prefix: "gpt-4-turbo", inputPer1K: 0.01, outputPer1K: 0.03, currency: "USD" },
  { prefix: "gpt-4.1", inputPer1K: 0.002, outputPer1K: 0.008, currency: "USD" },
  { prefix: "o1", inputPer1K: 0.015, outputPer1K: 0.06, currency: "USD" },
  { prefix: "o3", inputPer1K: 0.002, outputPer1K: 0.008, currency: "USD" },
  { prefix: "o4-mini", inputPer1K: 0.0011, outputPer1K: 0.0044, currency: "USD" },
  { prefix: "claude", inputPer1K: 0.003, outputPer1K: 0.015, currency: "USD" },
  { prefix: "gemini-2.5-pro", inputPer1K: 0.00125, outputPer1K: 0.005, currency: "USD" },
  { prefix: "gemini", inputPer1K: 0.000075, outputPer1K: 0.0003, currency: "USD" },
  { prefix: "deepseek", inputPer1K: 0.001, outputPer1K: 0.002, currency: "USD" },
  { prefix: "qwen", inputPer1K: 0.0005, outputPer1K: 0.002, currency: "CNY" },
];

const DEFAULT_PRICING = { inputPer1K: 0.005, outputPer1K: 0.015, currency: "USD" };

function getPricing(modelId: string) {
  const lower = modelId.toLowerCase();
  for (const entry of MODEL_PRICING) {
    if (lower.includes(entry.prefix)) {
      return { inputPer1K: entry.inputPer1K, outputPer1K: entry.outputPer1K, currency: entry.currency };
    }
  }
  return DEFAULT_PRICING;
}

function estimateCost(promptTokens: number, completionTokens: number, modelId: string): number {
  const p = getPricing(modelId);
  return (promptTokens / 1000) * p.inputPer1K + (completionTokens / 1000) * p.outputPer1K;
}

class TokenUsageStore {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private buffer: TokenRecord[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * DB operation lock — Zotero.DB uses a single SQLite connection and cannot
   * handle concurrent queries. All DB access must be serialized through
   * _withDbLock to prevent "rows is undefined" errors.
   */
  private _dbLock: Promise<void> = Promise.resolve();

  private async _withDbLock<T>(fn: () => Promise<T>): Promise<T> {
    const prev = this._dbLock;
    let resolve!: () => void;
    this._dbLock = new Promise<void>(r => { resolve = r; });
    try {
      await prev;
      return await fn();
    } finally {
      resolve();
    }
  }

  async initialize(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this._doInitialize();
    try {
      await this.initPromise;
    } catch (e) {
      this.initPromise = null;
      throw e;
    }
  }

  private async _doInitialize(): Promise<void> {
    const currentVersion = (Zotero.Prefs.get(SCHEMA_PREF_KEY, true) as number) || 0;

    if (currentVersion < SCHEMA_VERSION) {
      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_token_usage (
          id                INTEGER PRIMARY KEY AUTOINCREMENT,
          feature           TEXT NOT NULL,
          model_id          TEXT NOT NULL,
          prompt_tokens     INTEGER NOT NULL DEFAULT 0,
          completion_tokens INTEGER NOT NULL DEFAULT 0,
          total_tokens      INTEGER NOT NULL DEFAULT 0,
          cache_read_tokens INTEGER DEFAULT 0,
          cache_write_tokens INTEGER DEFAULT 0,
          reasoning_tokens  INTEGER DEFAULT 0,
          is_estimated      INTEGER DEFAULT 0,
          session_id        TEXT,
          soul_id           TEXT,
          created_at        INTEGER NOT NULL
        )
      `);

      await Zotero.DB.queryAsync(
        "CREATE INDEX IF NOT EXISTS idx_tu_date ON leadero_token_usage(created_at)",
      );
      await Zotero.DB.queryAsync(
        "CREATE INDEX IF NOT EXISTS idx_tu_feature ON leadero_token_usage(feature)",
      );
      await Zotero.DB.queryAsync(
        "CREATE INDEX IF NOT EXISTS idx_tu_model ON leadero_token_usage(model_id)",
      );

      // v1 -> v2: add reasoning_tokens column
      if (currentVersion === 1) {
        try {
          await Zotero.DB.queryAsync(
            "ALTER TABLE leadero_token_usage ADD COLUMN reasoning_tokens INTEGER DEFAULT 0"
          );
        } catch (e: any) {
          // Column may already exist — skip
        }
      }

      Zotero.Prefs.set(SCHEMA_PREF_KEY, SCHEMA_VERSION, true);
    }

    await this.cleanup(DEFAULT_RETENTION_DAYS);

    // Start periodic flush
    this.flushTimer = setInterval(() => { this.flush().catch(() => {}); }, FLUSH_INTERVAL_MS);

    this.initialized = true;
  }

  /**
   * Record a token usage entry. Non-blocking — pushes to memory buffer.
   * Callers should NOT await this.
   */
  record(params: {
    feature: string;
    modelId: string;
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
    cacheReadTokens?: number;
    cacheWriteTokens?: number;
    reasoningTokens?: number;
    isEstimated?: boolean;
    sessionId?: string;
    soulId?: string;
  }): void {
    this.buffer.push({
      feature: params.feature,
      modelId: params.modelId,
      promptTokens: params.promptTokens || 0,
      completionTokens: params.completionTokens || 0,
      totalTokens: params.totalTokens || 0,
      cacheReadTokens: params.cacheReadTokens || 0,
      cacheWriteTokens: params.cacheWriteTokens || 0,
      reasoningTokens: params.reasoningTokens || 0,
      isEstimated: params.isEstimated || false,
      sessionId: params.sessionId,
      soulId: params.soulId,
      createdAt: Date.now(),
    });

    if (this.buffer.length >= FLUSH_THRESHOLD) {
      this.flush().catch(() => {});
    }
  }

  /**
   * Internal flush logic — must be called within _withDbLock.
   */
  private async _flushLocked(): Promise<void> {
    if (this.buffer.length === 0) return;

    const batch = this.buffer.splice(0);
    try {
      await Zotero.DB.executeTransaction(async () => {
        for (const r of batch) {
          await Zotero.DB.queryAsync(
            `INSERT INTO leadero_token_usage
              (feature, model_id, prompt_tokens, completion_tokens, total_tokens,
               cache_read_tokens, cache_write_tokens, reasoning_tokens, is_estimated, session_id, soul_id, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              r.feature, r.modelId, r.promptTokens, r.completionTokens, r.totalTokens,
              r.cacheReadTokens, r.cacheWriteTokens, r.reasoningTokens, r.isEstimated ? 1 : 0,
              r.sessionId || null, r.soulId || null, r.createdAt,
            ],
          );
        }
      });
    } catch (e: any) {
      // Re-add failed records to buffer front (limit to prevent unbounded growth)
      if (this.buffer.length < FLUSH_THRESHOLD * 3) {
        this.buffer.unshift(...batch);
      }
    }
  }

  /**
   * Flush buffered records to SQLite in a single transaction.
   */
  async flush(): Promise<void> {
    return this._withDbLock(() => this._flushLocked());
  }

  /**
   * Get heatmap data: daily token totals for the last 53 weeks.
   */
  async getHeatmapData(): Promise<HeatmapDay[]> {
    return this._withDbLock(async () => {
      const now = Date.now();
      const weeks = 53;
      const startDate = now - weeks * 7 * 24 * 60 * 60 * 1000;

      const rows: any[] = await Zotero.DB.queryAsync(
        `SELECT
           CAST(created_at / 86400000 AS INTEGER) as day_epoch,
           SUM(total_tokens) as total_tokens,
           COUNT(*) as cnt
         FROM leadero_token_usage
         WHERE created_at >= ?
         GROUP BY day_epoch`,
        [startDate],
      );

      const epochMsToIso = (epoch: number) => {
        const d = new Date(epoch * 86400000);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        return `${y}-${m}-${day}`;
      };

      return rows.map((r: any) => ({
        date: epochMsToIso(r.day_epoch),
        totalTokens: r.total_tokens || 0,
        count: r.cnt || 0,
      }));
    });
  }

  /**
   * Get aggregated usage stats.
   * Flushes buffer first so recent records are included.
   */
  async getStats(filter?: { from?: number; to?: number; feature?: string; modelId?: string }): Promise<TokenUsageStats> {
    return this._withDbLock(async () => {
      // Flush pending records so dashboard sees the latest data
      await this._flushLocked();

      let where = "1=1";
      const params: any[] = [];

      if (filter?.from) { where += " AND created_at >= ?"; params.push(filter.from); }
      if (filter?.to) { where += " AND created_at <= ?"; params.push(filter.to); }
      if (filter?.feature) { where += " AND feature = ?"; params.push(filter.feature); }
      if (filter?.modelId) { where += " AND model_id = ?"; params.push(filter.modelId); }

      // Overall totals
      const totalRow: any = (await Zotero.DB.queryAsync(
        `SELECT COALESCE(SUM(total_tokens),0) as total, COUNT(*) as cnt,
                SUM(prompt_tokens) as pt, SUM(completion_tokens) as ct,
                SUM(cache_read_tokens) as crt, SUM(reasoning_tokens) as rt
         FROM leadero_token_usage WHERE ${where}`,
        params,
      ))[0];

      // Today
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayMs = todayStart.getTime();
      const todayRow: any = (await Zotero.DB.queryAsync(
        `SELECT COALESCE(SUM(total_tokens),0) as total FROM leadero_token_usage WHERE created_at >= ?`,
        [todayMs],
      ))[0];

      // By model
      const modelRows: any[] = await Zotero.DB.queryAsync(
        `SELECT model_id, COUNT(*) as cnt, SUM(total_tokens) as total,
                SUM(prompt_tokens) as pt, SUM(completion_tokens) as ct,
                SUM(cache_read_tokens) as crt, SUM(reasoning_tokens) as rt
         FROM leadero_token_usage WHERE ${where}
         GROUP BY model_id ORDER BY total DESC`,
        params,
      );

      // By feature
      const featureRows: any[] = await Zotero.DB.queryAsync(
        `SELECT feature, COUNT(*) as cnt, SUM(total_tokens) as total,
                SUM(prompt_tokens) as pt, SUM(completion_tokens) as ct,
                SUM(cache_read_tokens) as crt, SUM(reasoning_tokens) as rt
         FROM leadero_token_usage WHERE ${where}
         GROUP BY feature ORDER BY total DESC`,
        params,
      );

      // By soul
      const soulRows: any[] = await Zotero.DB.queryAsync(
        `SELECT soul_id, COUNT(*) as cnt, SUM(total_tokens) as total,
                SUM(prompt_tokens) as pt, SUM(completion_tokens) as ct,
                SUM(cache_read_tokens) as crt, SUM(reasoning_tokens) as rt
         FROM leadero_token_usage WHERE ${where} AND soul_id IS NOT NULL
         GROUP BY soul_id ORDER BY total DESC`,
        params,
      );

      // Calculate total cost
      let totalCost = 0;
      let dominantCurrency = "USD";
      for (const m of modelRows) {
        totalCost += estimateCost(m.pt || 0, m.ct || 0, m.model_id);
        const p = getPricing(m.model_id);
        if (m.total > (modelRows[0]?.total || 0) / 2) {
          dominantCurrency = p.currency;
        }
      }

      return {
        totalTokens: totalRow?.total || 0,
        totalCalls: totalRow?.cnt || 0,
        todayTokens: todayRow?.total || 0,
        estimatedCost: totalCost,
        costCurrency: dominantCurrency,
        totalInputTokens: totalRow?.pt || 0,
        totalOutputTokens: totalRow?.ct || 0,
        totalCacheReadTokens: totalRow?.crt || 0,
        totalReasoningTokens: totalRow?.rt || 0,
        byModel: modelRows.map((r: any) => ({
          modelId: r.model_id,
          calls: r.cnt,
          tokens: r.total || 0,
          cost: estimateCost(r.pt || 0, r.ct || 0, r.model_id),
          inputTokens: r.pt || 0,
          outputTokens: r.ct || 0,
          cacheReadTokens: r.crt || 0,
          reasoningTokens: r.rt || 0,
        })),
        byFeature: featureRows.map((r: any) => ({
          feature: r.feature,
          calls: r.cnt,
          tokens: r.total || 0,
          inputTokens: r.pt || 0,
          outputTokens: r.ct || 0,
          cacheReadTokens: r.crt || 0,
          reasoningTokens: r.rt || 0,
        })),
        bySoul: soulRows.map((r: any) => ({
          soulId: r.soul_id || "",
          calls: r.cnt,
          tokens: r.total || 0,
          inputTokens: r.pt || 0,
          outputTokens: r.ct || 0,
          cacheReadTokens: r.crt || 0,
          reasoningTokens: r.rt || 0,
        })),
      };
    });
  }

  /**
   * Remove records older than N days.
   */
  async cleanup(days: number): Promise<void> {
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return this._withDbLock(async () => {
      try {
        await Zotero.DB.queryAsync(
          "DELETE FROM leadero_token_usage WHERE created_at < ?",
          [cutoff],
        );
      } catch {
        // Table may not exist yet on first run
      }
    });
  }

  /**
   * Called on plugin shutdown — flush remaining buffer.
   */
  async destroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
    this.initialized = false;
  }
}

export default new TokenUsageStore();
