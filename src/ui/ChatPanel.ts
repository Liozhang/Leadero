import AgentEngine from "../core/agent/AgentEngine";
import SoulManager from "../core/soul/SoulManager";
import { markdownToHtml } from "../utils/markdown";
import { getString } from "../utils/locale";
import { log, logError } from "../utils/logger";

/**
 * Chat panel UI embedded in Zotero ItemPane section.
 * Vanilla JS/HTML, no framework dependencies.
 */
class ChatPanel {
  private messages: Array<{
    role: "user" | "assistant" | "system" | "error";
    content: string;
  }> = [];
  private bodyElement: HTMLElement | null = null;
  private inputElement: HTMLInputElement | null = null;
  private sendButton: HTMLButtonElement | null = null;
  private statusElement: HTMLElement | null = null;
  private soulSelect: HTMLSelectElement | null = null;
  private isProcessing = false;
  // Event handler references for cleanup
  private handleClickBound: (() => void) | null = null;
  private handleKeyDownBound: ((e: KeyboardEvent) => void) | null = null;
  private handleChangeBound: ((e: Event) => void) | null = null;

  initialize(body: HTMLElement, item: Zotero.Item | null): void {
    this.bodyElement = body;

    body.innerHTML = this.buildHTML();

    // Cache DOM references
    this.inputElement = body.querySelector(
      ".zoteroclaw-chat-input input",
    ) as HTMLInputElement;
    this.sendButton = body.querySelector(
      ".zoteroclaw-chat-input button",
    ) as HTMLButtonElement;
    this.statusElement = body.querySelector(
      ".zoteroclaw-chat-status",
    ) as HTMLElement;
    this.soulSelect = body.querySelector(
      ".zoteroclaw-soul-switcher select",
    ) as HTMLSelectElement;

    // Bind events
    this.bindEvents();
    this.updateSoulSelector();

    // Set status
    this.updateStatus("idle");

    // Add welcome message
    this.addSystemMessage(getString("startup-finish"));

    log("ChatPanel initialized");
  }

  private buildHTML(): string {
    return `
      <div class="zoteroclaw-chat-container">
        <div class="zoteroclaw-soul-switcher">
          <select></select>
        </div>
        <div class="zoteroclaw-chat-messages"></div>
        <div class="zoteroclaw-chat-status"></div>
        <div class="zoteroclaw-chat-input">
          <input type="text" placeholder="${getString("chat-placeholder")}" />
          <button>${getString("chat-send")}</button>
        </div>
      </div>
    `;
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
      this.addSystemMessage(`Switched to soul: ${soulId}`);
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
    this.messages.push({ role, content });

    const messagesContainer = this.bodyElement?.querySelector(
      ".zoteroclaw-chat-messages",
    );
    if (!messagesContainer) return;

    const div = this.bodyElement!.ownerDocument?.createElement("div");
    if (!div) return;
    div.className = `zoteroclaw-chat-message ${role}`;

    if (role === "assistant") {
      div.innerHTML = `
        <div class="zc-message-header">
          <span class="zc-message-role">Claw</span>
        </div>
        <div class="zc-message-content zoteroclaw-markdown">${markdownToHtml(content)}</div>
      `;
    } else if (role === "user") {
      div.innerHTML = `
        <div class="zc-message-header">
          <span class="zc-message-role">You</span>
        </div>
        <div class="zc-message-content">${this.escapeHtml(content)}</div>
      `;
    } else if (role === "error") {
      div.innerHTML = `
        <div class="zc-message-content">${this.escapeHtml(content)}</div>
      `;
    } else {
      div.textContent = content;
    }

    messagesContainer.appendChild(div);
  }

  private addSystemMessage(content: string): void {
    this.addMessage("system", content);
  }

  private updateStatus(status: "idle" | "thinking" | "error"): void {
    if (!this.statusElement) return;

    const statusMap = {
      idle: getString("chat-idle"),
      thinking: getString("chat-thinking"),
      error: getString("chat-error"),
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

  private escapeHtml(text: string): string {
    const div = this.bodyElement?.ownerDocument?.createElement("div");
    if (!div) {
      // Fallback: manual escaping to prevent XSS
      return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }
    div.textContent = text;
    return div.innerHTML as string;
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

    // Clear references
    this.bodyElement = null;
    this.inputElement = null;
    this.sendButton = null;
    this.statusElement = null;
    this.soulSelect = null;
    this.messages = [];
    this.handleClickBound = null;
    this.handleKeyDownBound = null;
    this.handleChangeBound = null;
  }
}

export default new ChatPanel();
