/**
 * SQLite test database helper.
 *
 * Replaces the hand-written Map-based SQL mock in tests/setup.ts with
 * a real in-memory SQLite database (better-sqlite3). All CREATE TABLE
 * statements are collected from source schema files.
 */

import Database from "better-sqlite3";

// ─── Schema SQL (collected from source files) ────────────────────────

// better-sqlite3 does not support non-constant DEFAULT expressions like
// `strftime('%s','now') * 1000`. Replace them with 0.
function patchSchemaForBetterSqlite3(sql: string): string {
  return sql.replace(
    /DEFAULT\s*\(\s*strftime\s*\(\s*'%s'\s*,\s*'now'\s*\)\s*\*\s*1000\s*\)/g,
    "DEFAULT 0",
  );
}

const SCHEMA_SQL: string[] = [
  // src/core/brain/schema.ts — 3 tables
  `CREATE TABLE IF NOT EXISTS leadero_academic_knowledge (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    concept TEXT NOT NULL,
    description TEXT NOT NULL,
    level TEXT NOT NULL DEFAULT 'L2',
    domain TEXT,
    confidence REAL NOT NULL DEFAULT 0.8,
    keywords TEXT,
    metadata TEXT,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    updated_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    UNIQUE(concept, domain)
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_knowledge_relations (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_id INTEGER NOT NULL REFERENCES leadero_academic_knowledge(id) ON DELETE CASCADE,
    target_id INTEGER NOT NULL REFERENCES leadero_academic_knowledge(id) ON DELETE CASCADE,
    relation_type TEXT NOT NULL DEFAULT 'related_to',
    strength REAL NOT NULL DEFAULT 0.5,
    description TEXT,
    created_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    UNIQUE(source_id, target_id, relation_type)
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_knowledge_processing_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER,
    source_type TEXT NOT NULL,
    concepts_extracted INTEGER NOT NULL DEFAULT 0,
    relations_extracted INTEGER NOT NULL DEFAULT 0,
    tokens_used INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'success',
    error_message TEXT,
    processed_at INTEGER NOT NULL DEFAULT (strftime('%s','now') * 1000),
    UNIQUE(item_id, source_type)
  )`,

  // src/core/memory/ChatHistoryStore.ts — 2 tables
  `CREATE TABLE IF NOT EXISTS leadero_chat_sessions (
    id TEXT PRIMARY KEY,
    soul_id TEXT NOT NULL,
    title TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    message_count INTEGER DEFAULT 0,
    pinned INTEGER DEFAULT 0,
    context TEXT,
    summary TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_chat_messages (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL REFERENCES leadero_chat_sessions(id) ON DELETE CASCADE,
    soul_id TEXT NOT NULL,
    role TEXT NOT NULL,
    content TEXT NOT NULL,
    metadata TEXT,
    timestamp INTEGER NOT NULL,
    created_at INTEGER NOT NULL
  )`,

  // src/core/memory/MemoryStore.ts — 2 tables
  `CREATE TABLE IF NOT EXISTS leadero_memory (
    id TEXT PRIMARY KEY,
    soul_id TEXT NOT NULL,
    tier TEXT NOT NULL,
    key TEXT,
    content TEXT NOT NULL,
    timestamp INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    expires_at INTEGER,
    category TEXT
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_souls (
    soul_id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    updated_at INTEGER NOT NULL,
    deleted INTEGER NOT NULL DEFAULT 0
  )`,

  // src/core/experience/ExperienceStore.ts — 4 tables
  `CREATE TABLE IF NOT EXISTS leadero_experience_log (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    soul_id TEXT NOT NULL DEFAULT '__global__',
    tool_id TEXT NOT NULL,
    input_summary TEXT,
    success INTEGER NOT NULL DEFAULT 1,
    error_type TEXT,
    error_detail TEXT,
    duration_ms INTEGER,
    tokens_used INTEGER DEFAULT 0,
    result_size INTEGER DEFAULT 0,
    created_at INTEGER NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_skill_metrics (
    tool_id TEXT PRIMARY KEY,
    total_calls INTEGER DEFAULT 0,
    success_count INTEGER DEFAULT 0,
    fail_count INTEGER DEFAULT 0,
    avg_duration_ms REAL DEFAULT 0,
    avg_result_size INTEGER DEFAULT 0,
    total_tokens INTEGER DEFAULT 0,
    last_called_at INTEGER,
    last_error_at INTEGER,
    dominant_error TEXT,
    error_patterns TEXT,
    context_profile TEXT,
    updated_at INTEGER NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_reflections (
    id TEXT PRIMARY KEY,
    session_id TEXT NOT NULL,
    soul_id TEXT NOT NULL DEFAULT '__global__',
    trigger_type TEXT NOT NULL,
    confidence REAL,
    satisfaction REAL,
    issues TEXT,
    improvements TEXT,
    outcome_summary TEXT,
    created_at INTEGER NOT NULL
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_session_strategies (
    id TEXT PRIMARY KEY,
    soul_id TEXT NOT NULL DEFAULT '__global__',
    strategy_key TEXT NOT NULL,
    pattern_desc TEXT NOT NULL,
    success_rate REAL DEFAULT 0,
    sample_count INTEGER DEFAULT 0,
    recommended_tools TEXT,
    avoided_tools TEXT,
    context_hints TEXT,
    last_used_at INTEGER,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL
  )`,

  // src/core/search/EmbeddingStore.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_embeddings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    item_type TEXT NOT NULL DEFAULT 'item',
    embedding BLOB NOT NULL,
    model TEXT NOT NULL,
    dimension INTEGER NOT NULL,
    search_text TEXT,
    created_at INTEGER NOT NULL,
    updated_at INTEGER NOT NULL,
    UNIQUE(item_id, model)
  )`,

  // src/core/ai/TokenUsageStore.ts — 1 table (with v3 columns)
  `CREATE TABLE IF NOT EXISTS leadero_token_usage (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    feature TEXT NOT NULL,
    model_id TEXT NOT NULL,
    prompt_tokens INTEGER NOT NULL DEFAULT 0,
    completion_tokens INTEGER NOT NULL DEFAULT 0,
    total_tokens INTEGER NOT NULL DEFAULT 0,
    cache_read_tokens INTEGER DEFAULT 0,
    cache_write_tokens INTEGER DEFAULT 0,
    reasoning_tokens INTEGER DEFAULT 0,
    is_estimated INTEGER DEFAULT 0,
    session_id TEXT,
    soul_id TEXT,
    item_id INTEGER,
    collection_id INTEGER,
    created_at INTEGER NOT NULL
  )`,

  // src/core/agent/AgentSessionStore.ts — 2 tables + 2 views
  `CREATE TABLE IF NOT EXISTS leadero_agent_sessions (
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
    result_success INTEGER,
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
  )`,

  `CREATE TABLE IF NOT EXISTS leadero_agent_permissions (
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
  )`,

  `CREATE VIEW IF NOT EXISTS v_active_follower_sessions AS
  SELECT s.*, l.name as leader_name
  FROM leadero_agent_sessions s
  JOIN leadero_agent_sessions l ON s.leader_session_id = l.id
  WHERE s.status IN ('queued', 'waiting', 'running')`,

  `CREATE VIEW IF NOT EXISTS v_completed_follower_stats AS
  SELECT leader_session_id, name,
    COUNT(*) as total_count,
    SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) as completed_count,
    SUM(CASE WHEN status = 'failed' THEN 1 ELSE 0 END) as failed_count,
    SUM(CASE WHEN status = 'timeout' THEN 1 ELSE 0 END) as timeout_count,
    AVG(CASE WHEN result_iterations IS NOT NULL THEN result_iterations END) as avg_iterations,
    SUM(CASE WHEN result_usage IS NOT NULL THEN json_extract(result_usage, '$.totalTokens') ELSE 0 END) as total_tokens
  FROM leadero_agent_sessions
  WHERE status IN ('completed', 'failed', 'timeout')
  GROUP BY leader_session_id, name`,

  // src/core/notes/NoteVersionStore.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_note_versions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    note_id INTEGER NOT NULL,
    content TEXT NOT NULL,
    source TEXT DEFAULT 'ai',
    tool_name TEXT,
    session_id TEXT,
    created_at INTEGER NOT NULL
  )`,

  // src/core/task/TaskStore.ts — 2 tables
  `CREATE TABLE IF NOT EXISTS tasks (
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
  )`,

  `CREATE TABLE IF NOT EXISTS task_tags (
    task_id TEXT NOT NULL,
    tag TEXT NOT NULL,
    PRIMARY KEY (task_id, tag),
    FOREIGN KEY (task_id) REFERENCES tasks(id) ON DELETE CASCADE
  )`,

  // src/core/cron/CronStore.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_cron (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    enabled INTEGER NOT NULL DEFAULT 1,
    next_run INTEGER,
    updated_at INTEGER NOT NULL
  )`,

  // Inferred from setup.ts Map mock — agents store
  `CREATE TABLE IF NOT EXISTS leadero_agents (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    is_default INTEGER DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,

  // Inferred from setup.ts Map mock — routes store
  `CREATE TABLE IF NOT EXISTS leadero_routes (
    id TEXT PRIMARY KEY,
    data TEXT NOT NULL,
    priority INTEGER DEFAULT 0,
    updated_at INTEGER NOT NULL
  )`,

  // Simplified Zotero built-in table (used by collections handler)
  `CREATE TABLE IF NOT EXISTS collections (
    collectionID INTEGER PRIMARY KEY,
    collectionName TEXT,
    parentCollectionID INTEGER,
    deleted INTEGER DEFAULT 0
  )`,

  // src/core/citation/PendingRefStore.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_pending_refs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source_item_id INTEGER NOT NULL,
    doi TEXT,
    title TEXT,
    year TEXT,
    authors TEXT,
    raw_text TEXT NOT NULL,
    source TEXT NOT NULL DEFAULT 'pdf',
    created_at INTEGER NOT NULL DEFAULT 0,
    UNIQUE(source_item_id, raw_text)
  )`,

  // src/core/reading/ReadingProgress.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_reading_progress (
    item_id INTEGER PRIMARY KEY,
    status TEXT NOT NULL DEFAULT 'unread',
    progress REAL NOT NULL DEFAULT 0,
    last_page INTEGER NOT NULL DEFAULT 0,
    total_pages INTEGER NOT NULL DEFAULT 0,
    priority INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER,
    finished_at INTEGER,
    updated_at INTEGER NOT NULL,
    total_reading_time_ms INTEGER NOT NULL DEFAULT 0,
    last_read_at INTEGER,
    reading_sessions INTEGER NOT NULL DEFAULT 0
  )`,

  // src/core/reading/ReadingTimeStore.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_reading_time (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    item_id INTEGER NOT NULL,
    collection_id INTEGER,
    duration_minutes INTEGER NOT NULL DEFAULT 1,
    started_at INTEGER NOT NULL,
    recorded_at INTEGER NOT NULL
  )`,

  // src/core/notes/NoteLinker.ts — 1 table
  `CREATE TABLE IF NOT EXISTS leadero_note_links (
    from_note_id INTEGER NOT NULL,
    to_note_id INTEGER NOT NULL,
    from_item_id INTEGER NOT NULL,
    to_item_id INTEGER NOT NULL,
    similarity REAL NOT NULL,
    shared_concepts TEXT,
    created_at INTEGER NOT NULL,
    PRIMARY KEY (from_note_id, to_note_id)
  )`,
];

// ─── Database lifecycle ───────────────────────────────────────────────

let _db: Database.Database | null = null;

/**
 * Create a new in-memory test database with all tables initialized.
 */
export function createTestDb(): Database.Database {
  const db = new Database(":memory:");
  db.pragma("journal_mode = MEMORY");
  db.pragma("foreign_keys = ON");
  for (const raw of SCHEMA_SQL) {
    db.exec(patchSchemaForBetterSqlite3(raw));
  }
  return db;
}

/**
 * Get or create the singleton test database.
 */
export function getTestDb(): Database.Database {
  if (!_db) {
    _db = createTestDb();
  }
  return _db;
}

/**
 * Reset the test database by closing and recreating.
 */
export function resetTestDb(): void {
  if (_db) {
    _db.close();
    _db = null;
  }
  getTestDb();
}

// ─── Zotero.DB mock installation ─────────────────────────────────────

/**
 * Execute a SQL statement and return results.
 * SELECT → array of row objects.
 * INSERT/UPDATE/DELETE → empty array.
 */
function dbQuery(db: Database.Database, sql: string, params?: any[]): any[] {
  const trimmed = sql.trim().toUpperCase();
  if (trimmed.startsWith("SELECT")) {
    return db.prepare(sql).all(...(params ?? []));
  }
  // Read-only PRAGMAs (e.g. PRAGMA table_info(...)) return rows;
  // write PRAGMAs (e.g. PRAGMA foreign_keys = ON) do not and must use run().
  if (trimmed.startsWith("PRAGMA") && trimmed.includes("(")) {
    return db.prepare(sql).all(...(params ?? []));
  }
  // INSERT, UPDATE, DELETE, CREATE, ALTER, write-PRAGMAs, etc.
  db.prepare(sql).run(...(params ?? []));
  return [];
}

/**
 * Install the SQLite-backed mock as Zotero.DB.query / queryAsync / executeTransaction.
 * Also sets up Zotero._testDb for direct access in tests.
 */
export function installSqliteMock(db?: Database.Database): void {
  _db = db || _db || createTestDb();
  const zotero = (globalThis as any).Zotero;

  const queryFn = (sql: string, params?: any[]) => dbQuery(_db!, sql, params);

  zotero.DB = {
    query: queryFn,
    queryAsync: async (sql: string, params?: any[]) => queryFn(sql, params),
    executeTransaction: async (fn: () => Promise<any>) => {
      // better-sqlite3.transaction() does not support async functions.
      // Manually manage BEGIN/COMMIT/ROLLBACK so that async fn can await.
      _db!.exec("BEGIN");
      try {
        const result = await fn();
        _db!.exec("COMMIT");
        return result;
      } catch (e) {
        _db!.exec("ROLLBACK");
        throw e;
      }
    },
    beginTransaction: () => {},
    commitTransaction: () => {},
    rollbackTransaction: () => {},
    columnExists: () => true,
    tableExists: (table: string) => {
      const row = _db!.prepare(
        "SELECT name FROM sqlite_master WHERE type='table' AND name=?"
      ).get(table);
      return !!row;
    },
  };

  // Expose for test utilities
  zotero._testDb = _db;
}

/**
 * Run a query against the test database (for testUtils helpers).
 */
export function queryTestDb(sql: string, params?: any[]): any[] {
  return dbQuery(getTestDb(), sql, params);
}
