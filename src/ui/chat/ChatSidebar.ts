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

import { getPref } from "../../utils/prefs";
import { getString, formatRelativeTime } from "../../utils/locale";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import SoulManager from "../../core/soul/SoulManager";
import exportDialog from "../export/ExportDialog";

interface SessionGroup {
  label: string;
  sessions: ChatSession[];
}

class ChatSidebar {
  private sessions: ChatSession[] = [];
  private selectedSessionId: string | null = null;
  private filterQuery: string = "";
  private groupBy: SessionGroupBy = "date";
  // 正在编辑的会话ID（null表示无编辑）
  private editingSessionId: string | null = null;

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

  private onSessionSelect?: (sessionId: string) => void;
  private onSessionCreate?: (session: ChatSession) => void;
  private onSessionDelete?: (sessionId: string) => void;

  private initialized = false;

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

    this.loadPreferences();

    this.render();

    await this.loadSessions();

    this.bindEvents();

    this.initialized = true;
  }

  private loadPreferences(): void {
    const savedGroupBy = getPref("chat.sidebar.groupBy") as SessionGroupBy;
    if (savedGroupBy && ["date", "soul", "none"].includes(savedGroupBy)) {
      this.groupBy = savedGroupBy;
    }
  }

  async loadSessions(): Promise<void> {
    try {
      this.sessions = await chatHistoryStore.listSessions();
      this.renderSessionList();
    } catch (e) {
    }
  }

  private render(): void {
    if (!this.containerElement) return;

    this.containerElement.innerHTML = `
      <div class="chat-sidebar">
        <div class="sidebar-header">
          <div class="sidebar-search">
            <span class="search-icon">🔍</span>
            <input type="text" class="search-input" placeholder="${getString("chat-sidebar-search-placeholder")}" />
          </div>
        </div>

        <div class="sidebar-actions">
          <select class="group-select">
            <option value="date" ${this.groupBy === "date" ? "selected" : ""}>${getString("chat-sidebar-group-date")}</option>
            <option value="soul" ${this.groupBy === "soul" ? "selected" : ""}>${getString("chat-sidebar-group-soul")}</option>
            <option value="none" ${this.groupBy === "none" ? "selected" : ""}>${getString("chat-sidebar-group-all")}</option>
          </select>
        </div>

        <div class="sidebar-sessions">
          <!-- Sessions will be rendered here -->
        </div>

        <div class="sidebar-footer">
          <div class="new-session-btn">${getString("chat-sidebar-new-session")}</div>
        </div>
      </div>
    `;

    this.searchInput = this.containerElement.querySelector(".search-input") as HTMLInputElement;
    this.groupSelect = this.containerElement.querySelector(".group-select") as HTMLSelectElement;
    this.sessionListElement = this.containerElement.querySelector(".sidebar-sessions") as HTMLElement;
    this.newSessionBtn = this.containerElement.querySelector(".new-session-btn") as HTMLButtonElement;
  }

  private renderSessionList(): void {
    if (!this.sessionListElement) return;

    // Filter sessions based on search query
    let filteredSessions = this.sessions;
    if (this.filterQuery) {
      const query = this.filterQuery.toLowerCase();
      filteredSessions = this.sessions.filter(session => {
        if (session.title.toLowerCase().includes(query)) {
          return true;
        }
        if (session.soulId.toLowerCase().includes(query)) {
          return true;
        }
        return false;
      });
    }

    const groups = this.groupSessions(filteredSessions);

    let html = "";
    for (const group of groups) {
      if (group.label) {
        html += `<div class="session-group-label">${this.escapeHtml(group.label)}</div>`;
      }

      for (const session of group.sessions) {
        const isActive = session.id === this.selectedSessionId;
        const isPinned = session.pinned;
        const isEditing = session.id === this.editingSessionId;
        const timeLabel = this.formatSessionTime(session.updatedAt);

        html += `
          <div class="session-item ${isActive ? "active" : ""}"
               data-session-id="${session.id}"
               data-pinned="${isPinned}">
            <div class="session-icon">${isPinned ? "📌" : "💬"}</div>
            <div class="session-info">
              ${isEditing
                ? `<div class="session-title-edit">
                     <input type="text" class="session-title-input" value="${this.escapeHtml(session.title)}" data-session-id="${session.id}" />
                   </div>`
                : `<div class="session-title">${this.escapeHtml(session.title)}</div>`
              }
              <div class="session-meta">
                ${session.soulId} · ${getString("chat-sidebar-messages-count", { args: { count: session.messageCount } })} · ${timeLabel}
              </div>
            </div>
            <div class="session-actions">
              ${isEditing
                ? `<div class="btn-save" title="${getString("chat-sidebar-action-save")}" data-action="save-edit" data-session-id="${session.id}">✅</div>
                   <div class="btn-cancel" title="${getString("chat-sidebar-action-cancel")}" data-action="cancel-edit" data-session-id="${session.id}">❌</div>`
                : `<div class="btn-export" title="${getString("chat-sidebar-action-export")}" data-action="export" data-session-id="${session.id}">📥</div>
                   <div class="btn-edit" title="${getString("chat-sidebar-action-rename")}" data-action="edit" data-session-id="${session.id}">✏️</div>
                   <div class="btn-pin" title="${isPinned ? getString("chat-sidebar-action-unpin") : getString("chat-sidebar-action-pin")}" data-action="pin" data-session-id="${session.id}">${isPinned ? "📍" : "📌"}</div>
                   <div class="btn-delete" title="${getString("chat-sidebar-action-delete")}" data-action="delete" data-session-id="${session.id}">🗑️</div>`
              }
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
            ${this.filterQuery ? getString("chat-sidebar-no-results") : getString("chat-sidebar-empty")}
          </div>
        </div>
      `;
    }

    this.sessionListElement.innerHTML = html;
  }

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

    if (this.groupBy === "paper") {
      const groupsMap = new Map<string, ChatSession[]>();

      for (const session of sorted) {
        const paperId = session.context?.paperItemId || session.context?.itemId;
        let paperTitle: string;
        if (paperId) {
          try {
            const item = Zotero.Items.get(paperId);
            paperTitle = item?.getDisplayName() || `Item ${paperId}`;
          } catch {
            paperTitle = `Item ${paperId}`;
          }
        } else {
          paperTitle = getString("chat-sidebar-group-all");
        }
        if (!groupsMap.has(paperTitle)) {
          groupsMap.set(paperTitle, []);
        }
        groupsMap.get(paperTitle)!.push(session);
      }

      return Array.from(groupsMap.entries()).map(([title, sessions]) => ({
        label: title,
        sessions,
      }));
    }

    const groupsMap = new Map<string, ChatSession[]>();
    const now = Date.now();
    const oneDay = 24 * 60 * 60 * 1000;

    for (const session of sorted) {
      const daysDiff = Math.floor((now - session.updatedAt) / oneDay);
      let groupLabel: string;

      if (daysDiff === 0) {
        groupLabel = getString("chat-sidebar-group-today");
      } else if (daysDiff === 1) {
        groupLabel = getString("chat-sidebar-group-yesterday");
      } else if (daysDiff < 7) {
        groupLabel = getString("chat-sidebar-group-this-week");
      } else if (daysDiff < 30) {
        groupLabel = getString("chat-sidebar-group-this-month");
      } else {
        groupLabel = getString("chat-sidebar-group-earlier");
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

  private getSoulName(soulId: string): string {
    const soul = SoulManager.getSoul(soulId);
    return soul?.name || soulId;
  }

  private formatSessionTime(timestamp: number): string {
    return formatRelativeTime(timestamp);
  }

  private bindEvents(): void {
    this.handleSearchBound = (e: Event) => {
      this.filterQuery = (e.target as HTMLInputElement).value;
      this.renderSessionList();
    };
    this.searchInput?.addEventListener("input", this.handleSearchBound);

    this.handleGroupChangeBound = (e: Event) => {
      this.setGroupBy((e.target as HTMLSelectElement).value as SessionGroupBy);
    };
    this.groupSelect?.addEventListener("change", this.handleGroupChangeBound);

    this.handleNewSessionBound = (e: Event) => {
      e.preventDefault();
      this.createNewSession();
    };
    this.newSessionBtn?.addEventListener("click", this.handleNewSessionBound);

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
          case "edit":
            this.startEdit(sessionId);
            break;
          case "save-edit":
            this.saveEdit(sessionId);
            break;
          case "cancel-edit":
            this.cancelEdit();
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

      this.selectSession(sessionId);
    };
    this.sessionListElement?.addEventListener("click", this.handleSessionClickBound);
  }

  selectSession(sessionId: string): void {
    this.selectedSessionId = sessionId;
    this.renderSessionList();
    this.onSessionSelect?.(sessionId);
  }

  createNewSession(): void {
    const activeSoulId = SoulManager.getActiveSoulId();

    chatHistoryStore.createSession(activeSoulId)
      .then((session) => {
        this.sessions.unshift(session);
        this.selectedSessionId = session.id;
        this.renderSessionList();
        this.onSessionCreate?.(session);
      })
      .catch((e) => {
      });
  }

  deleteSession(sessionId: string): void {
    if (!confirm(getString("chat-sidebar-delete-confirm"))) {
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
      })
      .catch((e) => {
      });
  }

  // 开始编辑会话标题
  private startEdit(sessionId: string): void {
    this.editingSessionId = sessionId;
    this.renderSessionList();

    // 聚焦到输入框
    const input = this.sessionListElement?.querySelector(
      `.session-title-input[data-session-id="${sessionId}"]`
    ) as HTMLInputElement;
    if (input) {
      input.focus();
      input.select();

      // 绑定回车和失焦事件
      const saveOnEnter = (e: KeyboardEvent) => {
        if (e.key === "Enter") {
          e.preventDefault();
          this.saveEdit(sessionId);
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.cancelEdit();
        }
      };
      const saveOnBlur = () => {
        // 延迟保存，避免点击保存按钮时立即触发 blur
        setTimeout(() => this.saveEdit(sessionId), 100);
      };

      input.addEventListener("keydown", saveOnEnter);
      input.addEventListener("blur", saveOnBlur);

      // 存储事件处理引用以便清理
      (input as any)._saveOnEnter = saveOnEnter;
      (input as any)._saveOnBlur = saveOnBlur;
    }
  }

  // 保存编辑
  private saveEdit(sessionId: string): void {
    const input = this.sessionListElement?.querySelector(
      `.session-title-input[data-session-id="${sessionId}"]`
    ) as HTMLInputElement;

    if (!input) {
      this.editingSessionId = null;
      this.renderSessionList();
      return;
    }

    const newTitle = input.value.trim();
    if (!newTitle) {
      this.cancelEdit();
      return;
    }

    // 清理输入框事件监听
    const saveOnEnter = (input as any)._saveOnEnter;
    const saveOnBlur = (input as any)._saveOnBlur;
    if (saveOnEnter) input.removeEventListener("keydown", saveOnEnter);
    if (saveOnBlur) input.removeEventListener("blur", saveOnBlur);

    this.updateSessionTitle(sessionId, newTitle);
    this.editingSessionId = null;
    this.renderSessionList();
  }

  // 取消编辑
  private cancelEdit(): void {
    const sessionId = this.editingSessionId;
    if (!sessionId) return;

    const input = this.sessionListElement?.querySelector(
      `.session-title-input[data-session-id="${sessionId}"]`
    ) as HTMLInputElement;

    if (input) {
      const saveOnEnter = (input as any)._saveOnEnter;
      const saveOnBlur = (input as any)._saveOnBlur;
      if (saveOnEnter) input.removeEventListener("keydown", saveOnEnter);
      if (saveOnBlur) input.removeEventListener("blur", saveOnBlur);
    }

    this.editingSessionId = null;
    this.renderSessionList();
  }

  exportSession(sessionId: string): void {
    exportDialog.show({
      sessionId,
      onExportComplete: (filename) => {
      },
    });
  }

  pinSession(sessionId: string): void {
    chatHistoryStore.toggleSessionPin(sessionId)
      .then((isPinned) => {
        const session = this.sessions.find(s => s.id === sessionId);
        if (session) {
          session.pinned = isPinned;
          this.renderSessionList();
        }
      })
      .catch((e) => {
      });
  }

  updateSessionTitle(sessionId: string, title: string): void {
    chatHistoryStore.updateSessionTitle(sessionId, title)
      .then(() => {
        const session = this.sessions.find(s => s.id === sessionId);
        if (session) {
          session.title = title;
          this.renderSessionList();
        }
      })
      .catch((e) => {
      });
  }

  filter(query: string): void {
    this.filterQuery = query;
    if (this.searchInput) {
      this.searchInput.value = query;
    }
    this.renderSessionList();
  }

  setGroupBy(groupBy: SessionGroupBy): void {
    this.groupBy = groupBy;

    Zotero.Prefs.set(
      "extensions.zotero.leadero.chat.sidebar.groupBy",
      groupBy,
      true
    );

    if (this.groupSelect) {
      this.groupSelect.value = groupBy;
    }

    this.renderSessionList();
  }

  async refresh(): Promise<void> {
    await this.loadSessions();
  }

  getSelectedSessionId(): string | null {
    return this.selectedSessionId;
  }

  setSelectedSessionId(sessionId: string | null): void {
    this.selectedSessionId = sessionId;
    this.renderSessionList();
  }

  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  destroy(): void {
    // 清理可能的编辑状态
    if (this.editingSessionId) {
      const input = this.sessionListElement?.querySelector(
        `.session-title-input[data-session-id="${this.editingSessionId}"]`
      ) as HTMLInputElement;
      if (input) {
        const saveOnEnter = (input as any)._saveOnEnter;
        const saveOnBlur = (input as any)._saveOnBlur;
        if (saveOnEnter) input.removeEventListener("keydown", saveOnEnter);
        if (saveOnBlur) input.removeEventListener("blur", saveOnBlur);
      }
    }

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

    this.onSessionSelect = undefined;
    this.onSessionCreate = undefined;
    this.onSessionDelete = undefined;

    this.sessions = [];
    this.selectedSessionId = null;
    this.filterQuery = "";
    this.editingSessionId = null;

    this.initialized = false;
  }
}

const chatSidebar = new ChatSidebar();

export default chatSidebar;
export { ChatSidebar, type SessionGroup };
