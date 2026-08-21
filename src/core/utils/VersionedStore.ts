/**
 * VersionedStore — Abstract base class for versioned SQLite schema stores.
 *
 * Subclasses provide:
 *   SCHEMA_VERSION — target version number
 *   SCHEMA_NAME — unique name identifier in leadero_schema_versions table
 *   createSchema() — CREATE TABLE / CREATE INDEX statements
 *   migrate(fromVersion)? — optional version-specific migration steps
 *
 * The base class handles:
 *   - Reading current version from SQLite (leadero_schema_versions table)
 *   - Wrapping DDL + version write in executeTransaction (atomic)
 *   - Running migrations when stored version < SCHEMA_VERSION
 *   - Idempotent initialization (safe to call multiple times)
 *   - Throwing on failure rather than silently catching
 */

abstract class VersionedStore {
  /** Target schema version — override in subclass */
  protected abstract SCHEMA_VERSION: number;

  /** Unique schema name for the leadero_schema_versions table — override in subclass */
  protected abstract SCHEMA_NAME: string;

  private initialized = false;
  private initPromise: Promise<void> | null = null;

  /**
   * Ensure schema is up to date. Idempotent — safe to call multiple times.
   * Resets on failure so the next call retries.
   */
  async ensureSchema(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = this._doEnsureSchema();
    try {
      await this.initPromise;
    } catch (e) {
      this.initPromise = null;
      throw e instanceof Error ? e : new Error(String(e ?? "Schema initialization failed"));
    }
  }

  private async _doEnsureSchema(): Promise<void> {
    let currentVersion = 0;
    try {
      const rows = await Zotero.DB.queryAsync(
        "SELECT version FROM leadero_schema_versions WHERE name = ?",
        [this.SCHEMA_NAME]
      );
      currentVersion = ((rows as unknown[])[0] as any)?.version ?? 0;
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // Table may not exist on first install
    }

    if (currentVersion < this.SCHEMA_VERSION) {
      await Zotero.DB.executeTransaction(async () => {
        // Ensure version tracking table exists
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (
            name TEXT PRIMARY KEY,
            version INTEGER NOT NULL
          )`
        );

        await this.createSchema();
        if (this.migrate) {
          await this.migrate(currentVersion);
        }

        // Write version inside transaction — atomic with schema changes
        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          [this.SCHEMA_NAME, this.SCHEMA_VERSION]
        );
      });
    }

    this.initialized = true;
  }

  /**
   * Override to create tables and indexes.
   * Use CREATE IF NOT EXISTS for safe re-execution.
   */
  protected abstract createSchema(): Promise<void>;

  /**
   * Override (optional) for version-specific migration.
   * Called with the old version number when stored version < SCHEMA_VERSION.
   * Runs inside the same transaction as createSchema().
   */
  protected migrate?(fromVersion: number): Promise<void> | void;
}

export default VersionedStore;
