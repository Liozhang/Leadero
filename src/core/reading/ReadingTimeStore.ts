/**
 * ReadingTimeStore — Persistent reading time tracking with memory buffer.
 *
 * Records reading sessions (item + duration) to SQLite.
 * Uses an in-memory buffer with periodic flush to avoid blocking the reader.
 * Provides aggregated queries for reading stats and heatmap.
 *
 * @module core/reading/ReadingTimeStore
 */

import { toErrorMessage } from '../../utils/error';

const SCHEMA_VERSION = 2;

/** Flush every N records */
const FLUSH_THRESHOLD = 30;
/** Flush every N milliseconds */
const FLUSH_INTERVAL_MS = 5000;
/** Default retention in days */
const DEFAULT_RETENTION_DAYS = 180;

interface ReadingTimeRecord {
  itemId: number;
  collectionId?: number;
  durationMinutes: number;
  startedAt: number;
  recordedAt: number;
}

export interface ReadingTimeStats {
  totalMinutes: number;
  todayMinutes: number;
  totalSessions: number;
  byItem: Array<{ itemId: number; minutes: number; sessions: number }>;
  byCollection: Array<{ collectionId: number; minutes: number; sessions: number }>;
}

export interface ReadingHeatmapDay {
  date: string;
  totalMinutes: number;
  sessions: number;
}

class ReadingTimeStore {
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private buffer: ReadingTimeRecord[] = [];
  private flushTimer: ReturnType<typeof setInterval> | null = null;

  /**
   * DB operation lock — Zotero.DB uses a single SQLite connection and cannot
   * handle concurrent queries. All DB access must be serialized through
   * _withDbLock to prevent "rows is undefined" errors.
   */
  private _dbLock: Promise<void> = Promise.resolve();

  /** Consecutive flush failure count — used to give up on persistent DB errors */
  private _flushFailCount = 0;
  private static readonly MAX_FLUSH_FAIL_COUNT = 5;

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
      throw e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
    }
  }

  private async _doInitialize(): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      // Ensure versions table exists
      await Zotero.DB.queryAsync(
        `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
      );

      // Read current schema version from DB
      const rows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?", ["readingTime"]
      );
      const currentVersion = ((rows as unknown[])[0] as any)?.version ?? 0;

      if (currentVersion < SCHEMA_VERSION) {
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_reading_time (
            id               INTEGER PRIMARY KEY AUTOINCREMENT,
            item_id          INTEGER,
            collection_id    INTEGER,
            duration_minutes INTEGER NOT NULL DEFAULT 1,
            started_at       INTEGER NOT NULL,
            recorded_at      INTEGER NOT NULL
          )
        `);

        // ── v1 → v2: relax item_id NOT NULL constraint ──
        // SQLite cannot directly remove NOT NULL; rebuild the table.
        // Guarded by currentVersion check so fresh installs (which created
        // the nullable-column version above) skip the rebuild.
        if (currentVersion === 1) {
          await Zotero.DB.queryAsync(`
            CREATE TABLE leadero_reading_time_v2 (
              id               INTEGER PRIMARY KEY AUTOINCREMENT,
              item_id          INTEGER,
              collection_id    INTEGER,
              duration_minutes INTEGER NOT NULL DEFAULT 1,
              started_at       INTEGER NOT NULL,
              recorded_at      INTEGER NOT NULL
            )
          `);
          await Zotero.DB.queryAsync(`
            INSERT INTO leadero_reading_time_v2
              (id, item_id, collection_id, duration_minutes, started_at, recorded_at)
            SELECT id, item_id, collection_id, duration_minutes, started_at, recorded_at
            FROM leadero_reading_time
          `);
          await Zotero.DB.queryAsync(`DROP TABLE leadero_reading_time`);
          await Zotero.DB.queryAsync(
            `ALTER TABLE leadero_reading_time_v2 RENAME TO leadero_reading_time`,
          );
        }

        // Ensure all indexes exist (rebuild after table rename)
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_item ON leadero_reading_time(item_id)");
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_collection ON leadero_reading_time(collection_id)");
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_recorded ON leadero_reading_time(recorded_at)");
        await Zotero.DB.queryAsync("CREATE INDEX IF NOT EXISTS idx_rt_started ON leadero_reading_time(started_at)");

        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["readingTime", SCHEMA_VERSION]
        );
      }
    });

    await this.cleanup(DEFAULT_RETENTION_DAYS);

    // Start periodic flush
    this.flushTimer = setInterval(() => { this.flush().catch((e) => { Zotero.debug(`[Leadero] ReadingTime periodic flush failed: ${e}`); }); }, FLUSH_INTERVAL_MS);

    this.initialized = true;
  }

  /**
   * Record a reading session. Non-blocking — pushes to memory buffer.
   * Callers should NOT await this.
   */
  record(params: {
    itemId: number;
    collectionId?: number;
    durationMinutes: number;
    startedAt: number;
  }): void {
    if (!this.initialized) return;
    this.buffer.push({
      itemId: Number(params.itemId) || 0,
      collectionId: params.collectionId != null ? Number(params.collectionId) || undefined : undefined,
      durationMinutes: Number(params.durationMinutes) || 1,
      startedAt: Number(params.startedAt) || Date.now(),
      recordedAt: Date.now(),
    });

    if (this.buffer.length >= FLUSH_THRESHOLD) {
      this.flush().catch((e) => { Zotero.debug(`[Leadero] ReadingTime threshold flush failed: ${e}`); });
    }
  }

  /**
   * Internal flush logic — must be called within _withDbLock.
   */
  private async _flushLocked(): Promise<void> {
    if (this.buffer.length === 0) return;

    const batch = this.buffer.splice(0);
    const COLS = 5;
    const toRow = (r: ReadingTimeRecord): unknown[] => [
      r.itemId, r.collectionId ?? null, r.durationMinutes, r.startedAt, r.recordedAt,
    ];

    try {
      // Batch INSERT — single statement with all value rows
      const placeholders = batch.map(() => `(${Array(COLS).fill('?').join(',')})`).join(',');
      const params = batch.flatMap(toRow);
      await Zotero.DB.executeTransaction(async () => {
        await Zotero.DB.queryAsync(
          `INSERT INTO leadero_reading_time
            (item_id, collection_id, duration_minutes, started_at, recorded_at)
           VALUES ${placeholders}`,
          params,
        );
      });
      this._flushFailCount = 0;
    } catch (e) {
      const errMsg = toErrorMessage(e);
      // Fall back to per-row INSERT so one bad record does not lose the entire batch
      let recovered = 0;
      try {
        await Zotero.DB.executeTransaction(async () => {
          for (const r of batch) {
            try {
              await Zotero.DB.queryAsync(
                `INSERT INTO leadero_reading_time
                  (item_id, collection_id, duration_minutes, started_at, recorded_at)
                 VALUES (?, ?, ?, ?, ?)`,
                toRow(r),
              );
              recovered++;
            } catch (e) {
              Zotero.debug("[Leadero] src\core\reading\ReadingTimeStore: " + e);
              // Skip this record
            }
          }
        });
      } catch (e) {
        Zotero.debug("[Leadero] src\core\reading\ReadingTimeStore: " + e);
        // Transaction itself failed — cannot recover
      }

      if (recovered === batch.length) {
        // All records recovered via fallback — not a real failure
        this._flushFailCount = 0;
      } else {
        this._flushFailCount++;
        const lost = batch.length - recovered;
        if (this._flushFailCount < ReadingTimeStore.MAX_FLUSH_FAIL_COUNT
            && this.buffer.length < FLUSH_THRESHOLD * 3) {
          Zotero.debug(`[Leadero] ReadingTime flush: batch INSERT failed (${errMsg}), recovered ${recovered}/${batch.length} via per-row fallback`);
        } else {
          Zotero.debug(`[Leadero] ReadingTime: ${lost} records lost — flush failed ${this._flushFailCount} consecutive times (${errMsg})`);
          this._flushFailCount = 0;
        }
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
   * Get aggregated reading time stats.
   * Flushes buffer first so recent records are included.
   */
  async getStats(filter?: { from?: number; to?: number }): Promise<ReadingTimeStats> {
    return this._withDbLock(async () => {
      // Flush pending records so stats include the latest data
      await this._flushLocked();

      let where = "1=1";
      const params: any[] = [];

      if (filter?.from) { where += " AND recorded_at >= ?"; params.push(filter.from); }
      if (filter?.to) { where += " AND recorded_at <= ?"; params.push(filter.to); }

      // Overall totals
      const totalRow: any = (await Zotero.DB.queryAsync(
        `SELECT COALESCE(SUM(duration_minutes),0) as total, COUNT(*) as cnt
         FROM leadero_reading_time WHERE ${where}`,
        params,
      ))[0];

      // Today
      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const todayMs = todayStart.getTime();
      const todayRow: any = (await Zotero.DB.queryAsync(
        `SELECT COALESCE(SUM(duration_minutes),0) as total FROM leadero_reading_time WHERE recorded_at >= ?`,
        [todayMs],
      ))[0];

      // By item
      const itemRows: any[] = await Zotero.DB.queryAsync(
        `SELECT item_id, SUM(duration_minutes) as total, COUNT(*) as cnt
         FROM leadero_reading_time WHERE ${where}
         GROUP BY item_id ORDER BY total DESC LIMIT 100`,
        params,
      );

      // By collection
      const collectionRows: any[] = await Zotero.DB.queryAsync(
        `SELECT collection_id, SUM(duration_minutes) as total, COUNT(*) as cnt
         FROM leadero_reading_time WHERE ${where} AND collection_id IS NOT NULL
         GROUP BY collection_id ORDER BY total DESC LIMIT 100`,
        params,
      );

      return {
        totalMinutes: totalRow?.total ?? 0,
        todayMinutes: todayRow?.total ?? 0,
        totalSessions: totalRow?.cnt ?? 0,
        byItem: itemRows.map((r: any) => ({
          itemId: r.item_id,
          minutes: r.total ?? 0,
          sessions: r.cnt,
        })),
        byCollection: collectionRows.map((r: any) => ({
          collectionId: r.collection_id,
          minutes: r.total ?? 0,
          sessions: r.cnt,
        })),
      };
    });
  }

  /**
   * Get heatmap data: daily reading totals for the last 53 weeks.
   */
  async getHeatmapData(): Promise<ReadingHeatmapDay[]> {
    return this._withDbLock(async () => {
      const now = Date.now();
      const weeks = 53;
      const startDate = now - weeks * 7 * 24 * 60 * 60 * 1000;

      const rows: any[] = await Zotero.DB.queryAsync(
        `SELECT recorded_at, duration_minutes, 1 as cnt
         FROM leadero_reading_time
         WHERE recorded_at >= ?`,
        [startDate],
      );

      // Group by local date to avoid UTC/local timezone mismatch
      const dayMap = new Map<string, { totalMinutes: number; sessions: number }>();
      for (const r of rows) {
        const d = new Date(r.recorded_at);
        const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        const entry = dayMap.get(key) || { totalMinutes: 0, sessions: 0 };
        entry.totalMinutes += r.duration_minutes ?? 0;
        entry.sessions += 1;
        dayMap.set(key, entry);
      }

      return Array.from(dayMap.entries()).map(([date, data]) => ({
        date,
        totalMinutes: data.totalMinutes,
        sessions: data.sessions,
      }));
    });
  }

  /**
   * Clear item_id references for the given item IDs (set to NULL).
   *
   * Preserves row for historical reading-time stats. Requires v2 schema
   * (item_id nullable). If called on v1 schema (NOT NULL), the UPDATE
   * will silently fail due to constraint and be caught — no data loss.
   */
  async clearItemIds(itemIds: number[]): Promise<void> {
    if (itemIds.length === 0) return;
    return this._withDbLock(async () => {
      try {
        const BATCH = 900;
        for (let i = 0; i < itemIds.length; i += BATCH) {
          const batch = itemIds.slice(i, i + BATCH);
          const placeholders = batch.map(() => '?').join(',');
          await Zotero.DB.queryAsync(
            `UPDATE leadero_reading_time SET item_id = NULL WHERE item_id IN (${placeholders})`,
            batch,
          );
        }
      } catch (e) {         Zotero.debug("[Leadero] src\core\reading\ReadingTimeStore: " + e);  /* table may not exist yet */ }
    });
  }

  /**
   * Clear collection_id references for the given collection IDs (set to NULL).
   * collection_id is already nullable; no migration needed for this column.
   */
  async clearCollectionIds(collectionIds: number[]): Promise<void> {
    if (collectionIds.length === 0) return;
    return this._withDbLock(async () => {
      try {
        const BATCH = 900;
        for (let i = 0; i < collectionIds.length; i += BATCH) {
          const batch = collectionIds.slice(i, i + BATCH);
          const placeholders = batch.map(() => '?').join(',');
          await Zotero.DB.queryAsync(
            `UPDATE leadero_reading_time SET collection_id = NULL WHERE collection_id IN (${placeholders})`,
            batch,
          );
        }
      } catch (e) {         Zotero.debug("[Leadero] src\core\reading\ReadingTimeStore: " + e);  /* table may not exist yet */ }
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
          "DELETE FROM leadero_reading_time WHERE recorded_at < ?",
          [cutoff],
        );
      } catch (e) {
        Zotero.debug("[Leadero] src\core\reading\ReadingTimeStore: " + e);
        // Table may not exist yet on first run
      }
    });
  }

  /**
   * Clear all reading time records. Discards buffered records and deletes from table.
   */
  async clearAll(): Promise<void> {
    return this._withDbLock(async () => {
      this.buffer.length = 0;
      try {
        await Zotero.DB.queryAsync("DELETE FROM leadero_reading_time");
      } catch (e) {
        Zotero.debug("[Leadero] src\core\reading\ReadingTimeStore: " + e);
        // Table may not exist yet on first run
      }
    });
  }

  /**
   * Called on plugin shutdown — stop flush timer, flush remaining buffer, reset state.
   */
  async destroy(): Promise<void> {
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
      this.flushTimer = null;
    }
    await this.flush();
    this.initialized = false;
    this.initPromise = null;
  }
}

export default new ReadingTimeStore();
