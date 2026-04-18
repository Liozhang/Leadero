/**
 * MessageActionsController — message action methods extracted from ChatWindow.
 *
 * Manages:
 * - Copy message content to clipboard
 * - Quote a message (insert blockquote into input)
 * - Start inline editing of a user message
 * - Save edited message content
 * - Save assistant message as Zotero note
 * - Toggle between rendered and raw markdown view
 */

import { markdownToHtml } from "../../utils/markdown";
import { getString } from "../../utils/locale";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import type { ChatMessage } from "../../types/chat";

export class MessageActionsController {
  constructor(private cw: any) {}  // ChatWindow instance

  /**
   * Copy message content to clipboard
   */
  async copyMessage(messageId: string): Promise<void> {
    const message = this.cw.messages.find((m: ChatMessage) => m.id === messageId);
    if (message) {
      try {
        // Try Zotero's clipboard helper
        const Zotero = (this.cw.nativeWindow as any)?.Zotero || (globalThis as any).Zotero;
        if (Zotero?.Clipboard) {
          Zotero.Clipboard.copy(message.content);
        } else if (this.cw.nativeWindow?.navigator?.clipboard) {
          await this.cw.nativeWindow.navigator.clipboard.writeText(message.content);
        } else {
          // Fallback: use hidden textarea
          const doc = this.cw.nativeWindow?.document;
          if (doc) {
            const ta = doc.createElement("textarea");
            ta.value = message.content;
            ta.style.cssText = "position:fixed;left:-9999px";
            doc.body.appendChild(ta);
            ta.select();
            doc.execCommand("copy");
            ta.remove();
          }
        }
        await this.cw.addSystemMessage("Copied to clipboard");
      } catch (e: any) {
        await this.cw.addSystemMessage(`Failed to copy: ${e.message || "Unknown error"}`);
      }
    }
  }

  /**
   * Quote a message — inserts a blockquote into the input
   */
  quoteMessage(messageId: string): void {
    const message = this.cw.messages.find((m: ChatMessage) => m.id === messageId);
    if (!message || !this.cw.inputElement) return;

    // Truncate long messages for quote
    const maxQuoteLength = 300;
    let quotedText = message.content;
    if (quotedText.length > maxQuoteLength) {
      quotedText = quotedText.substring(0, maxQuoteLength) + "...";
    }

    // Format as Markdown blockquote with role label
    const roleLabel = message.role === "user" ? getString("chat-msg-role-user") : getString("chat-msg-role-assistant");
    const timestamp = new Date(message.timestamp).toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
    });
    const quoteBlock = getString("chat-quote-block", { args: { role: roleLabel, time: timestamp } }) + `\n> ${quotedText.replace(/\n/g, "\n> ")}\n`;

    // Insert at cursor position
    const textarea = this.cw.inputElement;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = textarea.value.substring(0, start);
    const after = textarea.value.substring(end);

    textarea.value = before + quoteBlock + after;
    textarea.selectionStart = textarea.selectionEnd = start + quoteBlock.length;
    textarea.focus();
    this.cw.adjustHeightInput();
  }

  /**
   * Start inline editing a user message
   */
  startEditMessage(messageId: string): void {
    const message = this.cw.messages.find((m: ChatMessage) => m.id === messageId);
    if (!message || message.role !== "user") return;

    const messageEl = this.cw.messagesContainer?.querySelector(
      `[data-message-id="${messageId}"]`
    ) as HTMLElement;
    if (!messageEl) return;

    const contentEl = messageEl.querySelector(".message-content") as HTMLElement;
    if (!contentEl) return;

    // Use iframe document for consistency
    const doc = this.cw.iframeDoc || this.cw.nativeWindow?.document;
    if (!doc) return;

    // Create edit textarea
    const textarea = doc.createElement("textarea");
    textarea.className = "message-edit-textarea";
    textarea.value = message.content;

    // Auto-resize
    textarea.style.height = "auto";
    textarea.style.height = Math.min(textarea.scrollHeight, 120) + "px";
    textarea.addEventListener("input", () => {
      textarea.style.height = "auto";
      textarea.style.height = Math.min(textarea.scrollHeight, 120) + "px";
    });

    // Save/cancel handlers
    const save = async () => {
      const newContent = textarea.value.trim();
      if (!newContent) return;
      await this.editMessage(messageId, newContent);
    };

    const cancel = () => {
      // Restore original content
      contentEl.classList.remove("hidden");
      const editContainer = messageEl.querySelector(".message-edit-container");
      editContainer?.remove();
    };

    textarea.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        save();
      } else if (e.key === "Escape") {
        e.preventDefault();
        cancel();
      }
    });

    // Create edit container with save/cancel buttons
    const editContainer = doc.createElement("div");
    editContainer.className = "message-edit-container";
    editContainer.appendChild(textarea);

    const btnRow = doc.createElement("div");
    btnRow.style.cssText = "display:flex;gap:4px;margin-top:4px;";

    const saveBtn = doc.createElement("button");
    saveBtn.className = "action-btn btn-save";
    saveBtn.textContent = "Save (Ctrl+Enter)";
    saveBtn.addEventListener("click", save);

    const cancelBtn = doc.createElement("button");
    cancelBtn.className = "action-btn btn-cancel";
    cancelBtn.textContent = "Cancel";
    cancelBtn.addEventListener("click", cancel);

    btnRow.appendChild(saveBtn);
    btnRow.appendChild(cancelBtn);
    editContainer.appendChild(btnRow);

    // Hide original content, show editor
    contentEl.classList.add("hidden");
    contentEl.insertAdjacentElement("afterend", editContainer);
    textarea.focus();
    textarea.select();
  }

  /**
   * Edit a user message
   * Updates the message content in the database and refreshes the display
   */
  async editMessage(messageId: string, newContent: string): Promise<void> {
    try {
      // Update in database
      const updatedMessage = await chatHistoryStore.updateMessage(messageId, newContent);
      if (!updatedMessage) {
        await this.cw.addSystemMessage("Error: Message not found.");
        return;
      }

      // Update in local messages array
      const index = this.cw.messages.findIndex((m: ChatMessage) => m.id === messageId);
      if (index !== -1) {
        this.cw.messages[index] = updatedMessage;
      }

      // Re-render the message
      if (this.cw.messagesContainer) {
        const messageEl = this.cw.messagesContainer.querySelector(`[data-message-id="${messageId}"]`) as HTMLElement;
        if (messageEl) {
          // Get the message to render
          const message = this.cw.messages.find((m: ChatMessage) => m.id === messageId);
          // Use iframe document for consistency
          const doc = this.cw.iframeDoc || this.cw.nativeWindow?.document;
          if (message && doc) {
            const newMessageEl = doc.createElement("div");
            newMessageEl.className = `chat-message message-${message.role}`;
            newMessageEl.dataset.messageId = message.id;

            const contentHtml = this.cw.escapeHtml(message.content);

            const htmlString = `
              <div class="message-avatar">${this.cw.getRoleAvatar(message.role)}</div>
              <div class="message-body">
                <div class="message-header">
                  <span class="message-role">${this.cw.getRoleName(message.role)}</span>
                  <span class="message-time">${this.cw.formatTime(message.timestamp)}</span>
                </div>
                <div class="message-content leadero-markdown">${contentHtml}</div>
                ${this.cw.renderMessageActions(message)}
              </div>
            `;

            // XUL-safe: Use DOMParser + importNode
            const parser = new doc.defaultView!.DOMParser();
            const parsedDoc = parser.parseFromString(`<div>${htmlString}</div>`, "text/html");
            const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
            if (sourceDiv) {
              const children = Array.from(sourceDiv.childNodes);
              for (const child of children) {
                const imported = doc.importNode(child, true);
                newMessageEl.appendChild(imported);
              }
            }

            messageEl.replaceWith(newMessageEl);
          }
        }
      }

      await this.cw.addSystemMessage("Message edited");
    } catch (e: any) {
      await this.cw.addSystemMessage(`Error editing message: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Save a message as a Zotero note
   */
  async saveMessageAsNote(messageId: string): Promise<void> {
    const message = this.cw.messages.find((m: ChatMessage) => m.id === messageId);
    if (!message || message.role !== "assistant") return;

    try {
      const noteContent = markdownToHtml(message.content);

      const note = new (Zotero as any).Item("note");
      note.setNote(noteContent);

      // Attach to parent item if session has context
      const session = this.cw.sessions.find((s: any) => s.id === this.cw.sessionId);
      if (session?.context?.itemId) {
        const parent = await (Zotero as any).Items.getAsync(session.context.itemId);
        if (parent) {
          note.parentID = parent.id;
        }
      }

      await note.saveTx();
      await this.cw.addSystemMessage(`Saved as Zotero note (ID: ${note.id})`);
    } catch (e: any) {
      await this.cw.addSystemMessage(`Failed to save: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Toggle between rendered and source (raw markdown) view
   */
  toggleMessageSource(messageId: string): void {
    const messageEl = this.cw.messagesContainer?.querySelector(
      `[data-message-id="${messageId}"]`
    ) as HTMLElement;
    if (!messageEl) return;

    const contentEl = messageEl.querySelector(".message-content") as HTMLElement;
    if (!contentEl) return;

    const message = this.cw.messages.find((m: ChatMessage) => m.id === messageId);
    if (!message) return;

    if (contentEl.classList.contains("source-mode")) {
      contentEl.classList.remove("source-mode");
      const html = markdownToHtml(message.content || "");
      const doc = this.cw.iframeDoc || contentEl.ownerDocument;
      if (doc?.defaultView) {
        const parser = new doc.defaultView.DOMParser();
        const parsedDoc = parser.parseFromString(`<div>${html}</div>`, "text/html");
        const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
        while (contentEl.firstChild) {
          contentEl.removeChild(contentEl.firstChild);
        }
        if (sourceDiv) {
          const children = Array.from(sourceDiv.childNodes);
          for (const child of children) {
            const imported = doc.importNode(child, true);
            contentEl.appendChild(imported);
          }
        }
      }
    } else {
      contentEl.classList.add("source-mode");
      while (contentEl.firstChild) {
        contentEl.removeChild(contentEl.firstChild);
      }
      contentEl.textContent = message.content;
    }
  }
}
