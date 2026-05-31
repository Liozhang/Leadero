/**
 * TaskStore - Persistent Task Storage
 *
 * Manages task persistence using SQLite database.
 *
 * @module core/task/TaskStore
 */

import type {
  TaskData,
  TaskStatus,
  TaskPriority,
  TaskFilter,
  TaskStats,
  TaskCreateOptions,
  TaskUpdateOptions,
} from "../../types/task";

// ============================================================================
// ============================================================================

const SCHEMA = `
-- Tasks table
CREATE TABLE IF NOT EXISTS tasks (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  priority TEXT NOT NULL DEFAULT 'medium',
  soul_id TEXT NOT NULL,
  session_id TEXT,
  parent_task_id TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  completed_at INTEGER,
  due_date INTEGER,
  estimated_minutes INTEGER,
  actual_minutes INTEGER,
  metadata TEXT,
  FOREIGN KEY (parent_task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

-- Task tags table (many-to-many)
CREATE TABLE IF NOT EXISTS task_tags (
  task_id TEXT NOT NULL,
  tag TEXT NOT NULL,
  PRIMARY KEY (task_id, tag),
  FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
);

-- Indexes for common queries
CREATE INDEX IF NOT EXISTS idx_tasks_status ON tasks(status);
CREATE INDEX IF NOT EXISTS idx_tasks_priority ON tasks(priority);
CREATE INDEX IF NOT EXISTS idx_tasks_soul_id ON tasks(soul_id);
CREATE INDEX IF NOT EXISTS idx_tasks_session_id ON tasks(session_id);
CREATE INDEX IF NOT EXISTS idx_tasks_parent_id ON tasks(parent_task_id);
CREATE INDEX IF NOT EXISTS idx_tasks_due_date ON tasks(due_date);
CREATE INDEX IF NOT EXISTS idx_tasks_created_at ON tasks(created_at);
`;

// ============================================================================
// ============================================================================

class TaskStore {
  private db: any;
  private initialized = false;

  private getDbPath(): string {
    const Zotero = (globalThis as any).Zotero;
    return PathUtils.join(Zotero.Profile.dir, "leadero_tasks.sqlite");
  }

  async init(): Promise<void> {
    if (this.initialized) return;

    try {
      const Zotero = (globalThis as any).Zotero;
      const dbPath = this.getDbPath();

      // Enable FK enforcement (SQLite disables it by default)
      await Zotero.DB.queryAsync("PRAGMA foreign_keys = ON", [], { db: dbPath });

      // Check if tasks table exists in the external database
      const result = await Zotero.DB.queryAsync(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='tasks'",
        [], { db: dbPath }
      ).catch((_e: any): any => null);

      // Create tables if not present
      // Note: cannot use executeTransaction with { db: path } — transactions
      // only work on the main Zotero database, not external SQLite files.
      if (!result || (Array.isArray(result) && result.length === 0)) {
        const statements = SCHEMA.split(";").filter(s => s.trim());
        for (const stmt of statements) {
          if (stmt.trim()) {
            try {
              await Zotero.DB.queryAsync(stmt, [], { db: dbPath });
            } catch (stmtErr: any) {
              // Log but don't fail — some statements (indexes) may fail silently
              if (stmtErr.message?.includes("no such table") === false) {
                throw stmtErr;
              }
            }
          }
        }
      }

      this.initialized = true;
    } catch (e: any) {
      this.initialized = false;
      throw e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
    }
  }

  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
  }

  private rowToTask(row: any, tags: string[]): TaskData {
    const subtaskIds: string[] = [];
    // TODO: Query subtasks - for now empty

    return {
      id: row.id,
      title: row.title,
      description: row.description ?? undefined,
      status: row.status as TaskStatus,
      priority: row.priority as TaskPriority,
      soulId: row.soul_id,
      sessionId: row.session_id ?? undefined,
      parentTaskId: row.parent_task_id ?? undefined,
      subtaskIds,
      tags,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at ?? undefined,
      dueDate: row.due_date ?? undefined,
      estimatedMinutes: row.estimated_minutes ?? undefined,
      actualMinutes: row.actual_minutes ?? undefined,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    };
  }

  private generateId(): string {
    return `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  // ========================================================================
  // ========================================================================

  async create(options: TaskCreateOptions & { soulId: string }): Promise<TaskData> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    const id = this.generateId();
    const now = Date.now();

    const sql = `
      INSERT INTO tasks (
        id, title, description, status, priority, soul_id, session_id,
        parent_task_id, created_at, updated_at, due_date, estimated_minutes, metadata
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `;

    await Zotero.DB.queryAsync(
      sql,
      [
        id,
        options.title,
        options.description ?? null,
        "pending",
        options.priority ?? "medium",
        options.soulId,
        options.sessionId ?? null,
        options.parentTaskId ?? null,
        now,
        now,
        options.dueDate ?? null,
        options.estimatedMinutes ?? null,
        options.metadata ? JSON.stringify(options.metadata) : null,
      ],
      { db: dbPath }
    );

    if (options.tags && options.tags.length > 0) {
      try {
        // Batch insert all tags in a single query for efficiency
        const placeholders = options.tags.map(() => "(?, ?)").join(", ");
        const flatValues = options.tags.flatMap(tag => [id, tag]);
        await Zotero.DB.queryAsync(
          `INSERT INTO task_tags (task_id, tag) VALUES ${placeholders}`,
          flatValues,
          { db: dbPath }
        );
      } catch (tagErr) {
        // Rollback: delete the task if tag insertion fails
        // (Zotero.DB.queryAsync with {db:path} doesn't support transactions on external SQLite)
        try {
          await Zotero.DB.queryAsync(
            "DELETE FROM tasks WHERE id = ?",
            [id],
            { db: dbPath }
          );
        } catch (rollbackErr) {
          Zotero.debug(`[TaskStore] Failed to rollback task ${id}: ${rollbackErr}`);
        }
        throw tagErr;
      }
    }

    const task = await this.getById(id);
    if (!task) {
      throw new Error("Failed to create task");
    }

    return task;
  }

  async getById(id: string): Promise<TaskData | null> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    const rows = await Zotero.DB.queryAsync(
      "SELECT * FROM tasks WHERE id = ?",
      [id],
      { db: dbPath }
    ).catch((_e: any): any => null);

    if (!rows || !Array.isArray(rows) || rows.length === 0) return null;
    const row = rows[0];

    const tagRows = await Zotero.DB.queryAsync(
      "SELECT tag FROM task_tags WHERE task_id = ?",
      [id],
      { db: dbPath }
    ).catch((_e: any): any => []);
    const tags = tagRows.map((r: any) => r.tag);

    return this.rowToTask(row, tags);
  }

  async update(id: string, options: TaskUpdateOptions): Promise<TaskData | null> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    const existing = await this.getById(id);
    if (!existing) return null;

    const updates: string[] = [];
    const values: any[] = [];

    if (options.title !== undefined) {
      updates.push("title = ?");
      values.push(options.title);
    }
    if (options.description !== undefined) {
      updates.push("description = ?");
      values.push(options.description);
    }
    if (options.status !== undefined) {
      updates.push("status = ?");
      values.push(options.status);
      // Set completed_at if task is being completed/failed
      if (options.status === "completed" || options.status === "failed") {
        updates.push("completed_at = ?");
        values.push(Date.now());
      }
    }
    if (options.priority !== undefined) {
      updates.push("priority = ?");
      values.push(options.priority);
    }
    if (options.dueDate !== undefined) {
      updates.push("due_date = ?");
      values.push(options.dueDate);
    }
    if (options.estimatedMinutes !== undefined) {
      updates.push("estimated_minutes = ?");
      values.push(options.estimatedMinutes);
    }
    if (options.actualMinutes !== undefined) {
      updates.push("actual_minutes = ?");
      values.push(options.actualMinutes);
    }
    if (options.metadata !== undefined) {
      updates.push("metadata = ?");
      values.push(JSON.stringify(options.metadata));
    }

    updates.push("updated_at = ?");
    values.push(Date.now());

    values.push(id);

    if (updates.length > 0) {
      await Zotero.DB.queryAsync(
        `UPDATE tasks SET ${updates.join(", ")} WHERE id = ?`,
        values,
        { db: dbPath }
      );
    }

    if (options.tags !== undefined) {
      // Delete old tags, then batch-insert new ones
      await Zotero.DB.queryAsync(
        "DELETE FROM task_tags WHERE task_id = ?",
        [id],
        { db: dbPath }
      );
      if (options.tags.length > 0) {
        const placeholders = options.tags.map(() => "(?, ?)").join(", ");
        const flatValues = options.tags.flatMap(tag => [id, tag]);
        await Zotero.DB.queryAsync(
          `INSERT INTO task_tags (task_id, tag) VALUES ${placeholders}`,
          flatValues,
          { db: dbPath }
        );
      }
    }

    return this.getById(id);
  }

  async delete(id: string): Promise<boolean> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    await Zotero.DB.queryAsync("PRAGMA foreign_keys = ON", [], { db: dbPath });
    // Check existence first — DELETE via Zotero.DB.queryAsync doesn't return row count
    const existing = await Zotero.DB.queryAsync(
      "SELECT id FROM tasks WHERE id = ?",
      [id],
      { db: dbPath }
    );
    if (!(existing as any)?.length) return false;

    await Zotero.DB.queryAsync(
      "DELETE FROM tasks WHERE id = ?",
      [id],
      { db: dbPath }
    );

    return true;
  }

  async list(filter: TaskFilter = {}): Promise<TaskData[]> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    const conditions: string[] = [];
    const values: any[] = [];

    if (filter.status && filter.status.length > 0) {
      conditions.push(`status IN (${filter.status.map(() => "?").join(",")})`);
      values.push(...filter.status);
    }
    if (filter.priority && filter.priority.length > 0) {
      conditions.push(`priority IN (${filter.priority.map(() => "?").join(",")})`);
      values.push(...filter.priority);
    }
    if (filter.soulId) {
      conditions.push("soul_id = ?");
      values.push(filter.soulId);
    }
    if (filter.sessionId) {
      conditions.push("session_id = ?");
      values.push(filter.sessionId);
    }
    if (filter.parentTaskId !== undefined) {
      if (filter.parentTaskId === null) {
        conditions.push("parent_task_id IS NULL");
      } else {
        conditions.push("parent_task_id = ?");
        values.push(filter.parentTaskId);
      }
    }
    if (filter.tags && filter.tags.length > 0) {
      conditions.push(`id IN (SELECT task_id FROM task_tags WHERE tag IN (${filter.tags.map(() => "?").join(",")}))`);
      values.push(...filter.tags);
    }
    if (filter.dueBefore) {
      conditions.push("due_date <= ?");
      values.push(filter.dueBefore);
    }
    if (filter.dueAfter) {
      conditions.push("due_date >= ?");
      values.push(filter.dueAfter);
    }
    if (filter.searchQuery) {
      conditions.push("(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
      const escaped = filter.searchQuery
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      const searchTerm = `%${escaped}%`;
      values.push(searchTerm, searchTerm);
    }
    if (!filter.includeCompleted) {
      conditions.push("status != 'completed'");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const sortField = filter.sortBy || "created_at";
    const sortOrder = filter.sortOrder || "desc";
    const orderBy = `ORDER BY ${sortField} ${sortOrder}`;

    let limitClause = "";
    if (filter.limit) {
      limitClause = `LIMIT ${filter.limit}`;
      if (filter.offset) {
        limitClause += ` OFFSET ${filter.offset}`;
      }
    }

    const sql = `SELECT * FROM tasks ${whereClause} ${orderBy} ${limitClause}`;

    const rows = await Zotero.DB.queryAsync(sql, values, { db: dbPath }).catch((_e: any): any => []);

    const tasks: TaskData[] = [];
    for (const row of rows) {
      const tagRows = await Zotero.DB.queryAsync(
        "SELECT tag FROM task_tags WHERE task_id = ?",
        [row.id],
        { db: dbPath }
      ).catch((_e: any): any => []);
      const tags = tagRows.map((r: any) => r.tag);
      tasks.push(this.rowToTask(row, tags));
    }

    return tasks;
  }

  async count(filter: TaskFilter = {}): Promise<number> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    // Build WHERE clause (same logic as list() but without ORDER BY / LIMIT)
    const conditions: string[] = [];
    const values: any[] = [];

    if (filter.status && filter.status.length > 0) {
      conditions.push(`status IN (${filter.status.map(() => "?").join(",")})`);
      values.push(...filter.status);
    }
    if (filter.priority && filter.priority.length > 0) {
      conditions.push(`priority IN (${filter.priority.map(() => "?").join(",")})`);
      values.push(...filter.priority);
    }
    if (filter.soulId) {
      conditions.push("soul_id = ?");
      values.push(filter.soulId);
    }
    if (filter.sessionId) {
      conditions.push("session_id = ?");
      values.push(filter.sessionId);
    }
    if (filter.parentTaskId !== undefined) {
      if (filter.parentTaskId === null) {
        conditions.push("parent_task_id IS NULL");
      } else {
        conditions.push("parent_task_id = ?");
        values.push(filter.parentTaskId);
      }
    }
    if (filter.tags && filter.tags.length > 0) {
      conditions.push(`id IN (SELECT task_id FROM task_tags WHERE tag IN (${filter.tags.map(() => "?").join(",")}))`);
      values.push(...filter.tags);
    }
    if (filter.dueBefore) {
      conditions.push("due_date <= ?");
      values.push(filter.dueBefore);
    }
    if (filter.dueAfter) {
      conditions.push("due_date >= ?");
      values.push(filter.dueAfter);
    }
    if (filter.searchQuery) {
      conditions.push("(title LIKE ? ESCAPE '\\' OR description LIKE ? ESCAPE '\\')");
      const escaped = filter.searchQuery
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      const searchTerm = `%${escaped}%`;
      values.push(searchTerm, searchTerm);
    }
    if (!filter.includeCompleted) {
      conditions.push("status != 'completed'");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    const rows = await Zotero.DB.queryAsync(
      `SELECT COUNT(*) as cnt FROM tasks ${whereClause}`,
      values,
      { db: dbPath }
    );

    return rows?.[0]?.cnt ?? 0;
  }

  async getStats(soulId: string): Promise<TaskStats> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    const now = Date.now();
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;

    const totalResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ?",
      [soulId],
      { db: dbPath }
    );
    const total = totalResult?.[0]?.count ?? 0;

    const statusResult = await Zotero.DB.queryAsync(
      "SELECT status, COUNT(*) as count FROM tasks WHERE soul_id = ? GROUP BY status",
      [soulId],
      { db: dbPath }
    );
    const byStatus: Record<TaskStatus, number> = {
      pending: 0,
      in_progress: 0,
      completed: 0,
      failed: 0,
      cancelled: 0,
    };
    for (const row of statusResult) {
      byStatus[row.status as TaskStatus] = row.count;
    }

    const priorityResult = await Zotero.DB.queryAsync(
      "SELECT priority, COUNT(*) as count FROM tasks WHERE soul_id = ? GROUP BY priority",
      [soulId],
      { db: dbPath }
    );
    const byPriority: Record<TaskPriority, number> = {
      low: 0,
      medium: 0,
      high: 0,
      urgent: 0,
    };
    for (const row of priorityResult) {
      byPriority[row.priority as TaskPriority] = row.count;
    }

    const overdueResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ? AND due_date < ? AND status != 'completed'",
      [soulId, now],
      { db: dbPath }
    );
    const overdue = overdueResult?.[0]?.count ?? 0;

    const dueTodayResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ? AND due_date >= ? AND due_date <= ? AND status != 'completed'",
      [soulId, todayStart.getTime(), todayEnd.getTime()],
      { db: dbPath }
    );
    const dueToday = dueTodayResult?.[0]?.count ?? 0;

    const completedRecentlyResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ? AND status = 'completed' AND completed_at >= ?",
      [soulId, weekAgo],
      { db: dbPath }
    );
    const completedRecently = completedRecentlyResult?.[0]?.count ?? 0;

    return {
      total,
      byStatus,
      byPriority,
      overdue,
      dueToday,
      completedRecently,
    };
  }

  async clear(soulId: string): Promise<void> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = this.getDbPath();

    await Zotero.DB.queryAsync(
      "DELETE FROM tasks WHERE soul_id = ?",
      [soulId],
      { db: dbPath }
    );
  }
}

// ============================================================================
// ============================================================================

export default new TaskStore();
