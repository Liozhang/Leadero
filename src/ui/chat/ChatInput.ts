/**
 * ChatInput - Advanced input component for chat interface
 *
 * Features:
 * - Auto-resizing textarea with max height
 * - Character counter with limit
 * - Keyboard shortcuts (Enter, Shift+Enter, Ctrl+K, Arrow keys)
 * - History navigation
 * - Attachments support (files, Zotero items)
 * - Drag & drop support
 * - Auto-complete triggers (/commands, @mentions, #tags)
 * - Paste handling (format cleaning, image support)
 * - Loading state during submission
 */

import Icons, { IconName } from "../../utils/icons";
import { log, logError } from "../../utils/logger";

/**
 * Attachment types
 */
export type AttachmentType = "file" | "image" | "zotero-item";

/**
 * Attachment interface
 */
export interface Attachment {
  type: AttachmentType;
  content: string; // base64 for files/images, item ID for zotero-item
  name: string;
  size?: number;
  mimeType?: string;
}

/**
 * Auto-complete option
 */
interface AutoCompleteOption {
  value: string;
  label: string;
  icon?: string;
}

/**
 * Auto-complete trigger type
 */
type AutoCompleteTrigger = "/" | "@" | "#";

/**
 * Chat input configuration
 */
interface ChatInputConfig {
  maxHeight?: number;
  maxLength?: number;
  placeholder?: string;
  onSubmit?: (content: string, attachments?: Attachment[]) => Promise<void>;
  onAttachmentAdd?: (attachment: Attachment) => void;
  onAttachmentRemove?: (index: number) => void;
}

/**
 * ChatInput class
 */
class ChatInput {
  private container: HTMLElement | null = null;
  private textarea: HTMLTextAreaElement | null = null;
  private attachmentsContainer: HTMLElement | null = null;
  private charCount: HTMLElement | null = null;
  private sendButton: HTMLButtonElement | null = null;
  private clearButton: HTMLButtonElement | null = null;
  private attachButton: HTMLButtonElement | null = null;
  private zoteroButton: HTMLButtonElement | null = null;

  // State
  private attachments: Attachment[] = [];
  private history: string[] = [];
  private historyIndex: number = -1;
  private tempInput: string = ""; // Temporary input when navigating history
  private isSubmitting: boolean = false;

  // Auto-complete
  private autoCompleteMenu: HTMLElement | null = null;
  private currentTrigger: AutoCompleteTrigger | null = null;
  private triggerPosition: number = 0;

  // Configuration
  private config: Required<ChatInputConfig> = {
    maxHeight: 200,
    maxLength: 4000,
    placeholder: "输入消息... (Enter 发送, Shift+Enter 换行)",
    onSubmit: async () => {},
    onAttachmentAdd: () => {},
    onAttachmentRemove: () => {},
  };

  // Event handler references for cleanup
  private boundHandlers: Map<string, Function> = new Map();
  private attachmentClickHandler: ((e: Event) => void) | null = null;

  constructor(config: ChatInputConfig = {}) {
    this.config = { ...this.config, ...config };
  }

  /**
   * Render the input component
   */
  render(): HTMLElement {
    this.container = document.createElement("div");
    this.container.className = "chat-input-container";
    this.container.innerHTML = this.buildHTML();

    // Cache DOM references
    this.cacheDOMReferences();

    // Bind events
    this.bindEvents();

    return this.container;
  }

  /**
   * Focus the input
   */
  focus(): void {
    this.textarea?.focus();
  }

  /**
   * Blur the input
   */
  blur(): void {
    this.textarea?.blur();
  }

  /**
   * Clear the input
   */
  clear(): void {
    if (this.textarea) {
      this.textarea.value = "";
      this.adjustHeight();
      this.updateCharCount();
    }
    this.removeAllAttachments();
  }

  /**
   * Get current input value
   */
  getValue(): string {
    return this.textarea?.value.trim() || "";
  }

  /**
   * Set input value
   */
  setValue(value: string): void {
    if (this.textarea) {
      this.textarea.value = value;
      this.adjustHeight();
      this.updateCharCount();
    }
  }

  /**
   * Add to history
   */
  addToHistory(message: string): void {
    if (message.trim()) {
      this.history.push(message);
      this.historyIndex = this.history.length;
    }
  }

  /**
   * Navigate history
   */
  navigateHistory(direction: "up" | "down"): void {
    if (!this.textarea || this.history.length === 0) return;

    // Save current input if we're at the end
    if (this.historyIndex === this.history.length) {
      this.tempInput = this.textarea.value;
    }

    if (direction === "up") {
      if (this.historyIndex > 0) {
        this.historyIndex--;
        this.textarea.value = this.history[this.historyIndex];
      }
    } else {
      if (this.historyIndex < this.history.length - 1) {
        this.historyIndex++;
        this.textarea.value = this.history[this.historyIndex];
      } else {
        this.historyIndex = this.history.length;
        this.textarea.value = this.tempInput;
      }
    }

    this.adjustHeight();
    this.updateCharCount();

    // Move cursor to end
    const len = this.textarea.value.length;
    this.textarea.setSelectionRange(len, len);
  }

  /**
   * Attach a file
   */
  attachFile(file: File): void {
    const reader = new FileReader();
    reader.onload = (e) => {
      const content = e.target?.result as string;
      const attachment: Attachment = {
        type: file.type.startsWith("image/") ? "image" : "file",
        content,
        name: file.name,
        size: file.size,
        mimeType: file.type,
      };
      this.addAttachment(attachment);
    };
    reader.onerror = () => {
      logError("Failed to read file:", file.name);
      this.showError("Failed to attach file");
    };
    reader.readAsDataURL(file);
  }

  /**
   * Attach a Zotero item
   */
  attachZoteroItem(itemId: number): void {
    try {
      const item = Zotero.Items.get(itemId);
      if (!item) {
        this.showError("Item not found");
        return;
      }

      const attachment: Attachment = {
        type: "zotero-item",
        content: String(itemId),
        name: item.getField("title") || `Item ${itemId}`,
      };

      this.addAttachment(attachment);
    } catch (e) {
      logError("Failed to attach Zotero item:", e);
      this.showError("Failed to attach Zotero item");
    }
  }

  /**
   * Remove an attachment
   */
  removeAttachment(index: number): void {
    if (index >= 0 && index < this.attachments.length) {
      const removed = this.attachments.splice(index, 1)[0];
      this.renderAttachments();
      this.config.onAttachmentRemove(removed);
    }
  }

  /**
   * Remove all attachments
   */
  removeAllAttachments(): void {
    this.attachments = [];
    this.renderAttachments();
  }

  /**
   * Set loading state
   */
  setLoading(loading: boolean): void {
    this.isSubmitting = loading;

    if (this.textarea) {
      this.textarea.disabled = loading;
    }

    if (this.sendButton) {
      this.sendButton.disabled = loading;
    }

    if (this.clearButton) {
      this.clearButton.disabled = loading;
    }

    if (this.attachButton) {
      this.attachButton.disabled = loading;
    }

    if (this.zoteroButton) {
      this.zoteroButton.disabled = loading;
    }
  }

  /**
   * Destroy the component
   */
  destroy(): void {
    // Unbind events
    for (const [selector, handler] of this.boundHandlers) {
      const element = this.container?.querySelector(selector);
      if (element) {
        element.removeEventListener("keydown", handler as EventListener);
        element.removeEventListener("input", handler as EventListener);
        element.removeEventListener("paste", handler as EventListener);
        element.removeEventListener("click", handler as EventListener);
        element.removeEventListener("dragover", handler as EventListener);
        element.removeEventListener("dragleave", handler as EventListener);
        element.removeEventListener("drop", handler as EventListener);
      }
    }
    this.boundHandlers.clear();

    // Remove attachment click handler
    if (this.attachmentClickHandler && this.attachmentsContainer) {
      this.attachmentsContainer.removeEventListener("click", this.attachmentClickHandler);
      this.attachmentClickHandler = null;
    }

    // Hide auto-complete menu
    this.hideAutoComplete();

    // Clear references
    this.container = null;
    this.textarea = null;
    this.attachmentsContainer = null;
    this.charCount = null;
    this.sendButton = null;
    this.clearButton = null;
    this.attachButton = null;
    this.zoteroButton = null;
    this.autoCompleteMenu = null;
  }

  // ==================== Private Methods ====================

  /**
   * Build HTML structure
   */
  private buildHTML(): string {
    return `
      <div class="attachments-preview"></div>
      <textarea
        class="chat-textarea"
        placeholder="${this.config.placeholder}"
        rows="1"
        maxlength="${this.config.maxLength}"
      ></textarea>
      <div class="input-toolbar">
        <button class="btn-attach" data-action="attach" title="附加文件">
          ${Icons.get(IconName.Paperclip, { size: 16 })}
        </button>
        <button class="btn-zotero" data-action="zotero" title="附加 Zotero 条目">
          ${Icons.get(IconName.Bot, { size: 16 })}
        </button>
        <button class="btn-clear" data-action="clear" title="清空">
          ${Icons.get(IconName.Trash, { size: 16 })}
        </button>
        <div class="spacer"></div>
        <span class="char-count">0/${this.config.maxLength}</span>
        <button class="btn-send" data-action="send" title="发送 (Enter)">
          ${Icons.get(IconName.Send, { size: 16 })}
        </button>
      </div>
    `;
  }

  /**
   * Cache DOM element references
   */
  private cacheDOMReferences(): void {
    if (!this.container) return;

    this.textarea = this.container.querySelector(".chat-textarea");
    this.attachmentsContainer = this.container.querySelector(".attachments-preview");
    this.charCount = this.container.querySelector(".char-count");
    this.sendButton = this.container.querySelector(".btn-send");
    this.clearButton = this.container.querySelector(".btn-clear");
    this.attachButton = this.container.querySelector(".btn-attach");
    this.zoteroButton = this.container.querySelector(".btn-zotero");
  }

  /**
   * Bind event listeners
   */
  private bindEvents(): void {
    if (!this.container) return;

    // Textarea events
    if (this.textarea) {
      const handleInput = () => this.handleInput();
      const handleKeyDown = (e: KeyboardEvent) => this.handleKeyDown(e);
      const handlePaste = (e: ClipboardEvent) => this.handlePaste(e);

      this.boundHandlers.set("textarea-input", handleInput);
      this.boundHandlers.set("textarea-keydown", handleKeyDown);
      this.boundHandlers.set("textarea-paste", handlePaste);

      this.textarea.addEventListener("input", handleInput as EventListener);
      this.textarea.addEventListener("keydown", handleKeyDown as EventListener);
      this.textarea.addEventListener("paste", handlePaste as EventListener);
    }

    // Drag & drop
    if (this.container) {
      const handleDragOver = (e: DragEvent) => this.handleDragOver(e);
      const handleDragLeave = (e: DragEvent) => this.handleDragLeave(e);
      const handleDrop = (e: DragEvent) => this.handleDrop(e);

      this.boundHandlers.set("dragover", handleDragOver);
      this.boundHandlers.set("dragleave", handleDragLeave);
      this.boundHandlers.set("drop", handleDrop);

      this.container.addEventListener("dragover", handleDragOver as EventListener);
      this.container.addEventListener("dragleave", handleDragLeave as EventListener);
      this.container.addEventListener("drop", handleDrop as EventListener);
    }

    // Toolbar buttons
    const toolbarButtons = this.container.querySelectorAll(".input-toolbar button");
    toolbarButtons.forEach((btn) => {
      const action = btn.getAttribute("data-action");
      if (action) {
        const handler = () => this.handleToolbarAction(action);
        this.boundHandlers.set(`.btn-${action}`, handler);
        btn.addEventListener("click", handler as EventListener);
      }
    });

    // Attachment removal (delegation)
    this.attachmentClickHandler = (e: Event) => {
      const target = e.target as HTMLElement;
      const removeBtn = target.closest(".btn-remove");
      if (removeBtn) {
        const index = parseInt(removeBtn.getAttribute("data-index") || "-1");
        if (!isNaN(index)) {
          this.removeAttachment(index);
        }
      }
    };
    this.attachmentsContainer?.addEventListener("click", this.attachmentClickHandler);
  }

  /**
   * Handle input event
   */
  private handleInput(): void {
    if (!this.textarea) return;

    this.adjustHeight();
    this.updateCharCount();
    this.checkAutoComplete();
  }

  /**
   * Handle key down event
   */
  private handleKeyDown(event: KeyboardEvent): void {
    if (!this.textarea) return;

    const key = event.key;
    const ctrl = event.ctrlKey || event.metaKey;

    // Enter to send (without shift)
    if (key === "Enter" && !event.shiftKey) {
      event.preventDefault();
      this.submit();
      return;
    }

    // Ctrl/Cmd + K to clear
    if (ctrl && key.toLowerCase() === "k") {
      event.preventDefault();
      this.clear();
      return;
    }

    // Escape to hide auto-complete or cancel
    if (key === "Escape") {
      if (this.autoCompleteMenu?.offsetParent) {
        this.hideAutoComplete();
        event.preventDefault();
        return;
      }
      // If no auto-complete, clear input
      this.clear();
      return;
    }

    // History navigation
    if (key === "ArrowUp") {
      if (ctrl) {
        // Ctrl+Up: previous in history
        event.preventDefault();
        this.navigateHistory("up");
      } else if (!this.autoCompleteMenu?.offsetParent) {
        // Up arrow: navigate history if at first line
        const value = this.textarea.value;
        const selectionStart = this.textarea.selectionStart;
        const beforeCursor = value.substring(0, selectionStart);
        if (beforeCursor.indexOf("\n") === -1) {
          event.preventDefault();
          this.navigateHistory("up");
        }
      }
      return;
    }

    if (key === "ArrowDown") {
      if (ctrl) {
        // Ctrl+Down: next in history
        event.preventDefault();
        this.navigateHistory("down");
      } else if (this.autoCompleteMenu?.offsetParent) {
        // Down arrow: navigate auto-complete menu
        event.preventDefault();
        this.navigateAutoComplete(1);
      }
      return;
    }

    // Auto-complete navigation
    if (this.autoCompleteMenu?.offsetParent) {
      if (key === "ArrowUp") {
        event.preventDefault();
        this.navigateAutoComplete(-1);
      } else if (key === "Tab" || key === "Enter") {
        event.preventDefault();
        this.selectAutoComplete();
      }
    }
  }

  /**
   * Handle paste event
   */
  private handlePaste(event: ClipboardEvent): void {
    if (!event.clipboardData) return;

    // Check for image paste
    const items = event.clipboardData.items;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type.indexOf("image") !== -1) {
        event.preventDefault();
        const file = item.getAsFile();
        if (file) {
          this.attachFile(file);
        }
        return;
      }
    }

    // For text paste, clean formatting
    const text = event.clipboardData.getData("text/plain");
    if (text) {
      event.preventDefault();
      this.insertText(text);
    }
  }

  /**
   * Handle drag over event
   */
  private handleDragOver(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.container?.classList.add("drag-over");
  }

  /**
   * Handle drag leave event
   */
  private handleDragLeave(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.container?.classList.remove("drag-over");
  }

  /**
   * Handle drop event
   */
  private handleDrop(event: DragEvent): void {
    event.preventDefault();
    event.stopPropagation();
    this.container?.classList.remove("drag-over");

    const files = event.dataTransfer?.files;
    if (files && files.length > 0) {
      Array.from(files).forEach((file) => this.attachFile(file));
    }

    // Check for Zotero item data
    const zoteroData = event.dataTransfer?.getData("zotero/item");
    if (zoteroData) {
      try {
        const itemId = parseInt(zoteroData);
        if (!isNaN(itemId)) {
          this.attachZoteroItem(itemId);
        }
      } catch (e) {
        logError("Failed to parse Zotero item from drop:", e);
      }
    }
  }

  /**
   * Handle toolbar button clicks
   */
  private handleToolbarAction(action: string): void {
    switch (action) {
      case "send":
        this.submit();
        break;
      case "clear":
        this.clear();
        break;
      case "attach":
        this.triggerFileAttach();
        break;
      case "zotero":
        this.triggerZoteroAttach();
        break;
    }
  }

  /**
   * Submit the message
   */
  private async submit(): Promise<void> {
    if (this.isSubmitting) return;

    const content = this.getValue();
    if (!content && this.attachments.length === 0) {
      this.showError("Please enter a message or attach a file");
      return;
    }

    this.setLoading(true);

    try {
      await this.config.onSubmit(content, this.attachments.length > 0 ? this.attachments : undefined);

      // Add to history
      this.addToHistory(content);

      // Clear input and attachments
      this.clear();
    } catch (e: any) {
      logError("Failed to submit message:", e);
      this.showError(e.message || "Failed to send message");
    } finally {
      this.setLoading(false);
    }
  }

  /**
   * Trigger file attachment dialog
   */
  private triggerFileAttach(): void {
    const input = document.createElement("input");
    input.type = "file";
    input.multiple = true;
    input.onchange = (e) => {
      const files = (e.target as HTMLInputElement).files;
      if (files) {
        Array.from(files).forEach((file) => this.attachFile(file));
      }
    };
    input.click();
  }

  /**
   * Trigger Zotero item attachment
   */
  private triggerZoteroAttach(): void {
    // This could open a Zotero item picker
    // For now, show a message
    this.showSystemMessage("Drag and drop a Zotero item to attach it");
  }

  /**
   * Add an attachment
   */
  private addAttachment(attachment: Attachment): void {
    this.attachments.push(attachment);
    this.renderAttachments();
    this.config.onAttachmentAdd(attachment);
  }

  /**
   * Render attachments
   */
  private renderAttachments(): void {
    if (!this.attachmentsContainer) return;

    if (this.attachments.length === 0) {
      this.attachmentsContainer.innerHTML = "";
      return;
    }

    this.attachmentsContainer.innerHTML = this.attachments
      .map(
        (att, index) => `
        <div class="attachment-item" data-type="${att.type}">
          <span class="attachment-icon">${this.getAttachmentIcon(att.type)}</span>
          <span class="attachment-name" title="${this.escapeHtml(att.name)}">
            ${this.escapeHtml(this.truncateText(att.name, 30))}
          </span>
          ${att.size ? `<span class="attachment-size">(${this.formatSize(att.size)})</span>` : ""}
          <button class="btn-remove" data-index="${index}" title="Remove">×</button>
        </div>
      `
      )
      .join("");
  }

  /**
   * Get icon for attachment type
   */
  private getAttachmentIcon(type: AttachmentType): string {
    switch (type) {
      case "image":
        return "🖼️";
      case "zotero-item":
        return "📚";
      case "file":
      default:
        return "📄";
    }
  }

  /**
   * Format file size
   */
  private formatSize(bytes: number): string {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(1) + " MB";
  }

  /**
   * Truncate text
   */
  private truncateText(text: string, maxLength: number): string {
    if (text.length <= maxLength) return text;
    return text.substring(0, maxLength - 3) + "...";
  }

  /**
   * Adjust textarea height
   */
  private adjustHeight(): void {
    if (!this.textarea) return;

    this.textarea.style.height = "auto";
    const scrollHeight = this.textarea.scrollHeight;
    const maxHeight = this.config.maxHeight;

    this.textarea.style.height = Math.min(scrollHeight, maxHeight) + "px";

    if (scrollHeight > maxHeight) {
      this.textarea.style.overflowY = "auto";
    } else {
      this.textarea.style.overflowY = "hidden";
    }
  }

  /**
   * Update character count
   */
  private updateCharCount(): void {
    if (!this.charCount || !this.textarea) return;

    const length = this.textarea.value.length;
    const max = this.config.maxLength;
    this.charCount.textContent = `${length}/${max}`;

    if (length > max * 0.9) {
      this.charCount.classList.add("warning");
    } else {
      this.charCount.classList.remove("warning");
    }
  }

  /**
   * Insert text at cursor position
   */
  private insertText(text: string): void {
    if (!this.textarea) return;

    const start = this.textarea.selectionStart;
    const end = this.textarea.selectionEnd;
    const value = this.textarea.value;

    this.textarea.value = value.substring(0, start) + text + value.substring(end);
    this.textarea.selectionStart = this.textarea.selectionEnd = start + text.length;

    this.adjustHeight();
    this.updateCharCount();
    this.textarea.focus();
  }

  /**
   * Check for auto-complete triggers
   */
  private checkAutoComplete(): void {
    if (!this.textarea) return;

    const value = this.textarea.value;
    const cursorPos = this.textarea.selectionStart;

    // Find trigger character before cursor
    let trigger: AutoCompleteTrigger | null = null;
    let triggerPos = 0;

    for (let i = cursorPos - 1; i >= 0; i--) {
      const char = value[i];
      if (char === "/" || char === "@" || char === "#") {
        trigger = char as AutoCompleteTrigger;
        triggerPos = i;
        break;
      }
      if (char === " " || char === "\n") {
        break;
      }
    }

    if (trigger) {
      const query = value.substring(triggerPos + 1, cursorPos);
      this.showAutoComplete(trigger, query, triggerPos);
    } else {
      this.hideAutoComplete();
    }
  }

  /**
   * Show auto-complete menu
   */
  private showAutoComplete(trigger: AutoCompleteTrigger, query: string, position: number): void {
    const options = this.getAutoCompleteOptions(trigger, query);
    if (options.length === 0) {
      this.hideAutoComplete();
      return;
    }

    this.currentTrigger = trigger;
    this.triggerPosition = position;

    if (!this.autoCompleteMenu) {
      this.autoCompleteMenu = document.createElement("div");
      this.autoCompleteMenu.className = "autocomplete-menu";
      document.body.appendChild(this.autoCompleteMenu);
    }

    this.autoCompleteMenu.innerHTML = options
      .map(
        (opt, index) => `
        <div class="autocomplete-item ${index === 0 ? "selected" : ""}" data-index="${index}" data-value="${this.escapeHtml(opt.value)}">
          ${opt.icon ? `<span class="autocomplete-icon">${opt.icon}</span>` : ""}
          <span class="autocomplete-label">${this.escapeHtml(opt.label)}</span>
        </div>
      `
      )
      .join("");

    // Position menu
    const textareaRect = this.textarea?.getBoundingClientRect();
    if (textareaRect) {
      this.autoCompleteMenu.style.top = textareaRect.bottom + 5 + "px";
      this.autoCompleteMenu.style.left = textareaRect.left + "px";
      this.autoCompleteMenu.style.maxWidth = textareaRect.width + "px";
    }

    // Click handler
    this.autoCompleteMenu.onclick = (e: Event) => {
      const target = e.target as HTMLElement;
      const item = target.closest(".autocomplete-item") as HTMLElement;
      if (item) {
        const value = item.getAttribute("data-value") || "";
        this.applyAutoComplete(value);
      }
    };
  }

  /**
   * Get auto-complete options for trigger
   */
  private getAutoCompleteOptions(trigger: AutoCompleteTrigger, query: string): AutoCompleteOption[] {
    const options: AutoCompleteOption[] = [];
    const q = query.toLowerCase();

    switch (trigger) {
      case "/":
        // Commands
        const commands = [
          { value: "/clear", label: "Clear chat" },
          { value: "/new", label: "New chat" },
          { value: "/help", label: "Show help" },
          { value: "/export", label: "Export chat" },
        ];
        options.push(...commands.filter((c) => c.value.toLowerCase().startsWith(q)));
        break;

      case "@":
        // Zotero items (simplified - would normally search library)
        // This is a placeholder for actual Zotero integration
        break;

      case "#":
        // Tags (simplified)
        // This is a placeholder for actual tag integration
        break;
    }

    return options;
  }

  /**
   * Hide auto-complete menu
   */
  private hideAutoComplete(): void {
    if (this.autoCompleteMenu) {
      this.autoCompleteMenu.remove();
      this.autoCompleteMenu = null;
    }
    this.currentTrigger = null;
  }

  /**
   * Navigate auto-complete menu
   */
  private navigateAutoComplete(direction: number): void {
    if (!this.autoCompleteMenu) return;

    const items = this.autoCompleteMenu.querySelectorAll(".autocomplete-item");
    const current = this.autoCompleteMenu.querySelector(".autocomplete-item.selected");
    const currentIndex = current ? Array.from(items).indexOf(current) : -1;
    let newIndex = currentIndex + direction;

    if (newIndex < 0) newIndex = items.length - 1;
    if (newIndex >= items.length) newIndex = 0;

    items.forEach((item, index) => {
      item.classList.toggle("selected", index === newIndex);
    });

    (items[newIndex] as HTMLElement).scrollIntoView({ block: "nearest" });
  }

  /**
   * Select auto-complete option
   */
  private selectAutoComplete(): void {
    if (!this.autoCompleteMenu) return;

    const selected = this.autoCompleteMenu.querySelector(".autocomplete-item.selected") as HTMLElement;
    if (selected) {
      const value = selected.getAttribute("data-value") || "";
      this.applyAutoComplete(value);
    }
  }

  /**
   * Apply auto-complete selection
   */
  private applyAutoComplete(value: string): void {
    if (!this.textarea) return;

    const before = this.textarea.value.substring(0, this.triggerPosition);
    const after = this.textarea.value.substring(this.textarea.selectionStart);

    this.textarea.value = before + value + " " + after;
    this.textarea.selectionStart = this.textarea.selectionEnd = before.length + value.length + 1;

    this.hideAutoComplete();
    this.adjustHeight();
    this.updateCharCount();
    this.textarea.focus();
  }

  /**
   * Show error message
   */
  private showError(message: string): void {
    // Could integrate with a toast notification system
    log("ChatInput error:", message);
  }

  /**
   * Show system message
   */
  private showSystemMessage(message: string): void {
    // Could integrate with a toast notification system
    log("ChatInput info:", message);
  }

  /**
   * Escape HTML
   */
  private escapeHtml(text: string): string {
    const div = document.createElement("div");
    div.textContent = text;
    return div.innerHTML;
  }
}

export default ChatInput;
