/**
 * SessionManager — session lifecycle management extracted from ChatWindow.
 *
 * Handles session CRUD, title generation, soul switching, and history import.
 * All UI side-effects are delegated back to the ChatWindowContext.
 */

import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import SoulManager from "../../core/soul/SoulManager";
import ProfileManager from "../../core/memory/ProfileManager";
import modelRouter from "../../core/ai/ModelRouter";
import type { ChatSession } from "../../types/chat";
import type { ChatWindowContext } from "./ChatWindowContext";

export class SessionManager {
  constructor(private ctx: ChatWindowContext) {}

  /**
   * Load a session by ID. Updates messages, soul, custom instructions,
   * and triggers UI refresh via context callbacks.
   */
  async loadSession(sessionId: string): Promise<void> {
    // Extract profile from previous session before switching (fire-and-forget)
    const prevSessionId = this.ctx.sessionId;
    if (prevSessionId && prevSessionId !== sessionId && this.ctx.soulId) {
      ProfileManager.extractFromSession(prevSessionId).catch(() => {});
    }

    // Delegate actual session loading to ChatWindow (handles VirtualList, empty state, etc.)
    await this.ctx.loadSession(sessionId);
  }

  /**
   * Refresh the sessions list from storage.
   */
  async loadSessions(): Promise<void> {
    await this.ctx.loadSessions();
  }

  /**
   * Create a new session with the current soul.
   */
  async createNewSession(): Promise<void> {
    const newSession = await chatHistoryStore.createSession(this.ctx.soulId);
    await this.ctx.loadSessions();
    await this.ctx.loadSession(newSession.id);
    await this.ctx.addSystemMessage("New session created");
  }

  /**
   * Switch to a different soul (creates a new session).
   */
  async switchSoul(soulId: string): Promise<void> {
    SoulManager.switchSoul(soulId);

    const newSession = await chatHistoryStore.createSession(soulId);
    await this.ctx.loadSessions();
    await this.ctx.loadSession(newSession.id);

    await this.ctx.addSystemMessage(`Switched to soul: ${soulId}`);
  }

  /**
   * Delete a session by ID. If it's the current session, creates a new one.
   */
  async deleteSession(sessionId: string): Promise<void> {
    try {
      await chatHistoryStore.deleteSession(sessionId);
      await this.ctx.loadSessions();
      if (sessionId === this.ctx.sessionId) {
        await this.createNewSession();
      }
    } catch (e: any) {
      await this.ctx.addSystemMessage(`Error deleting session: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Toggle the pinned state of a session.
   */
  async toggleSessionPin(sessionId: string): Promise<void> {
    try {
      await chatHistoryStore.toggleSessionPin(sessionId);
      await this.ctx.loadSessions();
    } catch {
      // Ignore pin toggle errors
    }
  }

  /**
   * Auto-generate a session title using AI after at least 2 messages.
   */
  async autoGenerateTitle(): Promise<void> {
    const chatMessages = this.ctx.messages.filter(
      (m) => m.role === "user" || m.role === "assistant"
    );
    if (chatMessages.length < 2) return;

    const currentSession = this.ctx.sessions.find((s) => s.id === this.ctx.sessionId);
    if (!currentSession || !currentSession.title.startsWith("Chat ")) return;

    try {
      const provider = modelRouter.resolve("bg.session-title");
      if (!provider) return;

      const preview = chatMessages
        .slice(0, 2)
        .map((m) => `${m.role}: ${m.content.slice(0, 200)}`)
        .join("\n");

      const result = await provider.execute({
        messages: [
          {
            role: "user",
            content: `Based on the following conversation, generate a short title (5-15 characters, no punctuation, no quotes):\n\n${preview}\n\nTitle:`,
          },
        ],
        tools: [],
      });

      let title = (result.content || "").trim().replace(/^["']|["']$/g, "");
      if (title && title.length <= 50) {
        await chatHistoryStore.updateSessionTitle(this.ctx.sessionId, title);
        currentSession.title = title;
        this.ctx.updateTitle(title);
        await this.ctx.loadSessions();
      }
    } catch {
      // Silently fail — title generation is non-critical
    }
  }

  /**
   * Import chat history from a JSON file.
   */
  async importHistory(): Promise<void> {
    try {
      const { openFile } = await import("../../utils/filePicker");
      const filePath = await openFile({
        title: "Import Chat History",
        filters: [{ name: "JSON Files", extensions: ["json"] }],
      });
      if (!filePath) return;

      const content = (await Zotero.File.getContentsAsync(filePath as string)) as string;
      const count = await chatHistoryStore.importSessions(content);
      await this.ctx.loadSessions();
      await this.ctx.addSystemMessage(`Imported ${count} session(s)`);
    } catch (e: any) {
      await this.ctx.addSystemMessage(`Import error: ${e.message || "Unknown error"}`);
    }
  }
}

export default SessionManager;
