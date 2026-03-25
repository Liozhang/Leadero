/**
 * Chat Sidebar - Session list and management for the chat window
 *
 * Manages the chat session sidebar including:
 * - Session list display with grouping
 * - Search and filtering
 * - Session creation, deletion, pinning
 * - Session selection
 * - Real-time updates
 */

import type { ChatSession, SessionGroupBy } from "../../types/chat";
import { log, logError } from "../../utils/logger";
import { getPref } from "../../utils/prefs";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import SoulManager from "../../core/soul/SoulManager";
import exportDialog from "../export/ExportDialog";

/**
 * Session group for display
 */
interface SessionGroup {
  label: string;
  sessions: ChatSession[];
}

/**
 * Chat sidebar component
 */
class ChatSidebar {
  private sessions: ChatSession[] = [];
  private selectedSessionId: string | null = null;
  private filterQuery: string = "";
  private groupBy: SessionGroupBy = "date";

  // DOM element references
  private containerElement: HTMLElement | null = null;
  private searchInput: HTMLInputElement | null = null;
  private groupSelect: HTMLSelectElement | null = null;
  private sessionListElement: HTMLElement | null = null;
  private newSessionBtn: HTMLButtonElement | null = null;

  // Event handler references for cleanup
  private handleSearchBound: ((e: Event) => void) | null = null;
  private handleGroupChangeBound: ((e: Event) => void) | null = null;
  private handleNewSessionBound: ((e: Event) => void) | null = null;
  private handleSessionClickBound: ((e: Event) => void) | null = null;
  private handleSessionActionBound: ((e: Event) => void) | null = null;

  // Callbacks
  private onSessionSelect?: (sessionId: string) => void;
  private onSessionCreate?: (session: ChatSession) => void;
  private onSessionDelete?: (sessionId: string) => void;

  private initialized = false;

  /**
   * Initialize the sidebar
   */
  async initialize(
    container: HTMLElement,
    callbacks?: {
      onSessionSelect?: (sessionId: string) => void;
      onSessionCreate?: (session: ChatSession) => void;
      onSessionDelete?: (sessionId: string) => void;
    }
  ): Promise<void> {
    if (this.initialized) return;

    this.containerElement = container;
    this.onSessionSelect = callbacks?.onSessionSelect;
    this.onSessionCreate = callbacks?.onSessionCreate;
    this.onSessionDelete = callbacks?.onSessionDelete;

    // Ensure history store is initialized
    await chatHistoryStore.initialize();

    // Load saved preferences
    this.loadPreferences();

    // Build UI
    this.render();

    // Load sessions
    await this.loadSessions();

    // Bind events
    this.bindEvents();

    this.initialized = true;
    log("ChatSidebar initialized");
  }

  /**
   * Load saved preferences
   */
  private loadPreferences(): void {
    const savedGroupBy = getPref("chat.sidebar.groupBy") as SessionGroupBy;
    if (savedGroupBy && ["date", "soul", "none"].includes(savedGroupBy)) {
      this.groupBy = savedGroupBy;
    }
  }

  /**
   * Load sessions from history store
   */
  async loadSessions(): Promise<void> {
    try {
      this.sessions = await chatHistoryStore.listSessions();
      this.renderSessionList();
      log(`Loaded ${this.sessions.length} sessions`);
    } catch (e) {
      logError("Failed to load sessions:", e);
    }
  }

  /**
   * Render the sidebar UI
   */
  private render(): void {
    if (!this.containerElement) return;

    this.containerElement.innerHTML = `
      <div class="chat-sidebar">
        <div class="sidebar-header">
          <div class="sidebar-search">
            <span class="search-icon">🔍</span>
            <input type="text" class="search-input" placeholder="搜索对话..." />
          </div>
        </div>

        <div class="sidebar-actions">
          <select class="group-select">
            <option value="date" ${this.groupBy === "date" ? "selected" : ""}>按日期</option>
            <option value="soul" ${this.groupBy === "soul" ? "selected" : ""}>按 Soul</option>
            <option value="none" ${this.groupBy === "none" ? "selected" : ""}>全部</option>
          </select>
        </div>

        <div class="sidebar-sessions">
          <!-- Sessions will be rendered here -->
        </div>

        <div class="sidebar-footer">
          <button class="new-session-btn">+ 新对话</button>
        </div>
      </div>
    `;

    // Cache DOM references
    this.searchInput = this.containerElement.querySelector(".search-input") as HTMLInputElement;
    this.groupSelect = this.containerElement.querySelector(".group-select") as HTMLSelectElement;
    this.sessionListElement = this.containerElement.querySelector(".sidebar-sessions") as HTMLElement;
    this.newSessionBtn = this.containerElement.querySelector(".new-session-btn") as HTMLButtonElement;
  }

  /**
   * Render the session list
   */
  private renderSessionList(): void {
    if (!this.sessionListElement) return;

    // Filter sessions based on search query
    let filteredSessions = this.sessions;
    if (this.filterQuery) {
      const query = this.filterQuery.toLowerCase();
      filteredSessions = this.sessions.filter(session => {
        // Search in title
        if (session.title.toLowerCase().includes(query)) {
          return true;
        }
        // Search in soul ID
        if (session.soulId.toLowerCase().includes(query)) {
          return true;
        }
        return false;
      });
    }

    // Group sessions
    const groups = this.groupSessions(filteredSessions);

    // Render groups
    let html = "";
    for (const group of groups) {
      if (group.label) {
        html += `<div class="session-group-label">${this.escapeHtml(group.label)}</div>`;
      }

      for (const session of group.sessions) {
        const isActive = session.id === this.selectedSessionId;
        const isPinned = session.pinned;
        const timeLabel = this.formatSessionTime(session.updatedAt);

        html += `
          <div class="session-item ${isActive ? "active" : ""}"
               data-session-id="${session.id}"
               data-pinned="${isPinned}">
            <div class="session-icon">${isPinned ? "📌" : "💬"}</div>
            <div class="session-info">
              <div class="session-title">${this.escapeHtml(session.title)}</div>
              <div class="session-meta">
                ${session.soulId} · ${session.messageCount} 条消息 · ${timeLabel}
              </div>
            </div>
            <div class="session-actions">
              <button class="btn-export" title="导出" data-action="export">
                📥
              </button>
              <button class="btn-pin" title="${isPinned ? "取消置顶" : "置顶"}" data-action="pin">
                ${isPinned ? "📍" : "📌"}
              </button>
              <button class="btn-delete" title="删除" data-action="delete">
                🗑️
              </button>
            </div>
          </div>
        `;
      }
    }

    if (filteredSessions.length === 0) {
      html = `
        <div class="session-empty">
          <div class="empty-icon">💭</div>
          <div class="empty-text">
            ${this.filterQuery ? "没有找到匹配的对话" : "暂无对话记录"}
          </div>
        </div>
      `;
    }

    this.sessionListElement.innerHTML = html;
  }

  /**
   * Group sessions based on current grouping mode
   */
  private groupSessions(sessions: ChatSession[]): SessionGroup[] {
    // Sort: pinned first, then by updated_at desc
    const sorted = [...sessions].sort((a, b) => {
      if (a.pinned && !b.pinned) return -1;
      if (!a.pinned && b.pinned) return 1;
      return b.updatedAt - a.updatedAt;
    });

    if (this.groupBy === "none") {
      return [{ label: "", sessions: sorted }];
    }

    if (this.groupBy === "soul") {
      const groupsMap = new Map<string, ChatSession[]>();

      for (const session of sorted) {
        const soulName = this.getSoulName(session.soulId);
        if (!groupsMap.has(soulName)) {
          groupsMap.set(soulName, []);
        }
        groupsMap.get(soulName)!.push(session);
      }

      return Array.from(groupsMap.entries()).map(([soulName, sessions]) => ({
        label: soulName,
        sessions,
      }));
    }

    // Group by date
    const groupsMap = new Map<string, ChatSession[]>();
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;

    for (const session of sorted) {
      const daysDiff = Math.floor((now - session.updatedAt) / oneDay);
      let groupLabel: string;

      if (daysDiff === 0) {
        groupLabel = "今天";
      } else if (daysDiff === 1) {
        groupLabel = "昨天";
      } else if (daysDiff < 7) {
        groupLabel = "本周";
      } else if (daysDiff < 30) {
        groupLabel = "本月";
      } else {
        groupLabel = "更早";
      }

      if (!groupsMap.has(groupLabel)) {
        groupsMap.set(groupLabel, []);
      }
      groupsMap.get(groupLabel)!.push(session);
    }

    return Array.from(groupsMap.entries()).map(([label, sessions]) => ({
      label,
      sessions,
    }));
  }

  /**
   * Get soul display name
   */
  private getSoulName(soulId: string): string {
    const soul = SoulManager.getSoul(soulId);
    return soul?.name || soulId;
  }

  /**
   * Format session timestamp for display
   */
  private formatSessionTime(timestamp: number): string {
    const now = Date.now();
    const diff = now - timestamp;
    const oneDay = 24 * 60 * 60 * 1000;

    if (diff < oneDay) {
      // Show time if today
      const date = new Date(timestamp);
      return date.toLocaleTimeString("zh-CN", { hour: "2-digit", minute: "2-digit" });
    } else if (diff < 2 * oneDay) {
      return "昨天";
    } else if (diff < 7 * oneDay) {
      const days = Math.floor(diff / oneDay);
      return `${days} 天前`;
    } else {
      const date = new Date(timestamp);
      return date.toLocaleDateString("zh-CN", { month: "short", day: "numeric" });
    }
  }

  /**
   * Bind event listeners
   */
  private bindEvents(): void {
    // Search input
    this.handleSearchBound = (e: Event) => {
      this.filterQuery = (e.target as HTMLInputElement).value;
      this.renderSessionList();
    };
    this.searchInput?.addEventListener("input", this.handleSearchBound);

    // Group select
    this.handleGroupChangeBound = (e: Event) => {
      this.setGroupBy((e.target as HTMLSelectElement).value as SessionGroupBy);
    };
    this.groupSelect?.addEventListener("change", this.handleGroupChangeBound);

    // New session button
    this.handleNewSessionBound = (e: Event) => {
      e.preventDefault();
      this.createNewSession();
    };
    this.newSessionBtn?.addEventListener("click", this.handleNewSessionBound);

    // Session list click delegation
    this.handleSessionClickBound = (e: Event) => {
      const target = e.target as HTMLElement;
      const sessionItem = target.closest(".session-item") as HTMLElement;

      if (!sessionItem) return;

      const sessionId = sessionItem.dataset.sessionId;
      if (!sessionId) return;

      // Check if it's an action button
      const action = target.getAttribute("data-action");
      if (action) {
        e.preventDefault();
        e.stopPropagation();

        switch (action) {
          case "export":
            this.exportSession(sessionId);
            break;
          case "pin":
            this.pinSession(sessionId);
            break;
          case "delete":
            this.deleteSession(sessionId);
            break;
        }
        return;
      }

      // Session selection
      this.selectSession(sessionId);
    };
    this.sessionListElement?.addEventListener("click", this.handleSessionClickBound);
  }

  /**
   * Select a session
   */
  selectSession(sessionId: string): void {
    this.selectedSessionId = sessionId;
    this.renderSessionList();
    this.onSessionSelect?.(sessionId);
    log(`Selected session: ${sessionId}`);
  }

  /**
   * Create a new session
   */
  createNewSession(): void {
    const activeSoulId = SoulManager.getActiveSoulId();

    chatHistoryStore.createSession(activeSoulId)
      .then((session) => {
        this.sessions.unshift(session);
        this.selectedSessionId = session.id;
        this.renderSessionList();
        this.onSessionCreate?.(session);
        log(`Created new session: ${session.id}`);
      })
      .catch((e) => {
        logError("Failed to create session:", e);
      });
  }

  /**
   * Delete a session
   */
  deleteSession(sessionId: string): void {
    // Confirm deletion
    if (!confirm("确定要删除这个对话吗？此操作无法撤销。")) {
      return;
    }

    chatHistoryStore.deleteSession(sessionId)
      .then(() => {
        this.sessions = this.sessions.filter(s => s.id !== sessionId);

        // If deleted session was selected, clear selection
        if (this.selectedSessionId === sessionId) {
          this.selectedSessionId = null;
        }

        this.renderSessionList();
        this.onSessionDelete?.(sessionId);
        log(`Deleted session: ${sessionId}`);
      })
      .catch((e) => {
        logError("Failed to delete session:", e);
      });
  }

  /**
   * Export a session
   */
  exportSession(sessionId: string): void {
    exportDialog.show({
      sessionId,
      onExportComplete: (filename) => {
        log(`Exported session ${sessionId} to ${filename}`);
      },
    });
  }

  /**
   * Pin/unpin a session
   */
  pinSession(sessionId: string): void {
    chatHistoryStore.toggleSessionPin(sessionId)
      .then((isPinned) => {
        const session = this.sessions.find(s => s.id === sessionId);
        if (session) {
          session.pinned = isPinned;
          this.renderSessionList();
          log(`Session ${sessionId} ${isPinned ? "pinned" : "unpinned"}`);
        }
      })
      .catch((e) => {
        logError("Failed to pin session:", e);
      });
  }

  /**
   * Update session title
   */
  updateSessionTitle(sessionId: string, title: string): void {
    chatHistoryStore.updateSessionTitle(sessionId, title)
      .then(() => {
        const session = this.sessions.find(s => s.id === sessionId);
        if (session) {
          session.title = title;
          this.renderSessionList();
          log(`Updated session title: ${sessionId}`);
        }
      })
      .catch((e) => {
        logError("Failed to update session title:", e);
      });
  }

  /**
   * Set filter query
   */
  filter(query: string): void {
    this.filterQuery = query;
    if (this.searchInput) {
      this.searchInput.value = query;
    }
    this.renderSessionList();
  }

  /**
   * Set grouping mode
   */
  setGroupBy(groupBy: SessionGroupBy): void {
    this.groupBy = groupBy;

    // Save preference
    Zotero.Prefs.set(
      "extensions.zotero.zoteroclaw.chat.sidebar.groupBy",
      groupBy,
      true
    );

    // Update select if needed
    if (this.groupSelect) {
      this.groupSelect.value = groupBy;
    }

    this.renderSessionList();
    log(`Session grouping changed to: ${groupBy}`);
  }

  /**
   * Refresh the session list
   */
  async refresh(): Promise<void> {
    await this.loadSessions();
  }

  /**
   * Get the currently selected session ID
   */
  getSelectedSessionId(): string | null {
    return this.selectedSessionId;
  }

  /**
   * Set the selected session ID without triggering callbacks
   */
  setSelectedSessionId(sessionId: string | null): void {
    this.selectedSessionId = sessionId;
    this.renderSessionList();
  }

  /**
   * Escape HTML to prevent XSS
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  /**
   * Clean up event listeners and DOM
   */
  destroy(): void {
    // Remove event listeners
    if (this.searchInput && this.handleSearchBound) {
      this.searchInput.removeEventListener("input", this.handleSearchBound);
    }
    if (this.groupSelect && this.handleGroupChangeBound) {
      this.groupSelect.removeEventListener("change", this.handleGroupChangeBound);
    }
    if (this.newSessionBtn && this.handleNewSessionBound) {
      this.newSessionBtn.removeEventListener("click", this.handleNewSessionBound);
    }
    if (this.sessionListElement && this.handleSessionClickBound) {
      this.sessionListElement.removeEventListener("click", this.handleSessionClickBound);
    }

    // Clear references
    this.containerElement = null;
    this.searchInput = null;
    this.groupSelect = null;
    this.sessionListElement = null;
    this.newSessionBtn = null;
    this.handleSearchBound = null;
    this.handleGroupChangeBound = null;
    this.handleNewSessionBound = null;
    this.handleSessionClickBound = null;
    this.handleSessionActionBound = null;

    // Clear callbacks
    this.onSessionSelect = undefined;
    this.onSessionCreate = undefined;
    this.onSessionDelete = undefined;

    // Clear data
    this.sessions = [];
    this.selectedSessionId = null;
    this.filterQuery = "";

    this.initialized = false;
    log("ChatSidebar destroyed");
  }
}

// Export singleton instance
const chatSidebar = new ChatSidebar();

export default chatSidebar;
export { ChatSidebar, type SessionGroup };
