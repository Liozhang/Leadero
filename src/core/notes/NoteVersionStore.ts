/**
 * NoteVersionStore — Persist note content snapshots before AI modifications.
 *
 * Stores pre-modification versions of Zotero notes so users can restore
 * previous content. Schema version is tracked inside `leadero_schema_versions`
 * (name = "noteVersions") so migrations are transactional with schema changes.
 *
 * Singleton export at bottom of file.
 */

export interface NoteVersion {
  id: number;
  noteId: number;
  content: string;
  source: string;
  toolName: string | null;
  sessionId: string | null;
  createdAt: number;
}

const TABLE = "leadero_note_versions";
const SCHEMA_VERSION = 1;
const SCHEMA_VERSION_NAME = "noteVersions";
const DEFAULT_MAX_VERSIONS = 20;

class NoteVersionStore {
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // 先创建 versions 表（保证后续 SELECT 不报错）
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`
        );

        // 读取版本号（此时表一定存在）
        const rows = await Zotero.DB.queryAsync(
          "SELECT version FROM leadero_schema_versions WHERE name = ?",
          [SCHEMA_VERSION_NAME],
        );
        const currentVersion = (((rows as unknown[]))[0] as any)?.version ?? 0;

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS ${TABLE} (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            note_id INTEGER NOT NULL,
            content TEXT NOT NULL,
            source TEXT DEFAULT 'ai',
            tool_name TEXT,
            session_id TEXT,
            created_at INTEGER NOT NULL
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_note_versions_note
          ON ${TABLE} (note_id, created_at DESC)
        `);

        // 写版本号
        if (currentVersion < SCHEMA_VERSION) {
          await Zotero.DB.queryAsync(
            "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
            [SCHEMA_VERSION_NAME, SCHEMA_VERSION],
          );
        }
      });
      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] NoteVersionStore initialize error: " + e);
      throw e;
    }
  }

  /**
   * Save a version snapshot of the note's current content.
   * Call BEFORE applying the modification.
   */
  async saveVersion(
    noteId: number,
    content: string,
    source: string,
    toolName?: string,
    sessionId?: string,
  ): Promise<void> {
    await this.initialize();

    const now = Date.now();
    await Zotero.DB.queryAsync(
      `INSERT INTO ${TABLE} (note_id, content, source, tool_name, session_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [noteId, content, source, toolName ?? null, sessionId ?? null, now],
    );

    // Cleanup old versions (fire-and-forget, non-blocking)
    this.cleanupOldVersions(noteId).catch(() => {
      /* cleanup failure should not affect the save operation */
    });
  }

  /**
   * List versions for a note, most recent first.
   */
  async listVersions(
    noteId: number,
    limit: number = 20,
  ): Promise<NoteVersion[]> {
    await this.initialize();

    const rows = (await Zotero.DB.queryAsync(
      `SELECT id, note_id, content, source, tool_name, session_id, created_at
       FROM ${TABLE}
       WHERE note_id = ?
       ORDER BY created_at DESC
       LIMIT ?`,
      [noteId, limit],
    )) as Array<any>;

    return rows.map(this.rowToVersion);
  }

  /**
   * Get a specific version by ID.
   */
  async getVersion(versionId: number): Promise<NoteVersion | null> {
    await this.initialize();

    const rows = (await Zotero.DB.queryAsync(
      `SELECT id, note_id, content, source, tool_name, session_id, created_at
       FROM ${TABLE}
       WHERE id = ?`,
      [versionId],
    )) as Array<any>;

    if (!rows || rows.length === 0) return null;
    return this.rowToVersion(rows[0]);
  }

  /**
   * Restore a note to a previously saved version.
   * Returns true on success, false if version or note not found.
   */
  async restoreVersion(versionId: number): Promise<boolean> {
    await this.initialize();

    const version = await this.getVersion(versionId);
    if (!version) return false;

    const note = await Zotero.Items.getAsync(version.noteId);
    if (!note || !note.isNote()) return false;

    // Save current content as a version before restoring (so user can undo the restore)
    const currentContent = note.getNote() || "";
    if (currentContent) {
      await this.saveVersion(
        version.noteId,
        currentContent,
        "restore",
        undefined,
        undefined,
      );
    }

    note.setNote(version.content);
    await note.saveTx();
    return true;
  }

  /**
   * Delete all versions for a specific note.
   * Used when the note (or its parent item) is being deleted from Zotero.
   */
  async deleteVersionsForNote(noteId: number): Promise<void> {
    await this.initialize();
    try {
      await Zotero.DB.queryAsync(
        `DELETE FROM ${TABLE} WHERE note_id = ?`,
        [noteId],
      );
    } catch (e) {       Zotero.debug("[Leadero] src\core\notes\NoteVersionStore: " + e);  /* silent */ }
  }

  /**
   * Remove orphaned versions: rows whose note_id no longer exists in
   * Zotero's itemNotes table.
   *
   * This is the safety net for the timing race in basic.ts item-delete
   * handler: Zotero deletes child notes BEFORE firing the parent's
   * delete notification, so getNotes() returns empty and per-note
   * cleanup silently skips. Without this sweep, leadero_note_versions
   * accumulates orphans forever.
   *
   * Modeled on PdfChunkStore.deleteOrphans.
   *
   * @returns Number of rows removed (for debug logging).
   */
  async deleteOrphans(): Promise<number> {
    await this.initialize();
    try {
      const countRows = await Zotero.DB.queryAsync(
        `SELECT COUNT(*) AS cnt FROM ${TABLE}
         WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
      );
      const count = (((countRows as unknown[]))[0] as any)?.cnt ?? 0;
      if (count === 0) return 0;
      await Zotero.DB.queryAsync(
        `DELETE FROM ${TABLE}
         WHERE note_id NOT IN (SELECT itemID FROM itemNotes)`,
      );
      return count;
    } catch (e) {
      Zotero.debug(`[Leadero] NoteVersionStore.deleteOrphans failed: ${e}`);
      return 0;
    }
  }

  /**
   * Cleanup: keep at most maxVersions per note (FIFO — delete oldest).
   */
  async cleanupOldVersions(
    noteId: number,
    maxVersions: number = DEFAULT_MAX_VERSIONS,
  ): Promise<void> {
    await this.initialize();

    const rows = (await Zotero.DB.queryAsync(
      `SELECT id FROM ${TABLE}
       WHERE note_id = ?
       ORDER BY created_at DESC
       LIMIT -1 OFFSET ?`,
      [noteId, maxVersions],
    )) as Array<any>;

    if (!rows || rows.length === 0) return;

    const ids = rows.map((r: any) => r.id);
    // Batch delete with IN clause (safe: max batch size = 20 at a time)
    const placeholders = ids.map(() => "?").join(",");
    await Zotero.DB.queryAsync(
      `DELETE FROM ${TABLE} WHERE id IN (${placeholders})`,
      ids,
    );
  }

  private rowToVersion(row: any): NoteVersion {
    return {
      id: row.id,
      noteId: row.note_id,
      content: row.content,
      source: row.source,
      toolName: row.tool_name,
      sessionId: row.session_id,
      createdAt: row.created_at,
    };
  }
}

export default new NoteVersionStore();
