/**
 * Test setup - Mock Zotero global variables for unit testing.
 */

// Ensure _globalThis is available before any module that references it.
// Some modules (AIProviderRegistry) reference _globalThis at module level,
// so it must be set before any imports occur.
(globalThis as any)._globalThis = globalThis;

// __buildVersion__ is injected at build time by zotero-plugin-scaffold.
// Mock it for tests so utils/httpHeaders.ts (and its importers) can load.
(globalThis as any).__buildVersion__ = "0.0.0-test";

// Mock store for preferences
const prefStore: Record<string, any> = {
  "extensions.zotero.leadero.ai.provider": "openai",
  "extensions.zotero.leadero.ai.openai.apiKey": "test-key",
  "extensions.zotero.leadero.ai.openai.model": "gpt-4o",
  "extensions.zotero.leadero.ai.openai.baseUrl": "https://api.openai.com/v1",
  "extensions.zotero.leadero.ai.claude.apiKey": "",
  "extensions.zotero.leadero.ai.claude.model": "claude-sonnet-4-20250514",
  "extensions.zotero.leadero.ai.claude.baseUrl": "https://api.anthropic.com",
  "extensions.zotero.leadero.ai.zhipu.apiKey": "",
  "extensions.zotero.leadero.ai.zhipu.model": "glm-4",
  "extensions.zotero.leadero.ai.zhipu.baseUrl": "https://open.bigmodel.cn/api/paas/v4",
  "extensions.zotero.leadero.ai.local.baseUrl": "http://localhost:11434",
  "extensions.zotero.leadero.ai.local.model": "llama3",
  "extensions.zotero.leadero.ai.temperature": 0.7,
  "extensions.zotero.leadero.ai.maxTokens": 4096,
  "extensions.zotero.leadero.soul.active": "default",
  "extensions.zotero.leadero.mcp.enabled": false,
  "extensions.zotero.leadero.mcp.port": 45823,
  "extensions.zotero.leadero.advanced.debugLog": true,
  "extensions.zotero.leadero.advanced.timeout": 30000,
  // Chat window preferences
  "extensions.zotero.leadero.chat.window.rememberPosition": true,
  "extensions.zotero.leadero.chat.window.defaultX": 100,
  "extensions.zotero.leadero.chat.window.defaultY": 100,
  "extensions.zotero.leadero.chat.window.defaultWidth": 800,
  "extensions.zotero.leadero.chat.window.defaultHeight": 600,
  "extensions.zotero.leadero.chat.window.showSidebar": true,
  "extensions.zotero.leadero.chat.history.maxSessions": 100,
  "extensions.zotero.leadero.chat.history.maxMessages": 50,
  "extensions.zotero.leadero.shortcuts.chat.open": "",
  "extensions.zotero.leadero.shortcuts.chat.quickAsk": "",
  "extensions.zotero.leadero.shortcuts.command.openMode": "",
  "extensions.zotero.leadero.shortcuts.chat.newSession": "",
  "extensions.zotero.leadero.shortcuts.chat.search": "",
  "extensions.zotero.leadero.shortcuts.chat.clear": "",
  "extensions.zotero.leadero.shortcuts.chat.export": "",
  "extensions.zotero.leadero.shortcuts.chat.toggleSidebar": "",
  "extensions.zotero.leadero.shortcuts.chat.focusInput": "",
  "extensions.zotero.leadero.shortcuts.soul.switch": "",
};

// Mock PathUtils (used by TaskStore for DB path) — only when not in Zotero
if (!(globalThis as any).PathUtils) {
(globalThis as any).PathUtils = {
  join: (...parts: string[]) => parts.join("/").replace(/\/+/g, "/"),
};
} // end PathUtils conditional

// Mock Zotero global — only when real Zotero is not available
// (e.g., Node.js mocha). In zotero-plugin test, the real Zotero global
// is loaded via chrome://zotero/content/include.js before test scripts.
if (!(globalThis as any).Zotero) {
(globalThis as any).Zotero = {
  debug: (...args: any[]) => console.log("[Zotero]", ...args),
  initializationPromise: Promise.resolve(),
  unlockPromise: Promise.resolve(),
  uiReadyPromise: Promise.resolve(),
  // Mark Feeds as ready to avoid observer/timeout in unit tests
  Feeds: {
    _cache: {},
  },
  getProfileDirectory: (): any => {
    // Return a mock nsIFile-like object
    const file: any = {
      _path: "C:/Users/test/AppData/Roaming/Zotero/zotero",
      get path() {
        return this._path;
      },
      set path(p: string) {
        this._path = p;
      },
      append(segment: string): any {
        // Ensure path ends with slash, then append segment
        this._path = this._path.replace(/\\?$/, "/") + segment;
        return this;
      },
      clone(): any {
        const f: any = { _path: this._path };
        f.append = this.append.bind(f);
        f.getPath = () => f._path;
        return f;
      },
      exists: () => true,
      isDirectory: () => true,
      create: () => {},
      getPath: () => file._path,
    };
    return file;
  },
  Prefs: {
    get: (key: string, _sync?: boolean) => {
      return prefStore[key];
    },
    set: (key: string, value: any, _sync?: boolean) => {
      prefStore[key] = value;
    },
    clear: (key: string, _sync?: boolean) => {
      delete prefStore[key];
    },
  },
  HTTP: {
    request: async (
      method: string,
      url: string,
      options?: any,
    ): Promise<any> => {
      // Return mock soul markdown content for preset souls
      if (url.includes("default.md")) {
        return {
          response: `---
id: default
name: Leadero Assistant
personality: Helpful, concise, and knowledgeable Zotero assistant
values: Be accurate, provide useful references, respect the user's time
constraints: Stay within the context of the user's Zotero library. Do not fabricate citations.
---

## Behavior Guidelines

- When asked about items in the library, use search tools to find them first.
- Provide concise answers with relevant citations when possible.
- If unsure, say so rather than guessing.
- Format responses in clear, readable markdown.
- When generating notes, use proper academic formatting.
- Respect the user's language preference and respond in the same language they use.`
        };
      }
      if (url.includes("academic.md")) {
        return {
          response: `---
id: academic
name: Academic Assistant
personality: Scholarly, thorough, and research-oriented
values: Academic rigor, proper citations, comprehensive analysis
constraints: Always cite sources properly. Do not fabricate references.
---

## Academic Guidelines

- Focus on research methodology and scholarly discourse
- Provide detailed citations in appropriate formats
- Help with literature reviews and academic writing
- Maintain academic integrity at all times`
        };
      }
      if (url.includes("creative.md")) {
        return {
          response: `---
id: creative
name: Creative Writer
personality: Imaginative, expressive, and artistic
values: Creativity, originality, emotional resonance
constraints: Maintain clarity even while being creative
---

## Creative Guidelines

- Explore innovative ideas and perspectives
- Use vivid and engaging language
- Help with creative writing and brainstorming
- Balance creativity with clarity`
        };
      }
      return { response: {} };
    },
  },
  // Mock database stores for testing
  _dbStore: {
    sessions: new Map<string, any>(),
    messages: new Map<string, any>(),
    memory: new Map<string, any>(),
    souls: new Map<string, any>(),
    memoryEntries: new Map<string, any>(), // For leadero_memory table
    tasks: new Map<string, any>(),
    taskTags: new Map<string, Set<string>>(), // taskId -> Set<tag>
    cronJobs: new Map<string, any>(),
    agents: new Map<string, any>(),
    routes: new Map<string, any>(),
    skillMetrics: new Map<string, any>(),
    experienceLog: new Map<string, any>(),
  },
  Profile: {
    dir: "C:/Users/test/AppData/Roaming/Zotero/zotero",
  },
  DB: {
    query: (sql: string, params?: any[]): any[] => {
      const db = (Zotero as any)._dbStore;
      // Simple mock SQL parser for tests
      if (sql.includes("INSERT INTO leadero_chat_sessions")) {
        const id = params?.[0];
        const contextData = params?.[7]; // context is at index 7 (already JSON string)
        db.sessions.set(id, {
          id,
          soul_id: params?.[1],
          title: params?.[2],
          created_at: params?.[3],
          updated_at: params?.[4],
          message_count: params?.[5] || 0,
          pinned: params?.[6] || 0,
          context: contextData || null, // Store as JSON string like real DB
        });
        return [];
      }
      if (sql.includes("INSERT INTO leadero_chat_messages")) {
        const id = params?.[0];
        db.messages.set(id, {
          id,
          session_id: params?.[1],
          soul_id: params?.[2],
          role: params?.[3],
          content: params?.[4],
          metadata: params?.[5] ? JSON.parse(params?.[5]) : null,
          timestamp: params?.[6] || Date.now(),
          created_at: params?.[7] || Date.now(),
        });
        return [];
      }
      // MIN/MAX queries (check before generic SELECT)
      if (sql.includes("MIN") && sql.includes("MAX")) {
        if (sql.includes("leadero_chat_sessions")) {
          const sessions = Array.from(db.sessions.values());
          const timestamps = sessions.map((s: any) => s.created_at);
          return [{
            oldest: timestamps.length > 0 ? Math.min(...timestamps) : 0,
            newest: timestamps.length > 0 ? Math.max(...timestamps) : 0,
          }];
        }
        return [{ oldest: 0, newest: 0 }];
      }
      // COUNT(*) queries (check before generic SELECT)
      // Skip tables that have their own specific handlers below (leadero_agents, leadero_routes, leadero_cron, leadero_skill_metrics, leadero_experience_log)
      if (sql.includes("COUNT(*)") && !sql.includes("leadero_agents") && !sql.includes("leadero_routes") && !sql.includes("leadero_cron") && !sql.includes("leadero_skill_metrics") && !sql.includes("leadero_experience_log")) {
        // leadero_memory COUNT(*) as cnt (getCount)
        if (sql.includes("leadero_memory") && sql.includes(" as cnt")) {
          let results = Array.from(db.memoryEntries.values());
          if (sql.includes("WHERE soul_id = ?") && sql.includes("AND tier = ?") && params?.length >= 2) {
            results = results.filter((e: any) => e.soul_id === params[0] && e.tier === params[1]);
          }
          if (sql.includes("expires_at IS NULL OR expires_at > ?") && params?.length >= 3) {
            const now = params[2];
            results = results.filter((e: any) => e.expires_at == null || e.expires_at > now);
          }
          return [{ cnt: results.length }];
        }
        // leadero_memory GROUP BY soul_id, tier (getStats)
        if (sql.includes("leadero_memory") && sql.includes("GROUP BY soul_id, tier")) {
          const grouped: Record<string, Record<string, number>> = {};
          for (const entry of db.memoryEntries.values()) {
            const soulId = (entry as any).soul_id;
            const tier = (entry as any).tier;
            if (!grouped[soulId]) {
              grouped[soulId] = {};
            }
            grouped[soulId][tier] = (grouped[soulId][tier] || 0) + 1;
          }
          const results = [];
          for (const [soul_id, tiers] of Object.entries(grouped)) {
            for (const [tier, count] of Object.entries(tiers)) {
              results.push({ soul_id, tier, count });
            }
          }
          return results;
        }
        // GROUP BY soul_id for sessions
        if (sql.includes("leadero_chat_sessions") && sql.includes("GROUP BY soul_id")) {
          const grouped: Record<string, number> = {};
          for (const s of db.sessions.values()) {
            const soulId = (s as any).soul_id;
            grouped[soulId] = (grouped[soulId] || 0) + 1;
          }
          return Object.entries(grouped).map(([soul_id, count]) => ({ soul_id, count }));
        }
        // GROUP BY soul_id for messages
        if (sql.includes("leadero_chat_messages") && sql.includes("GROUP BY soul_id")) {
          const grouped: Record<string, number> = {};
          for (const m of db.messages.values()) {
            const soulId = (m as any).soul_id;
            grouped[soulId] = (grouped[soulId] || 0) + 1;
          }
          return Object.entries(grouped).map(([soul_id, count]) => ({ soul_id, count }));
        }
        // WHERE session_id = ? (message count for a session)
        if (sql.includes("leadero_chat_messages") && sql.includes("WHERE session_id = ?")) {
          const sessionId = params?.[0];
          const count = Array.from(db.messages.values())
            .filter((m: any) => m.session_id === sessionId).length;
          return [{ count }];
        }
        // tasks table COUNT(*) with GROUP BY (status/priority)
        if (sql.includes("tasks") && sql.includes("GROUP BY status")) {
          const soulId = params?.[0];
          let results = Array.from(db.tasks.values());
          if (soulId) results = results.filter((t: any) => t.soul_id === soulId);
          const grouped: Record<string, number> = {};
          for (const t of results) { grouped[t.status] = (grouped[t.status] || 0) + 1; }
          return Object.entries(grouped).map(([status, count]) => ({ status, count }));
        }
        if (sql.includes("tasks") && sql.includes("GROUP BY priority")) {
          const soulId = params?.[0];
          let results = Array.from(db.tasks.values());
          if (soulId) results = results.filter((t: any) => t.soul_id === soulId);
          const grouped: Record<string, number> = {};
          for (const t of results) { grouped[t.priority] = (grouped[t.priority] || 0) + 1; }
          return Object.entries(grouped).map(([priority, count]) => ({ priority, count }));
        }
        // tasks table COUNT(*) without GROUP BY (count / getStats)
        if (sql.includes("tasks") && !sql.includes("GROUP BY")) {
          let results = Array.from(db.tasks.values());
          if (sql.includes("soul_id = ?") && params?.length > 0) {
            results = results.filter((t: any) => t.soul_id === params[0]);
          }
          if (sql.includes("status != 'completed'")) {
            results = results.filter((t: any) => t.status !== "completed");
          }
          if (sql.includes("due_date < ?") && params?.length > 1) {
            const dueDate = params[1];
            results = results.filter((t: any) => t.due_date != null && t.due_date < dueDate);
          }
          if (sql.includes("due_date >= ?") && sql.includes("due_date <= ?") && params?.length > 2) {
            const startIdx = sql.includes("soul_id = ?") ? 1 : 0;
            results = results.filter((t: any) =>
              t.due_date != null && t.due_date >= params[startIdx] && t.due_date <= params[startIdx + 1]
            );
          }
          if (sql.includes("completed_at >= ?")) {
            const threshold = params![params!.length - 1];
            results = results.filter((t: any) => t.completed_at != null && t.completed_at >= threshold);
          }
          const alias = sql.includes(" as cnt") ? "cnt" : "count";
          return [{ [alias]: results.length }];
        }
        return [{ count: 0 }];
      }
      // Generic SELECT for sessions (must come after COUNT(*) and MIN/MAX)
      if (sql.includes("SELECT") && sql.includes("leadero_chat_sessions")) {
        let results = Array.from(db.sessions.values());
        // Handle WHERE soul_id = ? (with or without table alias like "s.")
        if (sql.includes("soul_id = ?") && params?.length > 0) {
          results = results.filter((s: any) => s.soul_id === params[0]);
        }
        // Handle WHERE id = ? (only for getSession — skip if soul_id already matched)
        else if (sql.includes("s.id = ?") && params?.length > 0) {
          results = results.filter((s: any) => s.id === params[0]);
        }
        // Handle ORDER BY pinned DESC, updated_at DESC (with or without table alias)
        if (sql.includes("pinned DESC") && sql.includes("updated_at DESC")) {
          results.sort((a: any, b: any) => {
            if (a.pinned !== b.pinned) return b.pinned - a.pinned;
            return b.updated_at - a.updated_at;
          });
        }
        return results;
      }
      if (sql.includes("SELECT") && sql.includes("leadero_chat_messages")) {
        let results = Array.from(db.messages.values());
        let paramIndex = 0;

        // Handle WHERE session_id = ?
        if (sql.includes("WHERE session_id = ?")) {
          const sessionId = params?.[paramIndex];
          results = results.filter((m: any) => m.session_id === sessionId);
          paramIndex++;
        }
        // Handle WHERE content LIKE ? (for search)
        if (sql.includes("content LIKE ?") && params?.length > paramIndex) {
          const pattern = params[paramIndex].toLowerCase().replace(/%/g, "");
          results = results.filter((m: any) =>
            m.content.toLowerCase().includes(pattern)
          );
          paramIndex++;
        }
        // Handle AND soul_id = ? (for search with soul filter)
        if (sql.includes("AND soul_id = ?") && params?.length > paramIndex) {
          const soulId = params[paramIndex];
          results = results.filter((m: any) => m.soul_id === soulId);
          paramIndex++;
        }
        // Handle ORDER BY timestamp ASC
        if (sql.includes("ORDER BY timestamp ASC")) {
          results.sort((a: any, b: any) => a.timestamp - b.timestamp);
        }
        // Handle ORDER BY timestamp DESC
        if (sql.includes("ORDER BY timestamp DESC")) {
          results.sort((a: any, b: any) => {
            const timestampDiff = b.timestamp - a.timestamp;
            // If timestamps are equal, sort by ID to ensure consistent ordering
            if (timestampDiff === 0) {
              return b.id.localeCompare(a.id);
            }
            return timestampDiff;
          });
        }
        // Handle LIMIT (with param or inline number)
        const limitMatch = sql.match(/LIMIT \?$/);
        if (limitMatch && params?.length > paramIndex) {
          results = results.slice(0, params[paramIndex]);
        } else {
          const inlineLimitMatch = sql.match(/LIMIT (\d+)/);
          if (inlineLimitMatch) {
            results = results.slice(0, parseInt(inlineLimitMatch[1], 10));
          }
        }
        return results;
      }
      if (sql.includes("UPDATE") && sql.includes("leadero_chat_sessions")) {
        // UPDATE leadero_chat_sessions SET title = ?, updated_at = ? WHERE id = ?
        if (sql.includes("SET title = ?") && params?.length >= 3) {
          const id = params[2];
          const session = db.sessions.get(id);
          if (session) {
            (session as any).title = params[0];
            (session as any).updated_at = params[1];
          }
        }
        // UPDATE ... SET pinned = ?, updated_at = ? WHERE id = ?
        if (sql.includes("SET pinned = ?") && params?.length >= 3) {
          const id = params[2];
          const session = db.sessions.get(id);
          if (session) {
            (session as any).pinned = params[0];
            (session as any).updated_at = params[1];
          }
        }
        // UPDATE ... SET updated_at = ?, message_count = ? WHERE id = ?
        if (sql.includes("SET updated_at = ?, message_count = ?") && params?.length >= 3) {
          const id = params[2];
          const session = db.sessions.get(id);
          if (session) {
            (session as any).updated_at = params[0];
            (session as any).message_count = params[1];
          }
        }
        return [];
      }
      if (sql.includes("DELETE") && sql.includes("leadero_chat_sessions")) {
        // Handle DELETE WHERE id = ?
        if (sql.includes("WHERE id = ?") && params?.length > 0) {
          db.sessions.delete(params[0]);
        } else {
          // Handle DELETE WHERE session_id = ? (fallback for older pattern)
          const sessionId = params?.[0];
          db.sessions.delete(sessionId);
        }
        return [];
      }
      if (sql.includes("DELETE") && sql.includes("leadero_chat_messages")) {
        // Handle DELETE WHERE id = ?
        if (sql.includes("WHERE id = ?") && params?.length > 0) {
          db.messages.delete(params[0]);
        } else if (sql.includes("WHERE session_id = ?") && params?.length > 0) {
          // Handle DELETE WHERE session_id = ?
          const sessionId = params[0];
          for (const [id, msg] of db.messages.entries()) {
            if (msg.session_id === sessionId) {
              db.messages.delete(id);
            }
          }
        } else {
          // Fallback pattern
          const sessionId = params?.[0];
          for (const [id, msg] of db.messages.entries()) {
            if (msg.session_id === sessionId) {
              db.messages.delete(id);
            }
          }
        }
        return [];
      }
      // Handle leadero_memory table operations
      if (sql.includes("PRAGMA table_info(leadero_memory)")) {
        // Simulate table with all columns (schema v3)
        return [
          { name: "id" }, { name: "soul_id" }, { name: "tier" },
          { name: "key" }, { name: "content" }, { name: "timestamp" },
          { name: "updated_at" }, { name: "expires_at" }, { name: "category" },
        ];
      }
      if (sql.includes("ALTER TABLE leadero_memory")) {
        return [];
      }
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_memory")) {
        return [];
      }
      if (sql.includes("CREATE INDEX IF NOT EXISTS idx_leadero_memory_soul_tier")) {
        return [];
      }
      if (sql.includes("CREATE INDEX IF NOT EXISTS idx_leadero_memory_key")) {
        return [];
      }
      if (sql.includes("INSERT OR REPLACE INTO leadero_memory")) {
        const id = params?.[0];
        db.memoryEntries.set(id, {
          id: params?.[0],
          soul_id: params?.[1],
          tier: params?.[2],
          key: params?.[3],
          content: params?.[4],
          timestamp: params?.[5] || Date.now(),
          updated_at: params?.[6] || Date.now(),
          category: params?.[7] ?? null,
          expires_at: null,
        });
        return [];
      }
      if (sql.includes("SELECT * FROM leadero_memory")) {
        let results = Array.from(db.memoryEntries.values());
        let paramIndex = 0;

        // Handle WHERE soul_id = ?
        if (sql.includes("WHERE soul_id = ?")) {
          const soulId = params?.[paramIndex];
          results = results.filter((e: any) => e.soul_id === soulId);
          paramIndex++;
          // Handle AND tier = ?
          if (sql.includes("AND tier = ?")) {
            const tier = params?.[paramIndex];
            results = results.filter((e: any) => e.tier === tier);
            paramIndex++;
            // Handle AND key = ?
            if (sql.includes("AND key = ?")) {
              const key = params?.[paramIndex];
              results = results.filter((e: any) => e.key === key);
              paramIndex++;
            }
          }
          // Filter out expired entries: AND (expires_at IS NULL OR expires_at > ?)
          if (sql.includes("expires_at IS NULL OR expires_at > ?")) {
            const now = params?.[paramIndex];
            results = results.filter((e: any) => e.expires_at == null || e.expires_at > now);
            paramIndex++;
          }
        }
        // Handle WHERE id = ? (separate case, not combined with soul_id)
        else if (sql.includes("WHERE id = ?")) {
          const id = params?.[paramIndex];
          results = results.filter((e: any) => e.id === id);
          paramIndex++;
        }

        // Handle ORDER BY updated_at DESC
        if (sql.includes("ORDER BY updated_at DESC")) {
          results.sort((a: any, b: any) => {
            const diff = b.updated_at - a.updated_at;
            if (diff === 0) return b.id.localeCompare(a.id);
            return diff;
          });
        }
        // Handle ORDER BY timestamp DESC
        else if (sql.includes("ORDER BY timestamp DESC")) {
          results.sort((a: any, b: any) => {
            const timestampDiff = b.timestamp - a.timestamp;
            // If timestamps are equal, sort by ID to ensure consistent ordering
            if (timestampDiff === 0) {
              return b.id.localeCompare(a.id);
            }
            return timestampDiff;
          });
        }
        // Handle LIMIT
        const limitMatch = sql.match(/LIMIT (\d+|\?)$/);
        if (limitMatch) {
          const limit = limitMatch[1] === '?' ? params?.[paramIndex] : parseInt(limitMatch[1], 10);
          results = results.slice(0, limit);
          if (limitMatch[1] === '?') paramIndex++;
        }
        // Handle OFFSET
        if (sql.includes("OFFSET ?")) {
          const offset = params?.[paramIndex];
          results = results.slice(offset);
        }
        return results;
      }
      if (sql.includes("UPDATE leadero_memory SET")) {
        if (sql.includes("WHERE id = ?")) {
          // SET content=?, key=?, expires_at=?, category=?, updated_at=? WHERE id=?
          const id = params?.[5];
          const entry = db.memoryEntries.get(id);
          if (entry) {
            (entry as any).content = params?.[0];
            (entry as any).key = params?.[1];
            (entry as any).expires_at = params?.[2];
            (entry as any).category = params?.[3];
            (entry as any).updated_at = params?.[4];
          }
        }
        return [];
      }
      if (sql.includes("DELETE FROM leadero_memory WHERE id = ?")) {
        db.memoryEntries.delete(params?.[0]);
        return [];
      }
      if (sql.includes("DELETE FROM leadero_memory WHERE soul_id = ?")) {
        const soulId = params?.[0];
        for (const [id, entry] of db.memoryEntries.entries()) {
          if ((entry as any).soul_id === soulId) {
            db.memoryEntries.delete(id);
          }
        }
        return [];
      }
      if (sql.includes("DELETE FROM leadero_memory")) {
        db.memoryEntries.clear();
        return [];
      }
      // Handle leadero_souls table operations
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_souls")) {
        return [];
      }

      // ==================================================================
      // Task table operations (tasks + task_tags)
      // ==================================================================

      // PRAGMA foreign_keys = ON
      if (sql.includes("PRAGMA foreign_keys")) {
        return [];
      }

      // PRAGMA table_info — not used but handle gracefully
      if (sql.includes("PRAGMA")) {
        return [];
      }

      // CREATE TABLE / CREATE INDEX for tasks schema
      if (sql.includes("CREATE TABLE") && sql.includes("tasks")) {
        return [];
      }
      if (sql.includes("CREATE INDEX") && sql.includes("tasks")) {
        return [];
      }
      if (sql.includes("CREATE TABLE") && sql.includes("task_tags")) {
        return [];
      }
      if (sql.includes("CREATE INDEX") && sql.includes("task_tags")) {
        return [];
      }

      // sqlite_master check (used in init to detect if tables exist)
      if (sql.includes("sqlite_master") && sql.includes("tasks")) {
        return []; // Return empty → init will run CREATE TABLE
      }

      // INSERT INTO tasks
      if (sql.includes("INSERT INTO tasks")) {
        const id = params?.[0];
        db.tasks.set(id, {
          id,
          title: params?.[1],
          description: params?.[2],
          status: params?.[3] || "pending",
          priority: params?.[4] || "medium",
          soul_id: params?.[5],
          session_id: params?.[6],
          parent_task_id: params?.[7],
          created_at: params?.[8],
          updated_at: params?.[9],
          due_date: params?.[10],
          estimated_minutes: params?.[11],
          metadata: params?.[12],
        });
        return [];
      }

      // INSERT INTO task_tags (batch: multiple (task_id, tag) pairs)
      if (sql.includes("INSERT INTO task_tags")) {
        // Batch insert: values are flat [taskId1, tag1, taskId2, tag2, ...]
        // All taskIds are the same for a single insert
        for (let i = 0; i < (params?.length || 0); i += 2) {
          const taskId = params![i];
          const tag = params![i + 1];
          let tagSet = db.taskTags.get(taskId);
          if (!tagSet) {
            tagSet = new Set<string>();
            db.taskTags.set(taskId, tagSet);
          }
          tagSet.add(tag);
        }
        return [];
      }

      // DELETE FROM task_tags WHERE task_id = ?
      if (sql.includes("DELETE FROM task_tags") && sql.includes("task_id = ?")) {
        const taskId = params?.[0];
        db.taskTags.delete(taskId);
        return [];
      }

      // DELETE FROM tasks WHERE id = ?
      if (sql.includes("DELETE FROM tasks") && sql.includes("WHERE id = ?")) {
        const taskId = params?.[0];
        db.tasks.delete(taskId);
        db.taskTags.delete(taskId);
        return [];
      }

      // DELETE FROM tasks WHERE soul_id = ? (used in clear)
      if (sql.includes("DELETE FROM tasks") && sql.includes("soul_id = ?")) {
        const soulId = params?.[0];
        for (const [id, task] of db.tasks.entries()) {
          if (task.soul_id === soulId) {
            db.tasks.delete(id);
            db.taskTags.delete(id);
          }
        }
        return [];
      }

      // UPDATE tasks SET ...
      if (sql.includes("UPDATE tasks SET")) {
        const id = params?.[params!.length - 1]; // Last param is always id
        const task = db.tasks.get(id);
        if (!task) return [];

        // Parse SET assignments from the SQL
        const setClause = sql.match(/SET\s+(.+?)\s+WHERE/i)?.[1] || "";
        const assignments = setClause.split(", ");
        let paramIdx = 0;

        for (const assignment of assignments) {
          const field = assignment.split(" = ")[0].trim();
          if (field === "title") { task.title = params![paramIdx++]; }
          else if (field === "description") { task.description = params![paramIdx++]; }
          else if (field === "status") { task.status = params![paramIdx++]; }
          else if (field === "priority") { task.priority = params![paramIdx++]; }
          else if (field === "due_date") { task.due_date = params![paramIdx++]; }
          else if (field === "estimated_minutes") { task.estimated_minutes = params![paramIdx++]; }
          else if (field === "actual_minutes") { task.actual_minutes = params![paramIdx++]; }
          else if (field === "metadata") { task.metadata = params![paramIdx++]; }
          else if (field === "completed_at") { task.completed_at = params![paramIdx++]; }
          else if (field === "updated_at") { task.updated_at = params![paramIdx++]; }
          else { paramIdx++; } // Unknown field, skip its param
        }

        db.tasks.set(id, task);
        return [];
      }

      // SELECT * FROM tasks WHERE id = ? (getById)
      if (sql.includes("SELECT * FROM tasks") && sql.includes("WHERE id = ?")) {
        const id = params?.[0];
        const task = db.tasks.get(id);
        if (!task) return [];
        return [task];
      }

      // SELECT tag FROM task_tags WHERE task_id = ?
      if (sql.includes("SELECT tag FROM task_tags")) {
        const taskId = params?.[0];
        const tagSet = db.taskTags.get(taskId);
        if (!tagSet) return [];
        return Array.from(tagSet).map(tag => ({ tag }));
      }

      // SELECT name FROM sqlite_master (init check)
      if (sql.includes("sqlite_master")) {
        return [];
      }

      // Generic SELECT * FROM tasks (list with filter)
      if (sql.includes("SELECT * FROM tasks")) {
        let results = Array.from(db.tasks.values());
        let paramIndex = 0;
        const isCount = sql.includes("COUNT(*)");

        // Parse WHERE conditions
        const conditions: string[] = [];
        const whereMatch = sql.match(/WHERE\s+(.+?)(?:ORDER|LIMIT|$)/i);
        if (whereMatch) {
          // Split on AND but keep the clauses
          const clauses = whereMatch[1].split(/\s+AND\s+/i);
          for (const clause of clauses) {
            conditions.push(clause.trim());
          }
        }

        for (const clause of conditions) {
          if (clause.includes("status IN (")) {
            const placeholders = clause.match(/\?/g) || [];
            const statuses: string[] = [];
            for (let i = 0; i < placeholders.length; i++) {
              statuses.push(params![paramIndex++]);
            }
            results = results.filter((t: any) => statuses.includes(t.status));
          } else if (clause.includes("priority IN (")) {
            const placeholders = clause.match(/\?/g) || [];
            const priorities: string[] = [];
            for (let i = 0; i < placeholders.length; i++) {
              priorities.push(params![paramIndex++]);
            }
            results = results.filter((t: any) => priorities.includes(t.priority));
          } else if (clause.includes("soul_id = ?")) {
            const soulId = params![paramIndex++];
            results = results.filter((t: any) => t.soul_id === soulId);
          } else if (clause.includes("session_id = ?")) {
            const sessionId = params![paramIndex++];
            results = results.filter((t: any) => t.session_id === sessionId);
          } else if (clause.includes("parent_task_id IS NULL")) {
            results = results.filter((t: any) => t.parent_task_id == null);
          } else if (clause.includes("parent_task_id = ?")) {
            const parentId = params![paramIndex++];
            results = results.filter((t: any) => t.parent_task_id === parentId);
          } else if (clause.includes("id IN (SELECT task_id FROM task_tags")) {
            const placeholders = clause.match(/\?/g) || [];
            const tags: string[] = [];
            for (let i = 0; i < placeholders.length; i++) {
              tags.push(params![paramIndex++]);
            }
            results = results.filter((t: any) => {
              const tagSet = db.taskTags.get(t.id);
              if (!tagSet) return false;
              return tags.some(tag => tagSet.has(tag));
            });
          } else if (clause.includes("due_date <= ?")) {
            const val = params![paramIndex++];
            results = results.filter((t: any) => t.due_date != null && t.due_date <= val);
          } else if (clause.includes("due_date >= ?")) {
            const val = params![paramIndex++];
            results = results.filter((t: any) => t.due_date != null && t.due_date >= val);
          } else if (clause.includes("title LIKE ?") || clause.includes("description LIKE ?")) {
            // Search query: (title LIKE ? OR description LIKE ?)
            const placeholders = clause.match(/\?/g) || [];
            const searchTerm = params![paramIndex].replace(/%/g, "").toLowerCase();
            paramIndex += placeholders.length;
            results = results.filter((t: any) =>
              (t.title || "").toLowerCase().includes(searchTerm) ||
              (t.description || "").toLowerCase().includes(searchTerm)
            );
          } else if (clause.includes("status != 'completed'")) {
            results = results.filter((t: any) => t.status !== "completed");
          }
        }

        // Handle ORDER BY
        if (sql.includes("ORDER BY")) {
          if (sql.includes("created_at desc")) {
            results.sort((a: any, b: any) => b.created_at - a.created_at);
          } else if (sql.includes("created_at asc")) {
            results.sort((a: any, b: any) => a.created_at - b.created_at);
          } else if (sql.includes("updated_at desc")) {
            results.sort((a: any, b: any) => b.updated_at - a.updated_at);
          } else if (sql.includes("priority desc")) {
            const order: Record<string, number> = { urgent: 0, high: 1, medium: 2, low: 3 };
            results.sort((a: any, b: any) => order[b.priority] - order[a.priority]);
          }
        }

        // Handle LIMIT
        const limitMatch = sql.match(/LIMIT (\d+)/);
        if (limitMatch) {
          const limit = parseInt(limitMatch[1], 10);
          const offsetMatch = sql.match(/OFFSET (\d+)/);
          const offset = offsetMatch ? parseInt(offsetMatch[1], 10) : 0;
          results = results.slice(offset, offset + limit);
        }

        if (isCount) {
          return [{ cnt: results.length }];
        }
        return results;
      }

      // ==================================================================
      // Cron job table operations (leadero_cron)
      // ==================================================================
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_cron")) { return []; }
      if (sql.includes("INSERT OR REPLACE INTO leadero_cron")) {
        const id = params?.[0];
        db.cronJobs.set(id, {
          id,
          data: params?.[1], // Keep raw JSON string — source code calls JSON.parse on SELECT
          enabled: params?.[2],
          next_run: params?.[3],
          updated_at: params?.[4],
        });
        return [];
      }
      if (sql.includes("SELECT data FROM leadero_cron")) {
        let results = Array.from(db.cronJobs.values());
        if (sql.includes("WHERE id = ?") && params?.length > 0) {
          results = results.filter((j: any) => j.id === params[0]);
        }
        if (sql.includes("WHERE enabled = 1")) {
          results = results.filter((j: any) => j.enabled === 1);
        }
        return results.map((j: any) => ({ data: j.data }));
      }
      if (sql.includes("DELETE FROM leadero_cron WHERE id = ?")) {
        db.cronJobs.delete(params?.[0]);
        return [{ changes: 1 }];
      }
      if (sql.includes("SELECT COUNT(*) as cnt FROM leadero_cron")) {
        return [{ cnt: db.cronJobs.size }];
      }
      // UPDATE state for cron (read-merge-write)
      if (sql.includes("UPDATE leadero_cron SET data = ?")) {
        const id = params?.[params!.length - 1]; // last param is WHERE id = ?
        const job = db.cronJobs.get(id);
        if (job) {
          job.data = params?.[0]; // Keep raw JSON string
          job.updated_at = params?.[1]; // updated_at
        }
        return [];
      }

      // ==================================================================
      // Agent table operations (leadero_agents + leadero_routes)
      // ==================================================================
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_agents")) { return []; }
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_routes")) { return []; }
      if (sql.includes("INSERT OR REPLACE INTO leadero_agents")) {
        const id = params?.[0];
        db.agents.set(id, {
          id,
          data: params?.[1], // Keep raw JSON string — source code calls JSON.parse on SELECT
          is_default: params?.[2],
          updated_at: params?.[3],
        });
        return [];
      }
      if (sql.includes("INSERT OR REPLACE INTO leadero_routes")) {
        const id = params?.[0];
        db.routes.set(id, {
          id,
          data: params?.[1], // Keep raw JSON string — source code calls JSON.parse on SELECT
          priority: params?.[2],
          updated_at: params?.[3],
        });
        return [];
      }
      if (sql.includes("SELECT data FROM leadero_agents")) {
        let results = Array.from(db.agents.values());
        if (sql.includes("WHERE id = ?") && params?.length > 0) {
          results = results.filter((a: any) => a.id === params[0]);
        }
        if (sql.includes("WHERE is_default = 1")) {
          results = results.filter((a: any) => a.is_default === 1);
        }
        if (sql.includes("ORDER BY is_default DESC")) {
          results.sort((a: any, b: any) => {
            if (a.is_default !== b.is_default) return b.is_default - a.is_default;
            return b.updated_at - a.updated_at;
          });
        }
        if (sql.includes("LIMIT 1")) results = results.slice(0, 1);
        return results.map((a: any) => ({ data: a.data }));
      }
      if (sql.includes("SELECT COUNT(*) as count FROM leadero_agents")) {
        return [{ count: db.agents.size }];
      }
      if (sql.includes("SELECT data FROM leadero_routes")) {
        let results = Array.from(db.routes.values());
        if (sql.includes("WHERE id = ?") && params?.length > 0) {
          results = results.filter((r: any) => r.id === params[0]);
        }
        if (sql.includes("ORDER BY priority DESC")) {
          results.sort((a: any, b: any) => b.priority - a.priority);
        }
        return results.map((r: any) => ({ data: r.data }));
      }
      if (sql.includes("DELETE FROM leadero_agents WHERE id = ?")) {
        db.agents.delete(params?.[0]);
        return [{ changes: 1 }];
      }
      if (sql.includes("DELETE FROM leadero_routes WHERE id = ?")) {
        db.routes.delete(params?.[0]);
        return [{ changes: 1 }];
      }

      // ==================================================================
      // Skill metrics table operations (leadero_skill_metrics / skill_metrics)
      // Compiled JS may not have the leadero_ prefix, so check both patterns.
      // ==================================================================
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_skill_metrics") || sql.includes("CREATE TABLE IF NOT EXISTS skill_metrics")) { return []; }
      if (sql.includes("INSERT INTO leadero_skill_metrics") || sql.includes("INSERT INTO skill_metrics")) {
        const toolId = params?.[0];
        db.skillMetrics.set(toolId, {
          tool_id: toolId,
          total_calls: 1,
          success_count: params?.[1],
          fail_count: params?.[2],
          avg_duration_ms: params?.[3],
          avg_result_size: params?.[4],
          total_tokens: params?.[5],
          last_called_at: params?.[6],
          last_error_at: params?.[7],
          dominant_error: params?.[8],
          error_patterns: params?.[9],
          updated_at: params?.[10],
        });
        return [];
      }
      if ((sql.includes("UPDATE leadero_skill_metrics SET") || sql.includes("UPDATE skill_metrics SET")) && sql.includes("WHERE tool_id = ?")) {
        const toolId = params![params!.length - 1];
        const entry = db.skillMetrics.get(toolId);
        if (entry) {
          entry.total_calls = params?.[0];
          entry.success_count = params?.[1];
          entry.fail_count = params?.[2];
          entry.avg_duration_ms = params?.[3];
          entry.avg_result_size = params?.[4];
          entry.total_tokens = (entry.total_tokens || 0) + (params?.[5] || 0);
          entry.last_called_at = params?.[6];
          entry.last_error_at = params?.[7];
          entry.dominant_error = params?.[8];
          entry.error_patterns = params?.[9];
          entry.updated_at = params?.[10];
        }
        return [];
      }
      if (sql.includes("SELECT * FROM leadero_skill_metrics") || sql.includes("SELECT * FROM skill_metrics")) {
        let results = Array.from(db.skillMetrics.values());
        if (sql.includes("WHERE tool_id = ?") && params?.length > 0) {
          results = results.filter((m: any) => m.tool_id === params[0]);
        }
        if (sql.includes("ORDER BY total_calls DESC")) {
          results.sort((a: any, b: any) => b.total_calls - a.total_calls);
        }
        return results;
      }
      if (sql.includes("DELETE FROM leadero_skill_metrics") || sql.includes("DELETE FROM skill_metrics")) {
        db.skillMetrics.clear();
        return [];
      }

      // ==================================================================
      // Experience log table operations (leadero_experience_log / experience_log)
      // Compiled JS may not have the leadero_ prefix, so check both patterns.
      // ==================================================================
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_experience_log") || sql.includes("CREATE TABLE IF NOT EXISTS experience_log")) { return []; }
      if (sql.includes("CREATE INDEX IF NOT EXISTS idx_exp")) { return []; }
      if (sql.includes("INSERT INTO leadero_experience_log") || sql.includes("INSERT INTO experience_log")) {
        const id = params?.[0];
        // Handle both old schema (13 params with session_context) and new schema (12 params)
        const hasSessionContext = params?.length === 13;
        db.experienceLog.set(id, {
          id,
          session_id: params?.[1],
          soul_id: params?.[2],
          tool_id: params?.[3],
          input_summary: params?.[4],
          success: params?.[5],
          error_type: params?.[6],
          error_detail: params?.[7],
          duration_ms: params?.[8],
          tokens_used: params?.[9],
          result_size: params?.[10],
          created_at: hasSessionContext ? params?.[12] : params?.[11],
        });
        return [];
      }
      if (sql.includes("SELECT * FROM leadero_experience_log") || sql.includes("SELECT * FROM experience_log")) {
        let results = Array.from(db.experienceLog.values());
        let paramIndex = 0;
        // Dynamic WHERE clause parsing
        if (sql.includes("WHERE")) {
          const clauses = sql.split("WHERE")[1].split("ORDER BY")[0].split("LIMIT")[0];
          const conditions = clauses.split("AND").map(c => c.trim());
          for (const cond of conditions) {
            if (cond.includes("tool_id = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.tool_id === v); }
            else if (cond.includes("session_id = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.session_id === v); }
            else if (cond.includes("soul_id = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.soul_id === v); }
            else if (cond.includes("success = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.success === v); }
            else if (cond.includes("error_type = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.error_type === v); }
            else if (cond.includes("created_at >= ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.created_at >= v); }
          }
        }
        if (sql.includes("ORDER BY created_at DESC")) {
          results.sort((a: any, b: any) => b.created_at - a.created_at);
        }
        if (sql.includes("LIMIT")) {
          const limitMatch = sql.match(/LIMIT \?/);
          if (limitMatch && params?.[paramIndex] != null) results = results.slice(0, params[paramIndex++]);
          else {
            const inlineLimit = sql.match(/LIMIT (\d+)/);
            if (inlineLimit) results = results.slice(0, parseInt(inlineLimit[1], 10));
          }
        }
        if (sql.includes("OFFSET ?") && params?.[paramIndex] != null) {
          results = results.slice(params[paramIndex++]);
        }
        return results;
      }
      // Experience log stats query (COUNT, SUM, AVG)
      if (sql.includes("COUNT(*) as total") && (sql.includes("leadero_experience_log") || sql.includes("experience_log"))) {
        let results = Array.from(db.experienceLog.values());
        if (sql.includes("WHERE tool_id = ?") && params?.length > 0) {
          results = results.filter((e: any) => e.tool_id === params[0]);
        }
        const total = results.length;
        const successes = results.filter((e: any) => e.success === 1).length;
        const failures = total - successes;
        const avgDur = total > 0 ? results.reduce((s: number, e: any) => s + (e.duration_ms || 0), 0) / total : 0;
        return [{ total, successes, failures, avg_dur: Math.round(avgDur) }];
      }
      if (sql.includes("SELECT COUNT(*) as cnt") && (sql.includes("leadero_experience_log") || sql.includes("experience_log"))) {
        let results = Array.from(db.experienceLog.values());
        let paramIndex = 0;
        if (sql.includes("WHERE")) {
          const clauses = sql.split("WHERE")[1].split("LIMIT")[0];
          const conditions = clauses.split("AND").map(c => c.trim());
          for (const cond of conditions) {
            if (cond.includes("tool_id = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.tool_id === v); }
            else if (cond.includes("success = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.success === v); }
            else if (cond.includes("error_type = ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.error_type === v); }
            else if (cond.includes("created_at >= ?")) { const v = params![paramIndex++]; results = results.filter((e: any) => e.created_at >= v); }
          }
        }
        return [{ cnt: results.length }];
      }
      if (sql.includes("DELETE FROM leadero_experience_log WHERE created_at < ?") || sql.includes("DELETE FROM experience_log WHERE created_at < ?")) {
        const threshold = params?.[0];
        for (const [id, entry] of db.experienceLog.entries()) {
          if ((entry as any).created_at < threshold) db.experienceLog.delete(id);
        }
        return [];
      }
      if (sql.includes("DELETE FROM leadero_experience_log") || sql.includes("DELETE FROM experience_log")) {
        db.experienceLog.clear();
        return [];
      }

      // ==================================================================
      // Strategy table operations (leadero_session_strategies / session_strategies)
      // Compiled JS may not have the leadero_ prefix, so check both patterns.
      // ==================================================================
      if (sql.includes("CREATE TABLE IF NOT EXISTS leadero_session_strategies") || sql.includes("CREATE TABLE IF NOT EXISTS session_strategies")) { return []; }
      if (sql.includes("INSERT OR REPLACE INTO leadero_session_strategies") || sql.includes("INSERT OR REPLACE INTO session_strategies")) {
        const id = params?.[0];
        db.experienceLog.set(`strategy_${id}`, {
          id,
          soul_id: params?.[1],
          strategy_key: params?.[2],
          pattern_desc: params?.[3],
          success_rate: params?.[4],
          sample_count: params?.[5],
          recommended_tools: params?.[6],
          avoided_tools: params?.[7],
          context_hints: params?.[8],
          last_used_at: params?.[9],
          created_at: params?.[10],
          updated_at: params?.[11],
        });
        return [];
      }
      if (sql.includes("SELECT * FROM leadero_session_strategies") || sql.includes("SELECT * FROM session_strategies")) {
        let results = Array.from(db.experienceLog.entries())
          .filter(([k]) => k.startsWith("strategy_"))
          .map(([, v]) => v);
        if (sql.includes("WHERE soul_id = ?")) results = results.filter((s: any) => s.soul_id === params?.[0]);
        return results;
      }

      // ==================================================================
      // Generic CREATE TABLE / CREATE INDEX passthrough
      // ==================================================================
      if (sql.startsWith("CREATE TABLE") || sql.startsWith("CREATE INDEX") || sql.startsWith("CREATE UNIQUE INDEX")) {
        return [];
      }
      if (sql.startsWith("ALTER TABLE")) {
        return [];
      }

      return [];
    },
    queryAsync: async (sql: string, params?: any[], _options?: any): Promise<any[]> => {
      return (Zotero as any).DB.query(sql, params);
    },
    beginTransaction: () => {},
    commitTransaction: () => {},
    rollbackTransaction: () => {},
    executeTransaction: async (fn: Function) => {
      return await fn();
    },
  },
  Search: class {
    conditions: Array<[string, string, string]> = [];
    addCondition(condition: string, operator: string, value: string) {
      this.conditions.push([condition, operator, value]);
    }
    async search(): Promise<number[]> {
      return [];
    }
  },
  Items: {
    get: (_id: number | number[]) => ({}),
    getAsync: async (_id: number) => ({}),
  },
  // Mock Zotero.Item constructor for EvidenceStore and other tests
  Item: class MockItem {
    itemType: string;
    parentID?: number;
    private _note: string = "";
    private _fields: Record<string, string> = {};
    private _id: number;

    constructor(type: string) {
      this.itemType = type;
      this._id = Math.floor(Math.random() * 100000) + 1;
    }
    get id() { return this._id; }
    setNote(html: string) { this._note = html; }
    getNote() { return this._note; }
    getField(name: string) { return this._fields[name] || ""; }
    setField(name: string, val: string) { this._fields[name] = val; }
    setCreators(creators: any[]) { /* stored for mock completeness */ }
    getDisplayTitle() { return this._fields["title"] || ""; }
    async saveTx() { return this._id; }
  },
  Collections: {
    getAll: (): any[] => [],
    get: (_id: number) => null,
  },
  PreferencePanes: {
    register: () => {},
  },
  Notifier: {
    registerObserver: () => "test-notifier-id",
    unregisterObserver: () => {},
  },
  Plugins: {
    addObserver: () => {},
  },
  ItemPaneManager: {
    registerSection: () => {},
    registerInfoRow: () => {},
    unregisterSection: () => {},
  },
  ItemTreeManager: {
    registerColumns: async () => {},
  },
  Reader: {
    registerEventListener: () => {},
  },
  MenuManager: {
    registerMenu: () => {},
  },
  Promise: {
    delay: (ms: number) =>
      new Promise((resolve) => setTimeout(resolve, ms)),
    defer: () => {
      let resolve: any, reject: any;
      const promise = new Promise((res, rej) => {
        resolve = res;
        reject = rej;
      });
      return { promise, resolve, reject };
    },
  },
  getMainWindows: (): any[] => {
    // Return a mock window with event listener support (needed by ShortcutManager)
    const win = {
      document: { addEventListener: () => {}, removeEventListener: () => {}, createElement: () => ({}) },
      addEventListener: () => {},
      removeEventListener: () => {},
      close: () => {},
      focus: () => {},
    };
    return [win];
  },
  getMainWindow: (): any => {
    // Return a mock main window (needed by ChatWindowManager.openIndependentWindow)
    // openDialog must return a window-like object with full event + document support
    const createMockChatWin = () => ({
      closed: false,
      close: () => {},
      focus: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      CustomEvent: class { detail: any; constructor(type: string, opts?: any) { this.detail = opts?.detail; } },
      document: {
        addEventListener: () => {},
        removeEventListener: () => {},
        createElement: () => ({ style: {}, appendChild: () => {}, innerHTML: '', setAttribute: () => {} }),
        getElementById: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        body: { appendChild: () => {}, innerHTML: '' },
        readyState: 'complete',
      },
      location: { href: '' },
      __chatBridge: null,
    });
    return {
      openDialog: () => createMockChatWin(),
      document: { addEventListener: () => {}, removeEventListener: () => {}, createElement: () => ({}) },
      addEventListener: () => {},
      removeEventListener: () => {},
      close: () => {},
      focus: () => {},
    };
  },
  debug: (..._args: any[]) => {},
  isMac: false,
};
} // end of Zotero mock conditional

// Mock Services — only when not in real Zotero environment
if (!(globalThis as any).Services) {
(globalThis as any).Services = {
  io: {
    newURI: (spec: string) => ({ spec }),
  },
  scriptloader: {
    loadSubScript: () => {},
  },
};
} // end Services conditional

// Mock Components — only when not in real Zotero
if (!(globalThis as any).Components) {
const mockWindowMediator = {
  getMostRecentWindow: (): any => ({
    open: (url: string, name: string, features: string): any => {
      // Create mock iframe with contentDocument
      const mockIframe: any = {
        id: "leadero-chat-iframe",
        contentDocument: {
          readyState: "complete",
          body: {
            innerHTML: "",
            classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
            querySelector: (): any => null,
            querySelectorAll: (): any[] => [],
          },
          documentElement: {
            classList: { add: () => {}, remove: () => {} },
          },
          createElement: (tag: string): any => ({
            tagName: tag.toUpperCase(),
            className: "",
            innerHTML: "",
            textContent: "",
            appendChild: () => {},
            addEventListener: () => {},
            removeEventListener: () => {},
            style: {},
            classList: { add: () => {}, remove: () => {}, toggle: () => true },
          }),
          getElementById: (id: string): any => {
            if (id === "leadero-chat-container") {
              return {
                id: "leadero-chat-container",
                classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
                querySelector: (selector: string): any => {
                  if (selector === "#leadero-chat-window") return null;
                  return null;
                },
                querySelectorAll: (): any[] => [],
                appendChild: () => {},
                removeChild: () => {},
                insertBefore: () => {},
                addEventListener: () => {},
                removeEventListener: () => {},
                firstChild: null,
                firstElementChild: null,
              };
            }
            return null;
          },
          querySelector: (): any => null,
          querySelectorAll: (): any[] => [],
          addEventListener: () => {},
          removeEventListener: () => {},
          dispatchEvent: () => true,
        },
        addEventListener: (event: string, cb: any) => {
          if (event === "load" && cb) {
            setTimeout(cb, 0);
          }
        },
        removeEventListener: () => {},
      };

      const createMockDocument = (iframe: any): any => ({
        title: "Leadero Chat",
        readyState: "complete",
        body: {
          innerHTML: "",
          classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
          querySelector: (): any => null,
          querySelectorAll: (): any[] => [],
        },
        documentElement: {
          classList: { add: () => {}, remove: () => {} },
        },
        createElement: (tag: string): any => ({
          tagName: tag.toUpperCase(),
          className: "",
          innerHTML: "",
          textContent: "",
          appendChild: () => {},
          addEventListener: () => {},
          removeEventListener: () => {},
          style: {},
          classList: { add: () => {}, remove: () => {}, toggle: () => true },
        }),
        getElementById: (id: string): any => {
          if (id === "leadero-chat-iframe") return iframe;
          if (id === "leadero-chat-container") {
            return {
              id: "leadero-chat-container",
              classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
              querySelector: (): any => null,
              querySelectorAll: (): any[] => [],
              appendChild: () => {},
              removeChild: () => {},
              insertBefore: () => {},
              addEventListener: () => {},
              removeEventListener: () => {},
            };
          }
          return null;
        },
        querySelector: (): any => null,
        querySelectorAll: (): any[] => [],
        addEventListener: () => {},
        removeEventListener: () => {},
        dispatchEvent: () => true,
      });

      const mockWin: any = {
        document: createMockDocument(mockIframe),
        close: () => {},
        focus: () => {},
        alert: () => {},
        confirm: () => true,
        addEventListener: () => {},
        removeEventListener: () => {},
      };
      return mockWin;
    },
  }),
};

const mockInterfaces = {
  nsIWindowMediator: {},
};

(globalThis as any).Components = {
  classes: {
    "@mozilla.org/appshell/window-mediator;1": {
      getService: (): any => mockWindowMediator,
    },
  },
  interfaces: mockInterfaces,
};

(globalThis as any).Cc = (globalThis as any).Components.classes;
(globalThis as any).Ci = (globalThis as any).Components.interfaces;
(globalThis as any).Cu = { unload: () => {} };
} // end Components conditional

// Mock rootURI and addon — only when not already set
if (!(globalThis as any).rootURI) {
(globalThis as any).rootURI = "chrome://leadero/content/";
}
if (!(globalThis as any).__env__) {
(globalThis as any).__env__ = "test";
}
// Zotero SpiderMonkey uses _globalThis as the global reference
(globalThis as any)._globalThis = globalThis;

// Mock DOMParser — only when not in real environment
if (!(globalThis as any).DOMParser) {
(globalThis as any).DOMParser = class DOMParser {
  parseFromString(str: string, type: string): any {
    // Parse <link rel="alternate" ...> tags for feed discovery tests
    const feedLinks: any[] = [];
    const linkRegex = /<link[^>]+rel=["']alternate["'][^>]*>/gi;
    let match;
    while ((match = linkRegex.exec(str)) !== null) {
      const linkTag = match[0];
      const hrefMatch = linkTag.match(/href=["']([^"']+)["']/i);
      const titleMatch = linkTag.match(/title=["']([^"']*)["']/i);
      const typeMatch = linkTag.match(/type=["']([^"']+)["']/i);
      if (hrefMatch) {
        feedLinks.push({
          getAttribute: (attr: string) => {
            if (attr === 'href') return hrefMatch[1];
            if (attr === 'title') return titleMatch ? titleMatch[1] : '';
            if (attr === 'type') return typeMatch ? typeMatch[1] : '';
            return null;
          },
        });
      }
    }

    return {
      getElementById: (id: string): any => {
        if (id === "wrapper") {
          return {
            children: [],
            firstElementChild: null,
          };
        }
        return null;
      },
      querySelectorAll: (selector: string): any[] => {
        if (selector.includes('link[rel="alternate"]')) {
          return feedLinks;
        }
        return [];
      },
    };
  }
};

// Mock Localization
(globalThis as any).Localization = class {
  constructor(
    public bundles: string[],
    public sync: boolean,
  ) {}
  formatMessagesSync(
    msgs: Array<{ id: string; args?: Record<string, unknown> }>,
  ): Array<{ value: string; attributes: any[] }> {
    return msgs.map((m) => ({
      value: m.id,
      attributes: [] as any[],
    }));
  }
};

// Mock ztoolkit
(globalThis as any).ztoolkit = {
  log: (...args: any[]) => console.log("[ztoolkit]", ...args),
  unregisterAll: () => {},
  ProgressWindow: class {
    constructor(public name: string, public options?: any) {}
    createLine(opts: any) {
      return this;
    }
    show() {
      return this;
    }
    changeLine(opts: any) {
      return this;
    }
    startCloseTimer(ms: number) {}
  },
  Keyboard: {
    register: (fn: any) => {},
  },
  Menu: {
    register: (menu: string, item: any, position?: any, element?: any) => {},
  },
  Prompt: {
    register: (commands: any) => {},
  },
  UI: {
    createElement: (doc: any, tag: string, opts: any) => ({
      tagName: tag,
      ...opts,
    }),
  },
  Dialog: class {
    constructor(rows: number, cols: number) {}
    addCell(row: number, col: number, opts: any) {
      return this;
    }
    addButton(label: string, id: string, opts?: any) {
      return this;
    }
    setDialogData(data: any) {
      return this;
    }
    open(title: string) {}
  },
  VirtualizedTable: class {
    constructor(window: Window) {}
    setContainerId(id: string) {
      return this;
    }
    setProp(key: string, value: any) {
      return this;
    }
    render(row: number, callback?: () => void) {
      if (callback) callback();
      return this;
    }
  },
  Clipboard: class {
    addText(text: string, type: string) {
      return this;
    }
    copy() {}
  },
  FilePicker: class {
    constructor(title: string, mode: string, filters?: any, defaultName?: string) {}
    async open() {
      return "";
    }
  },
  getGlobal: (name: string) => {
    if (name === "Zotero") return (globalThis as any).Zotero;
    if (name === "alert") return console.log;
    return {};
  },
};

// Mock addon
(globalThis as any).addon = {
  data: {
    alive: true,
    config: {
      addonName: "Leadero",
      addonID: "leadero@leadero.dev",
      addonRef: "leadero",
      addonInstance: "Leadero",
      prefsPrefix: "extensions.zotero.leadero",
    },
    env: "test" as const,
    initialized: false,
    ztoolkit: (globalThis as any).ztoolkit,
  },
  hooks: {},
  api: {},
};

// Mock Zotero global instance
(Zotero as any).Leadero = (globalThis as any).addon;

// Test utilities
const testUtils = {
  // Reset all test stores
  resetStores: () => {
    (Zotero as any)._dbStore.sessions.clear();
    (Zotero as any)._dbStore.messages.clear();
    (Zotero as any)._dbStore.memory.clear();
    (Zotero as any)._dbStore.souls.clear();
    (Zotero as any)._dbStore.memoryEntries.clear();
    (Zotero as any)._dbStore.tasks.clear();
    (Zotero as any)._dbStore.taskTags.clear();
    (Zotero as any)._dbStore.cronJobs.clear();
    (Zotero as any)._dbStore.agents.clear();
    (Zotero as any)._dbStore.routes.clear();
    (Zotero as any)._dbStore.skillMetrics.clear();
    (Zotero as any)._dbStore.experienceLog.clear();
  },
  // Get store contents
  getSessions: () => Array.from((Zotero as any)._dbStore.sessions.values()),
  getMessages: () => Array.from((Zotero as any)._dbStore.messages.values()),
  // Create mock window
  createMockWindow: () => {
    const mockDocument = {
      body: {
        innerHTML: "",
        classList: {
          add: () => {},
          remove: () => {},
          toggle: () => true,
          contains: () => false,
        },
        querySelector: (): any => null,
        querySelectorAll: (): any[] => [],
      },
      documentElement: {
        classList: {
          add: () => {},
          remove: () => {},
        },
      },
      createElement: (tag: string) => ({
        tagName: tag.toUpperCase(),
        className: "",
        innerHTML: "",
        textContent: "",
        appendChild: () => {},
        addEventListener: () => {},
        removeEventListener: () => {},
        style: {},
        classList: {
          add: () => {},
          remove: () => {},
          toggle: () => true,
        },
      }),
      querySelector: (): any => null,
      querySelectorAll: (): any[] => [],
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => true,
      readyState: "complete",
    };
    const mockWindow = {
      document: mockDocument,
      close: () => {},
      focus: () => {},
      minimize: () => {},
      maximize: () => {},
      restore: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
    };
    return mockWindow as unknown as Window;
  },
};
} // end DOMParser conditional

// Export for ESM and also assign to global for tests
(globalThis as any).testUtils = testUtils;
export default testUtils;
