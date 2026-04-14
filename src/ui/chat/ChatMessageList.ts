/**
 * Chat Message List Component
 * Displays chat messages with markdown rendering, actions, and scroll handling
 */

import { markdownToHtml } from "../../utils/markdown";
import { getString, formatRelativeTime } from "../../utils/locale";

import type { ChatMessage, ChatMessageMetadata } from "../../types/chat";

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

    const thinkingSection = this.renderThinkingAndToolsSection(message.metadata);
    if (thinkingSection) {
      content.appendChild(thinkingSection);
    }

    if (message.metadata?.attachments && message.metadata.attachments.length > 0) {
      const attachDiv = this.renderAttachments(message.metadata.attachments);
      content.appendChild(attachDiv);
    }

    return content;
  }

  private renderThinkingAndToolsSection(metadata: ChatMessageMetadata | undefined): HTMLElement | null {
    const thinkingSteps = metadata?.thinkingSteps;
    const toolCalls = metadata?.toolCalls;

    if ((!thinkingSteps || thinkingSteps.length === 0) && (!toolCalls || toolCalls.length === 0)) {
      return null;
    }

    const section = document.createElement("div");
    section.className = "thinking-tools-section";

    // Summary line (always visible, clickable)
    const summary = document.createElement("div");
    summary.className = "thinking-tools-summary";

    const hasThinking = thinkingSteps && thinkingSteps.length > 0;
    const hasTools = toolCalls && toolCalls.length > 0;

    if (hasThinking && hasTools) {
      summary.textContent = `💭 ${getString("chat-thinking-label")} & 🔧 ${toolCalls!.length} ${getString("chat-tool-calls-label").replace(`(${toolCalls!.length})`, "")}`;
    } else if (hasThinking) {
      summary.textContent = `💭 ${getString("chat-thinking-label")}`;
    } else {
      const successCount = toolCalls!.filter(t => t.success !== false).length;
      const failCount = toolCalls!.length - successCount;
      summary.textContent = `🔧 ${getString("chat-tool-calls-summary")
        .replace("{ $count}", String(toolCalls!.length))
        .replace("{ $success}", String(successCount))
        .replace("{ $failed}", String(failCount))}`;
    }

    summary.addEventListener("click", () => {
      section.classList.toggle("expanded");
    });

    section.appendChild(summary);

    // Detail content (hidden by default)
    const content = document.createElement("div");
    content.className = "thinking-tools-content";

    // Thinking blocks
    if (hasThinking) {
      thinkingSteps!.forEach((step) => {
        const block = document.createElement("div");
        block.className = "thinking-block";
        const label = document.createElement("div");
        label.className = "thinking-block-label";
        label.textContent = `💭 ${getString("chat-thinking-label")}`;
        block.appendChild(label);

        const text = document.createElement("div");
        text.className = "thinking-block-text";
        text.textContent = step;
        block.appendChild(text);

        content.appendChild(block);
      });
    }

    // Tool call cards
    if (hasTools) {
      toolCalls!.forEach((tool) => {
        // Special rendering for generate-image
        if (tool.name === "generate-image" && tool.result) {
          try {
            const data = typeof tool.result === "string" ? JSON.parse(tool.result) : tool.result;
            if (data.success && data.imageId) {
              const imageContainer = document.createElement("div");
              imageContainer.className = "generated-image-container";

              const placeholder = document.createElement("div");
              placeholder.className = "generated-image-placeholder";
              placeholder.textContent = "Loading image...";
              imageContainer.appendChild(placeholder);

              const saveBtn = document.createElement("button");
              saveBtn.className = "generated-image-save-btn";
              saveBtn.textContent = "Save to Zotero";
              saveBtn.style.display = "none";
              imageContainer.appendChild(saveBtn);

              content.appendChild(imageContainer);
              this.loadGeneratedImage(data.imageId, imageContainer, saveBtn, placeholder);
              return;
            }
          } catch { /* fall through */ }
        }

        const card = document.createElement("div");
        const isSuccess = tool.success !== false;
        card.className = `tool-call-card ${isSuccess ? "success" : "failed"}`;

        // Tool name + status
        const nameRow = document.createElement("div");
        nameRow.className = "tool-call-name";
        const icon = this.getToolIcon(tool.name);
        const statusIcon = isSuccess ? "✓" : "✗";
        nameRow.textContent = `${icon} ${this.formatToolName(tool.name)} ${statusIcon}`;
        card.appendChild(nameRow);

        // Arguments
        if (tool.arguments !== undefined) {
          const argsLabel = document.createElement("div");
          argsLabel.className = "tool-call-label";
          argsLabel.textContent = getString("chat-tool-args");
          card.appendChild(argsLabel);

          const argsPre = document.createElement("pre");
          argsPre.className = "tool-call-pre";
          argsPre.textContent = typeof tool.arguments === "string"
            ? tool.arguments
            : JSON.stringify(tool.arguments, null, 2);
          card.appendChild(argsPre);
        }

        // Result
        if (tool.result !== undefined) {
          const resLabel = document.createElement("div");
          resLabel.className = "tool-call-label";
          resLabel.textContent = getString("chat-tool-result");
          card.appendChild(resLabel);

          const resPre = document.createElement("pre");
          resPre.className = "tool-call-pre";
          const resultStr = typeof tool.result === "string"
            ? tool.result
            : JSON.stringify(tool.result, null, 2);
          resPre.textContent = resultStr.length > 2000 ? resultStr.slice(0, 2000) + "\n..." : resultStr;
          card.appendChild(resPre);
        }

        content.appendChild(card);
      });
    }

    section.appendChild(content);
    return section;
  }

  /**
   * Load a generated image from the in-memory cache and render it inline.
   */
  private async loadGeneratedImage(
    imageId: string,
    container: HTMLElement,
    saveBtn: HTMLElement,
    placeholder: HTMLElement,
  ): Promise<void> {
    try {
      const { getCachedImage } = await import("../../core/skill/builtin/atomic/image-generator");
      const cached = getCachedImage(imageId);

      if (!cached) {
        placeholder.textContent = "Image expired or not found";
        return;
      }

      const src = cached.url || cached.base64;
      if (!src) {
        placeholder.textContent = "No image data available";
        return;
      }

      const img = document.createElement("img");
      img.src = src;
      img.alt = cached.prompt || "Generated image";
      img.className = "generated-image";
      img.onload = () => {
        if (placeholder.parentNode) {
          placeholder.parentNode.removeChild(placeholder);
        }
      };
      img.onerror = () => {
        placeholder.textContent = "Failed to load image";
      };

      container.insertBefore(img, saveBtn);
      saveBtn.style.display = "inline-block";

      // Save button handler — capture saveBtn in closure
      const btn = saveBtn;
      saveBtn.addEventListener("click", () => this.saveGeneratedImage(imageId, cached, btn));
    } catch {
      placeholder.textContent = "Failed to load image";
    }
  }

  /**
   * Save a generated image as a Zotero standalone attachment.
   */
  private async saveGeneratedImage(
    imageId: string,
    cached: { base64?: string; url?: string; prompt?: string },
    btn: HTMLElement,
  ): Promise<void> {
    try {
      if (cached.url) {
        // URL mode: download and attach
        const attachment = await (Zotero as any).Attachments.importFromURL({
          url: cached.url,
          contentType: "image/png",
          title: `Generated: ${(cached.prompt || "").slice(0, 50)}`,
        });
        if (attachment) {
          btn.textContent = "Saved!";
          setTimeout(() => { btn.textContent = "Save to Zotero"; }, 2000);
        }
      } else if (cached.base64) {
        // Base64 mode: write to temp file then import
        const base64Data = cached.base64.replace(/^data:image\/\w+;base64,/, "");
        const rawBytes = Uint8Array.from(atob(base64Data), c => c.charCodeAt(0));

        const tmpFile = PathUtils.join(
          (Zotero as any).getTempDirectory().path,
          `leadero-gen-${imageId}.png`
        );

        const IOUtils = (globalThis as any).IOUtils;
        await IOUtils.write(tmpFile, rawBytes);

        const attachment = await (Zotero as any).Attachments.importFromFile({
          file: tmpFile,
          contentType: "image/png",
          title: `Generated: ${(cached.prompt || "").slice(0, 50)}`,
        });

        // Clean up temp file
        try { await IOUtils.remove(tmpFile); } catch { /* ignore */ }

        if (attachment) {
          btn.textContent = "Saved!";
          setTimeout(() => { btn.textContent = "Save to Zotero"; }, 2000);
        }
      }
    } catch (e: any) {
      btn.textContent = "Save failed";
      setTimeout(() => { btn.textContent = "Save to Zotero"; }, 2000);
    }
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
