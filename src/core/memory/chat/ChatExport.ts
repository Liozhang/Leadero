/**
 * Export / import helpers for chat history.
 *
 * Supports JSON / Markdown / TXT / HTML formats. JSON import is tolerant
 * of either camelCase or snake_case keys (matches export shape and legacy data).
 */

import type {
  ChatMessage,
  ChatSession,
  ExportFormat,
} from "../../../types/chat";
import { escapeHtml } from "../../../utils/escapeHtml";

interface ExportDeps {
  getSession: (id: string) => Promise<ChatSession | null>;
  getMessages: (sessionId: string, limit?: number) => Promise<ChatMessage[]>;
  listSessions: (soulId?: string) => Promise<ChatSession[]>;
}

export async function exportSession(
  sessionId: string,
  format: ExportFormat,
  deps: ExportDeps,
): Promise<string> {
  const session = await deps.getSession(sessionId);
  if (!session) throw new Error(`Session not found: ${sessionId}`);

  const messages = await deps.getMessages(sessionId);

  switch (format) {
    case "json":
      return JSON.stringify(
        {
          session,
          messages,
          exportedAt: new Date().toISOString(),
        },
        null,
        2,
      );

    case "markdown":
      return exportToMarkdown(session, messages);

    case "txt":
      return exportToText(session, messages);

    case "html":
      return exportToHtml(session, messages);

    default:
      throw new Error(`Unsupported export format: ${format}`);
  }
}

export async function exportAllSessions(
  soulId: string,
  format: ExportFormat = "json",
  deps: ExportDeps,
): Promise<string> {
  const sessions = await deps.listSessions(soulId);

  if (format === "json") {
    const data = {
      soulId,
      sessions: await Promise.all(
        sessions.map(async (s) => ({
          ...s,
          messages: await deps.getMessages(s.id),
        })),
      ),
      exportedAt: new Date().toISOString(),
    };
    return JSON.stringify(data, null, 2);
  }

  // For other formats, concatenate session exports
  const exports = await Promise.all(
    sessions.map((s) => exportSession(s.id, format, deps)),
  );
  return exports.join("\n\n" + "=".repeat(50) + "\n\n");
}

/**
 * Import sessions from JSON string.
 * Expects format matching exportAllSessions() JSON output.
 * Returns number of newly imported sessions (skips duplicates).
 */
export async function importSessions(jsonString: string): Promise<number> {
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
        [session.id],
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
          session.messageCount ?? session.message_count ?? 0,
          session.pinned ? 1 : 0,
          session.context ? JSON.stringify(session.context) : null,
        ],
      );

      const messages = session.messages || [];
      // Batch message inserts (multi-row VALUES) instead of one queryAsync per
      // message — collapses N round-trips into ⌈N/BATCH⌉ within the same
      // transaction. SQLite supports up to 999 parameters per statement.
      const MSG_BATCH = 100; // 8 params/msg × 100 = 800 params (under the 999 limit)
      for (let mi = 0; mi < messages.length; mi += MSG_BATCH) {
        const batch = messages.slice(mi, mi + MSG_BATCH);
        const valuesSql = batch.map(() => '(?, ?, ?, ?, ?, ?, ?, ?)').join(', ');
        const params: any[] = [];
        for (const msg of batch) {
          params.push(
            msg.id,
            session.id,
            msg.soulId || msg.soul_id || "default",
            msg.role,
            msg.content,
            msg.metadata ? JSON.stringify(msg.metadata) : null,
            msg.timestamp,
            msg.createdAt || msg.created_at || msg.timestamp,
          );
        }
        await Zotero.DB.queryAsync(
          `INSERT OR IGNORE INTO leadero_chat_messages (id, session_id, soul_id, role, content, metadata, timestamp, created_at)
           VALUES ${valuesSql}`,
          params,
        );
      }

      count++;
    }
  });

  return count;
}

function exportToMarkdown(session: ChatSession, messages: ChatMessage[]): string {
  let md = `# ${session.title}\n\n`;
  md += `**Soul:** ${session.soulId}\n`;
  md += `**Created:** ${new Date(session.createdAt).toLocaleString()}\n`;
  md += `**Messages:** ${session.messageCount}\n\n`;
  md += `---\n\n`;

  for (const msg of messages) {
    const roleName =
      msg.role === "user"
        ? "👤 User"
        : msg.role === "assistant"
          ? "🤖 Assistant"
          : `⚙️ ${msg.role}`;
    md += `### ${roleName}\n`;
    md += `*${new Date(msg.timestamp).toLocaleString()}*\n\n`;
    md += `${msg.content}\n\n`;
  }

  return md;
}

function exportToText(session: ChatSession, messages: ChatMessage[]): string {
  let text = `${session.title}\n`;
  text += `Soul: ${session.soulId}\n`;
  text += `Created: ${new Date(session.createdAt).toLocaleString()}\n`;
  text += `${"=".repeat(50)}\n\n`;

  for (const msg of messages) {
    const roleName =
      msg.role === "user" ? "User" : msg.role === "assistant" ? "Assistant" : msg.role;
    text += `[${new Date(msg.timestamp).toLocaleString()}] ${roleName}:\n`;
    text += `${msg.content}\n\n`;
  }

  return text;
}

function exportToHtml(session: ChatSession, messages: ChatMessage[]): string {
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
