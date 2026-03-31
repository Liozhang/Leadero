/**
 * Reading Progress Tracker
 *
 * Tracks reading status, progress, and priorities for Zotero items.
 * Persisted in SQLite.
 */

import { log, logError } from "../../utils/logger";

const TABLE = "zotero_claw_reading_progress";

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
        "updated_at INTEGER NOT NULL" +
        ")"
    );
    this.initialized = true;
    log("ReadingProgressManager initialized");
  }

  async updateProgress(itemId: number, page: number, totalPages: number): Promise<void> {
    const progress = totalPages > 0 ? Math.min(page / totalPages, 1.0) : 0;
    const now = Date.now();

    const existing = await this.getEntry(itemId);
    const status: ReadingStatus = progress >= 1.0 ? "read" : "reading";
    const startedAt = existing?.startedAt || now;
    const finishedAt = progress >= 1.0 ? now : null;

    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at)" +
        " VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
      [itemId, status, progress, page, totalPages, existing?.priority || 0, startedAt, finishedAt, now]
    );
  }

  async markRead(itemId: number): Promise<void> {
    const now = Date.now();
    const existing = await this.getEntry(itemId);
    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at)" +
        " VALUES (?, 'read', 1.0, ?, ?, ?, ?, ?, ?)",
      [itemId, existing?.totalPages || 0, existing?.totalPages || 0, existing?.priority || 0, existing?.startedAt || now, now, now]
    );
  }

  async markUnread(itemId: number): Promise<void> {
    await (Zotero as any).DB.queryAsync(
      "INSERT OR REPLACE INTO " + TABLE +
        " (item_id, status, progress, last_page, total_pages, priority, started_at, finished_at, updated_at)" +
        " VALUES (?, 'unread', 0, 0, 0, 0, NULL, NULL, ?)",
      [itemId, Date.now()]
    );
  }

  async setPriority(itemId: number, priority: number): Promise<void> {
    const existing = await this.getEntry(itemId);
    if (!existing) {
      await (Zotero as any).DB.queryAsync(
        "INSERT INTO " + TABLE +
          " (item_id, status, progress, last_page, total_pages, priority, updated_at)" +
          " VALUES (?, 'unread', 0, 0, 0, ?, ?)",
        [itemId, priority, Date.now()]
      );
    } else {
      await (Zotero as any).DB.queryAsync(
        "UPDATE " + TABLE + " SET priority = ?, updated_at = ? WHERE item_id = ?",
        [priority, Date.now(), itemId]
      );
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

  async getReadingList(filter?: { status?: ReadingStatus; minPriority?: number }): Promise<ReadingProgressEntry[]> {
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
    stats.completedThisWeek = weekRows?.[0]?.cnt || 0;

    const monthRows = await (Zotero as any).DB.queryAsync(
      "SELECT COUNT(*) as cnt FROM " + TABLE + " WHERE finished_at IS NOT NULL AND finished_at >= ?",
      [monthAgo]
    );
    stats.completedThisMonth = monthRows?.[0]?.cnt || 0;

    return stats;
  }

  private async getGlobalAvgProgress(): Promise<number> {
    const rows = await (Zotero as any).DB.queryAsync(
      "SELECT AVG(progress) as avg FROM " + TABLE
    );
    return rows?.[0]?.avg || 0;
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
    };
  }
}

export default new ReadingProgressManager();
