/**
 * Chat history persistent storage using Zotero.DB.
 *
 * Thin facade that delegates to per-concern submodules under ./chat/.
 * Kept as a class + singleton for backward compatibility — all existing
 * callers use `chatHistoryStore.<method>()` and must continue to work
 * unchanged. New logic should live in a submodule, not here.
 *
 * Submodule layout:
 *   chat/types.ts          — Row interfaces, row→domain mappers, helpers
 *   chat/SessionRepo.ts    — session CRUD, pin, title, timestamp
 *   chat/MessageRepo.ts    — message CRUD, getMessages, getMessagesAround
 *   chat/ChatSearch.ts     — search (messages / sessions / advanced / snippets)
 *   chat/TitleGenerator.ts — AI-driven session title generation
 *   chat/ChatStats.ts      — aggregate statistics
 *   chat/ChatExport.ts     — export / import (json / md / txt / html)
 *   chat/ChatCleanup.ts    — deleteSession / clearSoulHistory / clearAllHistory
 */

import type {
  ChatMessage,
  ChatSession,
  ChatSessionContext,
  ChatHistoryStats,
  ExportFormat,
  SessionSearchResult,
} from "../../types/chat";

import * as SessionRepo from "./chat/SessionRepo";
import * as MessageRepo from "./chat/MessageRepo";
import * as ChatSearch from "./chat/ChatSearch";
import * as ChatStats from "./chat/ChatStats";
import * as ChatExport from "./chat/ChatExport";
import * as ChatCleanup from "./chat/ChatCleanup";
import { generateSessionTitle } from "./chat/TitleGenerator";

class ChatHistoryStore {
  private initialized = false;
  private static readonly SCHEMA_VERSION = 3;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    try {
      await Zotero.DB.executeTransaction(async () => {
        // Schema-version tracking table (shared across stores by name key)
        await Zotero.DB.queryAsync(
          `CREATE TABLE IF NOT EXISTS leadero_schema_versions (name TEXT PRIMARY KEY, version INTEGER NOT NULL)`,
        );

        const versionRows = await Zotero.DB.queryAsync(
          "SELECT version FROM leadero_schema_versions WHERE name = ?",
          ["chatHistory"],
        );
        const currentVersion = (((versionRows as unknown[]))[0] as any)?.version ?? 0;

        // CREATE TABLE IF NOT EXISTS keeps the full column set; for tables
        // created by older plugin versions the missing columns are added below.
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_chat_sessions (
            id TEXT PRIMARY KEY,
            soul_id TEXT NOT NULL,
            title TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            message_count INTEGER DEFAULT 0,
            pinned INTEGER DEFAULT 0,
            context TEXT,
            summary TEXT
          )
        `);

        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS leadero_chat_messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES leadero_chat_sessions(id) ON DELETE CASCADE,
            soul_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            metadata TEXT,
            timestamp INTEGER NOT NULL,
            created_at INTEGER NOT NULL
          )
        `);

        // Migration: v1 → v2 — add summary column
        if (currentVersion < 2) {
          const cols = await Zotero.DB.queryAsync(
            "PRAGMA table_info(leadero_chat_sessions)",
          );
          const colNames = new Set((cols as unknown[]).map((c: any) => c.name));
          if (!colNames.has("summary")) {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_chat_sessions ADD COLUMN summary TEXT",
            );
          }
        }

        // Migration: v2 → v3 — FTS5 full-text index on message content.
        // Replaces the former O(N) `content LIKE '%query%'` table scans with
        // an indexed MATCH query. Uses the 'trigram' tokenizer so substring
        // matching (including CJK, which has no word boundaries) behaves like
        // the old LIKE '%query%' — a strict superset of word-boundary matching.
        if (currentVersion < 3) {
          try {
            await Zotero.DB.queryAsync(`
              CREATE VIRTUAL TABLE IF NOT EXISTS leadero_chat_messages_fts
              USING fts5(content, content='leadero_chat_messages', content_rowid='rowid', tokenize='trigram')
            `);
            // Triggers keep the FTS index in sync with the base table.
            // (ON DELETE CASCADE on the base table does not touch the FTS table.)
            await Zotero.DB.queryAsync(`
              CREATE TRIGGER IF NOT EXISTS leadero_fts_ai AFTER INSERT ON leadero_chat_messages BEGIN
                INSERT INTO leadero_chat_messages_fts(rowid, content) VALUES (new.rowid, new.content);
              END
            `);
            await Zotero.DB.queryAsync(`
              CREATE TRIGGER IF NOT EXISTS leadero_fts_ad AFTER DELETE ON leadero_chat_messages BEGIN
                INSERT INTO leadero_chat_messages_fts(leadero_chat_messages_fts, rowid, content)
                  VALUES ('delete', old.rowid, old.content);
              END
            `);
            await Zotero.DB.queryAsync(`
              CREATE TRIGGER IF NOT EXISTS leadero_fts_au AFTER UPDATE ON leadero_chat_messages BEGIN
                INSERT INTO leadero_chat_messages_fts(leadero_chat_messages_fts, rowid, content)
                  VALUES ('delete', old.rowid, old.content);
                INSERT INTO leadero_chat_messages_fts(rowid, content) VALUES (new.rowid, new.content);
              END
            `);
            // Backfill: index all pre-existing rows that predate the FTS table.
            await Zotero.DB.queryAsync(`
              INSERT INTO leadero_chat_messages_fts(rowid, content)
              SELECT rowid, content FROM leadero_chat_messages
              WHERE rowid NOT IN (SELECT rowid FROM leadero_chat_messages_fts)
            `);
          } catch (e) {
            // FTS5 / trigram may be unavailable on very old SQLite builds.
            // Fall back silently to the LIKE path (searchMessages checks ftsReady).
            Zotero.debug(`[Leadero] FTS5 setup skipped (non-fatal): ${e}`);
          }

          // JSON expression indexes on session.context, replacing the former
          // `context LIKE '%"itemId":N%'` full-table scans (findLatestSessionByItemId,
          // removeItemFromContext) with indexed json_extract lookups.
          try {
            await Zotero.DB.queryAsync(`
              CREATE INDEX IF NOT EXISTS idx_chat_sessions_context_itemId
              ON leadero_chat_sessions(json_extract(context, '$.itemId'))
            `);
            await Zotero.DB.queryAsync(`
              CREATE INDEX IF NOT EXISTS idx_chat_sessions_context_paperItemId
              ON leadero_chat_sessions(json_extract(context, '$.paperItemId'))
            `);
          } catch (e) {
            // Expression indexes require SQLite ≥ 3.9.0; silently skip on older builds
            // (queries fall back to LIKE which remains correct, just slower).
            Zotero.debug(`[Leadero] context JSON index skipped (non-fatal): ${e}`);
          }
        }

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_messages_session
          ON leadero_chat_messages (session_id, timestamp)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_sessions_soul
          ON leadero_chat_sessions (soul_id, updated_at DESC)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_messages_soul
          ON leadero_chat_messages (soul_id, timestamp)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_sessions_pinned
          ON leadero_chat_sessions (pinned DESC, updated_at DESC)
        `);

        await Zotero.DB.queryAsync(
          "INSERT OR REPLACE INTO leadero_schema_versions (name, version) VALUES (?, ?)",
          ["chatHistory", ChatHistoryStore.SCHEMA_VERSION],
        );
      });

      this.initialized = true;
    } catch (e) {
      Zotero.debug("[Leadero] ChatHistoryStore initialize error: " + e);
      throw e;
    }
  }

  /** Whether the FTS5 message-content index is available for MATCH queries.
   *  False on SQLite builds without FTS5/trigram, in which case searchMessages
   *  falls back to the LIKE scan. */
  private _ftsReady: boolean | null = null;
  async ftsReady(): Promise<boolean> {
    if (this._ftsReady !== null) return this._ftsReady;
    try {
      const rows = await Zotero.DB.queryAsync(
        `SELECT name FROM sqlite_master WHERE type='table' AND name='leadero_chat_messages_fts'`,
      );
      this._ftsReady = !!(rows && rows.length > 0);
    } catch (e) {
      Zotero.debug("[Leadero] src\core\memory\ChatHistoryStore: " + e);
      this._ftsReady = false;
    }
    return this._ftsReady;
  }

  // ==================== Session Operations ====================

  async findLatestSessionByItemId(
    itemId: number,
    soulId?: string,
  ): Promise<ChatSession | null> {
    return SessionRepo.findLatestSessionByItemId(itemId, soulId);
  }

  async createSession(
    soulId: string,
    title?: string,
    context?: ChatSessionContext,
    id?: string,
  ): Promise<ChatSession> {
    return SessionRepo.createSession(soulId, title, context, id);
  }

  async getSession(id: string): Promise<ChatSession | null> {
    return SessionRepo.getSession(id);
  }

  async listSessions(soulId?: string): Promise<ChatSession[]> {
    return SessionRepo.listSessions(soulId);
  }

  /** Paginated listing for the UI (returns one page + total count). */
  async listSessionsPaged(
    soulId?: string,
    opts?: { limit?: number; offset?: number },
  ): Promise<{ items: ChatSession[]; total: number }> {
    return SessionRepo.listSessionsPaged(soulId, opts);
  }

  async updateSessionTitle(id: string, title: string): Promise<void> {
    return SessionRepo.updateSessionTitle(id, title);
  }

  async updateSessionSummary(id: string, summary: string): Promise<void> {
    return SessionRepo.updateSessionSummary(id, summary);
  }

  /**
   * Auto-generate a concise session title based on conversation content.
   * Delegates to the chat model. Returns null on any failure or when the
   * session already has a custom title.
   */
  async generateSessionTitle(sessionId: string): Promise<string | null> {
    return generateSessionTitle(sessionId, {
      getSession: (id) => this.getSession(id),
      getMessages: (id, limit) => this.getMessages(id, limit),
      updateSessionTitle: (id, title) => this.updateSessionTitle(id, title),
    });
  }

  /** Check if a session title is the auto-generated default */
  isDefaultTitle(title: string): boolean {
    return (
      title.startsWith("Chat ") ||
      title.startsWith("对话 ") ||
      title.startsWith("對話 ")
    );
  }

  async updateSessionContext(
    id: string,
    partial: Record<string, any>,
  ): Promise<void> {
    return SessionRepo.updateSessionContext(id, partial, (sid) =>
      this.getSession(sid),
    );
  }

  async toggleSessionPin(id: string): Promise<boolean> {
    return SessionRepo.toggleSessionPin(id, (sid) => this.getSession(sid));
  }

  async pinSession(id: string, pinned: boolean): Promise<void> {
    return SessionRepo.pinSession(id, pinned);
  }

  async deleteSession(id: string): Promise<void> {
    return ChatCleanup.deleteSession(id);
  }

  async updateSessionTimestamp(id: string): Promise<void> {
    return SessionRepo.updateSessionTimestamp(id);
  }

  // ==================== Message Operations ====================

  async addMessage(
    sessionId: string,
    soulId: string,
    role: "user" | "assistant" | "system" | "error",
    content: string,
    metadata?: any,
  ): Promise<ChatMessage> {
    return MessageRepo.addMessage(
      sessionId,
      soulId,
      role,
      content,
      metadata,
      (sid) => this.updateSessionTimestamp(sid),
    );
  }

  async getMessages(
    sessionId: string,
    limit: number = 50,
  ): Promise<ChatMessage[]> {
    return MessageRepo.getMessages(sessionId, limit);
  }

  async getMessage(id: string): Promise<ChatMessage | null> {
    return MessageRepo.getMessage(id);
  }

  async getMessagesAround(
    sessionId: string,
    centerTimestamp: number,
    beforeCount: number = 3,
    afterCount: number = 3,
  ): Promise<{
    before: ChatMessage[];
    center: ChatMessage | null;
    after: ChatMessage[];
  }> {
    return MessageRepo.getMessagesAround(
      sessionId,
      centerTimestamp,
      beforeCount,
      afterCount,
    );
  }

  async searchMessages(
    query: string,
    soulId?: string,
    limit: number = 50,
  ): Promise<ChatMessage[]> {
    return ChatSearch.searchMessages(query, soulId, limit);
  }

  async searchMessagesAdvanced(options: {
    query: string;
    soulId?: string;
    sessionId?: string;
    role?: "user" | "assistant" | "system" | "error";
    startTime?: number;
    endTime?: number;
    limit?: number;
  }): Promise<ChatMessage[]> {
    return ChatSearch.searchMessagesAdvanced(options);
  }

  async searchSessions(
    query: string,
    soulId?: string,
  ): Promise<ChatSession[]> {
    return ChatSearch.searchSessions(query, soulId);
  }

  async searchSessionsWithSnippets(
    query: string,
    soulId?: string,
  ): Promise<SessionSearchResult[]> {
    return ChatSearch.searchSessionsWithSnippets(query, soulId);
  }

  async deleteMessage(id: string): Promise<void> {
    return MessageRepo.deleteMessage(
      id,
      (mid) => this.getMessage(mid),
      (sid) => this.updateSessionTimestamp(sid),
    );
  }

  async updateMessage(
    id: string,
    newContent: string,
  ): Promise<ChatMessage | null> {
    return MessageRepo.updateMessage(
      id,
      newContent,
      (mid) => this.getMessage(mid),
      (sid) => this.updateSessionTimestamp(sid),
    );
  }

  async clearSessionMessages(sessionId: string): Promise<void> {
    return MessageRepo.clearSessionMessages(sessionId, (sid) =>
      this.updateSessionTimestamp(sid),
    );
  }

  async deleteMessagesFrom(
    sessionId: string,
    messageId: string,
  ): Promise<void> {
    return MessageRepo.deleteMessagesFrom(sessionId, messageId, (sid) =>
      this.updateSessionTimestamp(sid),
    );
  }

  // ==================== Statistics ====================

  async getStats(): Promise<ChatHistoryStats> {
    return ChatStats.getStats();
  }

  // ==================== Export / Import ====================

  async exportSession(
    sessionId: string,
    format: ExportFormat,
  ): Promise<string> {
    return ChatExport.exportSession(sessionId, format, {
      getSession: (id) => this.getSession(id),
      getMessages: (id, limit) => this.getMessages(id, limit),
      listSessions: (soulId) => this.listSessions(soulId),
    });
  }

  async exportAllSessions(
    soulId: string,
    format: ExportFormat = "json",
  ): Promise<string> {
    return ChatExport.exportAllSessions(soulId, format, {
      getSession: (id) => this.getSession(id),
      getMessages: (id, limit) => this.getMessages(id, limit),
      listSessions: (s) => this.listSessions(s),
    });
  }

  async importSessions(jsonString: string): Promise<number> {
    return ChatExport.importSessions(jsonString);
  }

  // ==================== Cleanup ====================

  async clearSoulHistory(soulId: string): Promise<void> {
    return ChatCleanup.clearSoulHistory(soulId);
  }

  async clearAllHistory(): Promise<void> {
    return ChatCleanup.clearAllHistory();
  }

  /**
   * Remove given item IDs from all chat session context JSON.
   * Called by item-delete cleanup. See SessionRepo.removeItemFromContext.
   */
  async removeItemFromContext(itemIds: number[]): Promise<void> {
    return SessionRepo.removeItemFromContext(itemIds);
  }

  /**
   * Remove given collection IDs from all chat session context JSON.
   * Called by collection-delete cleanup.
   */
  async removeCollectionFromContext(collectionIds: number[]): Promise<void> {
    return SessionRepo.removeCollectionFromContext(collectionIds);
  }
}

const chatHistoryStore = new ChatHistoryStore();

export default chatHistoryStore;
export { ChatHistoryStore };
