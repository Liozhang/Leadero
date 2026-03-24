import AgentEngine from "../core/agent/AgentEngine";
import SoulManager from "../core/soul/SoulManager";
import { markdownToHtml } from "../utils/markdown";
import { getString } from "../utils/locale";
import { log, logError } from "../utils/logger";
import Icons, { IconName } from "../utils/icons";

/**
 * Enhanced Chat Panel UI with Tailwind CSS + Shadcn UI styling
 * Supports both chat mode and command mode
 */
class ChatPanel {
  private messages: Array<{
    role: "user" | "assistant" | "system" | "error";
    content: string;
    timestamp: number;
  }> = [];
  private bodyElement: HTMLElement | null = null;
  private inputElement: HTMLInputElement | null = null;
  private sendButton: HTMLButtonElement | null = null;
  private statusElement: HTMLElement | null = null;
  private soulSelect: HTMLSelectElement | null = null;
  private modeToggleContainer: HTMLElement | null = null;
  private isProcessing = false;
  private commandMode = false;

  // Event handler references for cleanup
  private handleClickBound: (() => void) | null = null;
  private handleKeyDownBound: ((e: KeyboardEvent) => void) | null = null;
  private handleChangeBound: ((e: Event) => void) | null = null;
  private handleModeToggleBound: ((e: Event) => void) | null = null;

  initialize(body: HTMLElement, item: Zotero.Item | null): void {
    this.bodyElement = body;
    body.innerHTML = this.buildHTML();

    // Cache DOM references
    this.inputElement = body.querySelector(
      ".zoteroclaw-chat-input input",
    ) as HTMLInputElement;
    this.sendButton = body.querySelector(
      ".zoteroclaw-chat-input button.send-btn",
    ) as HTMLButtonElement;
    this.statusElement = body.querySelector(
      ".zoteroclaw-chat-status",
    ) as HTMLElement;
    this.soulSelect = body.querySelector(
      ".zoteroclaw-soul-switcher select",
    ) as HTMLSelectElement;
    this.modeToggleContainer = body.querySelector(
      ".mode-toggle"
    ) as HTMLElement;

    // Bind events
    this.bindEvents();
    this.updateSoulSelector();
    this.updateModeToggle();

    // Set status
    this.updateStatus("idle");

    // Add welcome message
    this.addSystemMessage(getString("startup-finish") || "Zotero Claw is ready! How can I help you?");

    log("ChatPanel initialized with enhanced UI");
  }

  private buildHTML(): string {
    return `
      <div class="zoteroclaw-chat-container">
        <!-- Header with mode toggle -->
        <div class="chat-header">
          <div class="chat-title">
            <span class="icon-robot">${Icons.get(IconName.Bot, { size: 18, class: 'text-primary' })}</span>
            <span>Claw Chat</span>
          </div>
          <div class="chat-actions">
            <button class="icon-btn" data-action="settings" title="Settings">
              ${Icons.get(IconName.Settings, { size: 16 })}
            </button>
            <button class="icon-btn" data-action="refresh" title="Refresh">
              ${Icons.get(IconName.Refresh, { size: 16 })}
            </button>
          </div>
        </div>

        <!-- Mode Toggle -->
        <div class="mode-toggle">
          <button class="mode-btn ${!this.commandMode ? 'active' : ''}" data-mode="chat">
            ${Icons.get(IconName.Message, { size: 14 })} Chat
          </button>
          <button class="mode-btn ${this.commandMode ? 'active' : ''}" data-mode="command">
            ${Icons.get(IconName.Bolt, { size: 14 })} Command
          </button>
        </div>

        <!-- Soul Switcher -->
        <div class="zoteroclaw-soul-switcher">
          <span class="icon-mask">${Icons.get(IconName.Mask, { size: 14, class: 'text-muted-foreground' })}</span>
          <select></select>
        </div>

        <!-- Messages -->
        <div class="zoteroclaw-chat-messages"></div>

        <!-- Status -->
        <div class="zoteroclaw-chat-status"></div>

        <!-- Input -->
        <div class="zoteroclaw-chat-input">
          <button class="attachment-btn" data-action="attach" title="Attach file">
            ${Icons.get(IconName.Paperclip, { size: 16 })}
          </button>
          <input type="text" placeholder="${this.getPlaceholder()}" />
          <button class="send-btn">${Icons.get(IconName.Send, { size: 16 })}</button>
        </div>
      </div>
    `;
  }

  private getPlaceholder(): string {
    return this.commandMode
      ? "Enter command, e.g., 'Organize recent 30 papers'"
      : "Type a message...";
  }

  private bindEvents(): void {
    // Create bound event handlers for cleanup
    this.handleClickBound = () => this.handleSend();
    this.handleKeyDownBound = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        this.handleSend();
      }
    };
    this.handleChangeBound = (e: Event) => {
      const soulId = (e.target as HTMLSelectElement).value;
      SoulManager.switchSoul(soulId);
      this.addSystemMessage(`Switched to: ${soulId}`);
    };
    this.handleModeToggleBound = (e: Event) => {
      const target = e.target as HTMLElement;
      const mode = target.dataset.mode;
      if (mode === "chat" || mode === "command") {
        this.switchMode(mode === "command");
      }
    };

    // Send button click
    if (this.sendButton) {
      this.sendButton.addEventListener("click", this.handleClickBound);
    }

    // Enter key in input
    if (this.inputElement) {
      this.inputElement.addEventListener("keydown", this.handleKeyDownBound);
    }

    // Soul switcher change
    if (this.soulSelect) {
      this.soulSelect.addEventListener("change", this.handleChangeBound);
    }

    // Mode toggle
    if (this.modeToggleContainer) {
      this.modeToggleContainer.addEventListener("click", this.handleModeToggleBound);
    }

    // Header actions
    const actionButtons = this.bodyElement?.querySelectorAll(".icon-btn");
    actionButtons?.forEach((btn: Element) => {
      btn.addEventListener("click", (e: Event) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        this.handleHeaderAction(action || "");
      });
    });

    // Attachment button
    const attachBtn = this.bodyElement?.querySelector(".attachment-btn");
    attachBtn?.addEventListener("click", () => this.handleAttachment());

    // Message actions (delegation)
    const messagesContainer = this.bodyElement?.querySelector(".zoteroclaw-chat-messages");
    messagesContainer?.addEventListener("click", (e: Event) => {
      const target = e.target as HTMLElement;
      const actionBtn = target.closest(".action-btn") as HTMLElement;
      if (actionBtn) {
        const action = actionBtn.dataset.action;
        const messageEl = actionBtn.closest(".zoteroclaw-chat-message") as HTMLElement;
        if (action && messageEl) {
          this.handleMessageAction(action, messageEl);
        }
      }
    });
  }

  private switchMode(toCommand: boolean): void {
    this.commandMode = toCommand;

    // Update button states
    if (this.modeToggleContainer) {
      const buttons = this.modeToggleContainer.querySelectorAll(".mode-btn");
      buttons.forEach((btn: Element) => {
        const htmlBtn = btn as HTMLElement;
        const isActive = htmlBtn.dataset.mode === (toCommand ? "command" : "chat");
        btn.classList.toggle("active", isActive);
      });
    }

    // Update placeholder
    if (this.inputElement) {
      this.inputElement.placeholder = this.getPlaceholder();
    }

    // Add system message
    const modeName = toCommand ? "Command Mode" : "Chat Mode";
    const hint = toCommand
      ? "Command mode will analyze your intent and generate execution plans. Great for complex tasks."
      : "Chat mode provides natural conversation experience.";

    this.addSystemMessage(`Switched to ${modeName}. ${hint}`);
  }

  private updateModeToggle(): void {
    if (!this.modeToggleContainer) return;

    const buttons = this.modeToggleContainer.querySelectorAll(".mode-btn");
    buttons.forEach((btn: Element) => {
      const htmlBtn = btn as HTMLElement;
      const isActive = htmlBtn.dataset.mode === (this.commandMode ? "command" : "chat");
      btn.classList.toggle("active", isActive);
    });
  }

  private handleHeaderAction(action: string): void {
    switch (action) {
      case "settings":
        // Open preferences
        (Zotero as any).openPreferences("extensions.zoteroclaw.ai.preferences");
        break;
      case "refresh":
        // Refresh the chat
        this.addSystemMessage("Chat refreshed");
        break;
    }
  }

  private handleAttachment(): void {
    this.addSystemMessage("File attachment coming soon! For now, you can paste text content.");
  }

  private handleMessageAction(action: string, messageEl: HTMLElement): void {
    const content = messageEl.querySelector(".message-content")?.textContent || "";
    switch (action) {
      case "copy":
        this.copyToClipboard(content);
        this.showTransientMessage("Copied to clipboard!");
        break;
      case "regenerate":
        this.addSystemMessage("Regenerating response...");
        break;
    }
  }

  private copyToClipboard(text: string): void {
    // Use Zotero's clipboard helper if available
    try {
      const clipboard = this.bodyElement?.ownerDocument?.defaultView?.navigator.clipboard;
      if (clipboard) {
        clipboard.writeText(text).catch(() => {
          logError("Failed to copy to clipboard");
        });
      }
    } catch (e) {
      logError("Failed to access clipboard:", e);
    }
  }

  private showTransientMessage(message: string): void {
    const toast = this.bodyElement?.ownerDocument?.createElement("div");
    if (!toast) return;

    toast.className = "fixed top-2 right-2 px-3 py-2 bg-primary text-primary-foreground text-sm rounded-md shadow-lg z-50 animate-pulse-subtle";
    toast.textContent = message;
    this.bodyElement?.appendChild(toast);

    setTimeout(() => {
      toast.remove();
    }, 2000);
  }

  private updateSoulSelector(): void {
    if (!this.soulSelect) return;

    const souls = SoulManager.listSouls();
    const activeId = SoulManager.getActiveSoulId();

    this.soulSelect.innerHTML = souls
      .map(
        (s) =>
          `<option value="${s.id}" ${s.id === activeId ? "selected" : ""}>${s.name}</option>`,
      )
      .join("");
  }

  private async handleSend(): Promise<void> {
    if (this.isProcessing || !this.inputElement) return;

    const message = this.inputElement.value.trim();
    if (!message) return;

    this.isProcessing = true;
    this.inputElement.value = "";
    this.updateStatus("thinking");
    this.setInputEnabled(false);

    // Add user message to UI
    this.addMessage("user", message);
    this.scrollToBottom();

    try {
      const result = await AgentEngine.execute({
        message,
        context: {},
      });

      this.addMessage("assistant", result.content);
    } catch (e: any) {
      logError("Chat send failed:", e);
      this.addMessage(
        "error",
        `Error: ${e.message || "Failed to get response"}`,
      );
    } finally {
      this.isProcessing = false;
      this.updateStatus("idle");
      this.setInputEnabled(true);
      this.inputElement?.focus();
      this.scrollToBottom();
    }
  }

  private addMessage(
    role: "user" | "assistant" | "system" | "error",
    content: string,
  ): void {
    const timestamp = Date.now();
    this.messages.push({ role, content, timestamp });

    const messagesContainer = this.bodyElement?.querySelector(
      ".zoteroclaw-chat-messages",
    );
    if (!messagesContainer) return;

    const div = this.bodyElement!.ownerDocument?.createElement("div");
    if (!div) return;
    div.className = `zoteroclaw-chat-message ${role}`;

    const time = new Date(timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });

    if (role === "assistant") {
      div.innerHTML = `
        <div class="message-header">
          <div class="message-avatar assistant">${Icons.get(IconName.Bot, { size: 14 })}</div>
          <span class="font-medium">Claw</span>
          <span>${time}</span>
        </div>
        <div class="message-content">
          <div class="zoteroclaw-markdown">${markdownToHtml(content)}</div>
        </div>
        <div class="message-actions">
          <button class="action-btn" data-action="copy" title="Copy">
            ${Icons.get(IconName.Copy, { size: 12 })} Copy
          </button>
          <button class="action-btn" data-action="regenerate" title="Regenerate">
            ${Icons.get(IconName.Refresh, { size: 12 })} Regenerate
          </button>
        </div>
      `;
    } else if (role === "user") {
      div.innerHTML = `
        <div class="message-header">
          <div class="message-avatar user">${Icons.get(IconName.User, { size: 14 })}</div>
          <span class="font-medium">You</span>
          <span>${time}</span>
        </div>
        <div class="message-content">
          ${this.escapeHtml(content)}
        </div>
      `;
    } else {
      div.innerHTML = `
        <div class="message-content">
          ${this.escapeHtml(content)}
        </div>
      `;
    }

    messagesContainer.appendChild(div);
  }

  private addSystemMessage(content: string): void {
    this.addMessage("system", content);
  }

  private escapeHtml(text: string): string {
    const div = this.bodyElement?.ownerDocument?.createElement("div");
    if (!div) return text;
    div.textContent = text;
    return div.innerHTML as string || text;
  }

  private updateStatus(status: "idle" | "thinking" | "error"): void {
    if (!this.statusElement) return;

    const statusMap = {
      idle: getString("chat-idle") || "Ready",
      thinking: getString("chat-thinking") || "Thinking...",
      error: getString("chat-error") || "Error occurred",
    };

    this.statusElement.textContent = statusMap[status] || status;
    this.statusElement.className = `zoteroclaw-chat-status status-${status}`;
  }

  private setInputEnabled(enabled: boolean): void {
    if (this.inputElement) {
      this.inputElement.disabled = !enabled;
    }
    if (this.sendButton) {
      this.sendButton.disabled = !enabled;
    }
  }

  private scrollToBottom(): void {
    const messagesContainer = this.bodyElement?.querySelector(
      ".zoteroclaw-chat-messages",
    );
    if (messagesContainer) {
      messagesContainer.scrollTop = messagesContainer.scrollHeight;
    }
  }

  destroy(): void {
    // Remove event listeners
    if (this.sendButton && this.handleClickBound) {
      this.sendButton.removeEventListener("click", this.handleClickBound);
    }
    if (this.inputElement && this.handleKeyDownBound) {
      this.inputElement.removeEventListener("keydown", this.handleKeyDownBound);
    }
    if (this.soulSelect && this.handleChangeBound) {
      this.soulSelect.removeEventListener("change", this.handleChangeBound);
    }
    if (this.modeToggleContainer && this.handleModeToggleBound) {
      this.modeToggleContainer.removeEventListener("click", this.handleModeToggleBound);
    }

    // Clear references
    this.bodyElement = null;
    this.inputElement = null;
    this.sendButton = null;
    this.statusElement = null;
    this.soulSelect = null;
    this.modeToggleContainer = null;
    this.messages = [];
    this.handleClickBound = null;
    this.handleKeyDownBound = null;
    this.handleChangeBound = null;
    this.handleModeToggleBound = null;
  }
}

export default new ChatPanel();
