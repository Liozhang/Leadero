/**
 * VersionedStore — Abstract base class for versioned SQLite schema stores.
 *
 * Subclasses provide:
 *   SCHEMA_VERSION — target version number
 *   SCHEMA_PREF_KEY — Zotero.Prefs key for persisting current version
 *   createSchema() — CREATE TABLE / CREATE INDEX statements
 *   migrate(fromVersion)? — optional version-specific migration steps
 *
 * The base class handles:
 *   - Reading current version from Zotero.Prefs
 *   - Wrapping DDL in executeTransaction
 *   - Running migrations when stored version < SCHEMA_VERSION
 *   - Persisting the new version after success
 *   - Idempotent initialization (safe to call multiple times)
 *   - Throwing on failure rather than silently catching
 */

abstract class VersionedStore {
  /** Target schema version — override in subclass */
  protected abstract SCHEMA_VERSION: number;

  /** Zotero.Prefs key for persisting current version — override in subclass */
  protected abstract SCHEMA_PREF_KEY: string;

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
    const currentVersion = (Zotero.Prefs.get(this.SCHEMA_PREF_KEY, true) as number) || 0;

    if (currentVersion < this.SCHEMA_VERSION) {
      await Zotero.DB.executeTransaction(async () => {
        if (this.migrate) {
          await this.migrate(currentVersion);
        }
        await this.createSchema();
      });

      Zotero.Prefs.set(this.SCHEMA_PREF_KEY, this.SCHEMA_VERSION, true);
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
