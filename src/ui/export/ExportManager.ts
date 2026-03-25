/**
 * Export Manager - Handles chat session export functionality
 *
 * Manages export of chat sessions to various formats:
 * - JSON: Full data export with metadata
 * - Markdown: Formatted text with markdown syntax
 * - TXT: Plain text export
 * - HTML: Styled HTML document
 */

import type { ChatSession, ExportFormat } from "../../types/chat";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import SoulManager from "../../core/soul/SoulManager";
import { log, logError } from "../../utils/logger";

/**
 * Export options
 */
export interface ExportOptions {
  /** Include session metadata */
  includeMetadata?: boolean;
  /** Include message timestamps */
  includeTimestamps?: boolean;
  /** Format of export */
  format: ExportFormat;
}

/**
 * Export progress callback
 */
export type ExportProgressCallback = (progress: {
  current: number;
  total: number;
  message: string;
}) => void;

/**
 * Export Manager class
 */
class ExportManager {
  /**
   * Export a single session
   */
  async exportSession(
    sessionId: string,
    format: ExportFormat,
    options?: ExportOptions,
    onProgress?: ExportProgressCallback
  ): Promise<string> {
    try {
      log(`Exporting session ${sessionId} as ${format}`);

      onProgress?.({
        current: 0,
        total: 100,
        message: "Loading session...",
      });

      // Get session data
      const session = await chatHistoryStore.getSession(sessionId);
      if (!session) {
        throw new Error(`Session not found: ${sessionId}`);
      }

      onProgress?.({
        current: 25,
        total: 100,
        message: "Loading messages...",
      });

      const messages = await chatHistoryStore.getMessages(sessionId);

      onProgress?.({
        current: 50,
        total: 100,
        message: "Formatting export...",
      });

      // Export based on format
      let content: string;
      switch (format) {
        case "json":
          content = this.exportSessionToJson(session, messages, options);
          break;
        case "markdown":
          content = this.exportSessionToMarkdown(session, messages, options);
          break;
        case "txt":
          content = this.exportSessionToText(session, messages, options);
          break;
        case "html":
          content = this.exportSessionToHtml(session, messages, options);
          break;
        default:
          throw new Error(`Unsupported export format: ${format}`);
      }

      onProgress?.({
        current: 100,
        total: 100,
        message: "Export complete",
      });

      return content;
    } catch (error) {
      logError("Failed to export session:", error);
      throw error;
    }
  }

  /**
   * Export all sessions for a soul
   */
  async exportAllSessions(
    soulId?: string,
    format: ExportFormat = "json",
    options?: ExportOptions,
    onProgress?: ExportProgressCallback
  ): Promise<string> {
    try {
      log(`Exporting all sessions${soulId ? ` for soul ${soulId}` : ""} as ${format}`);

      onProgress?.({
        current: 0,
        total: 100,
        message: "Loading sessions...",
      });

      // Get all sessions
      const sessions = await chatHistoryStore.listSessions(soulId);

      if (sessions.length === 0) {
        onProgress?.({
          current: 100,
          total: 100,
          message: "No sessions to export",
        });
        return format === "json" ? JSON.stringify({ sessions: [], exportedAt: new Date().toISOString() }, null, 2) : "";
      }

      onProgress?.({
        current: 10,
        total: 100,
        message: `Found ${sessions.length} sessions`,
      });

      // Export based on format
      if (format === "json") {
        return await this.exportAllSessionsToJson(sessions, options, onProgress);
      } else {
        return await this.exportAllSessionsToText(sessions, format, options, onProgress);
      }
    } catch (error) {
      logError("Failed to export all sessions:", error);
      throw error;
    }
  }

  /**
   * Get available sessions for export
   */
  async getAvailableSessions(soulId?: string): Promise<ChatSession[]> {
    return await chatHistoryStore.listSessions(soulId);
  }

  /**
   * Trigger file download
   */
  downloadFile(content: string, filename: string, mimeType: string): void {
    try {
      // Create blob
      const blob = new Blob([content], { type: mimeType });

      // Create download URL
      const url = URL.createObjectURL(blob);

      // Create temporary link and trigger download
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      link.style.display = "none";

      document.body.appendChild(link);
      link.click();

      // Cleanup
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      log(`Downloaded file: ${filename}`);
    } catch (error) {
      logError("Failed to download file:", error);
      throw error;
    }
  }

  /**
   * Get suggested filename for export
   */
  getSuggestedFilename(sessionId: string, format: ExportFormat): string {
    const now = new Date();
    const dateStr = now.toISOString().split("T")[0]; // YYYY-MM-DD

    const extension = this.getFileExtension(format);
    return `chat-export-${dateStr}-${sessionId.slice(0, 8)}.${extension}`;
  }

  /**
   * Get suggested filename for all sessions export
   */
  getSuggestedFilenameAllSessions(format: ExportFormat): string {
    const now = new Date();
    const dateStr = now.toISOString().split("T")[0]; // YYYY-MM-DD

    const extension = this.getFileExtension(format);
    return `chat-export-all-${dateStr}.${extension}`;
  }

  /**
   * Get file extension for format
   */
  private getFileExtension(format: ExportFormat): string {
    switch (format) {
      case "json":
        return "json";
      case "markdown":
        return "md";
      case "txt":
        return "txt";
      case "html":
        return "html";
      default:
        return "txt";
    }
  }

  /**
   * Get MIME type for format
   */
  getMimeType(format: ExportFormat): string {
    switch (format) {
      case "json":
        return "application/json";
      case "markdown":
        return "text/markdown";
      case "txt":
        return "text/plain";
      case "html":
        return "text/html";
      default:
        return "text/plain";
    }
  }

  // ==================== Private Export Methods ====================

  /**
   * Export session to JSON
   */
  private exportSessionToJson(
    session: ChatSession,
    messages: any[],
    options?: ExportOptions
  ): string {
    const data: any = {
      session: {
        id: session.id,
        soulId: session.soulId,
        title: session.title,
        createdAt: session.createdAt,
        updatedAt: session.updatedAt,
        messageCount: session.messageCount,
        pinned: session.pinned,
      },
      messages: messages.map((msg) => ({
        id: msg.id,
        role: msg.role,
        content: msg.content,
        timestamp: msg.timestamp,
        metadata: msg.metadata,
      })),
      exportedAt: new Date().toISOString(),
    };

    if (options?.includeMetadata && session.context) {
      data.session.context = session.context;
    }

    return JSON.stringify(data, null, 2);
  }

  /**
   * Export session to Markdown
   */
  private exportSessionToMarkdown(
    session: ChatSession,
    messages: any[],
    options?: ExportOptions
  ): string {
    const soul = SoulManager.getSoul(session.soulId);
    const soulName = soul?.name || session.soulId;

    let md = `# ${session.title}\n\n`;

    if (options?.includeMetadata) {
      md += `**Soul:** ${soulName}\n`;
      md += `**Created:** ${new Date(session.createdAt).toLocaleString()}\n`;
      md += `**Messages:** ${session.messageCount}\n`;
      if (session.pinned) {
        md += `**Pinned:** Yes\n`;
      }
      md += `\n`;
    }

    md += `---\n\n`;

    for (const msg of messages) {
      const roleName = this.getRoleEmoji(msg.role) + " " + this.getRoleName(msg.role);
      md += `### ${roleName}\n`;

      if (options?.includeTimestamps !== false) {
        md += `*${new Date(msg.timestamp).toLocaleString()}*\n\n`;
      }

      md += `${msg.content}\n\n`;

      if (msg.metadata?.model) {
        md += `*Model: ${msg.metadata.model}*\n\n`;
      }
    }

    md += `\n---\n`;
    md += `\n*Exported from Zotero Claw on ${new Date().toLocaleString()}*\n`;

    return md;
  }

  /**
   * Export session to plain text
   */
  private exportSessionToText(
    session: ChatSession,
    messages: any[],
    options?: ExportOptions
  ): string {
    const soul = SoulManager.getSoul(session.soulId);
    const soulName = soul?.name || session.soulId;

    let text = `${session.title}\n`;
    text += `${"=".repeat(session.title.length)}\n\n`;

    if (options?.includeMetadata) {
      text += `Soul: ${soulName}\n`;
      text += `Created: ${new Date(session.createdAt).toLocaleString()}\n`;
      text += `Messages: ${session.messageCount}\n`;
      text += `\n`;
    }

    text += `${"-".repeat(50)}\n\n`;

    for (const msg of messages) {
      const roleName = this.getRoleName(msg.role);
      text += `[${new Date(msg.timestamp).toLocaleString()}] ${roleName}:\n`;
      text += `${msg.content}\n\n`;
    }

    return text;
  }

  /**
   * Export session to HTML
   */
  private exportSessionToHtml(
    session: ChatSession,
    messages: any[],
    options?: ExportOptions
  ): string {
    const soul = SoulManager.getSoul(session.soulId);
    const soulName = soul?.name || session.soulId;

    let html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>${this.escapeHtml(session.title)}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
      line-height: 1.6;
      color: #333;
      background: #f5f5f5;
      padding: 20px;
    }
    .container {
      max-width: 900px;
      margin: 0 auto;
      background: white;
      border-radius: 8px;
      box-shadow: 0 2px 8px rgba(0,0,0,0.1);
      overflow: hidden;
    }
    .header {
      background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
      color: white;
      padding: 30px;
    }
    .header h1 {
      font-size: 28px;
      margin-bottom: 10px;
    }
    .meta {
      opacity: 0.9;
      font-size: 14px;
    }
    .meta-item {
      display: inline-block;
      margin-right: 20px;
    }
    .messages {
      padding: 30px;
    }
    .message {
      margin-bottom: 24px;
      padding: 16px;
      border-radius: 8px;
      border-left: 4px solid #ddd;
    }
    .message.user {
      background: #f8f9fa;
      border-left-color: #4a90a4;
    }
    .message.assistant {
      background: #e8f4f8;
      border-left-color: #667eea;
    }
    .message.system {
      background: #fff3cd;
      border-left-color: #ffc107;
    }
    .message.error {
      background: #f8d7da;
      border-left-color: #dc3545;
    }
    .message-header {
      display: flex;
      align-items: center;
      margin-bottom: 8px;
    }
    .message-role {
      font-weight: 600;
      color: #555;
      margin-right: 12px;
    }
    .message-time {
      font-size: 12px;
      color: #888;
    }
    .message-content {
      white-space: pre-wrap;
      word-wrap: break-word;
    }
    .message-content code {
      background: #f4f4f4;
      padding: 2px 6px;
      border-radius: 4px;
      font-family: 'SF Mono', Monaco, monospace;
      font-size: 0.9em;
    }
    .message-content pre {
      background: #f4f4f4;
      padding: 12px;
      border-radius: 6px;
      overflow-x: auto;
      margin: 10px 0;
    }
    .message-content pre code {
      background: transparent;
      padding: 0;
    }
    .footer {
      text-align: center;
      padding: 20px;
      color: #888;
      font-size: 12px;
      border-top: 1px solid #eee;
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="header">
      <h1>${this.escapeHtml(session.title)}</h1>
      <div class="meta">
`;

    if (options?.includeMetadata) {
      html += `        <span class="meta-item">Soul: ${this.escapeHtml(soulName)}</span>\n`;
      html += `        <span class="meta-item">Created: ${new Date(session.createdAt).toLocaleString()}</span>\n`;
      html += `        <span class="meta-item">Messages: ${session.messageCount}</span>\n`;
    }

    html += `      </div>
    </div>
    <div class="messages">
`;

    for (const msg of messages) {
      const roleName = this.getRoleName(msg.role);
      const timeStr = new Date(msg.timestamp).toLocaleString();

      html += `      <div class="message ${msg.role}">
        <div class="message-header">
          <span class="message-role">${this.escapeHtml(roleName)}</span>
          <span class="message-time">${this.escapeHtml(timeStr)}</span>
        </div>
        <div class="message-content">${this.escapeHtml(msg.content)}</div>
      </div>\n`;
    }

    html += `    </div>
    <div class="footer">
      Exported from Zotero Claw on ${new Date().toLocaleString()}
    </div>
  </div>
</body>
</html>`;

    return html;
  }

  /**
   * Export all sessions to JSON
   */
  private async exportAllSessionsToJson(
    sessions: ChatSession[],
    options?: ExportOptions,
    onProgress?: ExportProgressCallback
  ): Promise<string> {
    const total = sessions.length;

    const sessionData = await Promise.all(
      sessions.map(async (session, index) => {
        const progress = 10 + Math.floor((index / total) * 80);
        onProgress?.({
          current: progress,
          total: 100,
          message: `Loading session ${index + 1}/${total}...`,
        });

        const messages = await chatHistoryStore.getMessages(session.id);

        return {
          id: session.id,
          soulId: session.soulId,
          title: session.title,
          createdAt: session.createdAt,
          updatedAt: session.updatedAt,
          messageCount: session.messageCount,
          pinned: session.pinned,
          context: session.context,
          messages: messages.map((msg) => ({
            id: msg.id,
            role: msg.role,
            content: msg.content,
            timestamp: msg.timestamp,
            metadata: msg.metadata,
          })),
        };
      })
    );

    const data = {
      sessions: sessionData,
      totalSessions: sessions.length,
      totalMessages: sessionData.reduce((sum, s) => sum + s.messages.length, 0),
      exportedAt: new Date().toISOString(),
    };

    return JSON.stringify(data, null, 2);
  }

  /**
   * Export all sessions to text format
   */
  private async exportAllSessionsToText(
    sessions: ChatSession[],
    format: ExportFormat,
    options?: ExportOptions,
    onProgress?: ExportProgressCallback
  ): Promise<string> {
    const total = sessions.length;
    const exports: string[] = [];

    for (let i = 0; i < sessions.length; i++) {
      const session = sessions[i];
      const progress = 10 + Math.floor((i / total) * 80);

      onProgress?.({
        current: progress,
        total: 100,
        message: `Exporting session ${i + 1}/${total}...`,
      });

      const messages = await chatHistoryStore.getMessages(session.id);

      let content: string;
      switch (format) {
        case "markdown":
          content = this.exportSessionToMarkdown(session, messages, options);
          break;
        case "txt":
          content = this.exportSessionToText(session, messages, options);
          break;
        case "html":
          content = this.exportSessionToHtml(session, messages, options);
          break;
        default:
          content = this.exportSessionToText(session, messages, options);
      }

      exports.push(content);
    }

    return exports.join("\n\n" + "=".repeat(80) + "\n\n");
  }

  /**
   * Get role display name
   */
  private getRoleName(role: string): string {
    switch (role) {
      case "user":
        return "User";
      case "assistant":
        return "Assistant";
      case "system":
        return "System";
      case "error":
        return "Error";
      default:
        return role;
    }
  }

  /**
   * Get role emoji
   */
  private getRoleEmoji(role: string): string {
    switch (role) {
      case "user":
        return "👤";
      case "assistant":
        return "🤖";
      case "system":
        return "⚙️";
      case "error":
        return "❌";
      default:
        return "💬";
    }
  }

  /**
   * Escape HTML to prevent XSS
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }
}

// Singleton instance
const exportManager = new ExportManager();

export default exportManager;
export { ExportManager };
