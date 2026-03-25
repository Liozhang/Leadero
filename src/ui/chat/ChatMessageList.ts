/**
 * Chat Message List Component
 * Displays chat messages with markdown rendering, actions, and scroll handling
 */

import { markdownToHtml } from "../../utils/markdown";
import { log, logError } from "../../utils/logger";
import type { ChatMessage, ChatMessageMetadata } from "../../types/chat";
import type { StreamChunkType } from "../../types/ai";

/**
 * Message action type
 */
type MessageAction = "copy" | "regenerate" | "delete" | "edit" | "save" | "cancel";

/**
 * Message edit state
 */
interface MessageEditState {
  messageId: string;
  originalContent: string;
  isEditing: boolean;
}

/**
 * Chat message list component
 */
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

  /**
   * Create a new message list
   */
  constructor(options?: {
    maxMessages?: number;
    onAction?: (messageId: string, action: MessageAction, data?: any) => void;
  }) {
    this.maxMessages = options?.maxMessages || 100;
    this.onActionCallback = options?.onAction || null;
  }

  /**
   * Render the message list container
   */
  render(): HTMLElement {
    const container = document.createElement("div");
    container.className = "chat-message-list";

    // Enable auto-scroll on first render
    this.container = container;

    // Add scroll listener to detect user scrolling
    this.boundHandleScroll = this.handleScroll.bind(this);
    container.addEventListener("scroll", this.boundHandleScroll, { passive: true });

    // Render existing messages
    this.messages.forEach((msg) => this.appendMessageElement(msg));

    return container;
  }

  /**
   * Set callback for message actions
   */
  onAction(callback: (messageId: string, action: MessageAction, data?: any) => void): void {
    this.onActionCallback = callback;
  }

  /**
   * Append a message to the list
   */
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

  /**
   * Clear all messages
   */
  clear(): void {
    this.messages = [];
    if (this.container) {
      this.container.innerHTML = "";
    }
    this.messageElements.clear();
  }

  /**
   * Scroll to bottom smoothly
   */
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

  /**
   * Scroll to a specific message
   */
  scrollToMessage(messageId: string): void {
    const element = this.messageElements.get(messageId);
    if (element && this.container) {
      element.scrollIntoView({ behavior: "smooth", block: "center" });
      // Highlight temporarily
      element.classList.add("highlighted");
      setTimeout(() => element.classList.remove("highlighted"), 2000);
    }
  }

  /**
   * Update a message (e.g., after regeneration)
   */
  updateMessage(message: ChatMessage): void {
    const existingElement = this.messageElements.get(message.id);
    if (existingElement && this.container) {
      const newElement = this.renderMessage(message);
      existingElement.replaceWith(newElement);
      this.messageElements.set(message.id, newElement);
    }
  }

  /**
   * Remove a message from the list
   */
  removeMessage(messageId: string): void {
    const index = this.messages.findIndex((m) => m.id === messageId);
    if (index !== -1) {
      this.messages.splice(index, 1);
      this.removeMessageElement(messageId);
    }
  }

  /**
   * Get all messages
   */
  getMessages(): ChatMessage[] {
    return [...this.messages];
  }

  /**
   * Get message by ID
   */
  getMessage(messageId: string): ChatMessage | undefined {
    return this.messages.find((m) => m.id === messageId);
  }

  /**
   * Show loading indicator
   */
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

  /**
   * Hide loading indicator
   */
  hideLoading(): void {
    const loading = this.container?.querySelector("#message-loading");
    if (loading) {
      loading.remove();
    }
  }

  /**
   * Show error message
   */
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

  /**
   * Create a new streaming message element
   */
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
          <span class="message-time">生成中...</span>
          <span class="streaming-indicator">●</span>
        </div>
        <div class="message-body streaming-body"></div>
      </div>
      <div class="message-actions streaming-actions">
        <button class="message-action btn-stop" title="停止生成">⏹</button>
      </div>
    `;

    this.container.appendChild(messageDiv);
    this.messageElements.set(messageId, messageDiv);
    this.scrollToBottom(true);

    return messageDiv;
  }

  /**
   * Append content to a streaming message
   */
  appendStreamingContent(messageId: string, content: string): void {
    const element = this.messageElements.get(messageId);
    if (!element) return;

    const bodyElement = element.querySelector(".streaming-body");
    if (bodyElement) {
      bodyElement.innerHTML = markdownToHtml(content);
      this.scrollToBottom(true);
    }
  }

  /**
   * Update streaming message state
   */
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
        timeLabel.textContent = "生成中...";
        break;
      case "error":
        indicator.textContent = "✕";
        indicator.className = "streaming-indicator error";
        timeLabel.textContent = "生成失败";
        break;
      case "done":
        indicator.textContent = "✓";
        indicator.className = "streaming-indicator done";
        timeLabel.textContent = this.formatTime(Date.now());
        // Remove stop button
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

  /**
   * Show error in streaming message
   */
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

  /**
   * Append a single message element to the DOM
   */
  private appendMessageElement(message: ChatMessage): void {
    if (!this.container) return;

    const element = this.renderMessage(message);
    this.container.appendChild(element);
    this.messageElements.set(message.id, element);
  }

  /**
   * Remove a message element from the DOM
   */
  private removeMessageElement(messageId: string): void {
    const element = this.messageElements.get(messageId);
    if (element) {
      element.remove();
      this.messageElements.delete(messageId);
    }
  }

  /**
   * Render a single message
   */
  private renderMessage(message: ChatMessage): HTMLElement {
    const div = document.createElement("div");
    div.className = `chat-message ${message.role}`;
    div.dataset.messageId = message.id;

    // Avatar
    const avatar = this.renderAvatar(message);

    // Content
    const content = this.renderContent(message);

    // Actions
    const actions = this.renderActions(message);

    div.append(avatar, content, actions);

    return div;
  }

  /**
   * Render message avatar
   */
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

  /**
   * Render message content
   */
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

    // Add model info if available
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
      // Show textarea for editing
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

      // Handle keyboard shortcuts
      textarea.addEventListener("keydown", (e) => {
        if (e.key === "Enter" && e.ctrlKey) {
          e.preventDefault();
          this.saveEdit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          this.cancelEdit();
        }
      });

      editContainer.appendChild(textarea);

      // Add hint text
      const hint = document.createElement("div");
      hint.className = "message-edit-hint";
      hint.textContent = "Ctrl+Enter to save, Esc to cancel";
      editContainer.appendChild(hint);

      content.appendChild(editContainer);
    } else {
      // Body with rendered markdown
      const body = document.createElement("div");
      body.className = "message-body";

      if (message.role === "error") {
        body.innerHTML = `<span class="error-text">${this.escapeHtml(message.content)}</span>`;
      } else {
        body.innerHTML = markdownToHtml(message.content);
      }

      content.appendChild(body);
    }

    // Tool calls
    if (message.metadata?.toolCalls && message.metadata.toolCalls.length > 0) {
      const toolDiv = this.renderToolCalls(message.metadata.toolCalls);
      content.appendChild(toolDiv);
    }

    // Attachments
    if (message.metadata?.attachments && message.metadata.attachments.length > 0) {
      const attachDiv = this.renderAttachments(message.metadata.attachments);
      content.appendChild(attachDiv);
    }

    return content;
  }

  /**
   * Render tool calls
   */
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

  /**
   * Render attachments
   */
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

  /**
   * Render message actions
   */
  private renderActions(message: ChatMessage): HTMLElement {
    const actions = document.createElement("div");
    actions.className = "message-actions";

    // Check if this message is being edited
    const isEditing = this.editState?.isEditing && this.editState?.messageId === message.id;

    if (isEditing) {
      // Show save and cancel buttons in edit mode
      const saveBtn = this.createActionButton("save", "💾", "保存", () => {
        this.handleAction(message.id, "save");
      });
      actions.appendChild(saveBtn);

      const cancelBtn = this.createActionButton("cancel", "✕", "取消", () => {
        this.handleAction(message.id, "cancel");
      });
      actions.appendChild(cancelBtn);
    } else {
      // Copy button
      const copyBtn = this.createActionButton("copy", "📋", "复制", () => {
        this.copyToClipboard(message.content);
      });
      actions.appendChild(copyBtn);

      // Edit button (for user messages only)
      if (message.role === "user") {
        const editBtn = this.createActionButton("edit", "✏️", "编辑", () => {
          this.startEdit(message);
        });
        actions.appendChild(editBtn);
      }

      // Regenerate button (for assistant messages)
      if (message.role === "assistant") {
        const regenerateBtn = this.createActionButton("regenerate", "🔄", "重新生成", () => {
          this.handleAction(message.id, "regenerate");
        });
        actions.appendChild(regenerateBtn);
      }

      // Delete button
      const deleteBtn = this.createActionButton("delete", "🗑️", "删除", () => {
        this.handleAction(message.id, "delete");
      });
      actions.appendChild(deleteBtn);
    }

    return actions;
  }

  /**
   * Create an action button
   */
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
    button.onclick = (e) => {
      e.preventDefault();
      e.stopPropagation();
      onClick();
    };
    return button;
  }

  /**
   * Handle scroll events to detect user scrolling
   */
  private handleScroll(): void {
    this.userScrolled = true;

    // Clear previous timeout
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

  /**
   * Copy text to clipboard
   */
  private copyToClipboard(text: string): void {
    // Use Zotero's clipboard if available
    if ((window as any).Zotero?.Clipboard) {
      (window as any).Zotero.Clipboard.copy(text);
    } else {
      // Fallback to navigator.clipboard
      navigator.clipboard.writeText(text).catch(logError);
    }
    log("Copied to clipboard");
  }

  /**
   * Handle message action
   */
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

  /**
   * Start editing a message
   */
  private startEdit(message: ChatMessage): void {
    // Only user messages can be edited
    if (message.role !== "user") {
      log("Only user messages can be edited");
      return;
    }

    // Cancel any existing edit
    if (this.editState?.isEditing) {
      this.cancelEdit();
    }

    // Set edit state
    this.editState = {
      messageId: message.id,
      originalContent: message.content,
      isEditing: true,
    };

    // Re-render the message to show edit mode
    this.updateMessage(message);

    // Focus the textarea
    setTimeout(() => {
      const textarea = this.container?.querySelector(`textarea[data-edit-message-id="${message.id}"]`) as HTMLTextAreaElement;
      if (textarea) {
        textarea.focus();
        textarea.setSelectionRange(textarea.value.length, textarea.value.length);
      }
    }, 10);

    log(`Started editing message: ${message.id}`);
  }

  /**
   * Cancel editing
   */
  private cancelEdit(): void {
    if (!this.editState?.isEditing) return;

    const messageId = this.editState.messageId;
    this.editState = null;

    // Re-render the message to restore original view
    const message = this.messages.find(m => m.id === messageId);
    if (message) {
      this.updateMessage(message);
    }

    log(`Cancelled editing message: ${messageId}`);
  }

  /**
   * Save edited message
   */
  private saveEdit(): void {
    if (!this.editState?.isEditing) return;

    const textarea = this.container?.querySelector(`textarea[data-edit-message-id="${this.editState.messageId}"]`) as HTMLTextAreaElement;
    if (!textarea) {
      log("Edit textarea not found");
      return;
    }

    const newContent = textarea.value.trim();
    if (!newContent) {
      log("Cannot save empty message");
      return;
    }

    const messageId = this.editState.messageId;
    this.editState = null;

    // Notify callback to handle the actual save
    if (this.onActionCallback) {
      this.onActionCallback(messageId, "edit", { content: newContent });
    }

    log(`Saved edited message: ${messageId}`);
  }

  /**
   * Get current edit state
   */
  getEditState(): MessageEditState | null {
    return this.editState;
  }

  /**
   * Get display label for role
   */
  private getRoleLabel(role: string): string {
    const labels: Record<string, string> = {
      user: "你",
      assistant: "Claw",
      system: "系统",
      error: "错误",
    };
    return labels[role] || role;
  }

  /**
   * Format timestamp to relative time
   */
  private formatTime(timestamp: number): string {
    const now = Date.now();
    const diff = now - timestamp;

    const minutes = Math.floor(diff / 60000);
    const hours = Math.floor(diff / 3600000);
    const days = Math.floor(diff / 86400000);

    if (minutes < 1) return "刚刚";
    if (minutes < 60) return `${minutes} 分钟前`;
    if (hours < 24) return `${hours} 小时前`;
    if (days < 7) return `${days} 天前`;

    return new Date(timestamp).toLocaleDateString();
  }

  /**
   * Get icon for tool name
   */
  private getToolIcon(toolName: string): string {
    const icons: Record<string, string> = {
      "search_items": "🔍",
      "get_item": "📄",
      "get_notes": "📝",
      "get_annotations": "💬",
      "create_note": "✏️",
      "get_pdf_text": "📖",
    };
    return icons[toolName] || "🔧";
  }

  /**
   * Format tool name for display
   */
  private formatToolName(name: string): string {
    return name.replace(/_/g, " ").replace(/([A-Z])/g, " $1").trim();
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
   * Destroy the component
   */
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
