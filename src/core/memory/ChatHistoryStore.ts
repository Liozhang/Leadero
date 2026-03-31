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
} from "../../types/chat";
import { log, logError } from "../../utils/logger";

/**
 * Row type for chat sessions from database
 */
interface ChatSessionRow {
  id: string;
  soul_id: string;
  title: string;
  created_at: number;
  updated_at: number;
  message_count: number;
  pinned: number;
  context: string | null;
}

/**
 * Row type for chat messages from database
 */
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

/**
 * Chat history storage manager
 */
class ChatHistoryStore {
  private initialized = false;
  private static readonly SCHEMA_VERSION = 1;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    const currentVersion = Zotero.Prefs.get("extensions.zotero.zoteroclaw.chatSchemaVersion", true) as number || 0;
    if (currentVersion < ChatHistoryStore.SCHEMA_VERSION) {
      // Run migrations if needed in the future
      // For now just create tables
    }

    try {
      await Zotero.DB.executeTransaction(async () => {
        // Chat sessions table
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS zotero_claw_chat_sessions (
            id TEXT PRIMARY KEY,
            soul_id TEXT NOT NULL,
            title TEXT NOT NULL,
            created_at INTEGER NOT NULL,
            updated_at INTEGER NOT NULL,
            message_count INTEGER DEFAULT 0,
            pinned INTEGER DEFAULT 0,
            context TEXT
          )
        `);

        // Chat messages table
        await Zotero.DB.queryAsync(`
          CREATE TABLE IF NOT EXISTS zotero_claw_chat_messages (
            id TEXT PRIMARY KEY,
            session_id TEXT NOT NULL REFERENCES zotero_claw_chat_sessions(id) ON DELETE CASCADE,
            soul_id TEXT NOT NULL,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            metadata TEXT,
            timestamp INTEGER NOT NULL,
            created_at INTEGER NOT NULL
          )
        `);

        // Indexes for efficient queries
        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_messages_session
          ON zotero_claw_chat_messages (session_id, timestamp)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_sessions_soul
          ON zotero_claw_chat_sessions (soul_id, updated_at DESC)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_messages_soul
          ON zotero_claw_chat_messages (soul_id, timestamp)
        `);

        await Zotero.DB.queryAsync(`
          CREATE INDEX IF NOT EXISTS idx_chat_sessions_pinned
          ON zotero_claw_chat_sessions (pinned DESC, updated_at DESC)
        `);
      });

      this.initialized = true;
      Zotero.Prefs.set("extensions.zotero.zoteroclaw.chatSchemaVersion", ChatHistoryStore.SCHEMA_VERSION, true);
      log("ChatHistoryStore initialized");
    } catch (e) {
      logError("Failed to initialize ChatHistoryStore:", e);
      throw e;
    }
  }

  // ==================== Session Operations ====================

  /**
   * Create a new chat session
   */
  async createSession(
    soulId: string,
    title?: string,
    context?: ChatSessionContext
  ): Promise<ChatSession> {
    const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();

    // Generate default title if not provided
    const sessionTitle = title || this.generateDefaultTitle();

    await Zotero.DB.queryAsync(
      `INSERT INTO zotero_claw_chat_sessions
        (id, soul_id, title, created_at, updated_at, message_count, pinned, context)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        id,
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
      id,
      soulId,
      title: sessionTitle,
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      pinned: false,
      context,
    };
  }

  /**
   * Get a session by ID
   */
  async getSession(id: string): Promise<ChatSession | null> {
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM zotero_claw_chat_sessions WHERE id = ?",
      [id]
    )) as ChatSessionRow[];

    if (!rows || rows.length === 0) return null;
    return this.rowToSession(rows[0]);
  }

  /**
   * List all sessions, optionally filtered by soul
   */
  async listSessions(soulId?: string): Promise<ChatSession[]> {
    let sql = "SELECT * FROM zotero_claw_chat_sessions";
    const params: any[] = [];

    if (soulId) {
      sql += " WHERE soul_id = ?";
      params.push(soulId);
    }

    sql += " ORDER BY pinned DESC, updated_at DESC";

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
    return (rows || []).map((r) => this.rowToSession(r));
  }

  /**
   * Update session title
   */
  async updateSessionTitle(id: string, title: string): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      "UPDATE zotero_claw_chat_sessions SET title = ?, updated_at = ? WHERE id = ?",
      [title, now, id]
    );
  }

  /**
   * Toggle session pinned status
   */
  async toggleSessionPin(id: string): Promise<boolean> {
    const session = await this.getSession(id);
    if (!session) return false;

    const newPinnedState = !session.pinned;
    const now = Date.now();

    await Zotero.DB.queryAsync(
      "UPDATE zotero_claw_chat_sessions SET pinned = ?, updated_at = ? WHERE id = ?",
      [newPinnedState ? 1 : 0, now, id]
    );

    return newPinnedState;
  }

  /**
   * Pin or unpin a session (explicit)
   */
  async pinSession(id: string, pinned: boolean): Promise<void> {
    const now = Date.now();
    await Zotero.DB.queryAsync(
      "UPDATE zotero_claw_chat_sessions SET pinned = ?, updated_at = ? WHERE id = ?",
      [pinned ? 1 : 0, now, id]
    );
  }

  /**
   * Delete a session and all its messages
   */
  async deleteSession(id: string): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      // Delete all messages first
      await Zotero.DB.queryAsync(
        "DELETE FROM zotero_claw_chat_messages WHERE session_id = ?",
        [id]
      );

      // Then delete the session
      await Zotero.DB.queryAsync(
        "DELETE FROM zotero_claw_chat_sessions WHERE id = ?",
        [id]
      );
    });
  }

  /**
   * Update session timestamp and message count
   */
  async updateSessionTimestamp(id: string): Promise<void> {
    const now = Date.now();

    // Count messages for this session
    const countRows = (await Zotero.DB.queryAsync(
      "SELECT COUNT(*) as count FROM zotero_claw_chat_messages WHERE session_id = ?",
      [id]
    )) as Array<{ count: number }>;

    const messageCount = countRows[0]?.count || 0;

    await Zotero.DB.queryAsync(
      "UPDATE zotero_claw_chat_sessions SET updated_at = ?, message_count = ? WHERE id = ?",
      [now, messageCount, id]
    );
  }

  // ==================== Message Operations ====================

  /**
   * Add a message to a session
   */
  async addMessage(
    sessionId: string,
    soulId: string,
    role: "user" | "assistant" | "system" | "error",
    content: string,
    metadata?: any
  ): Promise<ChatMessage> {
    const id = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
    const now = Date.now();

    await Zotero.DB.queryAsync(
      `INSERT INTO zotero_claw_chat_messages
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

  /**
   * Get messages for a session
   */
  async getMessages(
    sessionId: string,
    limit: number = 50
  ): Promise<ChatMessage[]> {
    let sql = "SELECT * FROM zotero_claw_chat_messages WHERE session_id = ? ORDER BY timestamp ASC LIMIT ?";
    const params: any[] = [sessionId, limit];

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatMessageRow[];
    return (rows || []).map((r) => this.rowToMessage(r));
  }

  /**
   * Get a single message by ID
   */
  async getMessage(id: string): Promise<ChatMessage | null> {
    const rows = (await Zotero.DB.queryAsync(
      "SELECT * FROM zotero_claw_chat_messages WHERE id = ?",
      [id]
    )) as ChatMessageRow[];

    if (!rows || rows.length === 0) return null;
    return this.rowToMessage(rows[0]);
  }

  /**
   * Search messages by content
   */
  async searchMessages(
    query: string,
    soulId?: string,
    limit: number = 50
  ): Promise<ChatMessage[]> {
    let sql = "SELECT * FROM zotero_claw_chat_messages WHERE content LIKE ? ESCAPE '\\'";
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

  /**
   * Advanced search across all sessions with filters
   */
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

    let sql = "SELECT * FROM zotero_claw_chat_messages WHERE 1=1";
    const params: any[] = [];

    // Content search
    if (query) {
      sql += " AND content LIKE ?";
      params.push(`%${query}%`);
    }

    // Soul filter
    if (soulId) {
      sql += " AND soul_id = ?";
      params.push(soulId);
    }

    // Session filter
    if (sessionId) {
      sql += " AND session_id = ?";
      params.push(sessionId);
    }

    // Role filter
    if (role) {
      sql += " AND role = ?";
      params.push(role);
    }

    // Time range filter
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

  /**
   * Search sessions by title or message content
   */
  async searchSessions(query: string, soulId?: string): Promise<ChatSession[]> {
    let sql = `
      SELECT DISTINCT s.* FROM zotero_claw_chat_sessions s
      LEFT JOIN zotero_claw_chat_messages m ON s.id = m.session_id
      WHERE (s.title LIKE ? OR m.content LIKE ?)
    `;
    const params: any[] = [`%${query}%`, `%${query}%`];

    if (soulId) {
      sql += " AND s.soul_id = ?";
      params.push(soulId);
    }

    sql += " ORDER BY s.updated_at DESC";

    const rows = (await Zotero.DB.queryAsync(sql, params)) as ChatSessionRow[];
    return (rows || []).map((r) => this.rowToSession(r));
  }

  /**
   * Delete a message
   */
  async deleteMessage(id: string): Promise<void> {
    const message = await this.getMessage(id);
    if (!message) return;

    await Zotero.DB.queryAsync(
      "DELETE FROM zotero_claw_chat_messages WHERE id = ?",
      [id]
    );

    // Update session timestamp and message count
    await this.updateSessionTimestamp(message.sessionId);
  }

  /**
   * Update a message's content
   */
  async updateMessage(id: string, newContent: string): Promise<ChatMessage | null> {
    const message = await this.getMessage(id);
    if (!message) {
      logError(`Message not found for update: ${id}`);
      return null;
    }

    const now = Date.now();

    await Zotero.DB.queryAsync(
      `UPDATE zotero_claw_chat_messages
       SET content = ?, timestamp = ?
       WHERE id = ?`,
      [newContent, now, id]
    );

    // Update session timestamp
    await this.updateSessionTimestamp(message.sessionId);

    // Return updated message
    return {
      ...message,
      content: newContent,
      timestamp: now,
    };
  }

  /**
   * Clear all messages from a session
   */
  async clearSessionMessages(sessionId: string): Promise<void> {
    await Zotero.DB.queryAsync(
      "DELETE FROM zotero_claw_chat_messages WHERE session_id = ?",
      [sessionId]
    );

    await this.updateSessionTimestamp(sessionId);
  }

  /**
   * Delete messages from a specific message onwards (inclusive)
   * This is used for message regeneration - deletes the target message
   * and all subsequent messages in the same session
   */
  async deleteMessagesFrom(sessionId: string, messageId: string): Promise<void> {
    const messages = await this.getMessages(sessionId, 100000);
    const targetIndex = messages.findIndex(m => m.id === messageId);
    if (targetIndex === -1) return;

    const toDelete = messages.slice(targetIndex);
    if (toDelete.length === 0) return;

    const placeholders = toDelete.map(() => "?").join(",");
    await Zotero.DB.queryAsync(
      `DELETE FROM zotero_claw_chat_messages WHERE id IN (${placeholders})`,
      toDelete.map(m => m.id)
    );

    // Update session timestamp and message count
    await this.updateSessionTimestamp(sessionId);

    log(`Deleted messages from ${messageId} onwards in session ${sessionId}`);
  }

  // ==================== Statistics ====================

  /**
   * Get chat history statistics
   */
  async getStats(): Promise<ChatHistoryStats> {
    const sessionRows = (await Zotero.DB.queryAsync(
      "SELECT soul_id, COUNT(*) as count FROM zotero_claw_chat_sessions GROUP BY soul_id"
    )) as Array<{ soul_id: string; count: number }>;

    const messageRows = (await Zotero.DB.queryAsync(
      "SELECT soul_id, COUNT(*) as count FROM zotero_claw_chat_messages GROUP BY soul_id"
    )) as Array<{ soul_id: string; count: number }>;

    const timeRange = (await Zotero.DB.queryAsync(
      "SELECT MIN(created_at) as oldest, MAX(created_at) as newest FROM zotero_claw_chat_sessions"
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

  /**
   * Export a session to various formats
   */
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

  /**
   * Export all sessions for a soul
   */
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
          "SELECT id FROM zotero_claw_chat_sessions WHERE id = ?",
          [session.id]
        );
        if (existing) continue;

        await Zotero.DB.queryAsync(
          `INSERT OR IGNORE INTO zotero_claw_chat_sessions (id, soul_id, title, created_at, updated_at, message_count, pinned, context)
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

        // Insert messages if present
        const messages = session.messages || [];
        for (const msg of messages) {
          await Zotero.DB.queryAsync(
            `INSERT OR IGNORE INTO zotero_claw_chat_messages (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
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

  /**
   * Delete all sessions and messages for a soul
   */
  async clearSoulHistory(soulId: string): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync(
        "DELETE FROM zotero_claw_chat_messages WHERE soul_id = ?",
        [soulId]
      );
      await Zotero.DB.queryAsync(
        "DELETE FROM zotero_claw_chat_sessions WHERE soul_id = ?",
        [soulId]
      );
    });
  }

  /**
   * Delete all chat history (all souls)
   */
  async clearAllHistory(): Promise<void> {
    await Zotero.DB.executeTransaction(async () => {
      await Zotero.DB.queryAsync("DELETE FROM zotero_claw_chat_messages");
      await Zotero.DB.queryAsync("DELETE FROM zotero_claw_chat_sessions");
    });
  }

  // ==================== Private Helpers ====================

  /**
   * Generate a default session title based on date/time
   */
  private generateDefaultTitle(): string {
    const now = new Date();
    const dateStr = now.toLocaleDateString();
    const timeStr = now.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    return `Chat ${dateStr} ${timeStr}`;
  }

  /**
   * Safely parse JSON string with fallback
   */
  private safeJsonParse<T>(str: string | null | undefined, fallback: T): T {
    if (!str) return fallback;
    try {
      return JSON.parse(str) as T;
    } catch (e) {
      logError("Failed to parse JSON:", e);
      return fallback;
    }
  }

  /**
   * Export session to Markdown format
   */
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

  /**
   * Export session to plain text format
   */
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

  /**
   * Export session to HTML format
   */
  private exportToHtml(session: ChatSession, messages: ChatMessage[]): string {
    let html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="UTF-8">
  <title>${session.title}</title>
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
    <h1>${session.title}</h1>
    <p><strong>Soul:</strong> ${session.soulId}</p>
    <p><strong>Created:</strong> ${new Date(session.createdAt).toLocaleString()}</p>
    <p><strong>Messages:</strong> ${session.messageCount}</p>
  </div>
`;

    for (const msg of messages) {
      html += `  <div class="message ${msg.role}">
    <div class="role">${msg.role}</div>
    <div class="timestamp">${new Date(msg.timestamp).toLocaleString()}</div>
    <div class="content">${msg.content}</div>
  </div>\n`;
    }

    html += `</body>\n</html>`;
    return html;
  }

  /**
   * Convert database row to ChatSession
   */
  private rowToSession(row: ChatSessionRow): ChatSession {
    return {
      id: row.id,
      soulId: row.soul_id,
      title: row.title,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      messageCount: row.message_count,
      pinned: row.pinned === 1,
      context: this.safeJsonParse(row.context, undefined),
    };
  }

  /**
   * Convert database row to ChatMessage
   */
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

// Singleton instance
const chatHistoryStore = new ChatHistoryStore();

export default chatHistoryStore;
export { ChatHistoryStore };
