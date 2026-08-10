/**
 * Reading Progress Tracker
 *
 * Tracks reading status, progress, and priorities for Zotero items.
 * Persisted in SQLite.
 */

const TABLE = "leadero_reading_progress";

export type ReadingStatus = "unread" | "reading" | "read" | "skimmed";

export interface ReadingProgressEntry {
  itemId: number;
  status: ReadingStatus;
  progress: number;
  lastPage: number;
  totalPages: number;
  priority: number;
  startedAt?: number;
  finishedAt?: number;
  updatedAt: number;
  totalReadingTimeMs: number;
  lastReadAt?: number;
  readingSessions: number;
}

export interface ReadingStats {
  total: number;
  unread: number;
  reading: number;
  read: number;
  skimmed: number;
  completedThisWeek: number;
  completedThisMonth: number;
  avgProgress: number;
}

class ReadingProgressManager {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;
    await (Zotero as any).DB.queryAsync(
      "CREATE TABLE IF NOT EXISTS " + TABLE + " (" +
        "item_id INTEGER PRIMARY KEY," +
        "status TEXT NOT NULL DEFAULT 'unread'," +
        "progress REAL NOT NULL DEFAULT 0," +
        "last_page INTEGER NOT NULL DEFAULT 0," +
        "total_pages INTEGER NOT NULL DEFAULT 0," +
        "priority INTEGER NOT NULL DEFAULT 0," +
        "started_at INTEGER," +
        "finished_at INTEGER," +
        "updated_at INTEGER NOT NULL," +
        "total_reading_time_ms INTEGER NOT NULL DEFAULT 0," +
        "last_read_at INTEGER," +
        "reading_sessions INTEGER NOT NULL DEFAULT 0" +
      ")"
    );

    // Migrate existing tables that lack time-tracking columns
    const existingColumns: Set<string> = new Set();
    const colRows = await (Zotero as any).DB.queryAsync(
      "PRAGMA table_info(" + TABLE + ")"
    );
    if (colRows) {
      for (const row of colRows) {
        existingColumns.add(row.name);
      }
    }

    const migrations: Array<{ column: string; sql: string }> = [
      { column: "total_reading_time_ms", sql: "ALTER TABLE " + TABLE + " ADD COLUMN total_reading_time_ms INTEGER NOT NULL DEFAULT 0" },
      { column: "last_read_at", sql: "ALTER TABLE " + TABLE + " ADD COLUMN last_read_at INTEGER" },
      { column: "reading_sessions", sql: "ALTER TABLE " + TABLE + " ADD COLUMN reading_sessions INTEGER NOT NULL DEFAULT 0" },
    ];

    for (const migration of migrations) {
      if (!existingColumns.has(migration.column)) {
        await (Zotero as any).DB.queryAsync(migration.sql);
      }
    }

    await (Zotero as any).DB.queryAsync(
      "CREATE INDEX IF NOT EXISTS idx_reading_progress_last_read ON " + TABLE + "(last_read_at DESC)"
    );
    await (Zotero as any).DB.queryAsync(
      "CREATE INDEX IF NOT EXISTS idx_reading_progress_status ON " + TABLE + "(status)"
    );
    this.initialized = true;
  }

  async updateProgress(itemId: number, page: number, totalPages: number): Promise<void> {
    const progress = totalPages > 0 ? Math.min(page / totalPages, 1.0) : 0;
    const now = Date.now();

    const existing = await this.getEntry(itemId);
    const status: ReadingStatus = progress >= 1.0 ? "read" : "reading";
    const startedAt = existing?.startedAt ?? now;
    const finishedAt = progress >= 1.0 ? now : null;

    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at, total_reading_time_ms, last_read_at, reading_sessions)" +
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [itemId, status, progress, page, totalPages, existing?.priority ?? 0, startedAt, finishedAt, now,
        existing?.totalReadingTimeMs ?? 0, existing?.lastReadAt ?? null, existing?.readingSessions ?? 0]
    );
  }

  async markRead(itemId: number): Promise<void> {
    const now = Date.now();
    const existing = await this.getEntry(itemId);
    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at, total_reading_time_ms, last_read_at, reading_sessions)" +
        " VALUES (?, 'read', 1.0, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [itemId, existing?.totalPages ?? 0, existing?.totalPages ?? 0, existing?.priority ?? 0,
        existing?.startedAt ?? now, now, now, existing?.totalReadingTimeMs ?? 0, existing?.lastReadAt ?? null, existing?.readingSessions ?? 0]
    );
  }

  async markUnread(itemId: number): Promise<void> {
    const _existing = await this.getEntry(itemId);
    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at, total_reading_time_ms, last_read_at, reading_sessions)" +
        " VALUES (?, 'unread', 0, 0, 0, 0, NULL, NULL, ?, 0, NULL, 0)",
      [itemId, Date.now()]
    );
  }

  async updateStatus(itemId: number, status: ReadingStatus): Promise<void> {
    const now = Date.now();
    const existing = await this.getEntry(itemId);

    const fields = {
      progress: existing?.progress ?? 0,
      lastPage: existing?.lastPage ?? 0,
      totalPages: existing?.totalPages ?? 0,
      priority: existing?.priority ?? 0,
      startedAt: existing?.startedAt ?? null,
      finishedAt: existing?.finishedAt ?? null,
      totalReadingTimeMs: existing?.totalReadingTimeMs ?? 0,
      lastReadAt: existing?.lastReadAt ?? null,
      readingSessions: existing?.readingSessions ?? 0,
    };

    // Adjust fields based on target status
    switch (status) {
      case "unread":
        fields.progress = 0;
        fields.lastPage = 0;
        fields.totalPages = 0;
        fields.priority = 0;
        fields.startedAt = null;
        fields.finishedAt = null;
        fields.totalReadingTimeMs = 0;
        fields.lastReadAt = null;
        fields.readingSessions = 0;
        break;
      case "reading":
        fields.startedAt = fields.startedAt ?? now;
        fields.finishedAt = null;
        break;
      case "read":
        fields.progress = 1.0;
        fields.lastPage = fields.totalPages;
        fields.startedAt = fields.startedAt ?? now;
        fields.finishedAt = now;
        break;
      case "skimmed":
        fields.startedAt = fields.startedAt ?? now;
        fields.finishedAt = now;
        break;
    }

    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at, total_reading_time_ms, last_read_at, reading_sessions)" +
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [itemId, status, fields.progress, fields.lastPage, fields.totalPages, fields.priority,
        fields.startedAt, fields.finishedAt, now, fields.totalReadingTimeMs, fields.lastReadAt, fields.readingSessions]
    );
  }

  async setPriority(itemId: number, priority: number): Promise<void> {
    const existing = await this.getEntry(itemId);
    if (!existing) {
      await (Zotero as any).DB.queryAsync(
        "INSERT INTO " + TABLE +
          " (item_id, status, progress, last_page, total_pages, priority, updated_at, total_reading_time_ms, last_read_at, reading_sessions)" +
          " VALUES (?, 'unread', 0, 0, 0, ?, ?, 0, NULL, 0)",
        [itemId, priority, Date.now()]
      );
    } else {
      await (Zotero as any).DB.queryAsync(
        "UPDATE " + TABLE + " SET priority = ?, updated_at = ? WHERE item_id = ?",
        [priority, Date.now(), itemId]
      );
    }
  }

  async recordReadingSession(itemId: number, durationMs: number): Promise<void> {
    const now = Date.now();
    const existing = await this.getEntry(itemId);
    const sessions = (existing?.readingSessions ?? 0) + 1;
    const totalTime = (existing?.totalReadingTimeMs ?? 0) + durationMs;

    if (existing) {
      await (Zotero as any).DB.queryAsync(
        "UPDATE " + TABLE + " SET total_reading_time_ms = ?, last_read_at = ?, reading_sessions = ?, updated_at = ? WHERE item_id = ?",
        [totalTime, now, sessions, now, itemId]
      );
    } else {
      await (Zotero as any).DB.queryAsync(
        "INSERT OR REPLACE INTO " + TABLE +
          " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at, total_reading_time_ms, last_read_at, reading_sessions)" +
          " VALUES (?, 'reading', 0, 0, 0, 0, ?, NULL, ?, ?, ?, ?)",
        [itemId, now, now, totalTime, now, sessions]
      );
    }
  }

  async getReadingStreak(): Promise<number> {
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT DISTINCT date(last_read_at / 1000, 'unixepoch', 'localtime') as day FROM " + TABLE +
        " WHERE last_read_at IS NOT NULL ORDER BY day DESC LIMIT 30"
    );
    if (!rows?.length) return 0;

    let streak = 1;
    const oneDayMs = 86400000;
    for (let i = 1; i < rows.length; i++) {
      const prevDate = new Date(rows[i - 1].day).getTime();
      const currDate = new Date(rows[i].day).getTime();
      if (prevDate - currDate <= oneDayMs * 1.5) {
        streak++;
      } else {
        break;
      }
    }
    return streak;
  }

  async getTimeStats(days: number = 30): Promise<{
    totalReadingTimeMs: number;
    papersRead: number;
    readingTimePerDay: number;
    papersPerDay: number;
  }> {
    const since = Date.now() - days * 86400000;
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT COALESCE(SUM(total_reading_time_ms), 0) as total_time, COUNT(*) as papers, COUNT(DISTINCT date(last_read_at / 1000, 'unixepoch', 'localtime')) as active_days FROM " + TABLE +
        " WHERE last_read_at IS NOT NULL AND last_read_at >= ?",
      [since]
    );
    const total = rows?.[0] || { total_time: 0, papers: 0, active_days: 0 };
    return {
      totalReadingTimeMs: total.total_time,
      papersRead: total.papers,
      readingTimePerDay: total.active_days > 0 ? Math.round(total.total_time / total.active_days) : 0,
      papersPerDay: total.active_days > 0 ? Math.round((total.papers / total.active_days) * 10) / 10 : 0,
    };
  }

  async deleteEntry(itemId: number): Promise<void> {
    try {
      await (Zotero as any).DB.queryAsync(
        "DELETE FROM " + TABLE + " WHERE item_id = ?",
        [itemId],
      );
    } catch (e) {
      Zotero.debug("[Leadero] ReadingProgress.deleteEntry failed: " + e);
    }
  }

  async getEntry(itemId: number): Promise<ReadingProgressEntry | null> {
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT * FROM " + TABLE + " WHERE item_id = ?",
      [itemId]
    );
    if (!rows?.length) return null;
    return this.rowToEntry(rows[0]);
  }

  async getStatus(itemId: number): Promise<ReadingStatus> {
    const entry = await this.getEntry(itemId);
    return entry?.status || "unread";
  }

  async getReadingList(
    filter?: { status?: ReadingStatus; minPriority?: number; limit?: number; offset?: number },
  ): Promise<ReadingProgressEntry[]> {
    let sql = "SELECT * FROM " + TABLE;
    const conditions: string[] = [];
    const params: any[] = [];

    if (filter?.status) {
      conditions.push("status = ?");
      params.push(filter.status);
    }
    if (filter?.minPriority) {
      conditions.push("priority >= ?");
      params.push(filter.minPriority);
    }

    if (conditions.length > 0) {
      sql += " WHERE " + conditions.join(" AND ");
    }
    sql += " ORDER BY priority DESC, updated_at DESC";

    // Default cap prevents an unbounded full-table load on large reading lists.
    // Callers needing more can pass an explicit limit/offset to page through.
    const limit = filter?.limit ?? 500;
    const offset = filter?.offset ?? 0;
    sql += " LIMIT ? OFFSET ?";
    params.push(limit, offset);

    const rows = await (Zotero as any).DB.queryAsync(sql, params);
    return rows.map((r: any) => this.rowToEntry(r));
  }

  async getStats(): Promise<ReadingStats> {
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT status, COUNT(*) as cnt, AVG(progress) as avg_prog FROM " + TABLE + " GROUP BY status"
    );

    const stats: ReadingStats = {
      total: 0, unread: 0, reading: 0, read: 0, skimmed: 0,
      completedThisWeek: 0, completedThisMonth: 0, avgProgress: 0,
    };

    for (const row of rows) {
      stats.total += row.cnt;
      (stats as any)[row.status] = row.cnt;
    }
    stats.avgProgress = stats.total > 0
      ? await this.getGlobalAvgProgress()
      : 0;

    // Weekly/monthly completions
    const weekAgo = Date.now() - 7 * 86400000;
    const monthAgo = Date.now() - 30 * 86400000;
    const weekRows = await (Zotero as any).DB.queryAsync(
      "SELECT COUNT(*) as cnt FROM " + TABLE + " WHERE finished_at IS NOT NULL AND finished_at >= ?",
      [weekAgo]
    );
    stats.completedThisWeek = weekRows?.[0]?.cnt ?? 0;

    const monthRows = await (Zotero as any).DB.queryAsync(
      "SELECT COUNT(*) as cnt FROM " + TABLE + " WHERE finished_at IS NOT NULL AND finished_at >= ?",
      [monthAgo]
    );
    stats.completedThisMonth = monthRows?.[0]?.cnt ?? 0;

    return stats;
  }

  private async getGlobalAvgProgress(): Promise<number> {
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT AVG(progress) as avg FROM " + TABLE
    );
    return rows?.[0]?.avg ?? 0;
  }

  private rowToEntry(row: any): ReadingProgressEntry {
    return {
      itemId: row.item_id,
      status: row.status,
      progress: row.progress,
      lastPage: row.last_page,
      totalPages: row.total_pages,
      priority: row.priority,
      startedAt: row.started_at,
      finishedAt: row.finished_at,
      updatedAt: row.updated_at,
      totalReadingTimeMs: row.total_reading_time_ms ?? 0,
      lastReadAt: row.last_read_at || undefined,
      readingSessions: row.reading_sessions ?? 0,
    };
  }
}

export default new ReadingProgressManager();
