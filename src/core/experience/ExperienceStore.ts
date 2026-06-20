/**
 * ExperienceStore — CRUD for tool execution logs (experience_log table).
 *
 * Every tool call through ToolManager passes through here, building a
 * persistent record of what worked, what failed, and why.
 */

import type { ExperienceEntry, ExperienceQuery, ErrorType } from "../../types/experience";

const GLOBAL_SOUL_ID = "__global__";

const SCHEMA_VERSION = 2;

class ExperienceStore {
  private initialized = false;
  private initPromise: Promise<void> | null = null;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this._doInitialize();
    await this.initPromise;
    this.initialized = true;
    this.initPromise = null;
  }

  private async _doInitialize(): Promise<void> {
    let currentVersion = 0;
    try {
      const rows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?",
        ["experience"]
      );
      currentVersion = (rows as any[])?.[0]?.version ?? 0;
    } catch {
      // Table may not exist on first install
    }

    if (currentVersion < SCHEMA_VERSION) {
      await Zotero.DB.executeTransaction(async () => {
        // v1→v2 migration: rename tables to add leadero_ prefix
        if (currentVersion >= 1) {
          const renames: [string, string][] = [
            ['experience_log', 'leadero_experience_log'],
            ['skill_metrics', 'leadero_tool_metrics'],
            ['reflections', 'leadero_reflections'],
            ['session_strategies', 'leadero_session_strategies'],
          ];
          const validRenames = new Map(renames);
          for (const [oldName] of renames) {
            const newName = validRenames.get(oldName)!;
            try {
              const check: any = await Zotero.DB.queryAsync(
                "SELECT name FROM sqlite_master WHERE type='table' AND name=?", [oldName]
              );
              if (check?.length) {
                await Zotero.DB.queryAsync(`ALTER TABLE ${oldName} RENAME TO ${newName}`);
              }
            } catch { /* table might not exist on fresh install */ }
          }
        }

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_experience_log (
            id              TEXT PRIMARY KEY,
            session_id      TEXT NOT NULL,
            soul_id         TEXT NOT NULL DEFAULT '${GLOBAL_SOUL_ID}',
            tool_id         TEXT NOT NULL,
            input_summary   TEXT,
            success         INTEGER NOT NULL DEFAULT 1,
            error_type      TEXT,
            error_detail    TEXT,
            duration_ms     INTEGER,
            tokens_used     INTEGER DEFAULT 0,
            result_size     INTEGER DEFAULT 0,
            created_at      INTEGER NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_exp_tool
          ON leadero_experience_log (tool_id)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_exp_success
          ON leadero_experience_log (success)
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_exp_session
          ON leadero_experience_log (session_id)
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_tool_metrics (
            tool_id         TEXT PRIMARY KEY,
            total_calls     INTEGER DEFAULT 0,
            success_count   INTEGER DEFAULT 0,
            fail_count      INTEGER DEFAULT 0,
            avg_duration_ms REAL DEFAULT 0,
            avg_result_size INTEGER DEFAULT 0,
            total_tokens    INTEGER DEFAULT 0,
            last_called_at  INTEGER,
            last_error_at   INTEGER,
            dominant_error  TEXT,
            error_patterns  TEXT,
            context_profile TEXT,
            updated_at      INTEGER NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_reflections (
            id              TEXT PRIMARY KEY,
            session_id      TEXT NOT NULL,
            soul_id         TEXT NOT NULL DEFAULT '${GLOBAL_SOUL_ID}',
            trigger_type    TEXT NOT NULL,
            confidence      REAL,
            satisfaction    REAL,
            issues          TEXT,
            improvements    TEXT,
            outcome_summary TEXT,
            created_at      INTEGER NOT NULL
          )
        `);
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_reflections_session
          ON leadero_reflections (session_id)
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_session_strategies (
            id               TEXT PRIMARY KEY,
            soul_id          TEXT NOT NULL DEFAULT '${GLOBAL_SOUL_ID}',
            strategy_key     TEXT NOT NULL,
            pattern_desc     TEXT NOT NULL,
            success_rate     REAL DEFAULT 0,
            sample_count     INTEGER DEFAULT 0,
            recommended_tools TEXT,
            avoided_tools    TEXT,
            context_hints    TEXT,
            last_used_at     INTEGER,
            created_at       INTEGER NOT NULL,
            updated_at       INTEGER NOT NULL
          )
        `);
        await Zotero.DB.queryAsync(`
          CREATE UNIQUE INDEX IF NOT EXISTS idx_strategies_key
          ON leadero_session_strategies (soul_id, strategy_key)
        `);

        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
        );
        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["experience", SCHEMA_VERSION]
        );
      });
    }

    // Verify critical tables exist even if schema version is current
    // (handles DB reset without pref reset)
    try {
      await this.ensureTablesExist();
    } catch (e) {
      Zotero.debug("[Leadero] ExperienceStore initialize error: " + e);
      throw e;
    }
  }

  /** Ensure all required tables exist, creating them if missing. */
  private async ensureTablesExist(): Promise<void> {
    const requiredTables = [
      'leadero_experience_log',
      'leadero_tool_metrics',
      'leadero_reflections',
      'leadero_session_strategies',
    ];

    for (const table of requiredTables) {
      try {
        const check: any = await Zotero.DB.queryAsync(
          "SELECT name FROM sqlite_master WHERE type='table' AND name=?", [table]
        );
        if (!check?.length) {
          // Table missing — re-run full migration to recreate
          await Zotero.DB.executeTransaction(async () => {
            await this.createAllTables();
          });
          break; // All tables created in one transaction
        }
      } catch {
        // If we can't even check, try to create all tables
        try {
          await Zotero.DB.executeTransaction(async () => {
            await this.createAllTables();
          });
        } catch { /* best effort */ }
        break;
      }
    }
  }

  /** CREATE TABLE IF NOT EXISTS for all experience tables. */
  private async createAllTables(): Promise<void> {

    await Zotero.DB.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_experience_log (
        id              TEXT PRIMARY KEY,
        session_id      TEXT NOT NULL,
        soul_id         TEXT NOT NULL DEFAULT '${GLOBAL_SOUL_ID}',
        tool_id         TEXT NOT NULL,
        input_summary   TEXT,
        success         INTEGER NOT NULL DEFAULT 1,
        error_type      TEXT,
        error_detail    TEXT,
        duration_ms     INTEGER,
        tokens_used     INTEGER DEFAULT 0,
        result_size     INTEGER DEFAULT 0,
        created_at      INTEGER NOT NULL
      )
    `);

    await Zotero.DB.queryAsync(`
      CREATE INDEX IF NOT EXISTS idx_exp_tool
      ON leadero_experience_log (tool_id)
    `);
    await Zotero.DB.queryAsync(`
      CREATE INDEX IF NOT EXISTS idx_exp_success
      ON leadero_experience_log (success)
    `);
    await Zotero.DB.queryAsync(`
      CREATE INDEX IF NOT EXISTS idx_exp_session
      ON leadero_experience_log (session_id)
    `);

    await Zotero.DB.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_tool_metrics (
        tool_id         TEXT PRIMARY KEY,
        total_calls     INTEGER DEFAULT 0,
        success_count   INTEGER DEFAULT 0,
        fail_count      INTEGER DEFAULT 0,
        avg_duration_ms REAL DEFAULT 0,
        avg_result_size INTEGER DEFAULT 0,
        total_tokens    INTEGER DEFAULT 0,
        last_called_at  INTEGER,
        last_error_at   INTEGER,
        dominant_error  TEXT,
        error_patterns  TEXT,
        context_profile TEXT,
        updated_at      INTEGER NOT NULL
      )
    `);

    await Zotero.DB.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_reflections (
        id              TEXT PRIMARY KEY,
        session_id      TEXT NOT NULL,
        soul_id         TEXT NOT NULL DEFAULT '${GLOBAL_SOUL_ID}',
        trigger_type    TEXT NOT NULL,
        confidence      REAL,
        satisfaction    REAL,
        issues          TEXT,
        improvements    TEXT,
        outcome_summary TEXT,
        created_at      INTEGER NOT NULL
      )
    `);
    await Zotero.DB.queryAsync(`
      CREATE INDEX IF NOT EXISTS idx_reflections_session
      ON leadero_reflections (session_id)
    `);

    await Zotero.DB.queryAsync(`
      CREATE TABLE IF NOT EXISTS leadero_session_strategies (
        id               TEXT PRIMARY KEY,
        soul_id          TEXT NOT NULL DEFAULT '${GLOBAL_SOUL_ID}',
        strategy_key     TEXT NOT NULL,
        pattern_desc     TEXT NOT NULL,
        success_rate     REAL DEFAULT 0,
        sample_count     INTEGER DEFAULT 0,
        recommended_tools TEXT,
        avoided_tools    TEXT,
        context_hints    TEXT,
        last_used_at     INTEGER,
        created_at       INTEGER NOT NULL,
        updated_at       INTEGER NOT NULL
      )
    `);
    await Zotero.DB.queryAsync(`
      CREATE UNIQUE INDEX IF NOT EXISTS idx_strategies_key
      ON leadero_session_strategies (soul_id, strategy_key)
    `);
  }

  // ── Record a tool execution ──────────────────────────

  async record(entry: Omit<ExperienceEntry, "id" | "createdAt">): Promise<string> {
    if (!this.initialized) await this.initialize();

    const id = `exp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const createdAt = Date.now();

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_experience_log
        (id, session_id, soul_id, tool_id, input_summary, success,
         error_type, error_detail, duration_ms, tokens_used, result_size,
         created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
        entry.sessionId ?? "",
        entry.soulId ?? GLOBAL_SOUL_ID,
        entry.toolId,
        entry.inputSummary ?? null,
        entry.success ? 1 : 0,
        entry.errorType ?? null,
        entry.errorDetail ?? null,
        entry.durationMs ?? 0,
        entry.tokensUsed ?? 0,
        entry.resultSize ?? 0,
        createdAt,
      ],
    );

    return id;
  }

  // ── Query experience entries ─────────────────────────

  async query(filter: ExperienceQuery): Promise<ExperienceEntry[]> {
    if (!this.initialized) await this.initialize();

    const conditions: string[] = [];
    const params: any[] = [];

    if (filter.toolId) {
      conditions.push("tool_id = ?");
      params.push(filter.toolId);
    }
    if (filter.sessionId) {
      conditions.push("session_id = ?");
      params.push(filter.sessionId);
    }
    if (filter.soulId) {
      conditions.push("soul_id = ?");
      params.push(filter.soulId);
    }
    if (filter.success !== undefined) {
      conditions.push("success = ?");
      params.push(filter.success ? 1 : 0);
    }
    if (filter.errorType) {
      conditions.push("error_type = ?");
      params.push(filter.errorType);
    }
    if (filter.since) {
      conditions.push("created_at >= ?");
      params.push(filter.since);
    }

    let sql = "SELECT * FROM leadero_experience_log";
    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }
    sql += " ORDER BY created_at DESC";

    if (filter.limit) {
      sql += " LIMIT ?";
      params.push(filter.limit);
    }
    if (filter.offset) {
      sql += " OFFSET ?";
      params.push(filter.offset);
    }

    const rows = (await Zotero.DB.queryAsync(sql, params)) as Array<any>;
    return (rows || []).map((r) => this.rowToEntry(r));
  }

  // ── Get raw stats for a tool ─────────────────────────

  async getToolStats(toolId: string): Promise<{
    totalCalls: number;
    successCount: number;
    failCount: number;
    avgDurationMs: number;
  }> {
    if (!this.initialized) await this.initialize();

    const rows = (await Zotero.DB.queryAsync(
      `SELECT
         COUNT(*) as total,
         SUM(CASE WHEN success = 1 THEN 1 ELSE 0 END) as successes,
         SUM(CASE WHEN success = 0 THEN 1 ELSE 0 END) as failures,
         AVG(duration_ms) as avg_dur
       FROM leadero_experience_log WHERE tool_id = ?`,
      [toolId],
    )) as Array<any>;

    const r = rows?.[0] || {};
    return {
      totalCalls: r.total || 0,
      successCount: r.successes || 0,
      failCount: r.failures || 0,
      avgDurationMs: Math.round(r.avg_dur || 0),
    };
  }

  // ── Get recent failures for pattern analysis ─────────

  async getRecentFailures(toolId?: string, limit: number = 50): Promise<ExperienceEntry[]> {
    return this.query({ toolId, success: false, limit });
  }

  // ── Get recent entries for strategy learning ─────────

  async getRecentEntries(daysBack: number = 30, limit: number = 200): Promise<ExperienceEntry[]> {
    const since = Date.now() - daysBack * 24 * 60 * 60 * 1000;
    return this.query({ since, limit });
  }

  // ── Count entries ────────────────────────────────────

  async count(filter?: { toolId?: string; success?: boolean; since?: number }): Promise<number> {
    if (!this.initialized) await this.initialize();

    const conditions: string[] = [];
    const params: any[] = [];

    if (filter?.toolId) { conditions.push("tool_id = ?"); params.push(filter.toolId); }
    if (filter?.success !== undefined) { conditions.push("success = ?"); params.push(filter.success ? 1 : 0); }
    if (filter?.since) { conditions.push("created_at >= ?"); params.push(filter.since); }

    let sql = "SELECT COUNT(*) as cnt FROM leadero_experience_log";
    if (conditions.length > 0) sql += " WHERE " + conditions.join(" AND ");

    const rows = (await Zotero.DB.queryAsync(sql, params)) as Array<any>;
    return rows?.[0]?.cnt || 0;
  }

  // ── Cleanup old entries ──────────────────────────────

  async cleanupOlderThan(days: number): Promise<number> {
    if (!this.initialized) await this.initialize();
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    const result = await Zotero.DB.queryAsync("DELETE FROM leadero_experience_log WHERE created_at < ?", [cutoff]);
    return (result as any)?.changes ?? 0;
  }

  // ── Row mapping ──────────────────────────────────────

  private rowToEntry(row: any): ExperienceEntry {
    return {
      id: row.id,
      sessionId: row.session_id,
      soulId: row.soul_id,
      toolId: row.tool_id,
      inputSummary: row.input_summary ?? undefined,
      success: row.success === 1,
      errorType: (row.error_type as ErrorType) ?? undefined,
      errorDetail: row.error_detail ?? undefined,
      durationMs: row.duration_ms ?? 0,
      tokensUsed: row.tokens_used ?? 0,
      resultSize: row.result_size ?? 0,
      createdAt: row.created_at,
    };
  }
}

export default new ExperienceStore();
