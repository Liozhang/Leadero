/**
 * WebDAV Backup Manager for Leadero
 *
 * Borrows Zotero's WebDAV credentials to backup/restore leadero_* tables.
 * Data is exported as JSON, packed into zip (nsIZipWriter), and uploaded to
 * <webdav-base>/zotero/leadero/. Embeddings are stored in a separate zip.
 */

import { getPref, setPref } from "../../utils/prefs";
import { getString } from "../../utils/locale";

// ─── Data Groups ────────────────────────────────────────────────────────

export const TABLE_GROUPS: Record<string, string[]> = {
  chat: ["leadero_chat_sessions", "leadero_chat_messages"],
  memory: ["leadero_memory", "leadero_souls"],
  brain: [
    "leadero_academic_knowledge",
    "leadero_knowledge_relations",
    "leadero_knowledge_processing_log",
  ],
  agent: [
    "leadero_agent_sessions",
    "leadero_agent_permissions",
    "leadero_agents",
    "leadero_routes",
  ],
  token: ["leadero_token_usage"],
  embeddings: ["leadero_embeddings"],
  reading: ["leadero_reading_time", "leadero_reading_progress"],
  refs: ["leadero_pending_refs"],
  notes: ["leadero_note_versions", "leadero_note_links"],
  discovery: [
    "leadero_domains",
    "leadero_domain_entities",
    "leadero_entity_relations",
    "leadero_domain_activities",
  ],
  cron: ["leadero_cron"],
  datasource: [
    "leadero_impact_factors",
    "leadero_cass_quartiles",
    "leadero_bealls_journals",
    "leadero_bealls_publishers",
    "leadero_bealls_metrics",
    "leadero_journal_warnings",
    "leadero_audit_log",
    "leadero_datasource_snapshots",
  ],
};

const ALL_GROUP_IDS = Object.keys(TABLE_GROUPS);
const DEFAULT_GROUPS = ALL_GROUP_IDS.filter((g) => g !== "embeddings");

// ─── Types ────────────────────────────────────────────────────────────

interface WebDAVConfig {
  baseUrl: string; // contains credentials, do not log
  cleanUrl: string; // without credentials
}

interface BackupManifest {
  version: number;
  exportedAt: number;
  groups: string[];
  mainMd5: string;
  mainSize: number;
  embMd5?: string;
  embSize?: number;
  tables: Record<string, { columns: string[]; rowCount: number }>;
}

export interface BackupStatus {
  lastTime: number | null;
  lastMainSize: number | null;
  lastEmbTime: number | null;
  lastEmbSize: number | null;
  lastGroups: string[];
}

type ProgressCallback = (phase: string, detail: string) => void;

// ─── WebDAV Credential & Auth ─────────────────────────────────────────

let _authHeader: string | null = null;

async function getWebDAVConfig(): Promise<WebDAVConfig | null> {
  const protocol = Zotero.Prefs.get("sync.storage.protocol");
  const verified = Zotero.Prefs.get("sync.storage.verified");
  if (protocol !== "webdav" || verified !== true) return null;

  const scheme = Zotero.Prefs.get("sync.storage.scheme");
  const url = Zotero.Prefs.get("sync.storage.url") as string;
  const username = Zotero.Prefs.get("sync.storage.username");
  if (!scheme || !url || !username) return null;

  // Password from LoginManager
  const logins = await (Services as any).logins.searchLoginsAsync({
    origin: "chrome://zotero",
    httpRealm: "Zotero Storage Server",
  });
  const password = ((logins as unknown[]).find(
    (l: any) => l.username === username,
  ) as any)?.password;
  if (!password) return null;

  const trailingSlash = url.endsWith("/") ? "" : "/";
  const baseUrl = `${scheme}://${encodeURIComponent(username)}:${encodeURIComponent(password)}@${url}${trailingSlash}zotero/leadero/`;
  const cleanUrl = `${scheme}://${url}${trailingSlash}zotero/leadero/`;

  return { baseUrl, cleanUrl };
}

/** Capture auth header via PROPFIND (first request only) */
async function initAuth(baseUrl: string): Promise<void> {
  _authHeader = null;
  try {
    await (Zotero.HTTP as any).request("PROPFIND", baseUrl, {
      successCodes: [207, 404],
      errorDelayMax: 0,
      onAuthorizationHeader: (auth: string) => {
        _authHeader = auth;
      },
    } as any);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
    // 404 is OK — directory may not exist yet
  }
}

function authHeaders(): Record<string, string> {
  return _authHeader ? { Authorization: _authHeader } : {};
}

// ─── Temp File Helpers ────────────────────────────────────────────────

function getTempPath(suffix: string): string {
  return (
    (Zotero as any).getTempDirectory().path +
    `/leadero-backup-${Date.now()}-${suffix}`
  );
}

function cleanupTempFiles(): void {
  try {
    const tmpDir = (Zotero as any).getTempDirectory();
    const entries = tmpDir.directoryEntries;
    while (entries.hasMoreElements()) {
      const entry = entries.next().QueryInterface(
        (globalThis as any).Ci.nsIFile,
      );
      if (
        entry.leafName.startsWith("leadero-backup-") &&
        entry.leafName.endsWith(".tmp")
      ) {
        try {
          entry.remove(false);
        } catch (e) {
          Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
          // ignore cleanup errors
        }
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
    // ignore
  }
}

// ─── Zip Operations ──────────────────────────────────────────────────

async function createZip(
  entries: { path: string; data: object }[],
  zipPath: string,
): Promise<string> {
  // Try nsIZipWriter
  try {
    const ZipWriter = (globalThis as any).Cc[
      "@mozilla.org/zipwriter;1"
    ].createInstance((globalThis as any).Ci.nsIZipWriter);
    const zipFile = (globalThis as any).Cc[
      "@mozilla.org/file/local;1"
    ].createInstance((globalThis as any).Ci.nsIFile);
    zipFile.initWithPath(zipPath);
    ZipWriter.open(zipFile, 0x02 | 0x08 | 0x20); // PR_RDWR | PR_CREATE_FILE | PR_TRUNCATE

    for (const entry of entries) {
      // Write entry data to temp file first, then addEntryFile
      const tmpPath = getTempPath(`entry-${entry.path.replace(/\//g, "_")}.json`);
      const encoder = new TextEncoder();
      await (globalThis as any).IOUtils.write(
        tmpPath,
        encoder.encode(JSON.stringify(entry.data)),
      );
      const tmpFile = (globalThis as any).Cc[
        "@mozilla.org/file/local;1"
      ].createInstance((globalThis as any).Ci.nsIFile);
      tmpFile.initWithPath(tmpPath);

      ZipWriter.addEntryFile(
        entry.path,
        (globalThis as any).Ci.nsIZipWriter.COMPRESSION_DEFAULT,
        tmpFile,
        false,
      );

      // Cleanup entry temp file
      try {
        tmpFile.remove(false);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
        // ignore
      }
    }

    ZipWriter.close();
    return zipPath;
  } catch (e) {
    Zotero.debug(`[Leadero] nsIZipWriter failed: ${e}`);
    throw new Error(`Zip creation failed: ${e}`, { cause: e });
  }
}

// ─── Data Export / Import ────────────────────────────────────────────

async function resolveTablesForGroups(
  groups: string[],
): Promise<string[]> {
  const existingTables = ((await Zotero.DB.columnQueryAsync(
    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'leadero_%'",
  )) ?? []) as string[];

  const result: string[] = [];
  for (const group of groups) {
    const patterns = TABLE_GROUPS[group];
    if (!patterns) continue;
    for (const table of existingTables) {
      if (patterns.includes(table)) {
        result.push(table);
      }
    }
  }
  return result;
}

async function getTableColumns(table: string): Promise<string[]> {
  const info = (await Zotero.DB.queryAsync(
    `PRAGMA table_info("${table}")`,
  )) as unknown[];
  return info.map((c: any) => c.name);
}

async function exportTableData(table: string): Promise<{
  columns: string[];
  rowCount: number;
  data: any[][];
}> {
  const columns = await getTableColumns(table);
  const rows = (await Zotero.DB.queryAsync(
    `SELECT * FROM "${table}"`,
  )) as unknown[];

  // Convert rows to arrays and handle BLOB → base64
  const data: any[][] = rows.map((row: any) =>
    columns.map((col) => {
      const val = row[col];
      if (val instanceof Uint8Array) {
        // BLOB → base64
        let binary = "";
        for (let i = 0; i < val.length; i++) {
          binary += String.fromCharCode(val[i]);
        }
        return (globalThis as any).btoa(binary);
      }
      return val ?? null;
    }),
  );

  return { columns, rowCount: rows.length, data };
}

async function importTableData(
  table: string,
  columns: string[],
  data: any[][],
): Promise<void> {
  if (data.length === 0) return;

  const placeholders = columns.map(() => "?").join(",");
  const colNames = columns.map((c) => `"${c}"`).join(",");
  const INSERT_CHUNK = Math.max(1, Math.floor(900 / columns.length));

  await Zotero.DB.executeTransaction(async () => {
    await Zotero.DB.queryAsync(`DELETE FROM "${table}"`);

    for (let i = 0; i < data.length; i += INSERT_CHUNK) {
      const batch = data.slice(i, i + INSERT_CHUNK);
      const rowPh = batch.map(() => `(${placeholders})`).join(',');
      try {
        await Zotero.DB.queryAsync(
          `INSERT OR IGNORE INTO "${table}" (${colNames}) VALUES ${rowPh}`,
          batch.flat(),
        );
      } catch (e) {
        Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
        // Fallback: insert one by one for malformed rows
        for (const row of batch) {
          try {
            await Zotero.DB.queryAsync(
              `INSERT OR IGNORE INTO "${table}" (${colNames}) VALUES (${placeholders})`,
              row,
            );
          } catch (e) {             Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);  /* skip */ }
        }
      }
    }
  });
}

// ─── MD5 Helper ───────────────────────────────────────────────────────

async function computeMd5(filePath: string): Promise<string> {
  // Zotero.Utilities.Internal.md5 works on file content
  try {
    const bytes = await (globalThis as any).IOUtils.read(filePath);
    // Convert to string for md5
    let str = "";
    for (let i = 0; i < bytes.length; i++) {
      str += String.fromCharCode(bytes[i]);
    }
    return (Zotero as any).Utilities.Internal.md5(str);
  } catch (e) {
    Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
    return "";
  }
}

// ─── Main Backup Manager ─────────────────────────────────────────────

class WebDAVBackupManager {
  private _initialized = false;
  private _config: WebDAVConfig | null = null;
  private _leaderoDirExists = false;

  async init(): Promise<boolean> {
    if (this._initialized) return !!this._config;
    this._config = await getWebDAVConfig();
    if (this._config) {
      await initAuth(this._config.baseUrl);
      // Block cookies
      (Zotero.HTTP as any).CookieBlocker.addURL(
        this._config.cleanUrl,
      );
    }
    this._initialized = true;
    return !!this._config;
  }

  destroy(): void {
    if (this._config) {
      try {
        (Zotero.HTTP as any).CookieBlocker.removeURL(
          this._config.cleanUrl,
        );
      } catch (e) {
        Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
        // ignore
      }
    }
    _authHeader = null;
    this._initialized = false;
    this._config = null;
  }

  isConfigured(): boolean {
    return !!this._config;
  }

  // ─── Backup ────────────────────────────────────────────────────

  async backup(options: {
    groups?: string[];
    progressCallback?: ProgressCallback;
  } = {}): Promise<{ mainSize: number; embSize: number; tableCount: number }> {
    if (!(await this.init())) {
      throw new Error(getString("pref-webdav-backup-not-configured"));
    }

    const groups = options.groups ?? DEFAULT_GROUPS;
    const cb = options.progressCallback;
    const tables = await resolveTablesForGroups(groups);
    const hasEmbeddings = groups.includes("embeddings");

    cb?.("export", getString("pref-webdav-backup-exporting"));

    // Export table data
    const manifest: BackupManifest = {
      version: 1,
      exportedAt: Date.now(),
      groups,
      mainMd5: "",
      mainSize: 0,
      tables: {},
    };

    const zipEntries: { path: string; data: object }[] = [];

    for (const table of tables) {
      if (table === "leadero_embeddings") continue; // separate zip
      const result = await exportTableData(table);
      manifest.tables[table] = {
        columns: result.columns,
        rowCount: result.rowCount,
      };
      zipEntries.push({
        path: `data/${table}.json`,
        data: { columns: result.columns, rows: result.data },
      });
    }

    // Create main zip
    const mainZipPath = getTempPath("data.zip.tmp");
    await createZip(zipEntries, mainZipPath);

    const mainMd5 = await computeMd5(mainZipPath);
    const mainFile = (globalThis as any).Cc[
      "@mozilla.org/file/local;1"
    ].createInstance((globalThis as any).Ci.nsIFile);
    mainFile.initWithPath(mainZipPath);
    const mainSize = mainFile.fileSize ?? 0;

    manifest.mainMd5 = mainMd5;
    manifest.mainSize = mainSize;

    cb?.("upload", getString("pref-webdav-backup-uploading"));

    // Ensure remote directory exists
    await this.ensureDirectory();

    // Upload main zip FIRST
    await this.putFile("leadero-data.zip", mainZipPath);

    // Handle embeddings
    let embSize = 0;
    let embZipPath: string | null = null;
    if (hasEmbeddings) {
      const embTables = await resolveTablesForGroups(["embeddings"]);
      if (embTables.length > 0) {
        const embResult = await exportTableData(embTables[0]);
        manifest.tables[embTables[0]] = {
          columns: embResult.columns,
          rowCount: embResult.rowCount,
        };
        embZipPath = getTempPath("embeddings.zip.tmp");
        await createZip(
          [{ path: `data/${embTables[0]}.json`, data: { columns: embResult.columns, rows: embResult.data } }],
          embZipPath,
        );

        const embMd5 = await computeMd5(embZipPath);
        const embFile = (globalThis as any).Cc[
          "@mozilla.org/file/local;1"
        ].createInstance((globalThis as any).Ci.nsIFile);
        embFile.initWithPath(embZipPath);
        embSize = embFile.fileSize ?? 0;

        manifest.embMd5 = embMd5;
        manifest.embSize = embSize;

        await this.putFile("leadero-embeddings.zip", embZipPath);
      }
    }

    // Upload manifest LAST (acts as commit marker)
    await this.putText("manifest.json", JSON.stringify(manifest, null, 2));

    // Cleanup embeddings zip
    if (embSize > 0 && embZipPath) {
      try {
        (globalThis as any).IOUtils.remove(embZipPath);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
        // ignore
      }
    }

    // Cleanup main zip
    try {
      (globalThis as any).IOUtils.remove(mainZipPath);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
      // ignore
    }

    // Update lastStatus pref
    const lastStatus = this.getLastStatus();
    lastStatus.lastTime = Date.now();
    lastStatus.lastMainSize = mainSize;
    lastStatus.lastGroups = groups;
    if (hasEmbeddings && embSize > 0) {
      lastStatus.lastEmbTime = Date.now();
      lastStatus.lastEmbSize = embSize;
    }
    this.saveLastStatus(lastStatus);

    return { mainSize, embSize, tableCount: tables.length };
  }

  // ─── Restore ───────────────────────────────────────────────────

  async restore(options: {
    groups?: string[];
    progressCallback?: ProgressCallback;
  } = {}): Promise<{ importedTables: string[] }> {
    if (!(await this.init())) {
      throw new Error(getString("pref-webdav-backup-not-configured"));
    }

    const cb = options.progressCallback;

    // Download manifest
    cb?.("download", getString("pref-webdav-backup-downloading"));
    const manifest = await this.getManifest();
    if (!manifest) {
      throw new Error(getString("pref-webdav-backup-no-remote"));
    }

    const groups = options.groups ?? manifest.groups;
    const tables = await resolveTablesForGroups(groups);
    const hasEmbeddings = groups.includes("embeddings");

    // Close all chat windows before restoring to prevent memory cache conflicts
    try {
      const chatWindowManager = await import("../../ui/chat/ChatWindowManager");
      (chatWindowManager as any).default.closeAll();
    } catch (e) {
      Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
      // ignore
    }

    // Backup current local data before restore
    cb?.("prepare", getString("pref-webdav-backup-prepare-restore"));
    const localBackupPath = getTempPath("local-backup.json.tmp");
    try {
      const localData: Record<string, { columns: string[]; data: any[][] }> = {};
      for (const table of tables) {
        if (table === "leadero_embeddings") continue;
        const result = await exportTableData(table);
        if (result.data.length > 0) {
          localData[table] = { columns: result.columns, data: result.data };
        }
      }
      const encoder = new TextEncoder();
      await (globalThis as any).IOUtils.write(
        localBackupPath,
        encoder.encode(JSON.stringify(localData)),
      );
    } catch (e) {
      Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
      // ignore local backup failure
    }

    // Download main zip
    const mainZipPath = getTempPath("restore-data.zip.tmp");
    await this.downloadFile("leadero-data.zip", mainZipPath);

    cb?.("import", getString("pref-webdav-backup-importing"));

    // Extract and import table data
    const importedTables: string[] = [];

    try {
      // Read zip and extract table data
      const ZipReader = (globalThis as any).Cc[
        "@mozilla.org/zipreader;1"
      ].createInstance((globalThis as any).Ci.nsIZipReader);
      const zipFile = (globalThis as any).Cc[
        "@mozilla.org/file/local;1"
      ].createInstance((globalThis as any).Ci.nsIFile);
      zipFile.initWithPath(mainZipPath);
      ZipReader.open(zipFile);

      // Disable foreign keys once before all imports
      await Zotero.DB.queryAsync("PRAGMA foreign_keys = OFF");
      try {
        const entries = ZipReader.findEntries("data/*.json");
        while (entries.hasMore()) {
          const entryName = entries.getNext();
          if (entryName === "data/leadero_embeddings.json") continue;

          const tableName = entryName.replace("data/", "").replace(".json", "");
          if (!tables.includes(tableName)) continue;

          const tableMeta = manifest.tables[tableName];
          if (!tableMeta) continue;

          const inputStream = ZipReader.getInputStream(entryName);
          const bis = (globalThis as any).Cc[
            "@mozilla.org/binaryinputstream;1"
          ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);
          bis.setInputStream(inputStream);
          const jsonStr = bis.readBytes(bis.available());
          bis.close();

          const tableData = JSON.parse(jsonStr);
          if (!tableData.columns || !tableData.rows) continue;

          await importTableData(tableName, tableData.columns, tableData.rows);

          // Verify row count
          const actualCount = (await Zotero.DB.valueQueryAsync(
            `SELECT COUNT(*) FROM "${tableName}"`,
          )) as number;
          if (actualCount !== tableData.rows.length) {
            Zotero.debug(
              `[Leadero] Restore warning: ${tableName} expected ${tableData.rows.length} rows, got ${actualCount}`,
            );
          }

          importedTables.push(tableName);
        }
      } finally {
        await Zotero.DB.queryAsync("PRAGMA foreign_keys = ON");
      }

      ZipReader.close();

      // Handle embeddings
      if (hasEmbeddings) {
        try {
          const embZipPath = getTempPath("restore-embeddings.zip.tmp");
          await this.downloadFile("leadero-embeddings.zip", embZipPath);

          const embReader = (globalThis as any).Cc[
            "@mozilla.org/zipreader;1"
          ].createInstance((globalThis as any).Ci.nsIZipReader);
          const embZipFile = (globalThis as any).Cc[
            "@mozilla.org/file/local;1"
          ].createInstance((globalThis as any).Ci.nsIFile);
          embZipFile.initWithPath(embZipPath);
          embReader.open(embZipFile);

          const embEntries = embReader.findEntries("data/leadero_embeddings.json");
          if (embEntries.hasMore()) {
            const embStream = embReader.getInputStream(embEntries.getNext());
            const embBis = (globalThis as any).Cc[
              "@mozilla.org/binaryinputstream;1"
            ].createInstance((globalThis as any).Ci.nsIBinaryInputStream);
            embBis.setInputStream(embStream);
            const embJson = embBis.readBytes(embBis.available());
            embBis.close();

            const embData = JSON.parse(embJson);
            await Zotero.DB.queryAsync("PRAGMA foreign_keys = OFF");
            try {
              await importTableData("leadero_embeddings", embData.columns, embData.rows);
            } finally {
              await Zotero.DB.queryAsync("PRAGMA foreign_keys = ON");
            }
            importedTables.push("leadero_embeddings");
          }

          embReader.close();
          try {
            (globalThis as any).IOUtils.remove(embZipPath);
          } catch (e) {
            Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
            // ignore
          }
        } catch (e) {
          Zotero.debug(`[Leadero] Embeddings restore failed: ${e}`);
        }
      }
    } catch (e) {
      Zotero.debug(`[Leadero] Restore failed: ${e}`);

      // Try to rollback from local backup
      try {
        const localBackupBytes = await (globalThis as any).IOUtils.read(localBackupPath);
        const decoder = new TextDecoder();
        const localData = JSON.parse(decoder.decode(localBackupBytes));
        for (const [table, info] of Object.entries(localData)) {
          const typedInfo = info as { columns: string[]; data: any[][] };
          await Zotero.DB.queryAsync("PRAGMA foreign_keys = OFF");
          try {
            await importTableData(table, typedInfo.columns, typedInfo.data);
          } finally {
            await Zotero.DB.queryAsync("PRAGMA foreign_keys = ON");
          }
        }
        Zotero.debug("[Leadero] Rolled back to local backup");
      } catch (rollbackErr) {
        Zotero.debug(`[Leadero] Rollback also failed: ${rollbackErr}`);
      }

      throw e;
    } finally {
      // Cleanup temp files
      for (const p of [mainZipPath, localBackupPath]) {
        try {
          (globalThis as any).IOUtils.remove(p);
        } catch (e) {
          Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
          // ignore
        }
      }
    }

    return { importedTables };
  }

  // ─── Auto Backup (sync finish) ─────────────────────────────────

  async autoBackup(): Promise<void> {
    if (!(await this.init())) return;

    try {
      // Check remote manifest
      const remoteManifest = await this.getManifest();
      const localStatus = this.getLastStatus();

      if (remoteManifest && remoteManifest.mainMd5) {
        // Check if local data has changed since last backup
        // Simple heuristic: if last backup time is recent (within same Zotero session), skip
        if (
          localStatus.lastTime &&
          Date.now() - localStatus.lastTime < 30 * 60 * 1000
        ) {
          return; // Skip if backed up within last 30 minutes
        }
      }

      await this.backup();
      Zotero.debug("[Leadero] Auto backup completed");
    } catch (e) {
      Zotero.debug(`[Leadero] Auto backup failed: ${e}`);
    }
  }

  // ─── Delete Remote Backup ───────────────────────────────────────

  async deleteRemoteBackup(): Promise<void> {
    if (!(await this.init())) return;

    const files = [
      "manifest.json",
      "leadero-data.zip",
      "leadero-embeddings.zip",
    ];
    for (const file of files) {
      try {
        await this.deleteFile(file);
      } catch (e) {
        Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
        // ignore 404 etc
      }
    }

    // Clear last status
    this.saveLastStatus({
      lastTime: null,
      lastMainSize: null,
      lastEmbTime: null,
      lastEmbSize: null,
      lastGroups: [],
    });
  }

  // ─── Get Remote Manifest ───────────────────────────────────────

  async getManifest(): Promise<BackupManifest | null> {
    if (!this._config) return null;
    try {
      const text = await this.getText("manifest.json");
      return JSON.parse(text) as BackupManifest;
    } catch (e) {
      Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
      return null;
    }
  }

  // ─── Status Helpers ───────────────────────────────────────────

  getLastStatus(): BackupStatus {
    try {
      const raw = getPref("backup.lastStatus") as string;
      if (raw) {
        return JSON.parse(raw) as BackupStatus;
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\core\sync\WebDAVBackupManager: " + e);
      // ignore
    }
    return {
      lastTime: null,
      lastMainSize: null,
      lastEmbTime: null,
      lastEmbSize: null,
      lastGroups: DEFAULT_GROUPS,
    };
  }

  private saveLastStatus(status: BackupStatus): void {
    setPref("backup.lastStatus", JSON.stringify(status) as any);
  }

  // ─── Low-level WebDAV Operations ────────────────────────────────

  private async ensureDirectory(): Promise<void> {
    if (this._leaderoDirExists) return;
    try {
      await (Zotero.HTTP as any).request("MKCOL", this._config!.baseUrl, {
        successCodes: [201, 301, 405],
        errorDelayIntervals: [2500],
        errorDelayMax: 3000,
        headers: {
          ...authHeaders(),
          "Content-Type": "application/xml",
        },
      } as any);
      this._leaderoDirExists = true;
    } catch (e) {
      // MKCOL failed — directory may already exist or server rejects it.
      // Don't retry MKCOL but continue with uploads (PUT to a non-existent
      // directory will fail with a clear error downstream).
      Zotero.debug(`[Leadero] MKCOL failed: ${e}`);
      this._leaderoDirExists = true;
    }
  }

  private async putText(remotePath: string, text: string): Promise<void> {
    await (Zotero.HTTP as any).request(
      "PUT",
      this._config!.baseUrl + remotePath,
      {
        body: text,
        headers: {
          ...authHeaders(),
          "Content-Type": "application/json",
        },
        successCodes: [200, 201, 204],
        errorDelayIntervals: [2500],
        errorDelayMax: 3000,
      } as any,
    );
  }

  private async putFile(
    remotePath: string,
    localPath: string,
  ): Promise<void> {
    const file = (globalThis as any).Cc[
      "@mozilla.org/file/local;1"
    ].createInstance((globalThis as any).Ci.nsIFile);
    file.initWithPath(localPath);
    const fileObj = (globalThis as any).File.createFromFileName(
      localPath,
      "application/zip",
    );

    await (Zotero.HTTP as any).request(
      "PUT",
      this._config!.baseUrl + remotePath,
      {
        body: fileObj,
        headers: {
          ...authHeaders(),
          "Content-Type": "application/zip",
        },
        successCodes: [200, 201, 204],
        errorDelayIntervals: [2500],
        errorDelayMax: 3000,
        timeout: 0, // no timeout for uploads
      } as any,
    );
  }

  private async getText(remotePath: string): Promise<string> {
    const req = await (Zotero.HTTP as any).request(
      "GET",
      this._config!.baseUrl + remotePath,
      {
        headers: { ...authHeaders() },
        successCodes: [200],
        responseType: "text",
        noCache: true,
        errorDelayIntervals: [2500],
        errorDelayMax: 3000,
      } as any,
    );
    return req.responseText as string;
  }

  private async downloadFile(
    remotePath: string,
    localPath: string,
  ): Promise<void> {
    // Zotero.HTTP.download uses fetch, need manual auth headers
    const url = this._config!.baseUrl + remotePath;
    await (Zotero.HTTP as any).download(url, localPath, {
      headers: authHeaders(),
      successCodes: [200],
      noCache: true,
      errorDelayIntervals: [2500],
      errorDelayMax: 3000,
    } as any);
  }

  private async deleteFile(remotePath: string): Promise<void> {
    await (Zotero.HTTP as any).request(
      "DELETE",
      this._config!.baseUrl + remotePath,
      {
        headers: { ...authHeaders() },
        successCodes: [200, 204, 404],
        errorDelayIntervals: [2500],
        errorDelayMax: 3000,
      } as any,
    );
  }
}

// Singleton
const manager = new WebDAVBackupManager();
export default manager;

// Cleanup stale temp files on startup
cleanupTempFiles();
