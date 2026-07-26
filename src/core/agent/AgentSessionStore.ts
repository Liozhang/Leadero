/**
 * AgentSessionStore - Persistent storage for multi-agent sessions
 *
 * Persistent storage for sub-agent sessions using Zotero's SQLite database.
 * Table structure:
 * - agent_sessions: sub-agent session metadata
 * - agent_permissions: permission approval records
 *
 * Database location: Zotero main database (same DB as chat_sessions)
 */

import type {
  AgentSession,
  AgentSessionStatus,
  AgentSessionError,
  FollowerResult,
  FollowerLogEntry,
  AgentAction,
  FollowerConfig,
} from "../../types/agentSession";

import { SQLITE_MAX_VARIABLES } from "../../utils/constants";

const SCHEMA_VERSION = 2;

class AgentSessionStore {
  private initialized = false;

  /**
   * Initialize database table structure.
   * Called once during plugin startup.
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Read schema version from DB
    await Zotero.DB.queryAsync(
      `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`,
    );
    const versionRows = (await Zotero.DB.queryAsync(
      "SELECT version FROM leadero_schema_versions WHERE name = ?",
      ["agentSession"],
    )) as unknown[];
    const currentVersion = ((versionRows as unknown[])[0] as any)?.version ?? 0;

    if (currentVersion < SCHEMA_VERSION) {
      await this.createTables();
    } else {
      // Table exists — still check column integrity (in case of partial migration)
      const tableExists = (await Zotero.DB.queryAsync(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_agent_sessions'",
      )) as unknown[];
      if (tableExists.length === 0) {
        await this.createTables();
      }
    }

    this.initialized = true;
  }

  /**
   * Create database tables and indexes
   */
  private async createTables(): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      // agent_sessions table
      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_agent_sessions (
          id TEXT PRIMARY KEY,
          leader_session_id TEXT NOT NULL,
          soul_id TEXT NOT NULL,
          name TEXT NOT NULL,
          abbreviation TEXT NOT NULL,
          prompt TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'queued',
          current_iteration INTEGER DEFAULT 0,
          max_iterations INTEGER DEFAULT 10,
          depends_on TEXT DEFAULT '[]',
          depends_on_met TEXT DEFAULT '[]',
          result_success BOOLEAN,
          result_output TEXT,
          result_full TEXT,
          result_iterations INTEGER,
          result_usage TEXT,
          result_actions TEXT,
          result_logs TEXT,
          error_type TEXT,
          error_message TEXT,
          error_retry_count INTEGER DEFAULT 0,
          error_last_at INTEGER,
          created_at INTEGER NOT NULL,
          started_at INTEGER,
          completed_at INTEGER,
          assigned_model TEXT,
          metadata TEXT DEFAULT '{}',
          updated_at INTEGER
        )
      `);

      // agent_permissions table
      await Zotero.DB.queryAsync(`
        CREATE TABLE IF NOT EXISTS leadero_agent_permissions (
          id TEXT PRIMARY KEY,
          session_id TEXT NOT NULL,
          leader_session_id TEXT NOT NULL,
          tool_name TEXT NOT NULL,
          tool_arguments TEXT,
          follower_id TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending',
          approver_id TEXT,
          decision_at INTEGER,
          decision_note TEXT,
          timeout_at INTEGER NOT NULL,
          created_at INTEGER NOT NULL
        )
      `);

      // Indexes
      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_sessions_leader
        ON leadero_agent_sessions(leader_session_id)
      `);

      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_sessions_status
        ON leadero_agent_sessions(status)
      `);

      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_sessions_created
        ON leadero_agent_sessions(created_at DESC)
      `);

      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_sessions_soul
        ON leadero_agent_sessions(soul_id)
      `);

      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_permissions_session
        ON leadero_agent_permissions(session_id)
      `);

      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_permissions_status
        ON leadero_agent_permissions(status)
      `);

      await Zotero.DB.queryAsync(`
        CREATE INDEX IF NOT EXISTS idx_agent_permissions_timeout
        ON leadero_agent_permissions(timeout_at)
      `);

      // View: active sub-agent sessions
      await Zotero.DB.queryAsync(`
        CREATE VIEW IF NOT EXISTS v_active_follower_sessions AS
        SELECT
          s.*,
          l.name as leader_name
        FROM leadero_agent_sessions s
        JOIN leadero_agent_sessions l ON s.leader_session_id = l.id
        WHERE s.status IN ('queued', 'waiting', 'running')
      `);

      // View: completed sub-agent statistics
      await Zotero.DB.queryAsync(`
        CREATE VIEW IF NOT EXISTS v_completed_follower_stats AS
        SELECT
          leader_session_id,
          name,
          COUNT(*) as total_count,
          SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count,
          SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
          SUM(CASE WHEN status = 'timeout' THEN 1 ELSE 0 END) as timeout_count,
          AVG(CASE WHEN result_iterations IS NOT NULL THEN result_iterations END) as avg_iterations,
          SUM(CASE WHEN result_usage IS NOT NULL THEN json_extract(result_usage, '$.totalTokens') ELSE 0 END) as total_tokens
        FROM leadero_agent_sessions
        WHERE status IN ('completed', 'failed', 'timeout')
        GROUP BY leader_session_id, name
      `);

      // PRAGMA + ALTER 合并到同一事务，保证旧表迁移到最新 schema
      const cols = await Zotero.DB.queryAsync(
        "PRAGMA table_info(leadero_agent_sessions)",
      );
      const colNames = new Set((cols as unknown[]).map((c: any) => c.name));
      if (!colNames.has("updated_at")) {
        await Zotero.DB.queryAsync(
          "ALTER TABLE leadero_agent_sessions ADD COLUMN updated_at INTEGER",
        );
      }

      // 版本号写入 DB
      await Zotero.DB.queryAsync(
        "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
        ["agentSession", SCHEMA_VERSION],
      );
    });
  }

  // ==================== Session CRUD ====================

  /**
   * Create a new sub-agent session
   */
  async createSession(
    leaderId: string,
    soulId: string,
    config: FollowerConfig,
  ): Promise<AgentSession> {
    await this.ensureInitialized();

    const id = this.generateUUID();
    const now = Date.now();

    const dependsOnMet: string[] = [];

    await Zotero.DB.queryAsync(
      `
        INSERT INTO leadero_agent_sessions
          (id, leader_session_id, soul_id, name, abbreviation, prompt, status,
           current_iteration, max_iterations, depends_on, depends_on_met,
           created_at, assigned_model, metadata)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        id,
        leaderId,
        soulId,
        config.name,
        config.abbreviation,
        config.prompt,
        "queued",
        0,
        10,
        JSON.stringify(config.dependsOn || []),
        JSON.stringify(dependsOnMet),
        now,
        config.model || null,
        JSON.stringify({}),
      ],
    );

    return (await this.getSession(id))!;
  }

  /**
   * Create sessions in batch
   */
  async createSessions(
    leaderId: string,
    soulId: string,
    configs: FollowerConfig[],
  ): Promise<AgentSession[]> {
    await this.ensureInitialized();
    const sessions: AgentSession[] = [];

    await Zotero.DB.executeTransaction(async () => {
      for (const config of configs) {
        const session = await this.createSession(leaderId, soulId, config);
        sessions.push(session);
      }
    });

    return sessions;
  }

  /**
   * Get a single session
   */
  async getSession(id: string): Promise<AgentSession | null> {
    await this.ensureInitialized();

    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM leadero_agent_sessions WHERE id = ?",
      [id],
    )) as unknown[];

    if (!rows || rows.length === 0) return null;
    return this.rowToSession(rows[0]);
  }

  /**
   * Get all sub-agent sessions of a Leader
   */
  async getSessionsByLeader(
    leaderId: string,
    status?: AgentSessionStatus,
  ): Promise<AgentSession[]> {
    await this.ensureInitialized();

    let sql =
      "SELECT * FROM leadero_agent_sessions WHERE leader_session_id = ?";
    const params: any[] = [leaderId];

    if (status) {
      sql += " AND status = ?";
      params.push(status);
    }

    sql += " ORDER BY created_at ASC";

    const rows = (await Zotero.DB.queryAsync(sql, params)) as unknown[];
    return (rows || []).map((r) => this.rowToSession(r));
  }

  /**
   * Get sessions by status
   */
  async getSessionsByStatus(
    status: AgentSessionStatus,
    limit?: number,
  ): Promise<AgentSession[]> {
    await this.ensureInitialized();

    let sql = "SELECT * FROM leadero_agent_sessions WHERE status = ?";
    const params: any[] = [status];

    if (limit) {
      sql += " LIMIT ?";
      params.push(limit);
    }

    const rows = (await Zotero.DB.queryAsync(sql, params)) as unknown[];
    return (rows || []).map((r) => this.rowToSession(r));
  }

  /**
   * Update session status
   */
  async updateSessionStatus(
    id: string,
    status: AgentSessionStatus,
    updates: Partial<
      Pick<AgentSession, "currentIteration" | "error" | "result">
    > = {},
  ): Promise<void> {
    await this.ensureInitialized();

    const setClauses: string[] = ["status = ?"];
    const values: any[] = [status];

    if (updates.currentIteration !== undefined) {
      setClauses.push("current_iteration = ?");
      values.push(updates.currentIteration);
    }
    if (updates.error) {
      setClauses.push(
        "error_type = ?",
        "error_message = ?",
        "error_retry_count = ?",
        "error_last_at = ?",
      );
      values.push(
        updates.error.type,
        updates.error.message,
        updates.error.retryCount,
        updates.error.lastErrorAt || Date.now(),
      );
    }
    if (updates.result) {
      setClauses.push(
        "result_success = ?",
        "result_output = ?",
        "result_full = ?",
        "result_iterations = ?",
        "result_usage = ?",
        "result_actions = ?",
        "result_logs = ?",
      );
      values.push(
        updates.result.success,
        updates.result.output.substring(0, 500), // Truncate summary
        updates.result.fullContent,
        updates.result.iterations,
        JSON.stringify(updates.result.usage),
        JSON.stringify(updates.result.actions),
        JSON.stringify(updates.result.logs),
      );
    }

    if (status === "running") {
      setClauses.push("started_at = ?");
      values.push(Date.now());
    }
    if (
      status === "completed" ||
      status === "failed" ||
      status === "timeout" ||
      status === "cancelled"
    ) {
      setClauses.push("completed_at = ?");
      values.push(Date.now());
    }

    setClauses.push("updated_at = ?");
    values.push(Date.now());
    values.push(id);

    await Zotero.DB.queryAsync(
      `UPDATE leadero_agent_sessions SET ${setClauses.join(", ")} WHERE id = ?`,
      values,
    );
  }

  /**
   * Update dependency satisfaction status
   */
  async updateDependsMet(id: string, met: Set<string>): Promise<void> {
    await this.ensureInitialized();

    await Zotero.DB.queryAsync(
      "UPDATE leadero_agent_sessions SET depends_on_met = ? WHERE id = ?",
      [JSON.stringify(Array.from(met)), id],
    );
  }

  /**
   * Update session dependency list (used after follower creation to resolve abbreviations)
   */
  async updateSessionDependencies(
    sessionId: string,
    dependsOn: string[],
  ): Promise<void> {
    await this.ensureInitialized();

    await Zotero.DB.queryAsync(
      "UPDATE leadero_agent_sessions SET depends_on = ? WHERE id = ?",
      [JSON.stringify(dependsOn), sessionId],
    );
  }

  /**
   * Update iteration count
   */
  async updateIteration(id: string, iteration: number): Promise<void> {
    await this.ensureInitialized();

    await Zotero.DB.queryAsync(
      "UPDATE leadero_agent_sessions SET current_iteration = ? WHERE id = ?",
      [iteration, id],
    );
  }

  /**
   * Delete a session
   */
  async deleteSession(id: string): Promise<void> {
    await this.ensureInitialized();

    await Zotero.DB.executeTransaction(async () => {
      // Cascade delete associated permission records
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_agent_permissions WHERE session_id = ? OR follower_id = ?",
        [id, id],
      );

      // Delete the session itself
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_agent_sessions WHERE id = ?",
        [id],
      );
    });
  }

  /**
   * Clean up old sessions (keep the most recent N)
   */
  async cleanupOldSessions(keepCount: number = 50): Promise<number> {
    await this.ensureInitialized();

    const rows = (await Zotero.DB.queryAsync(
      `
      SELECT id FROM leadero_agent_sessions
      WHERE status IN ('completed', 'failed', 'timeout', 'cancelled')
      ORDER BY completed_at DESC
      LIMIT -1 OFFSET ?
    `,
      [keepCount],
    )) as { id: string }[];

    const toDelete = (rows || []).map((r) => r.id);
    if (toDelete.length === 0) return 0;

    // Batch delete using IN clauses. Each statement binds at most
    // SQLITE_MAX_VARIABLES (999) values to stay under SQLite's limit.
    //
    // NOTE: the permission cascade was previously written as a single
    // `... WHERE session_id IN (?) OR follower_id IN (?)` with
    // `[...batch, ...batch]` — that doubled the bound variables and could
    // exceed 999 when a batch was full, crashing the cleanup. It is now split
    // into two independent single-IN statements (same transaction, same
    // semantics), each honoring the 999 cap.
    const BATCH_SIZE = SQLITE_MAX_VARIABLES;
    await Zotero.DB.executeTransaction(async () => {
      for (let i = 0; i < toDelete.length; i += BATCH_SIZE) {
        const batch = toDelete.slice(i, i + BATCH_SIZE);
        const placeholders = batch.map(() => "?").join(",");

        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_agent_permissions WHERE session_id IN (${placeholders})`,
          batch,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_agent_permissions WHERE follower_id IN (${placeholders})`,
          batch,
        );
        await Zotero.DB.queryAsync(
          `DELETE FROM leadero_agent_sessions WHERE id IN (${placeholders})`,
          batch,
        );
      }
    });

    return toDelete.length;
  }

  // ==================== Permission CRUD ====================

  /**
   * Create a permission request record
   */
  async createPermissionRequest(
    sessionId: string,
    leaderSessionId: string,
    followerId: string,
    toolName: string,
    toolArgs: Record<string, any>,
  ): Promise<string> {
    await this.ensureInitialized();

    const id = this.generateUUID();
    const now = Date.now();
    const timeoutAt = now + 60000; // 60-second timeout

    await Zotero.DB.queryAsync(
      `
        INSERT INTO leadero_agent_permissions
          (id, session_id, leader_session_id, follower_id, tool_name, tool_arguments,
           status, timeout_at, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `,
      [
        id,
        sessionId,
        leaderSessionId,
        followerId,
        toolName,
        JSON.stringify(toolArgs),
        "pending",
        timeoutAt,
        now,
      ],
    );

    return id;
  }

  /**
   * Update permission approval result
   */
  async updatePermissionDecision(
    requestId: string,
    status: "approved" | "denied" | "timeout",
    approverId: string,
    note?: string,
  ): Promise<void> {
    await this.ensureInitialized();

    await Zotero.DB.queryAsync(
      `
        UPDATE leadero_agent_permissions
        SET status = ?, approver_id = ?, decision_at = ?, decision_note = ?
        WHERE id = ?
      `,
      [status, approverId, Date.now(), note || null, requestId],
    );
  }

  /**
   * Get pending permission requests
   */
  async getPendingPermissions(leaderSessionId: string): Promise<any[]> {
    await this.ensureInitialized();

    const rows = (await Zotero.DB.queryAsync(
      `
        SELECT * FROM leadero_agent_permissions
        WHERE leader_session_id = ? AND status = 'pending' AND timeout_at > ?
        ORDER BY created_at ASC
      `,
      [leaderSessionId, Date.now()],
    )) as unknown[];

    return rows || [];
  }

  /**
   * Clean up expired permission requests
   */
  async cleanupExpiredPermissions(): Promise<number> {
    await this.ensureInitialized();

    const now = Date.now();
    const rows = (await Zotero.DB.queryAsync(
      "SELECT id FROM leadero_agent_permissions WHERE status = 'pending' AND timeout_at < ?",
      [now],
    )) as { id: string }[];

    const toExpire = (rows || []).map((r) => r.id);
    if (toExpire.length === 0) return 0;

    // Batch the UPDATE so each statement binds at most SQLITE_MAX_VARIABLES
    // (999) values — otherwise a large backlog of expired permissions would
    // exceed SQLite's variable limit and crash the cleanup.
    for (let i = 0; i < toExpire.length; i += SQLITE_MAX_VARIABLES) {
      const batch = toExpire.slice(i, i + SQLITE_MAX_VARIABLES);
      const placeholders = batch.map(() => "?").join(",");
      await Zotero.DB.queryAsync(
        "UPDATE leadero_agent_permissions SET status = 'timeout' WHERE id IN (" +
          placeholders +
          ")",
        batch,
      );
    }

    return toExpire.length;
  }

  // ==================== Helpers ====================

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.initialize();
    }
  }

  private generateUUID(): string {
    return `agent_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  }

  private rowToSession(row: any): AgentSession {
    const dependsOn = JSON.parse(row.depends_on || "[]") as string[];
    const dependsOnMet = new Set(
      JSON.parse(row.depends_on_met || "[]") as string[],
    );

    const result: FollowerResult | undefined =
      row.result_success !== null
        ? {
            success: row.result_success === 1,
            output: row.result_output || "",
            fullContent: row.result_full || "",
            iterations: row.result_iterations ?? 0,
            usage: JSON.parse(
              row.result_usage ||
                '{"promptTokens":0,"completionTokens":0,"totalTokens":0}',
            ),
            actions: JSON.parse(row.result_actions || "[]") as AgentAction[],
            logs: JSON.parse(row.result_logs || "[]") as FollowerLogEntry[],
          }
        : undefined;

    const error: AgentSessionError | undefined = row.error_type
      ? {
          type: row.error_type as AgentSessionError["type"],
          message: row.error_message,
          retryCount: row.error_retry_count ?? 0,
          lastErrorAt: row.error_last_at,
        }
      : undefined;

    return {
      id: row.id,
      leaderSessionId: row.leader_session_id,
      soulId: row.soul_id,
      name: row.name,
      abbreviation: row.abbreviation,
      prompt: row.prompt,
      status: row.status as AgentSessionStatus,
      currentIteration: row.current_iteration,
      maxIterations: row.max_iterations,
      dependsOn,
      dependsOnMet,
      result,
      error,
      createdAt: row.created_at,
      startedAt: row.started_at,
      completedAt: row.completed_at,
      assignedModel: row.assigned_model ?? undefined,
      metadata: JSON.parse(row.metadata || "{}"),
    };
  }
}

const agentSessionStore = new AgentSessionStore();
export default agentSessionStore;
export { AgentSessionStore };
