/**
 * TaskStore - Persistent Task Storage
 *
 * Manages task persistence using SQLite database.
 *
 * @module core/task/TaskStore
 */

import { log, logError } from "../../utils/logger";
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
// Database Schema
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
// TaskStore Class
// ============================================================================

class TaskStore {
  private db: any;
  private initialized = false;

  /**
   * Initialize the database
   */
  async init(): Promise<void> {
    if (this.initialized) return;

    try {
      const Zotero = (globalThis as any).Zotero;
      this.db = await Zotero.DB.queryAsync("PRAGMA database_list");
      // Check if claw_tasks database exists
      const dbPath = Zotero.getProfileDirectory();
      dbPath.append("claw_tasks.sqlite");

      const result = await Zotero.DB.queryAsync(
        "SELECT name FROM sqlite_master WHERE type='table' AND name='tasks'",
        [], { db: dbPath.path }
      ).catch(() => null);

      if (!result) {
        // Initialize schema
        await Zotero.DB.executeTransaction(async () => {
          const statements = SCHEMA.split(";").filter(s => s.trim());
          for (const stmt of statements) {
            if (stmt.trim()) {
              await Zotero.DB.queryAsync(stmt, [], { db: dbPath.path });
            }
          }
        });
      }

      this.initialized = true;
      log("TaskStore initialized");
    } catch (e: any) {
      logError("TaskStore initialization failed:", e);
      throw e;
    }
  }

  /**
   * Ensure database is initialized
   */
  private async ensureInitialized(): Promise<void> {
    if (!this.initialized) {
      await this.init();
    }
  }

  /**
   * Convert database row to TaskData
   */
  private rowToTask(row: any, tags: string[]): TaskData {
    // Get subtask IDs
    const subtaskIds: string[] = [];
    // TODO: Query subtasks - for now empty

    return {
      id: row.id,
      title: row.title,
      description: row.description || undefined,
      status: row.status as TaskStatus,
      priority: row.priority as TaskPriority,
      soulId: row.soul_id,
      sessionId: row.session_id || undefined,
      parentTaskId: row.parent_task_id || undefined,
      subtaskIds,
      tags,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      completedAt: row.completed_at || undefined,
      dueDate: row.due_date || undefined,
      estimatedMinutes: row.estimated_minutes || undefined,
      actualMinutes: row.actual_minutes || undefined,
      metadata: row.metadata ? JSON.parse(row.metadata) : undefined,
    };
  }

  /**
   * Generate a unique task ID
   */
  private generateId(): string {
    return `task-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  // ========================================================================
  // CRUD Operations
  // ========================================================================

  /**
   * Create a new task
   */
  async create(options: TaskCreateOptions & { soulId: string }): Promise<TaskData> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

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
        options.description || null,
        "pending",
        options.priority || "medium",
        options.soulId,
        options.sessionId || null,
        options.parentTaskId || null,
        now,
        now,
        options.dueDate || null,
        options.estimatedMinutes || null,
        options.metadata ? JSON.stringify(options.metadata) : null,
      ],
      { db: dbPath.path }
    );

    // Add tags
    if (options.tags && options.tags.length > 0) {
      for (const tag of options.tags) {
        await Zotero.DB.queryAsync(
          "INSERT INTO task_tags (task_id, tag) VALUES (?, ?)",
          [id, tag],
          { db: dbPath.path }
        );
      }
    }

    const task = await this.getById(id);
    if (!task) {
      throw new Error("Failed to create task");
    }

    return task;
  }

  /**
   * Get a task by ID
   */
  async getById(id: string): Promise<TaskData | null> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

    const row = await Zotero.DB.queryAsync(
      "SELECT * FROM tasks WHERE id = ?",
      [id],
      { db: dbPath.path }
    ).catch(() => null);

    if (!row) return null;

    // Get tags
    const tagRows = await Zotero.DB.queryAsync(
      "SELECT tag FROM task_tags WHERE task_id = ?",
      [id],
      { db: dbPath.path }
    ).catch(() => []);
    const tags = tagRows.map((r: any) => r.tag);

    return this.rowToTask(row, tags);
  }

  /**
   * Update a task
   */
  async update(id: string, options: TaskUpdateOptions): Promise<TaskData | null> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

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
        { db: dbPath.path }
      );
    }

    // Update tags if provided
    if (options.tags !== undefined) {
      // Delete existing tags
      await Zotero.DB.queryAsync(
        "DELETE FROM task_tags WHERE task_id = ?",
        [id],
        { db: dbPath.path }
      );
      // Add new tags
      for (const tag of options.tags) {
        await Zotero.DB.queryAsync(
          "INSERT INTO task_tags (task_id, tag) VALUES (?, ?)",
          [id, tag],
          { db: dbPath.path }
        );
      }
    }

    return this.getById(id);
  }

  /**
   * Delete a task
   */
  async delete(id: string): Promise<boolean> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

    await Zotero.DB.queryAsync(
      "DELETE FROM tasks WHERE id = ?",
      [id],
      { db: dbPath.path }
    );

    return true;
  }

  /**
   * List tasks with filtering
   */
  async list(filter: TaskFilter = {}): Promise<TaskData[]> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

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
      conditions.push("(title LIKE ? OR description LIKE ?)");
      const searchTerm = `%${filter.searchQuery}%`;
      values.push(searchTerm, searchTerm);
    }
    if (!filter.includeCompleted) {
      conditions.push("status != 'completed'");
    }

    const whereClause = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";

    // Sort
    const sortField = filter.sortBy || "created_at";
    const sortOrder = filter.sortOrder || "desc";
    const orderBy = `ORDER BY ${sortField} ${sortOrder}`;

    // Limit and offset
    let limitClause = "";
    if (filter.limit) {
      limitClause = `LIMIT ${filter.limit}`;
      if (filter.offset) {
        limitClause += ` OFFSET ${filter.offset}`;
      }
    }

    const sql = `SELECT * FROM tasks ${whereClause} ${orderBy} ${limitClause}`;

    const rows = await Zotero.DB.queryAsync(sql, values, { db: dbPath.path }).catch(() => []);

    // Get tags for all tasks
    const tasks: TaskData[] = [];
    for (const row of rows) {
      const tagRows = await Zotero.DB.queryAsync(
        "SELECT tag FROM task_tags WHERE task_id = ?",
        [row.id],
        { db: dbPath.path }
      ).catch(() => []);
      const tags = tagRows.map((r: any) => r.tag);
      tasks.push(this.rowToTask(row, tags));
    }

    return tasks;
  }

  /**
   * Count tasks with filtering
   */
  async count(filter: TaskFilter = {}): Promise<number> {
    const list = await this.list({ ...filter, limit: 1 });
    // This is inefficient - in production, use COUNT(*) query
    // For now, return list length as approximation
    return list.length;
  }

  /**
   * Get task statistics
   */
  async getStats(soulId: string): Promise<TaskStats> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

    const now = Date.now();
    const todayEnd = new Date();
    todayEnd.setHours(23, 59, 59, 999);
    const todayStart = new Date();
    todayStart.setHours(0, 0, 0, 0);
    const weekAgo = now - 7 * 24 * 60 * 60 * 1000;

    // Total count
    const totalResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ?",
      [soulId],
      { db: dbPath.path }
    );
    const total = totalResult.count;

    // By status
    const statusResult = await Zotero.DB.queryAsync(
      "SELECT status, COUNT(*) as count FROM tasks WHERE soul_id = ? GROUP BY status",
      [soulId],
      { db: dbPath.path }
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

    // By priority
    const priorityResult = await Zotero.DB.queryAsync(
      "SELECT priority, COUNT(*) as count FROM tasks WHERE soul_id = ? GROUP BY priority",
      [soulId],
      { db: dbPath.path }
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

    // Overdue
    const overdueResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ? AND due_date < ? AND status != 'completed'",
      [soulId, now],
      { db: dbPath.path }
    );
    const overdue = overdueResult.count;

    // Due today
    const dueTodayResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ? AND due_date >= ? AND due_date <= ? AND status != 'completed'",
      [soulId, todayStart.getTime(), todayEnd.getTime()],
      { db: dbPath.path }
    );
    const dueToday = dueTodayResult.count;

    // Completed recently
    const completedRecentlyResult = await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM tasks WHERE soul_id = ? AND status = 'completed' AND completed_at >= ?",
      [soulId, weekAgo],
      { db: dbPath.path }
    );
    const completedRecently = completedRecentlyResult.count;

    return {
      total,
      byStatus,
      byPriority,
      overdue,
      dueToday,
      completedRecently,
    };
  }

  /**
   * Clear all tasks for a soul
   */
  async clear(soulId: string): Promise<void> {
    await this.ensureInitialized();

    const Zotero = (globalThis as any).Zotero;
    const dbPath = Zotero.getProfileDirectory().append("claw_tasks.sqlite");

    await Zotero.DB.queryAsync(
      "DELETE FROM tasks WHERE soul_id = ?",
      [soulId],
      { db: dbPath.path }
    );
  }
}

// ============================================================================
// Export Singleton Instance
// ============================================================================

export default new TaskStore();
