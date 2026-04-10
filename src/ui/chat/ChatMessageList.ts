/**
 * Chat Message List Component
 * Displays chat messages with markdown rendering, actions, and scroll handling
 */

import { markdownToHtml } from "../../utils/markdown";
import { getString, formatRelativeTime } from "../../utils/locale";

import type { ChatMessage, ChatMessageMetadata } from "../../types/chat";
import type { StreamChunkType } from "../../types/ai";

type MessageAction = "copy" | "regenerate" | "delete" | "edit" | "save" | "cancel";

interface MessageEditState {
  messageId: string;
  originalContent: string;
  isEditing: boolean;
}

export class ChatMessageList {
  private messages: ChatMessage[] = [];
  private container: HTMLElement | null = null;
  private autoScroll: boolean = true;
  private maxMessages: number = 100;
  private messageElements: Map<string, HTMLElement> = new Map();
  private userScrolled: boolean = false;
  private scrollTimeout: number | null = null;
  private boundHandleScroll: (() => void) | null = null;
  private onActionCallback: ((messageId: string, action: MessageAction, data?: any) => void) | null = null;
  private editState: MessageEditState | null = null;

  constructor(options?: {
    maxMessages?: number;
    onAction?: (messageId: string, action: MessageAction, data?: any) => void;
  }) {
    this.maxMessages = options?.maxMessages || 100;
    this.onActionCallback = options?.onAction || null;
  }

  render(): HTMLElement {
    const container = document.createElement("div");
    container.className = "chat-message-list";

    // Enable auto-scroll on first render
    this.container = container;

    // Add scroll listener to detect user scrolling
    this.boundHandleScroll = this.handleScroll.bind(this);
    container.addEventListener("scroll", this.boundHandleScroll, { passive: true });

    this.messages.forEach((msg) => this.appendMessageElement(msg));

    return container;
  }

  onAction(callback: (messageId: string, action: MessageAction, data?: any) => void): void {
    this.onActionCallback = callback;
  }

  appendMessage(message: ChatMessage): void {
    this.messages.push(message);

    // Trim old messages if exceeding limit
    if (this.messages.length > this.maxMessages) {
      const removed = this.messages.splice(0, this.messages.length - this.maxMessages);
      removed.forEach((msg) => this.removeMessageElement(msg.id));
    }

    this.appendMessageElement(message);

    // Auto-scroll to bottom
    if (this.autoScroll) {
      this.scrollToBottom(true);
    }
  }

  clear(): void {
    this.messages = [];
    if (this.container) {
      // XUL 安全沙箱要求：必须逐个移除子节点，不能使用 innerHTML = ""
      while (this.container.firstChild) {
        this.container.removeChild(this.container.firstChild);
      }
    }
    this.messageElements.clear();
  }

  scrollToBottom(smooth: boolean = true): void {
    if (!this.container) return;

    if (smooth) {
      this.container.scrollTo({
        top: this.container.scrollHeight,
        behavior: "smooth",
      });
    } else {
      this.container.scrollTop = this.container.scrollHeight;
    }
  }

  scrollToMessage(messageId: string): void {
    const element = this.messageElements.get(messageId);
    if (element && this.container) {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      element.classList.add("highlighted");
      setTimeout(() => element.classList.remove("highlighted"), 2000);
    }
  }

  updateMessage(message: ChatMessage): void {
    const existingElement = this.messageElements.get(message.id);
    if (existingElement && this.container) {
      const newElement = this.renderMessage(message);
      existingElement.replaceWith(newElement);
      this.messageElements.set(message.id, newElement);
    }
  }

  removeMessage(messageId: string): void {
    const index = this.messages.findIndex((m) => m.id === messageId);
    if (index !== -1) {
      this.messages.splice(index, 1);
      this.removeMessageElement(messageId);
    }
  }

  getMessages(): ChatMessage[] {
    return [...this.messages];
  }

  getMessage(messageId: string): ChatMessage | undefined {
    return this.messages.find((m) => m.id === messageId);
  }

  showLoading(): void {
    if (!this.container) return;

    const loading = document.createElement("div");
    loading.className = "chat-message assistant loading";
    loading.id = "message-loading";
    loading.innerHTML = `
      <div class="message-avatar">🤖</div>
      <div class="message-content">
        <div class="message-body loading-dots">
          <span></span><span></span><span></span>
        </div>
      </div>
    `;
    this.container.appendChild(loading);
    this.scrollToBottom(true);
  }

  hideLoading(): void {
    const loading = this.container?.querySelector("#message-loading");
    if (loading) {
      loading.remove();
    }
  }

  showError(message: string): void {
    if (!this.container) return;

    const errorDiv = document.createElement("div");
    errorDiv.className = "chat-message error";
    errorDiv.innerHTML = `
      <div class="message-avatar">⚠️</div>
      <div class="message-content">
        <div class="message-body">${this.escapeHtml(message)}</div>
      </div>
    `;
    this.container.appendChild(errorDiv);
    this.scrollToBottom(true);
  }

  createStreamingMessage(messageId: string): HTMLElement | null {
    if (!this.container) return null;

    const messageDiv = document.createElement("div");
    messageDiv.className = "chat-message assistant streaming";
    messageDiv.dataset.messageId = messageId;

    messageDiv.innerHTML = `
      <div class="message-avatar">🤖</div>
      <div class="message-content">
        <div class="message-header">
          <span class="message-role">Claw</span>
          <span class="message-time">${getString("chat-msg-generating")}</span>
          <span class="streaming-indicator">●</span>
        </div>
        <div class="message-body streaming-body"></div>
      </div>
      <div class="message-actions streaming-actions">
        <div class="message-action btn-stop" title="${getString("chat-msg-stop-generation")}">⏹</div>
      </div>
    `;

    this.container.appendChild(messageDiv);
    this.messageElements.set(messageId, messageDiv);
    this.scrollToBottom(true);

    return messageDiv;
  }

  appendStreamingContent(messageId: string, content: string): void {
    const element = this.messageElements.get(messageId);
    if (!element) return;

    const bodyElement = element.querySelector(".streaming-body");
    if (bodyElement) {
      bodyElement.innerHTML = markdownToHtml(content);
      this.scrollToBottom(true);
    }
  }

  updateStreamingState(messageId: string, state: "streaming" | "error" | "done"): void {
    const element = this.messageElements.get(messageId);
    if (!element) return;

    const indicator = element.querySelector(".streaming-indicator") as HTMLElement;
    const timeLabel = element.querySelector(".message-time") as HTMLElement;
    const actions = element.querySelector(".streaming-actions");

    if (!indicator || !timeLabel || !actions) return;

    switch (state) {
      case "streaming":
        indicator.textContent = "●";
        indicator.className = "streaming-indicator active";
        timeLabel.textContent = getString("chat-msg-generating");
        break;
      case "error":
        indicator.textContent = "✕";
        indicator.className = "streaming-indicator error";
        timeLabel.textContent = getString("chat-msg-generation-failed");
        break;
      case "done":
        indicator.textContent = "✓";
        indicator.className = "streaming-indicator done";
        timeLabel.textContent = this.formatTime(Date.now());
        actions.remove();
        element.classList.remove("streaming");
        break;
    }
  }

  /**
   * Finalize a streaming message by converting it to a regular message
   */
  finalizeStreamingMessage(
    messageId: string,
    message: ChatMessage
  ): void {
    const existingElement = this.messageElements.get(messageId);
    if (existingElement && this.container) {
      const newElement = this.renderMessage(message);
      existingElement.replaceWith(newElement);
      this.messageElements.set(message.id, newElement);
    }
  }

  showStreamingError(messageId: string, error: string): void {
    const element = this.messageElements.get(messageId);
    if (!element) return;

    this.updateStreamingState(messageId, "error");

    const bodyElement = element.querySelector(".streaming-body");
    if (bodyElement) {
      bodyElement.innerHTML = `<span class="error-text">${this.escapeHtml(error)}</span>`;
    }
  }

  // ==================== Private Methods ====================

  private appendMessageElement(message: ChatMessage): void {
    if (!this.container) return;

    const element = this.renderMessage(message);
    this.container.appendChild(element);
    this.messageElements.set(message.id, element);
  }

  private removeMessageElement(messageId: string): void {
    const element = this.messageElements.get(messageId);
    if (element) {
      element.remove();
      this.messageElements.delete(messageId);
    }
  }

  private renderMessage(message: ChatMessage): HTMLElement {
    const div = document.createElement("div");
    div.className = `chat-message ${message.role}`;
    div.dataset.messageId = message.id;

    const avatar = this.renderAvatar(message);

    const content = this.renderContent(message);

    const actions = this.renderActions(message);

    div.append(avatar, content, actions);

    return div;
  }

  private renderAvatar(message: ChatMessage): HTMLElement {
    const avatar = document.createElement("div");
    avatar.className = "message-avatar";

    const icons: Record<string, string> = {
      user: "👤",
      assistant: "🤖",
      system: "⚙️",
      error: "⚠️",
    };

    avatar.textContent = icons[message.role] || "💬";
    return avatar;
  }

  private renderContent(message: ChatMessage): HTMLElement {
    const content = document.createElement("div");
    content.className = "message-content";

    // Header with role, time, and optional model
    const header = document.createElement("div");
    header.className = "message-header";

    const roleLabel = document.createElement("span");
    roleLabel.className = "message-role";
    roleLabel.textContent = this.getRoleLabel(message.role);

    const timeLabel = document.createElement("span");
    timeLabel.className = "message-time";
    timeLabel.textContent = this.formatTime(message.timestamp);
    timeLabel.title = new Date(message.timestamp).toLocaleString();

    header.append(roleLabel, timeLabel);

    if (message.metadata?.model) {
      const modelLabel = document.createElement("span");
      modelLabel.className = "message-model";
      modelLabel.textContent = message.metadata.model;
      header.appendChild(modelLabel);
    }

    content.appendChild(header);

    // Check if this message is being edited
    const isEditing = this.editState?.isEditing && this.editState?.messageId === message.id;

    if (isEditing && message.role === "user") {
      const editContainer = document.createElement("div");
      editContainer.className = "message-edit-container";

      const textarea = document.createElement("textarea");
      textarea.className = "message-edit-textarea";
      textarea.value = this.editState?.originalContent || message.content;
      textarea.rows = Math.max(3, Math.min(10, (message.content.match(/\n/g) || []).length + 2));
      textarea.dataset.editMessageId = message.id;

      // Auto-resize textarea based on content
      textarea.addEventListener("input", () => {
        textarea.style.height = "auto";
        textarea.style.height = Math.max(60, textarea.scrollHeight) + "px";
      });

      textarea.addEventListener("keydown", (e: KeyboardEvent) => {
        if (e.key === "Enter" && e.ctrlKey) {
          e.preventDefault();
          this.saveEdit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.cancelEdit();
        }
      });

      editContainer.appendChild(textarea);

      const hint = document.createElement("div");
      hint.className = "message-edit-hint";
      hint.textContent = "Ctrl+Enter to save, Esc to cancel";
      editContainer.appendChild(hint);

      content.appendChild(editContainer);
    } else {
      const body = document.createElement("div");
      body.className = "message-body";

      if (message.role === "error") {
        body.innerHTML = `<span class="error-text">${this.escapeHtml(message.content)}</span>`;
      } else {
        body.innerHTML = markdownToHtml(message.content);
      }

      content.appendChild(body);
    }

    if (message.metadata?.toolCalls && message.metadata.toolCalls.length > 0) {
      const toolDiv = this.renderToolCalls(message.metadata.toolCalls);
      content.appendChild(toolDiv);
    }

    if (message.metadata?.attachments && message.metadata.attachments.length > 0) {
      const attachDiv = this.renderAttachments(message.metadata.attachments);
      content.appendChild(attachDiv);
    }

    return content;
  }

  private renderToolCalls(toolCalls: any[]): HTMLElement {
    const div = document.createElement("div");
    div.className = "tool-results";

    toolCalls.forEach((tool) => {
      const result = document.createElement("div");
      result.className = "tool-result";

      const icon = this.getToolIcon(tool.name);
      const label = this.formatToolName(tool.name);

      result.innerHTML = `<span class="tool-icon">${icon}</span><span class="tool-label">${label}</span>`;
      div.appendChild(result);
    });

    return div;
  }

  private renderAttachments(attachments: any[]): HTMLElement {
    const div = document.createElement("div");
    div.className = "message-attachments";

    attachments.forEach((att) => {
      const attDiv = document.createElement("div");
      attDiv.className = "attachment-item";

      const icon = att.type === "image" ? "🖼️" : "📎";
      attDiv.innerHTML = `<span class="attachment-icon">${icon}</span><span class="attachment-name">${this.escapeHtml(att.name || "Attachment")}</span>`;
      div.appendChild(attDiv);
    });

    return div;
  }

  private renderActions(message: ChatMessage): HTMLElement {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    // Check if this message is being edited
    const isEditing = this.editState?.isEditing && this.editState?.messageId === message.id;

    if (isEditing) {
      // Show save and cancel buttons in edit mode
      const saveBtn = this.createActionButton("save", "💾", getString("chat-msg-action-save"), () => {
        this.handleAction(message.id, "save");
      });
      actions.appendChild(saveBtn);

      const cancelBtn = this.createActionButton("cancel", "✕", getString("chat-msg-action-cancel"), () => {
        this.handleAction(message.id, "cancel");
      });
      actions.appendChild(cancelBtn);
    } else {
      const copyBtn = this.createActionButton("copy", "📋", getString("chat-msg-action-copy"), () => {
        this.copyToClipboard(message.content);
      });
      actions.appendChild(copyBtn);

      // Edit button (for user messages only)
      if (message.role === "user") {
        const editBtn = this.createActionButton("edit", "✏️", getString("chat-msg-action-edit"), () => {
          this.startEdit(message);
        });
        actions.appendChild(editBtn);
      }

      // Regenerate button (for assistant messages)
      if (message.role === "assistant") {
        const regenerateBtn = this.createActionButton("regenerate", "🔄", getString("chat-msg-action-regenerate"), () => {
          this.handleAction(message.id, "regenerate");
        });
        actions.appendChild(regenerateBtn);
      }

      const deleteBtn = this.createActionButton("delete", "🗑️", getString("chat-msg-action-delete"), () => {
        this.handleAction(message.id, "delete");
      });
      actions.appendChild(deleteBtn);
    }

    return actions;
  }

  private createActionButton(
    action: MessageAction,
    icon: string,
    title: string,
    onClick: () => void
  ): HTMLElement {
    const button = document.createElement("button");
    button.className = `message-action btn-${action}`;
    button.innerHTML = icon;
    button.title = title;
    button.onclick = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    };
    return button;
  }

  private handleScroll(): void {
    this.userScrolled = true;

    if (this.scrollTimeout !== null) {
      clearTimeout(this.scrollTimeout);
    }

    // Reset auto-scroll after 2 seconds of no scrolling
    this.scrollTimeout = window.setTimeout(() => {
      const container = this.container;
      if (container) {
        const isNearBottom = container.scrollHeight - container.scrollTop - container.clientHeight < 100;
        if (isNearBottom) {
          this.userScrolled = false;
        }
      }
    }, 2000);
  }

  private copyToClipboard(text: string): void {
    // Use Zotero's clipboard if available
    if ((window as any).Zotero?.Clipboard) {
      (window as any).Zotero.Clipboard.copy(text);
    } else {
      // Fallback to navigator.clipboard
      navigator.clipboard.writeText(text).catch(() => {});
    }
  }

  private handleAction(messageId: string, action: MessageAction, data?: any): void {
    switch (action) {
      case "save":
        this.saveEdit();
        break;
      case "cancel":
        this.cancelEdit();
        break;
      default:
        if (this.onActionCallback) {
          this.onActionCallback(messageId, action, data);
        }
    }
  }

  private startEdit(message: ChatMessage): void {
    // Only user messages can be edited
    if (message.role !== "user") {
      return;
    }

    if (this.editState?.isEditing) {
      this.cancelEdit();
    }

    this.editState = {
      messageId: message.id,
      originalContent: message.content,
      isEditing: true,
    };

    // Re-render the message to show edit mode
    this.updateMessage(message);

    setTimeout(() => {
      const textarea = this.container?.querySelector(`textarea[data-edit-message-id="${message.id}"]`) as HTMLTextAreaElement;
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 10);

  }

  private cancelEdit(): void {
    if (!this.editState?.isEditing) return;

    const messageId = this.editState.messageId;
    this.editState = null;

    // Re-render the message to restore original view
    const message = this.messages.find(m => m.id === messageId);
    if (message) {
      this.updateMessage(message);
    }

  }

  private saveEdit(): void {
    if (!this.editState?.isEditing) return;

    const textarea = this.container?.querySelector(`textarea[data-edit-message-id="${this.editState.messageId}"]`) as HTMLTextAreaElement;
    if (!textarea) {
      return;
    }

    const newContent = textarea.value.trim();
    if (!newContent) {
      return;
    }

    const messageId = this.editState.messageId;
    this.editState = null;

    // Notify callback to handle the actual save
    if (this.onActionCallback) {
      this.onActionCallback(messageId, "edit", { content: newContent });
    }

  }

  getEditState(): MessageEditState | null {
    return this.editState;
  }

  private getRoleLabel(role: string): string {
    const labels: Record<string, string> = {
      user: getString("chat-msg-role-user"),
      assistant: getString("chat-msg-role-assistant"),
      system: getString("chat-msg-role-system"),
      error: getString("chat-msg-role-error"),
    };
    return labels[role] || role;
  }

  private formatTime(timestamp: number): string {
    return formatRelativeTime(timestamp);
  }

  private getToolIcon(toolName: string): string {
    const icons: Record<string, string> = {
      "search-library": "🔍",
      "get_item": "📄",
      "get_notes": "📝",
      "get_annotations": "💬",
      "create_note": "✏️",
      "get_pdf_text": "📖",
    };
    return icons[toolName] || "🔧";
  }

  private formatToolName(name: string): string {
    return name.replace(/_/g, " ").replace(/([A-Z])/g, " $1").trim();
  }

  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }

  destroy(): void {
    if (this.container) {
      if (this.boundHandleScroll) {
        this.container.removeEventListener("scroll", this.boundHandleScroll);
        this.boundHandleScroll = null;
      }
    }
    if (this.scrollTimeout !== null) {
      clearTimeout(this.scrollTimeout);
      this.scrollTimeout = null;
    }
    this.clear();
    this.container = null;
    this.messageElements.clear();
  }
}

export default ChatMessageList;
