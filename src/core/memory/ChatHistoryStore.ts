/**
 * Chat history persistent storage using Zotero.DB.
 * Manages chat sessions and messages with full CRUD operations.
 */

import type {
  ChatMessage,
  ChatSession,
  ChatSessionContext,
  ChatHistoryStats,
  ExportFormat,
  SessionSearchResult,
} from "../../types/chat";
import undoStore from "../agent/UndoStore";
import { escapeHtml } from "../../utils/escapeHtml";

interface ChatSessionRow {
  id: string;
  soul_id: string;
  title: string;
  created_at: number;
  updated_at: number;
  message_count: number;
  pinned: number;
  context: string | null;
  summary: string | null;
}

interface ChatMessageRow {
  id: string;
  session_id: string;
  soul_id: string;
  role: string;
  content: string;
  metadata: string | null;
  timestamp: number;
  created_at: number;
}

class ChatHistoryStore {
  private initialized = false;
  private static readonly SCHEMA_VERSION = 2;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion = Zotero.Prefs.get("extensions.zotero.leadero.chatSchemaVersion", true) as number || 0;
    if (currentVersion < ChatHistoryStore.SCHEMA_VERSION) {
      // Migration: v1 → v2 — add summary column
      if (currentVersion < 2) {
        try {
          const columns = (await Zotero.DB.queryAsync(
            "PRAGMA table_info(leadero_chat_sessions)"
          )) as Array<{ name: string }>;
          const hasSummary = columns.some(c => c.name === "summary");
          if (!hasSummary) {
            await Zotero.DB.queryAsync(
              "ALTER TABLE leadero_chat_sessions ADD COLUMN summary TEXT"
            );
          }
        } catch {
          // Column may already exist from a prior partial migration
        }
      }
    }

    await Zotero.DB.executeTransaction(async () => {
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
    });

    this.initialized = true;
    Zotero.Prefs.set("extensions.zotero.leadero.chatSchemaVersion", ChatHistoryStore.SCHEMA_VERSION, true);
  }

  // ==================== Session Operations ====================

  /**
   * Find the most recent session associated with a specific PDF item.
   * Context is stored as JSON; uses LIKE for SQLite compatibility.
   */
  async findLatestSessionByItemId(itemId: number, soulId?: string): Promise<ChatSession | null> {
    const likePattern = `%"itemId":${itemId}%`;
    let sql = `SELECT s.*,
      (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
       WHERE m.session_id = s.id
       ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
      FROM leadero_chat_sessions s
      WHERE s.context LIKE ?`;
    const params: any[] = [likePattern];

    if (soulId) {
      sql += ` AND soul_id = ?`;
      params.push(soulId);
    }
    sql += ` ORDER BY updated_at DESC LIMIT 1`;

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
    if (!rows || rows.length === 0) return null;
    return this.rowToSession(rows[0]);
  }

  async createSession(
    soulId: string,
    title?: string,
    context?: ChatSessionContext,
    id?: string
  ): Promise<ChatSession> {
    const sessionId = id || `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();

    // Generate default title if not provided
    const sessionTitle = title || this.generateDefaultTitle();

    await Zotero.DB.queryAsync(
      `INSERT INTO leadero_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        sessionId,
        soulId,
        sessionTitle,
        now,
        now,
        0,
        0,
        context ? JSON.stringify(context) : null,
      ]
    );

    return {
      id: sessionId,
      soulId,
      title: sessionTitle,
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      pinned: false,
      context,
    };
  }

  async getSession(id: string): Promise<ChatSession | null> {
    const rows = (await Zotero.DB.queryAsync(
      `SELECT s.*,
        (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
         WHERE m.session_id = s.id
         ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
       FROM leadero_chat_sessions s WHERE s.id = ?`,
      [id]
    )) as ChatSessionRow[];

    if (!rows || rows.length === 0) return null;
    return this.rowToSession(rows[0]);
  }

  async listSessions(soulId?: string): Promise<ChatSession[]> {
    let sql = `SELECT s.*,
      (SELECT SUBSTR(m.content, 1, 80) FROM leadero_chat_messages m
       WHERE m.session_id = s.id
       ORDER BY m.timestamp DESC LIMIT 1) as last_message_content
      FROM leadero_chat_sessions s`;
    const params: any[] = [];

    if (soulId) {
      sql += " WHERE s.soul_id = ?";
      params.push(soulId);
    }

    sql += " ORDER BY s.pinned DESC, s.updated_at DESC LIMIT 200";

    const rows = (await Zotero.DB.queryAsync(sql, params)) as any[];
    return (rows || []).map((r) => this.rowToSession(r));
  }

  async updateSessionTitle(id: string, title: string): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      "UPDATE leadero_chat_sessions SET title = ?, updated_at = ? WHERE id = ?",
      [title, now, id]
    );
  }

  async updateSessionSummary(id: string, summary: string): Promise<void> {
    await Zotero.DB.queryAsync(
      "UPDATE leadero_chat_sessions SET summary = ? WHERE id = ?",
      [summary, id]
    );
  }

  /**
   * Auto-generate a concise session title based on conversation content.
   * Uses the first 5 user+assistant messages (or first 2000 chars) with the chat model.
   * Returns the generated title, or null on failure.
   */
  async generateSessionTitle(sessionId: string): Promise<string | null> {
    try {
      const session = await this.getSession(sessionId);
      if (!session) return null;

      // Skip if title was already customized (doesn't match default pattern)
      if (!session.title.startsWith("Chat ")) return null;

      const messages = await this.getMessages(sessionId, 10);
      const exchangeMessages = messages.filter(
        (m) => m.role === "user" || m.role === "assistant"
      );

      if (exchangeMessages.length < 6) return null;

      // Build conversation summary: first 6 messages or 2000 chars
      let totalChars = 0;
      const MAX_CHARS = 2000;
      const MAX_MESSAGES = 6;
      const parts: string[] = [];
      for (const m of exchangeMessages) {
        if (parts.length >= MAX_MESSAGES) break;
        const text = m.content.slice(0, 500);
        if (totalChars + text.length > MAX_CHARS) break;
        parts.push(`${m.role}: ${text}`);
        totalChars += text.length;
      }

      if (parts.length < 1) return null;

      const conversation = parts.join("\n");

      // Use chat model for title generation
      const { default: AIProviderRegistry } = await import("../ai/AIProviderRegistry");
      const { default: RequestQueue } = await import("../ai/RequestQueue");

      const provider = AIProviderRegistry.getProviderForFeature("chat");
      if (!provider) return null;

      const response = await RequestQueue.enqueue(() =>
        provider.execute({
          messages: [
            {
              role: "user",
              content:
                `Generate a concise title for this chat session. Rules:\n` +
                `- Maximum 30 characters\n` +
                `- Use the same language as the conversation\n` +
                `- No quotes, no punctuation at the end\n` +
                `- Just output the title, nothing else\n\n` +
                `Conversation:\n${conversation}`,
            },
          ],
        }),
      );

      let title = (response.content || "").trim();
      // Clean up: remove surrounding quotes if present
      if (title.startsWith('"') && title.endsWith('"')) title = title.slice(1, -1);
      if (title.startsWith("'") && title.endsWith("'")) title = title.slice(1, -1);
      // Truncate to 30 chars
      if (title.length > 30) title = title.slice(0, 27) + "...";

      if (!title || title.length < 2) return null;

      // Update in DB
      await this.updateSessionTitle(sessionId, title);
      return title;
    } catch {
      return null;
    }
  }

  /** Check if a session title is the auto-generated default */
  isDefaultTitle(title: string): boolean {
    return title.startsWith("Chat ") || title.startsWith("对话 ") || title.startsWith("對話 ");
  }

  async updateSessionContext(id: string, partial: Record<string, any>): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      const session = await this.getSession(id);
      if (!session) return;
      const updated = { ...(session.context || {}), ...partial };
      const now = Date.now();
      await Zotero.DB.queryAsync(
        "UPDATE leadero_chat_sessions SET context = ?, updated_at = ? WHERE id = ?",
        [JSON.stringify(updated), now, id]
      );
    });
  }

  async toggleSessionPin(id: string): Promise<boolean> {
    let newPinnedState = false;
    await Zotero.DB.executeTransaction(async () => {
      const session = await this.getSession(id);
      if (!session) return;
      newPinnedState = !session.pinned;
      const now = Date.now();
      await Zotero.DB.queryAsync(
        "UPDATE leadero_chat_sessions SET pinned = ?, updated_at = ? WHERE id = ?",
        [newPinnedState ? 1 : 0, now, id]
      );
    });
    return newPinnedState;
  }

  async pinSession(id: string, pinned: boolean): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      "UPDATE leadero_chat_sessions SET pinned = ?, updated_at = ? WHERE id = ?",
      [pinned ? 1 : 0, now, id]
    );
  }

  async deleteSession(id: string): Promise<void> {
    // Clear undo stack for this session to prevent memory leak
    undoStore.clear(id);

    await this.ensureRelatedTables();

    await Zotero.DB.executeTransaction(async () => {
      // Delete from related tables that reference this session
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_agent_permissions WHERE leader_session_id = ?",
        [id]
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_agent_sessions WHERE leader_session_id = ?",
        [id]
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_experience_log WHERE session_id = ?",
        [id]
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_reflections WHERE session_id = ?",
        [id]
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_memory WHERE tier = 'summary' AND key = ?",
        [id]
      );

      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_chat_messages WHERE session_id = ?",
        [id]
      );

      // Clean up token usage records for this session
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_token_usage WHERE session_id = ?",
        [id]
      );

      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_chat_sessions WHERE id = ?",
        [id]
      );
    });
  }

  async updateSessionTimestamp(id: string): Promise<void> {
    const now = Date.now();

    // Count messages for this session
    const countRows = (await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM leadero_chat_messages WHERE session_id = ?",
      [id]
    )) as Array<{ count: number }>;

    const messageCount = countRows[0]?.count || 0;

    await Zotero.DB.queryAsync(
      "UPDATE leadero_chat_sessions SET updated_at = ?, message_count = ? WHERE id = ?",
      [now, messageCount, id]
    );
  }

  // ==================== Message Operations ====================

  async addMessage(
    sessionId: string,
    soulId: string,
    role: "user" | "assistant" | "system" | "error",
    content: string,
    metadata?: any
  ): Promise<ChatMessage> {
    const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();

    // Sanitize malformed citation markers: [[itemId:non-digit]] → plain text
    if (role === "assistant") {
      content = content.replace(/\[\[itemId:([^\]\d][^\]]*)\]\]/g, "$1");
    }

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `INSERT INTO leadero_chat_messages
          (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          id,
          sessionId,
          soulId,
          role,
          content,
          metadata ? JSON.stringify(metadata) : null,
          now,
          now,
        ]
      );

      // Update session timestamp and message count
      await this.updateSessionTimestamp(sessionId);
    });

    return {
      id,
      sessionId,
      soulId,
      role,
      content,
      timestamp: now,
      metadata,
    };
  }

  async getMessages(
    sessionId: string,
    limit: number = 50
  ): Promise<ChatMessage[]> {
    let sql = "SELECT * FROM leadero_chat_messages WHERE session_id = ? ORDER BY timestamp ASC LIMIT ?";
    const params: any[] = [sessionId, limit];

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
    return (rows || []).map((r) => this.rowToMessage(r));
  }

  async getMessage(id: string): Promise<ChatMessage | null> {
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM leadero_chat_messages WHERE id = ?",
      [id]
    )) as ChatMessageRow[];

    if (!rows || rows.length === 0) return null;
    return this.rowToMessage(rows[0]);
  }

  /**
   * Get messages around a specific timestamp in a session.
   * Returns up to `beforeCount` messages before and `afterCount` messages after
   * the center timestamp, plus the center message itself if it exists.
   */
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
    const beforeSql = `
      SELECT * FROM leadero_chat_messages
      WHERE session_id = ? AND timestamp < ?
      ORDER BY timestamp DESC LIMIT ?
    `;
    const beforeRows = (await Zotero.DB.queryAsync(
      beforeSql, [sessionId, centerTimestamp, beforeCount],
    )) as ChatMessageRow[];

    const centerSql = `
      SELECT * FROM leadero_chat_messages
      WHERE session_id = ? AND timestamp = ?
      LIMIT 1
    `;
    const centerRows = (await Zotero.DB.queryAsync(
      centerSql, [sessionId, centerTimestamp],
    )) as ChatMessageRow[];
    const center = centerRows?.length > 0 ? this.rowToMessage(centerRows[0]) : null;

    const afterSql = `
      SELECT * FROM leadero_chat_messages
      WHERE session_id = ? AND timestamp > ?
      ORDER BY timestamp ASC LIMIT ?
    `;
    const afterRows = (await Zotero.DB.queryAsync(
      afterSql, [sessionId, centerTimestamp, afterCount],
    )) as ChatMessageRow[];

    return {
      before: (beforeRows || []).map(r => this.rowToMessage(r)).reverse(),
      center,
      after: (afterRows || []).map(r => this.rowToMessage(r)),
    };
  }

  async searchMessages(
    query: string,
    soulId?: string,
    limit: number = 50
  ): Promise<ChatMessage[]> {
    let sql = "SELECT * FROM leadero_chat_messages WHERE content LIKE ? ESCAPE '\\'";
    const escapedQuery = query
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    const params: any[] = [`%${escapedQuery}%`];

    if (soulId) {
      sql += " AND soul_id = ?";
      params.push(soulId);
    }

    sql += " ORDER BY timestamp DESC LIMIT ?";
    params.push(limit);

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
    return (rows || []).map((r) => this.rowToMessage(r));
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
    const {
      query,
      soulId,
      sessionId,
      role,
      startTime,
      endTime,
      limit = 50,
    } = options;

    let sql = "SELECT * FROM leadero_chat_messages WHERE 1=1";
    const params: any[] = [];

    if (query) {
      const escaped = query
        .replace(/\\/g, '\\\\')
        .replace(/%/g, '\\%')
        .replace(/_/g, '\\_');
      sql += " AND content LIKE ? ESCAPE '\\'";
      params.push(`%${escaped}%`);
    }

    if (soulId) {
      sql += " AND soul_id = ?";
      params.push(soulId);
    }

    if (sessionId) {
      sql += " AND session_id = ?";
      params.push(sessionId);
    }

    if (role) {
      sql += " AND role = ?";
      params.push(role);
    }

    if (startTime) {
      sql += " AND timestamp >= ?";
      params.push(startTime);
    }
    if (endTime) {
      sql += " AND timestamp <= ?";
      params.push(endTime);
    }

    sql += " ORDER BY timestamp DESC LIMIT ?";
    params.push(limit);

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
    return (rows || []).map((r) => this.rowToMessage(r));
  }

  async searchSessions(query: string, soulId?: string): Promise<ChatSession[]> {
    const escaped = query
      .replace(/\\/g, '\\\\')
      .replace(/%/g, '\\%')
      .replace(/_/g, '\\_');
    let sql = `
      SELECT DISTINCT s.*,
        (SELECT SUBSTR(m2.content, 1, 80) FROM leadero_chat_messages m2
         WHERE m2.session_id = s.id
         ORDER BY m2.timestamp DESC LIMIT 1) as last_message_content
      FROM leadero_chat_sessions s
      LEFT JOIN leadero_chat_messages m ON s.id = m.session_id
      WHERE (s.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\')
    `;
    const params: any[] = [`%${escaped}%`, `%${escaped}%`];

    if (soulId) {
      sql += " AND s.soul_id = ?";
      params.push(soulId);
    }

    sql += " ORDER BY s.updated_at DESC LIMIT 100";

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
    return (rows || []).map((r) => this.rowToSession(r));
  }

  /**
   * Full-text search across session titles AND message content.
   * Returns deduplicated sessions with a match snippet from the best message hit.
   */
  async searchSessionsWithSnippets(query: string, soulId?: string): Promise<SessionSearchResult[]> {
    const escaped = query
      .replace(/\\/g, "\\\\")
      .replace(/%/g, "\\%")
      .replace(/_/g, "\\_");

    // Use GROUP BY to get one match per session, fetching only 200 chars for snippet extraction
    let sql = `
      SELECT s.*,
        (SELECT SUBSTR(m2.content, 1, 80) FROM leadero_chat_messages m2
         WHERE m2.session_id = s.id
         ORDER BY m2.timestamp DESC LIMIT 1) as last_message_content,
        SUBSTR(m.content, 1, 200) AS match_content,
        m.role AS match_role,
        m.timestamp AS match_timestamp
      FROM leadero_chat_sessions s
      INNER JOIN leadero_chat_messages m ON s.id = m.session_id
      WHERE (s.title LIKE ? ESCAPE '\\' OR m.content LIKE ? ESCAPE '\\')
    `;
    const params: any[] = [`%${escaped}%`, `%${escaped}%`];

    if (soulId) {
      sql += " AND s.soul_id = ?";
      params.push(soulId);
    }

    sql += " GROUP BY s.id ORDER BY s.updated_at DESC LIMIT 100";

    const rows = (await Zotero.DB.queryAsync(sql, params)) as any[];
    if (!rows || rows.length === 0) return [];

    return rows.map((row: any) => ({
      session: this.rowToSession(row),
      matchSnippet: this.extractSnippet(row.match_content, query),
      matchRole: row.match_role || "user",
      matchTimestamp: row.match_timestamp || row.updated_at,
    }));
  }

  /** Extract a short snippet around the first occurrence of query in text. */
  private extractSnippet(text: string, query: string): string {
    if (!text) return "";
    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    const idx = lowerText.indexOf(lowerQuery);
    if (idx === -1) return text.slice(0, 120) + (text.length > 120 ? "..." : "");

    const start = Math.max(0, idx - 40);
    const end = Math.min(text.length, idx + query.length + 80);
    let snippet = "";
    if (start > 0) snippet += "...";
    snippet += text.slice(start, end);
    if (end < text.length) snippet += "...";
    return snippet;
  }

  async deleteMessage(id: string): Promise<void> {
    const message = await this.getMessage(id);
    if (!message) return;

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_chat_messages WHERE id = ?",
        [id]
      );

      // Update session timestamp and message count
      await this.updateSessionTimestamp(message.sessionId);
    });
  }

  async updateMessage(id: string, newContent: string): Promise<ChatMessage | null> {
    const message = await this.getMessage(id);
    if (!message) {
      return null;
    }

    const now = Date.now();

    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        `UPDATE leadero_chat_messages
         SET content = ?, timestamp = ?
         WHERE id = ?`,
        [newContent, now, id]
      );

      await this.updateSessionTimestamp(message.sessionId);
    });

    return {
      ...message,
      content: newContent,
      timestamp: now,
    };
  }

  async clearSessionMessages(sessionId: string): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_chat_messages WHERE session_id = ?",
        [sessionId]
      );

      await this.updateSessionTimestamp(sessionId);
    });
  }

  /**
   * Delete messages from a specific message onwards (inclusive)
   * This is used for message regeneration - deletes the target message
   * and all subsequent messages in the same session
   */
  async deleteMessagesFrom(sessionId: string, messageId: string): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      // Use id string comparison (IDs are time-sortable) + timestamp as tiebreaker
      // to avoid deleting extra messages when timestamps collide
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_chat_messages
         WHERE session_id = ? AND (
           timestamp > (SELECT timestamp FROM leadero_chat_messages WHERE id = ?)
           OR (timestamp = (SELECT timestamp FROM leadero_chat_messages WHERE id = ?) AND id >= ?)
         )`,
        [sessionId, messageId, messageId, messageId]
      );

      // Update session timestamp and message count
      await this.updateSessionTimestamp(sessionId);
    });
  }

  // ==================== Statistics ====================

  async getStats(): Promise<ChatHistoryStats> {
    const sessionRows = (await Zotero.DB.queryAsync(
      "SELECT soul_id, COUNT(*) as count FROM leadero_chat_sessions GROUP BY soul_id"
    )) as Array<{ soul_id: string; count: number }>;

    const messageRows = (await Zotero.DB.queryAsync(
      "SELECT soul_id, COUNT(*) as count FROM leadero_chat_messages GROUP BY soul_id"
    )) as Array<{ soul_id: string; count: number }>;

    const timeRange = (await Zotero.DB.queryAsync(
      "SELECT MIN(created_at) as oldest, MAX(created_at) as newest FROM leadero_chat_sessions"
    )) as Array<{ oldest: number; newest: number }>;

    const stats: ChatHistoryStats = {
      totalSessions: 0,
      totalMessages: 0,
      bySoul: {},
      oldestSession: timeRange[0]?.oldest || 0,
      newestSession: timeRange[0]?.newest || 0,
    };

    for (const row of sessionRows || []) {
      stats.totalSessions += row.count;
      if (!stats.bySoul[row.soul_id]) {
        stats.bySoul[row.soul_id] = { sessions: 0, messages: 0 };
      }
      stats.bySoul[row.soul_id].sessions = row.count;
    }

    for (const row of messageRows || []) {
      stats.totalMessages += row.count;
      if (!stats.bySoul[row.soul_id]) {
        stats.bySoul[row.soul_id] = { sessions: 0, messages: 0 };
      }
      stats.bySoul[row.soul_id].messages = row.count;
    }

    return stats;
  }

  // ==================== Export ====================

  async exportSession(sessionId: string, format: ExportFormat): Promise<string> {
    const session = await this.getSession(sessionId);
    if (!session) throw new Error(`Session not found: ${sessionId}`);

    const messages = await this.getMessages(sessionId);

    switch (format) {
      case "json":
        return JSON.stringify(
          {
            session,
            messages,
            exportedAt: new Date().toISOString(),
          },
          null,
          2
        );

      case "markdown":
        return this.exportToMarkdown(session, messages);

      case "txt":
        return this.exportToText(session, messages);

      case "html":
        return this.exportToHtml(session, messages);

      default:
        throw new Error(`Unsupported export format: ${format}`);
    }
  }

  async exportAllSessions(soulId: string, format: ExportFormat = "json"): Promise<string> {
    const sessions = await this.listSessions(soulId);

    if (format === "json") {
      const data = {
        soulId,
        sessions: await Promise.all(
          sessions.map(async (s) => ({
            ...s,
            messages: await this.getMessages(s.id),
          }))
        ),
        exportedAt: new Date().toISOString(),
      };
      return JSON.stringify(data, null, 2);
    }

    // For other formats, concatenate session exports
    const exports = await Promise.all(
      sessions.map((s) => this.exportSession(s.id, format))
    );
    return exports.join("\n\n" + "=".repeat(50) + "\n\n");
  }

  // ==================== Cleanup ====================

  /**
   * Import sessions from JSON string
   * Expects format matching exportAllSessions() JSON output
   */
  async importSessions(jsonString: string): Promise<number> {
    const data = JSON.parse(jsonString);
    if (!data || !Array.isArray(data.sessions)) {
      throw new Error("Invalid import format: expected { sessions: [...] }");
    }

    let count = 0;
    await Zotero.DB.executeTransaction(async () => {
      for (const session of data.sessions) {
        // Insert session (skip if already exists)
        const existing = await Zotero.DB.valueQueryAsync(
          "SELECT id FROM leadero_chat_sessions WHERE id = ?",
          [session.id]
        );
        if (existing) continue;

        await Zotero.DB.queryAsync(
          `INSERT OR IGNORE INTO leadero_chat_sessions (id, soul_id, title, created_at, updated_at, message_count, pinned, context)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            session.id,
            session.soulId || session.soul_id || "default",
            session.title || "Imported Chat",
            session.createdAt || session.created_at || Date.now(),
            session.updatedAt || session.updated_at || Date.now(),
            session.messageCount || session.message_count || 0,
            session.pinned ? 1 : 0,
            session.context ? JSON.stringify(session.context) : null,
          ]
        );

        const messages = session.messages || [];
        for (const msg of messages) {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO leadero_chat_messages (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [
              msg.id,
              session.id,
              msg.soulId || msg.soul_id || "default",
              msg.role,
              msg.content,
              msg.metadata ? JSON.stringify(msg.metadata) : null,
              msg.timestamp,
              msg.createdAt || msg.created_at || msg.timestamp,
            ]
          );
        }

        count++;
      }
    });

    return count;
  }

  async clearSoulHistory(soulId: string): Promise<void> {
    await this.ensureRelatedTables();

    await Zotero.DB.executeTransaction(async () => {
      // Collect session IDs before deleting sessions (needed for related tables)
      const sessionRows = (await Zotero.DB.queryAsync(
        "SELECT id FROM leadero_chat_sessions WHERE soul_id = ?",
        [soulId]
      )) as Array<{ id: string }>;
      const sessionIds = (sessionRows || []).map(r => r.id);

      if (sessionIds.length > 0) {
        // Batch delete from related tables in chunks of 900 (SQLite variable limit safety margin)
        const BATCH_SIZE = 900;
        for (let i = 0; i < sessionIds.length; i += BATCH_SIZE) {
          const batch = sessionIds.slice(i, i + BATCH_SIZE);
          const placeholders = batch.map(() => "?").join(",");

          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_agent_permissions WHERE leader_session_id IN (${placeholders})`,
            batch
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_agent_sessions WHERE leader_session_id IN (${placeholders})`,
            batch
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_experience_log WHERE session_id IN (${placeholders}) AND soul_id = ?`,
            [...batch, soulId]
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_reflections WHERE session_id IN (${placeholders}) AND soul_id = ?`,
            [...batch, soulId]
          );
          await Zotero.DB.queryAsync(
            `DELETE FROM leadero_memory WHERE tier = 'summary' AND key IN (${placeholders})`,
            batch
          );
        }
      }

      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_chat_messages WHERE soul_id = ?",
        [soulId]
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM leadero_chat_sessions WHERE soul_id = ?",
        [soulId]
      );
    });
  }

  async clearAllHistory(): Promise<void> {
    await this.ensureRelatedTables();

    await Zotero.DB.executeTransaction(async () => {
      // Clear related tables that reference chat sessions
      await Zotero.DB.queryAsync("DELETE FROM leadero_agent_permissions");
      await Zotero.DB.queryAsync("DELETE FROM leadero_agent_sessions");
      await Zotero.DB.queryAsync("DELETE FROM leadero_experience_log");
      await Zotero.DB.queryAsync("DELETE FROM leadero_reflections");
      await Zotero.DB.queryAsync("DELETE FROM leadero_memory WHERE tier = 'summary'");

      // Clear primary chat tables
      await Zotero.DB.queryAsync("DELETE FROM leadero_chat_messages");
      await Zotero.DB.queryAsync("DELETE FROM leadero_chat_sessions");
    });

    // Clear orphaned undo stacks for all sessions
    undoStore.clearAll();
  }

  // ==================== Private Helpers ====================

  private async ensureRelatedTables(): Promise<void> {
    const [
      { default: experienceStore },
      { default: agentSessionStore },
      { default: memoryStore },
      { default: tokenUsageStore },
    ] = await Promise.all([
      import("../experience/ExperienceStore"),
      import("../agent/AgentSessionStore"),
      import("./MemoryStore"),
      import("../ai/TokenUsageStore"),
    ]);
    await Promise.all([
      experienceStore.initialize(),
      agentSessionStore.initialize(),
      memoryStore.initialize(),
      tokenUsageStore.initialize(),
    ]);
  }

  private generateDefaultTitle(): string {
    const now = new Date();
    const dateStr = now.toLocaleDateString();
    const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `Chat ${dateStr} ${timeStr}`;
  }

  private safeJsonParse<T>(str: string | null | undefined, fallback: T): T {
    if (!str) return fallback;
    try {
      return JSON.parse(str) as T;
    } catch (e) {
      return fallback;
    }
  }

  private exportToMarkdown(session: ChatSession, messages: ChatMessage[]): string {
    let md = `# ${session.title}\n\n`;
    md += `**Soul:** ${session.soulId}\n`;
    md += `**Created:** ${new Date(session.createdAt).toLocaleString()}\n`;
    md += `**Messages:** ${session.messageCount}\n\n`;
    md += `---\n\n`;

    for (const msg of messages) {
      const roleName = msg.role === "user" ? "👤 User" : msg.role === "assistant" ? "🤖 Assistant" : `⚙️ ${msg.role}`;
      md += `### ${roleName}\n`;
      md += `*${new Date(msg.timestamp).toLocaleString()}*\n\n`;
      md += `${msg.content}\n\n`;
    }

    return md;
  }

  private exportToText(session: ChatSession, messages: ChatMessage[]): string {
    let text = `${session.title}\n`;
    text += `Soul: ${session.soulId}\n`;
    text += `Created: ${new Date(session.createdAt).toLocaleString()}\n`;
    text += `${"=".repeat(50)}\n\n`;

    for (const msg of messages) {
      const roleName = msg.role === "user" ? "User" : msg.role === "assistant" ? "Assistant" : msg.role;
      text += `[${new Date(msg.timestamp).toLocaleString()}] ${roleName}:\n`;
      text += `${msg.content}\n\n`;
    }

    return text;
  }

  private exportToHtml(session: ChatSession, messages: ChatMessage[]): string {
    const esc = escapeHtml;
    let html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${esc(session.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 800px; margin: 0 auto; padding: 20px; }
    .header { border-bottom: 1px solid #ddd; padding-bottom: 10px; margin-bottom: 20px; }
    .message { margin-bottom: 20px; padding: 10px; border-radius: 8px; }
    .user { background: #f0f0f0; }
    .assistant { background: #e8f4f8; }
    .system { background: #fff3cd; }
    .error { background: #f8d7da; }
    .role { font-weight: bold; margin-bottom: 5px; }
    .timestamp { color: #666; font-size: 0.9em; }
    .content { margin-top: 10px; white-space: pre-wrap; }
  </style>
</head>
<body>
  <div class="header">
    <h1>${esc(session.title)}</h1>
    <p><strong>Soul:</strong> ${esc(session.soulId)}</p>
    <p><strong>Created:</strong> ${esc(new Date(session.createdAt).toLocaleString())}</p>
    <p><strong>Messages:</strong> ${session.messageCount}</p>
  </div>
`;

    for (const msg of messages) {
      html += `  <div class="message ${esc(msg.role)}">
    <div class="role">${esc(msg.role)}</div>
    <div class="timestamp">${esc(new Date(msg.timestamp).toLocaleString())}</div>
    <div class="content">${esc(msg.content)}</div>
  </div>\n`;
    }

    html += `</body>\n</html>`;
    return html;
  }

  private rowToSession(row: any): ChatSession {
    return {
      id: row.id,
      soulId: row.soul_id,
      title: row.title,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      messageCount: row.message_count,
      pinned: row.pinned === 1,
      context: this.safeJsonParse(row.context, undefined),
      lastMessageSnippet: row.last_message_content || undefined,
      summary: row.summary || undefined,
    };
  }

  private rowToMessage(row: ChatMessageRow): ChatMessage {
    return {
      id: row.id,
      sessionId: row.session_id,
      soulId: row.soul_id,
      role: row.role as "user" | "assistant" | "system" | "error",
      content: row.content,
      timestamp: row.timestamp,
      metadata: this.safeJsonParse(row.metadata, undefined),
    };
  }
}

const chatHistoryStore = new ChatHistoryStore();

export default chatHistoryStore;
export { ChatHistoryStore };
