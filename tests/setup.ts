/**
 * Test setup - Mock Zotero global variables for unit testing.
 */

// Mock store for preferences
const prefStore: Record<string, any> = {
  "extensions.zotero.zoteroclaw.ai.provider": "openai",
  "extensions.zotero.zoteroclaw.ai.openai.apiKey": "test-key",
  "extensions.zotero.zoteroclaw.ai.openai.model": "gpt-4o",
  "extensions.zotero.zoteroclaw.ai.openai.baseUrl": "https://api.openai.com/v1",
  "extensions.zotero.zoteroclaw.ai.claude.apiKey": "",
  "extensions.zotero.zoteroclaw.ai.claude.model": "claude-sonnet-4-20250514",
  "extensions.zotero.zoteroclaw.ai.claude.baseUrl": "https://api.anthropic.com",
  "extensions.zotero.zoteroclaw.ai.zhipu.apiKey": "",
  "extensions.zotero.zoteroclaw.ai.zhipu.model": "glm-4",
  "extensions.zotero.zoteroclaw.ai.zhipu.baseUrl": "https://open.bigmodel.cn/api/paas/v4",
  "extensions.zotero.zoteroclaw.ai.local.baseUrl": "http://localhost:11434",
  "extensions.zotero.zoteroclaw.ai.local.model": "llama3",
  "extensions.zotero.zoteroclaw.ai.temperature": 0.7,
  "extensions.zotero.zoteroclaw.ai.maxTokens": 4096,
  "extensions.zotero.zoteroclaw.ai.maxIterations": 10,
  "extensions.zotero.zoteroclaw.soul.active": "default",
  "extensions.zotero.zoteroclaw.channel.chat.enabled": true,
  "extensions.zotero.zoteroclaw.channel.telegram.enabled": false,
  "extensions.zotero.zoteroclaw.channel.telegram.botToken": "",
  "extensions.zotero.zoteroclaw.channel.telegram.chatId": "",
  "extensions.zotero.zoteroclaw.channel.wecom.enabled": false,
  "extensions.zotero.zoteroclaw.channel.wecom.webhookUrl": "",
  "extensions.zotero.zoteroclaw.channel.discord.enabled": false,
  "extensions.zotero.zoteroclaw.channel.discord.botToken": "",
  "extensions.zotero.zoteroclaw.channel.discord.channelId": "",
  "extensions.zotero.zoteroclaw.channel.slack.enabled": false,
  "extensions.zotero.zoteroclaw.channel.slack.botToken": "",
  "extensions.zotero.zoteroclaw.channel.slack.channelId": "",
  "extensions.zotero.zoteroclaw.mcp.enabled": false,
  "extensions.zotero.zoteroclaw.mcp.port": 45823,
  "extensions.zotero.zoteroclaw.advanced.debugLog": true,
  "extensions.zotero.zoteroclaw.advanced.timeout": 30000,
  // Chat window preferences
  "extensions.zotero.zoteroclaw.chat.window.rememberPosition": true,
  "extensions.zotero.zoteroclaw.chat.window.defaultX": 100,
  "extensions.zotero.zoteroclaw.chat.window.defaultY": 100,
  "extensions.zotero.zoteroclaw.chat.window.defaultWidth": 800,
  "extensions.zotero.zoteroclaw.chat.window.defaultHeight": 600,
  "extensions.zotero.zoteroclaw.chat.window.showSidebar": true,
  "extensions.zotero.zoteroclaw.chat.history.maxSessions": 100,
  "extensions.zotero.zoteroclaw.chat.history.maxMessages": 50,
  "extensions.zotero.zoteroclaw.chat.shortcuts.openChat": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.newChat": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.search": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.clear": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.export": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.toggleSidebar": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.focusInput": "",
  "extensions.zotero.zoteroclaw.chat.shortcuts.switchSoul": "",
};

// Mock Zotero global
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
name: Claw Assistant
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
    memoryEntries: new Map<string, any>(), // For zotero_claw_memory table
  },
  DB: {
    query: (sql: string, params?: any[]): any[] => {
      const db = (Zotero as any)._dbStore;
      // Simple mock SQL parser for tests
      if (sql.includes("INSERT INTO zotero_claw_chat_sessions")) {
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
      if (sql.includes("INSERT INTO zotero_claw_chat_messages")) {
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
        if (sql.includes("zotero_claw_chat_sessions")) {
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
      if (sql.includes("COUNT(*)")) {
        // GROUP BY soul_id for sessions
        if (sql.includes("zotero_claw_chat_sessions") && sql.includes("GROUP BY soul_id")) {
          const grouped: Record<string, number> = {};
          for (const s of db.sessions.values()) {
            const soulId = (s as any).soul_id;
            grouped[soulId] = (grouped[soulId] || 0) + 1;
          }
          return Object.entries(grouped).map(([soul_id, count]) => ({ soul_id, count }));
        }
        // GROUP BY soul_id for messages
        if (sql.includes("zotero_claw_chat_messages") && sql.includes("GROUP BY soul_id")) {
          const grouped: Record<string, number> = {};
          for (const m of db.messages.values()) {
            const soulId = (m as any).soul_id;
            grouped[soulId] = (grouped[soulId] || 0) + 1;
          }
          return Object.entries(grouped).map(([soul_id, count]) => ({ soul_id, count }));
        }
        // WHERE session_id = ? (message count for a session)
        if (sql.includes("zotero_claw_chat_messages") && sql.includes("WHERE session_id = ?")) {
          const sessionId = params?.[0];
          const count = Array.from(db.messages.values())
            .filter((m: any) => m.session_id === sessionId).length;
          return [{ count }];
        }
        return [{ count: 0 }];
      }
      // Generic SELECT for sessions (must come after COUNT(*) and MIN/MAX)
      if (sql.includes("SELECT") && sql.includes("zotero_claw_chat_sessions")) {
        let results = Array.from(db.sessions.values());
        // Handle WHERE soul_id = ?
        if (sql.includes("WHERE soul_id = ?") && params?.length > 0) {
          results = results.filter((s: any) => s.soul_id === params[0]);
        }
        // Handle WHERE id = ?
        if (sql.includes("WHERE id = ?") && params?.length > 0) {
          results = results.filter((s: any) => s.id === params[0]);
        }
        // Handle ORDER BY pinned DESC, updated_at DESC
        if (sql.includes("ORDER BY pinned DESC, updated_at DESC")) {
          results.sort((a: any, b: any) => {
            if (a.pinned !== b.pinned) return b.pinned - a.pinned;
            return b.updated_at - a.updated_at;
          });
        }
        return results;
      }
      if (sql.includes("SELECT") && sql.includes("zotero_claw_chat_messages")) {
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
      if (sql.includes("UPDATE") && sql.includes("zotero_claw_chat_sessions")) {
        // UPDATE zotero_claw_chat_sessions SET title = ?, updated_at = ? WHERE id = ?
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
      if (sql.includes("DELETE") && sql.includes("zotero_claw_chat_sessions")) {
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
      if (sql.includes("DELETE") && sql.includes("zotero_claw_chat_messages")) {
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
      // Handle zotero_claw_memory table operations
      if (sql.includes("CREATE TABLE IF NOT EXISTS zotero_claw_memory")) {
        return [];
      }
      if (sql.includes("CREATE INDEX IF NOT EXISTS idx_claw_memory_soul_tier")) {
        return [];
      }
      if (sql.includes("INSERT OR REPLACE INTO zotero_claw_memory")) {
        const id = params?.[0];
        db.memoryEntries.set(id, {
          id: params?.[0],
          soul_id: params?.[1],
          tier: params?.[2],
          key: params?.[3],
          content: params?.[4],
          timestamp: params?.[5] || Date.now(),
          updated_at: params?.[6] || Date.now(),
        });
        return [];
      }
      if (sql.includes("SELECT * FROM zotero_claw_memory")) {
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
        }
        // Handle WHERE id = ? (separate case, not combined with soul_id)
        else if (sql.includes("WHERE id = ?")) {
          const id = params?.[paramIndex];
          results = results.filter((e: any) => e.id === id);
          paramIndex++;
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
      if (sql.includes("UPDATE zotero_claw_memory SET")) {
        if (sql.includes("WHERE id = ?")) {
          const id = params?.[3];
          const entry = db.memoryEntries.get(id);
          if (entry) {
            (entry as any).content = params?.[0];
            (entry as any).key = params?.[1];
            (entry as any).updated_at = params?.[2];
          }
        }
        return [];
      }
      if (sql.includes("DELETE FROM zotero_claw_memory WHERE id = ?")) {
        db.memoryEntries.delete(params?.[0]);
        return [];
      }
      if (sql.includes("DELETE FROM zotero_claw_memory WHERE soul_id = ?")) {
        const soulId = params?.[0];
        for (const [id, entry] of db.memoryEntries.entries()) {
          if ((entry as any).soul_id === soulId) {
            db.memoryEntries.delete(id);
          }
        }
        return [];
      }
      if (sql.includes("SELECT soul_id, tier, COUNT(*) as count FROM zotero_claw_memory GROUP BY soul_id, tier")) {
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
      if (sql.includes("DELETE FROM zotero_claw_memory")) {
        db.memoryEntries.clear();
        return [];
      }
      // Handle zotero_claw_souls table operations
      if (sql.includes("CREATE TABLE IF NOT EXISTS zotero_claw_souls")) {
        return [];
      }
      return [];
    },
    queryAsync: async (sql: string, params?: any[]): Promise<any[]> => {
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
  Collections: {
    getAll: (): any[] => [],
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
  getMainWindows: (): any[] => [],
  isMac: false,
};

// Mock Services
(globalThis as any).Services = {
  io: {
    newURI: (spec: string) => ({ spec }),
  },
  scriptloader: {
    loadSubScript: () => {},
  },
};

// Mock Components
const mockWindowMediator = {
  getMostRecentWindow: (): any => ({
    open: (url: string, name: string, features: string): any => {
      // Create mock iframe with contentDocument
      const mockIframe: any = {
        id: "zoteroclaw-chat-iframe",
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
            if (id === "zoteroclaw-chat-container") {
              return {
                id: "zoteroclaw-chat-container",
                classList: { add: () => {}, remove: () => {}, toggle: () => true, contains: () => false },
                querySelector: (selector: string): any => {
                  if (selector === "#zoteroclaw-chat-window") return null;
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
        title: "Claw Chat",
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
          if (id === "zoteroclaw-chat-iframe") return iframe;
          if (id === "zoteroclaw-chat-container") {
            return {
              id: "zoteroclaw-chat-container",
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

// Mock rootURI and addon
(globalThis as any).rootURI = "chrome://zoteroclaw/content/";
(globalThis as any).__env__ = "test";

// Mock DOMParser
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
      addonName: "Zotero Claw",
      addonID: "zoteroclaw@claw.dev",
      addonRef: "zoteroclaw",
      addonInstance: "ZoteroClaw",
      prefsPrefix: "extensions.zotero.zoteroclaw",
    },
    env: "test" as const,
    initialized: false,
    ztoolkit: (globalThis as any).ztoolkit,
  },
  hooks: {},
  api: {},
};

// Mock Zotero global instance
(Zotero as any).ZoteroClaw = (globalThis as any).addon;

// Test utilities
const testUtils = {
  // Reset all test stores
  resetStores: () => {
    (Zotero as any)._dbStore.sessions.clear();
    (Zotero as any)._dbStore.messages.clear();
    (Zotero as any)._dbStore.memory.clear();
    (Zotero as any)._dbStore.souls.clear();
    (Zotero as any)._dbStore.memoryEntries.clear();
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

// Export for ESM and also assign to global for tests
(globalThis as any).testUtils = testUtils;
export default testUtils;
