/**
 * Chat Window - Independent chat window component
 *
 * Manages a single independent chat window with:
 * - Session management (create, load, switch)
 * - Message display and input
 * - Soul switching
 * - Sidebar with session history
 * - Window controls (minimize, maximize, close)
 */

import AgentEngine from "../../core/agent/AgentEngine";
import SoulManager from "../../core/soul/SoulManager";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import { markdownToHtml } from "../../utils/markdown";
import { getString } from "../../utils/locale";
import { log, logError } from "../../utils/logger";
import Icons, { IconName } from "../../utils/icons";
import type { ChatMessage, ChatSession, SendOptions, ChatWindowState as WindowState } from "../../types/chat";
import type { AIStreamChunk, StreamChunkType } from "../../types/ai";
import AIProviderRegistry from "../../core/ai/AIProviderRegistry";
import exportDialog from "../export/ExportDialog";

/**
 * Chat window state
 */
type ChatWindowInternalState = "idle" | "thinking" | "error" | "streaming";

/**
 * Chat window class
 */
class ChatWindow {
  id: string;
  nativeWindow: Window | null = null;
  sessionId: string;
  soulId: string;
  internalState: ChatWindowInternalState = "idle";
  // Window state for persistence (bounds, etc.)
  state: WindowState | null = null;

  // UI Elements
  private container: HTMLElement | null = null;
  private messagesContainer: HTMLElement | null = null;
  private inputElement: HTMLTextAreaElement | null = null;
  private sendButton: HTMLButtonElement | null = null;
  private statusElement: HTMLElement | null = null;
  private soulSelect: HTMLSelectElement | null = null;
  private sidebar: HTMLElement | null = null;
  private sidebarToggle: HTMLButtonElement | null = null;
  private searchInput: HTMLInputElement | null = null;

  // Data
  private messages: ChatMessage[] = [];
  private sessions: ChatSession[] = [];
  private sidebarVisible = true;
  private currentStreamingMessageId: string | null = null;
  private streamingContent: string = "";

  // Event handler references for cleanup
  private boundHandlers: Map<string, Function> = new Map();
  private windowUnloadHandler: (() => void) | null = null;
  private windowResizeHandler: (() => void) | null = null;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
  }

  /**
   * Initialize the chat window
   */
  async initialize(window: Window): Promise<void> {
    this.nativeWindow = window;
    const document = window.document;

    // Build and inject UI into the designated container (not documentElement,
    // which would destroy <linkset> and unload CSS stylesheets)
    const container = document.getElementById("zoteroclaw-chat-container");
    if (container) {
      container.innerHTML = this.buildHTML();
    } else {
      logError("Chat window container #zoteroclaw-chat-container not found");
      return;
    }
    this.container = document.querySelector("#zoteroclaw-chat-window");

    // Cache DOM references
    this.cacheDOMReferences(document);

    // Bind events
    this.bindEvents();

    // Load sessions for sidebar
    await this.loadSessions();

    // Load current session
    await this.loadSession(this.sessionId);

    // Update soul selector
    this.updateSoulSelector();

    // Set initial state
    this.updateState("idle");

    // Setup window event listeners
    this.setupWindowListeners();

    log(`ChatWindow ${this.id} initialized`);
  }

  /**
   * Load a chat session
   */
  async loadSession(sessionId: string): Promise<void> {
    this.sessionId = sessionId;

    const session = await chatHistoryStore.getSession(sessionId);
    if (!session) {
      logError(`Session not found: ${sessionId}`);
      // Don't create a new session automatically - just set the sessionId
      // The session will be created when the first message is sent
      if (this.messagesContainer) {
        this.addSystemMessage("Session not found. A new session will be created when you send a message.");
      }
      return;
    }

    // Update soul if different
    if (session.soulId !== this.soulId) {
      this.soulId = session.soulId;
      SoulManager.switchSoul(this.soulId);
    }

    // Load messages
    this.messages = await chatHistoryStore.getMessages(sessionId);

    // Clear and rebuild message display
    if (this.messagesContainer) {
      this.messagesContainer.innerHTML = "";
      if (this.messages.length > 0) {
        for (const message of this.messages) {
          this.renderMessage(message);
        }
      } else {
        // Re-add empty state
        this.messagesContainer.innerHTML = `
          <div class="chat-empty-state">
            <div class="empty-state-icon">${Icons.get(IconName.Bot, { size: 40 })}</div>
            <div class="empty-state-title">Zotero Claw</div>
            <div class="empty-state-text">Ask me anything about your library</div>
          </div>
        `;
      }
    }

    // Scroll to bottom
    this.scrollToBottom();

    // Update title
    this.updateTitle(session.title);

    // Update active session in sidebar
    this.updateActiveSessionInSidebar();

    log(`Loaded session: ${sessionId} (${this.messages.length} messages)`);
  }

  /**
   * Send a message
   */
  async sendMessage(content: string, options: SendOptions = {}): Promise<void> {
    if (!content.trim()) return;
    if (this.state === "thinking" || this.state === "streaming") {
      this.addSystemMessage("Please wait for the current response to complete.");
      return;
    }

    // Clear input
    if (this.inputElement) {
      this.inputElement.value = "";
    }

    // Add user message
    const userMessage = await chatHistoryStore.addMessage(
      this.sessionId,
      this.soulId,
      "user",
      content,
      options.attachments
    );

    this.addMessage(userMessage);

    // Check if provider supports streaming
    const provider = AIProviderRegistry.getActive();
    const supportsStreaming = provider?.streamExecute !== undefined;
    const useStreaming = options.stream !== false && supportsStreaming;

    if (useStreaming) {
      await this.sendMessageStream(content, options);
    } else {
      await this.sendMessageNonStream(content, options);
    }
  }

  /**
   * Send message with streaming response
   */
  private async sendMessageStream(content: string, options: SendOptions): Promise<void> {
    // Set streaming state
    this.updateState("streaming");

    // Create streaming message element
    this.currentStreamingMessageId = `stream_${Date.now()}`;
    this.streamingContent = "";

    if (this.messagesContainer) {
      const streamingElement = this.createStreamingMessageElement();
      if (streamingElement) {
        this.messagesContainer.appendChild(streamingElement);
        this.scrollToBottom();
      }
    }

    try {
      // Execute via AgentEngine with streaming
      const result = await AgentEngine.executeStream(
        {
          message: content,
          soulId: this.soulId,
          context: {
            sessionId: this.sessionId,
          },
        },
        {
          onChunk: (chunk: AIStreamChunk) => {
            // Handle streaming chunks
            if (chunk.type === "content" && chunk.content) {
              this.streamingContent += chunk.content;
              this.updateStreamingContent(this.streamingContent);
            }
          },
          onError: (error: Error) => {
            logError("Streaming error:", error);
            this.showStreamingError(error.message);
          },
          onComplete: (output: any) => {
            log("Stream complete");
          },
        }
      );

      // Add assistant message to history
      const assistantMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "assistant",
        result.content || "",
        {
          model: result.usage ? "unknown" : undefined,
          tokens: result.usage,
          toolCalls: result.actions.map((a) => ({
            id: a.toolCallId,
            name: a.toolName,
            arguments: a.arguments,
            result: a.result,
          })),
        }
      );

      // Replace streaming element with final message
      this.finalizeStreamingMessage(assistantMessage);
      this.updateState("idle");

    } catch (e: any) {
      logError("Error sending message:", e);
      this.showStreamingError(e.message || "Failed to get response");

      // Also add error message to history
      const errorMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "error",
        `Error: ${e.message || "Failed to get response"}`
      );

      this.finalizeStreamingMessage(errorMessage);
      this.updateState("error");
    } finally {
      this.currentStreamingMessageId = null;
      this.streamingContent = "";
    }
  }

  /**
   * Send message without streaming
   */
  private async sendMessageNonStream(content: string, options: SendOptions): Promise<void> {
    // Set thinking state
    this.updateState("thinking");

    try {
      // Execute via AgentEngine
      const result = await AgentEngine.execute({
        message: content,
        soulId: this.soulId,
        context: {
          sessionId: this.sessionId,
        },
      });

      // Add assistant message
      const assistantMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "assistant",
        result.content || "",
        {
          model: result.usage ? "unknown" : undefined,
          tokens: result.usage,
          toolCalls: result.actions.map((a) => ({
            id: a.toolCallId,
            name: a.toolName,
            arguments: a.arguments,
            result: a.result,
          })),
        }
      );

      this.addMessage(assistantMessage);
      this.updateState("idle");

    } catch (e: any) {
      logError("Error sending message:", e);

      const errorMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "error",
        `Error: ${e.message || "Failed to get response"}`
      );

      this.addMessage(errorMessage);
      this.updateState("error");
    }
  }

  /**
   * Create streaming message element
   */
  private createStreamingMessageElement(): HTMLElement | null {
    if (!this.nativeWindow?.document) return null;

    const doc = this.nativeWindow.document;
    const messageDiv = doc.createElement("div");
    messageDiv.className = "chat-message message-assistant streaming";
    messageDiv.dataset.messageId = this.currentStreamingMessageId || "";

    messageDiv.innerHTML = `
      <div class="message-avatar">${this.getRoleAvatar("assistant")}</div>
      <div class="message-body">
        <div class="message-header">
          <span class="message-role">${this.getRoleName("assistant")}</span>
          <span class="message-time">Streaming...</span>
          <span class="streaming-indicator">●</span>
        </div>
        <div class="message-content streaming-content"></div>
        <div class="message-actions">
          <button class="action-btn" data-action="stopStream" title="Stop">
            ${Icons.get(IconName.Square, { size: 12 })}
          </button>
        </div>
      </div>
    `;

    // Bind stop button
    const stopBtn = messageDiv.querySelector("[data-action='stopStream']");
    if (stopBtn) {
      stopBtn.addEventListener("click", () => {
        // TODO: Implement stream cancellation
        this.addSystemMessage("Stream cancellation not yet implemented");
      });
    }

    return messageDiv;
  }

  /**
   * Update streaming message with new content
   */
  private updateStreamingContent(content: string): void {
    if (!this.currentStreamingMessageId) return;

    const element = this.messagesContainer?.querySelector(
      `[data-message-id="${this.currentStreamingMessageId}"]`
    ) as HTMLElement;

    if (!element) return;

    const contentDiv = element.querySelector(".streaming-content") as HTMLElement;
    if (contentDiv) {
      this.streamingContent = content;
      contentDiv.innerHTML = markdownToHtml(content);
      this.scrollToBottom();
    }
  }

  /**
   * Show error in streaming message
   */
  private showStreamingError(error: string): void {
    if (!this.currentStreamingMessageId) return;

    const element = this.messagesContainer?.querySelector(
      `[data-message-id="${this.currentStreamingMessageId}"]`
    ) as HTMLElement;

    if (!element) return;

    const indicator = element.querySelector(".streaming-indicator") as HTMLElement;
    const timeLabel = element.querySelector(".message-time") as HTMLElement;
    const contentDiv = element.querySelector(".streaming-content") as HTMLElement;

    if (indicator) {
      indicator.textContent = "✕";
      indicator.className = "streaming-indicator error";
    }
    if (timeLabel) {
      timeLabel.textContent = "Error";
    }
    if (contentDiv) {
      contentDiv.innerHTML = `<span class="error-text">${this.escapeHtml(error)}</span>`;
    }
  }

  /**
   * Replace streaming element with final message
   */
  private finalizeStreamingMessage(message: ChatMessage): void {
    if (!this.currentStreamingMessageId) return;

    const element = this.messagesContainer?.querySelector(
      `[data-message-id="${this.currentStreamingMessageId}"]`
    ) as HTMLElement;

    if (element && this.messagesContainer) {
      // Create final message element
      const doc = this.nativeWindow?.document;
      if (!doc) return;

      const messageEl = doc.createElement("div");
      messageEl.className = `chat-message message-${message.role}`;
      messageEl.dataset.messageId = message.id;

      const contentHtml = message.role === "assistant"
        ? markdownToHtml(message.content)
        : this.escapeHtml(message.content);

      messageEl.innerHTML = `
        <div class="message-avatar">${this.getRoleAvatar(message.role)}</div>
        <div class="message-body">
          <div class="message-header">
            <span class="message-role">${this.getRoleName(message.role)}</span>
            <span class="message-time">${this.formatTime(message.timestamp)}</span>
          </div>
          <div class="message-content">${contentHtml}</div>
          ${this.renderMessageActions(message)}
        </div>
      `;

      // Replace streaming element
      element.replaceWith(messageEl);
    }

    // Add to messages array
    this.messages.push(message);
  }

  /**
   * Add a message to the display
   */
  addMessage(message: ChatMessage): void {
    this.messages.push(message);
    this.hideEmptyState();
    this.renderMessage(message);
    this.scrollToBottom();
  }

  /**
   * Hide the empty state placeholder
   */
  private hideEmptyState(): void {
    const emptyState = this.messagesContainer?.querySelector(".chat-empty-state");
    if (emptyState) {
      emptyState.remove();
    }
  }

  /**
   * Copy message content to clipboard
   */
  copyMessage(messageId: string): void {
    const message = this.messages.find((m) => m.id === messageId);
    if (message) {
      // Use Zotero's clipboard if available
      if ((window as any).Zotero?.Clipboard) {
        (window as any).Zotero.Clipboard.copy(message.content);
      } else {
        // Fallback to navigator.clipboard
        navigator.clipboard.writeText(message.content).catch(logError);
      }
      this.addSystemMessage("Copied to clipboard");
      log("Copied message to clipboard");
    }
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
        this.addSystemMessage("Error: Message not found.");
        return;
      }

      // Update in local messages array
      const index = this.messages.findIndex((m) => m.id === messageId);
      if (index !== -1) {
        this.messages[index] = updatedMessage;
      }

      // Re-render the message
      if (this.messagesContainer) {
        const messageEl = this.messagesContainer.querySelector(`[data-message-id="${messageId}"]`) as HTMLElement;
        if (messageEl) {
          // Get the message to render
          const message = this.messages.find(m => m.id === messageId);
          if (message && this.nativeWindow?.document) {
            const doc = this.nativeWindow.document;
            const newMessageEl = doc.createElement("div");
            newMessageEl.className = `chat-message message-${message.role}`;
            newMessageEl.dataset.messageId = message.id;

            const contentHtml = this.escapeHtml(message.content);

            newMessageEl.innerHTML = `
              <div class="message-header">
                <span class="message-role">${this.getRoleName(message.role)}</span>
                <span class="message-time">${this.formatTime(message.timestamp)}</span>
              </div>
              <div class="message-content">${contentHtml}</div>
              ${this.renderMessageActions(message)}
            `;

            messageEl.replaceWith(newMessageEl);
          }
        }
      }

      this.addSystemMessage("Message edited");
      log(`Edited message: ${messageId}`);
    } catch (e: any) {
      logError("Error editing message:", e);
      this.addSystemMessage(`Error editing message: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Add a system message
   */
  addSystemMessage(content: string): void {
    const systemMessage: ChatMessage = {
      id: `sys_${Date.now()}`,
      sessionId: this.sessionId,
      soulId: this.soulId,
      role: "system",
      content,
      timestamp: Date.now(),
    };
    this.addMessage(systemMessage);
  }

  /**
   * Clear all messages from current session
   */
  async clearMessages(): Promise<void> {
    await chatHistoryStore.clearSessionMessages(this.sessionId);
    this.messages = [];
    if (this.messagesContainer) {
      this.messagesContainer.innerHTML = `
        <div class="chat-empty-state">
          <div class="empty-state-icon">${Icons.get(IconName.Bot, { size: 40 })}</div>
          <div class="empty-state-title">Zotero Claw</div>
          <div class="empty-state-text">Ask me anything about your library</div>
        </div>
      `;
    }
    this.addSystemMessage("Chat cleared");
  }

  /**
   * Regenerate an AI response
   * Deletes the specified assistant message and all subsequent messages,
   * then re-sends the user's prompt to get a new response
   */
  async regenerateMessage(messageId: string): Promise<void> {
    // Prevent regeneration if already busy
    if (this.internalState === "thinking" || this.internalState === "streaming") {
      this.addSystemMessage("Please wait for the current response to complete before regenerating.");
      return;
    }

    try {
      // Get the message to regenerate
      const targetMessage = await chatHistoryStore.getMessage(messageId);
      if (!targetMessage) {
        this.addSystemMessage("Error: Message not found.");
        return;
      }

      // Verify it's an assistant message
      if (targetMessage.role !== "assistant") {
        this.addSystemMessage("Error: Only assistant messages can be regenerated.");
        return;
      }

      // Get all messages in the session before this one
      const allMessages = await chatHistoryStore.getMessages(this.sessionId);
      const targetIndex = allMessages.findIndex((m) => m.id === messageId);

      if (targetIndex === -1) {
        this.addSystemMessage("Error: Message not found in current session.");
        return;
      }

      // Find the user prompt that triggered this response
      // It should be the message immediately before the assistant message
      let userPrompt: ChatMessage | null = null;
      for (let i = targetIndex - 1; i >= 0; i--) {
        if (allMessages[i].role === "user") {
          userPrompt = allMessages[i];
          break;
        }
      }

      if (!userPrompt) {
        this.addSystemMessage("Error: Could not find the user prompt for this response.");
        return;
      }

      // Delete the target message and all subsequent messages
      await chatHistoryStore.deleteMessagesFrom(this.sessionId, messageId);

      // Reload messages from database to get the updated state
      this.messages = await chatHistoryStore.getMessages(this.sessionId);

      // Clear and rebuild message display
      if (this.messagesContainer) {
        this.messagesContainer.innerHTML = "";
        for (const message of this.messages) {
          this.renderMessage(message);
        }
      }

      // Scroll to bottom
      this.scrollToBottom();

      // Re-send the user prompt with streaming
      // Note: We don't add the user message again since it's already in the history
      const userMessageContent = userPrompt.content;

      // Check if provider supports streaming
      const provider = AIProviderRegistry.getActive();
      const supportsStreaming = provider?.streamExecute !== undefined;
      const useStreaming = supportsStreaming;

      if (useStreaming) {
        await this.sendMessageStream(userMessageContent, {});
      } else {
        await this.sendMessageNonStream(userMessageContent, {});
      }

    } catch (e: any) {
      logError("Error regenerating message:", e);
      this.addSystemMessage(`Error regenerating message: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Export current session
   */
  async exportSession(format: "json" | "markdown" | "txt" | "html"): Promise<string> {
    return await chatHistoryStore.exportSession(this.sessionId, format);
  }

  /**
   * Show export dialog
   */
  showExportDialog(): void {
    exportDialog.show({
      sessionId: this.sessionId,
      soulId: this.soulId,
      onExportComplete: (filename) => {
        this.addSystemMessage(`Exported to ${filename}`);
      },
    });
  }

  /**
   * Create a new session
   */
  async createNewSession(): Promise<void> {
    const newSession = await chatHistoryStore.createSession(this.soulId);
    await this.loadSessions();
    await this.loadSession(newSession.id);
    this.addSystemMessage("New session created");
  }

  /**
   * Switch to a different soul
   */
  async switchSoul(soulId: string): Promise<void> {
    this.soulId = soulId;
    SoulManager.switchSoul(soulId);

    // Create new session with this soul
    const newSession = await chatHistoryStore.createSession(soulId);
    await this.loadSessions();
    await this.loadSession(newSession.id);

    this.addSystemMessage(`Switched to soul: ${soulId}`);
  }

  /**
   * Toggle sidebar visibility
   */
  toggleSidebar(): void {
    this.sidebarVisible = !this.sidebarVisible;

    if (this.container) {
      this.container.classList.toggle("sidebar-hidden", !this.sidebarVisible);
    }

    // Update toggle button icon
    if (this.sidebarToggle) {
      this.sidebarToggle.innerHTML = this.sidebarVisible
        ? Icons.get(IconName.PanelLeft, { size: 16 })
        : Icons.get(IconName.PanelRight, { size: 16 });
    }

    log(`Sidebar ${this.sidebarVisible ? "shown" : "hidden"}`);
  }

  /**
   * Minimize window
   */
  minimize(): void {
    if (this.nativeWindow) {
      this.nativeWindow.minimize?.();
    }
  }

  /**
   * Maximize/restore window
   */
  maximize(): void {
    if (this.nativeWindow) {
      const state = (this.nativeWindow as any).windowState;
      if (state === "maximized") {
        this.nativeWindow.restore?.();
      } else {
        this.nativeWindow.maximize?.();
      }
    }
  }

  /**
   * Close window
   */
  close(): void {
    this.destroy();
    if (this.nativeWindow) {
      this.nativeWindow.close();
    }
  }

  /**
   * Destroy the window and cleanup
   */
  destroy(): void {
    // Unbind all events
    for (const [selector, handler] of this.boundHandlers) {
      const element = this.container?.querySelector(selector);
      if (element) {
        element.removeEventListener("click", handler as EventListener);
      }
    }
    this.boundHandlers.clear();

    // Remove window-level event listeners
    if (this.nativeWindow) {
      if (this.windowUnloadHandler) {
        this.nativeWindow.removeEventListener("beforeunload", this.windowUnloadHandler);
        this.windowUnloadHandler = null;
      }
      if (this.windowResizeHandler) {
        this.nativeWindow.removeEventListener("resize", this.windowResizeHandler);
        this.windowResizeHandler = null;
      }
    }

    // Clear references
    this.container = null;
    this.messagesContainer = null;
    this.inputElement = null;
    this.sendButton = null;
    this.statusElement = null;
    this.soulSelect = null;
    this.sidebar = null;
    this.sidebarToggle = null;
    this.searchInput = null;
    this.nativeWindow = null;

    log(`ChatWindow ${this.id} destroyed`);
  }

  // ==================== Private Methods ====================

  /**
   * Build the HTML for the chat window
   */
  private buildHTML(): string {
    return `
      <div id="zoteroclaw-chat-window">
        <!-- Main Content Area -->
        <div class="chat-main">
          <!-- Sidebar -->
          <div class="chat-sidebar">
            <div class="sidebar-header">
              <div class="sidebar-search">
                <span class="search-icon">${Icons.get(IconName.Search, { size: 14 })}</span>
                <input type="text" placeholder="Search sessions..." />
              </div>
              <select class="soul-quick-select"></select>
            </div>
            <div class="sidebar-actions">
              <button class="new-session-btn" data-action="newSession">
                ${Icons.get(IconName.Plus, { size: 14 })} New Chat
              </button>
              <button class="sidebar-btn" data-action="export" title="Export chat">
                ${Icons.get(IconName.Download, { size: 14 })}
              </button>
            </div>
            <div class="sidebar-sessions"></div>
          </div>

          <!-- Chat Area -->
          <div class="chat-area">
            <button class="sidebar-toggle-btn" data-action="toggleSidebar" title="Toggle sidebar">
              ${Icons.get(IconName.PanelLeft, { size: 16 })}
            </button>

            <!-- Messages -->
            <div class="chat-messages">
              <div class="chat-empty-state">
                <div class="empty-state-icon">${Icons.get(IconName.Bot, { size: 40 })}</div>
                <div class="empty-state-title">Zotero Claw</div>
                <div class="empty-state-text">Ask me anything about your library</div>
              </div>
            </div>

            <!-- Status -->
            <div class="chat-status">
              <span class="status-dot"></span>
              <span class="status-text">Ready</span>
            </div>

            <!-- Input -->
            <div class="chat-input-container">
              <button class="attachment-btn" data-action="attach" title="Attach file">
                ${Icons.get(IconName.Paperclip, { size: 16 })}
              </button>
              <textarea placeholder="Type a message..." rows="1"></textarea>
              <button class="send-btn" data-action="send">
                ${Icons.get(IconName.Send, { size: 16 })}
              </button>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Cache DOM element references
   */
  private cacheDOMReferences(document: Document): void {
    this.messagesContainer = document.querySelector(".chat-messages");
    this.inputElement = document.querySelector(".chat-input-container textarea");
    this.sendButton = document.querySelector(".chat-input-container .send-btn");
    this.statusElement = document.querySelector(".chat-status");
    this.soulSelect = document.querySelector(".soul-quick-select");
    this.sidebar = document.querySelector(".chat-sidebar");
    this.sidebarToggle = document.querySelector(".sidebar-toggle-btn");
    this.searchInput = document.querySelector(".sidebar-search input");
  }

  /**
   * Bind event listeners
   */
  private bindEvents(): void {
    if (!this.container) return;

    // Send button
    const handleSend = () => {
      if (this.inputElement) {
        this.sendMessage(this.inputElement.value);
      }
    };
    this.boundHandlers.set(".send-btn", handleSend);
    this.sendButton?.addEventListener("click", handleSend as EventListener);

    // Input: Enter to send, Shift+Enter for newline
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSend();
      }
    };
    this.boundHandlers.set("textarea", handleKeyDown);
    this.inputElement?.addEventListener("keydown", handleKeyDown);

    // Soul select change
    const handleSoulChange = (e: Event) => {
      const soulId = (e.target as HTMLSelectElement).value;
      this.switchSoul(soulId);
    };
    this.boundHandlers.set(".soul-quick-select", handleSoulChange);
    this.soulSelect?.addEventListener("change", handleSoulChange);

    // Titlebar buttons
    const titlebarButtons = this.container.querySelectorAll(".titlebar-btn");
    titlebarButtons.forEach((btn: Element) => {
      const action = btn.getAttribute("data-action");
      if (action) {
        const handler = () => {
          switch (action) {
            case "export":
              this.showExportDialog();
              break;
            case "minimize":
              this.minimize();
              break;
            case "maximize":
              this.maximize();
              break;
            case "close":
              this.close();
              break;
          }
        };
        this.boundHandlers.set(`.titlebar-btn[data-action="${action}"]`, handler);
        btn.addEventListener("click", handler as EventListener);
      }
    });

    // Sidebar toggle button
    this.sidebarToggle?.addEventListener("click", () => {
      this.toggleSidebar();
    });

    // Sidebar: Export button
    const exportBtn = this.container.querySelector(".sidebar-btn[data-action='export']");
    if (exportBtn) {
      const handler = () => this.showExportDialog();
      this.boundHandlers.set(".sidebar-btn[data-action='export']", handler);
      exportBtn.addEventListener("click", handler as EventListener);
    }

    // Sidebar: New session button
    const newSessionBtn = this.container.querySelector(".new-session-btn");
    if (newSessionBtn) {
      const handler = () => this.createNewSession();
      this.boundHandlers.set(".new-session-btn", handler);
      newSessionBtn.addEventListener("click", handler as EventListener);
    }

    // Sidebar: Session click (delegation)
    const sessionsContainer = this.container.querySelector(".sidebar-sessions");
    sessionsContainer?.addEventListener("click", (e: Event) => {
      const target = e.target as HTMLElement;
      const sessionItem = target.closest(".session-item") as HTMLElement;
      if (sessionItem) {
        const sessionId = sessionItem.dataset.sessionId;
        if (sessionId) {
          this.loadSession(sessionId);
        }
      }
    });

    // Sidebar: Search input
    this.searchInput?.addEventListener("input", (e: Event) => {
      const query = (e.target as HTMLInputElement).value;
      this.filterSessions(query);
    });

    // Message actions (delegation)
    this.messagesContainer?.addEventListener("click", (e: Event) => {
      const target = e.target as HTMLElement;
      const actionBtn = target.closest(".action-btn") as HTMLElement;
      if (actionBtn) {
        const action = actionBtn.getAttribute("data-action");
        const messageEl = target.closest(".chat-message") as HTMLElement;
        const messageId = messageEl?.dataset.messageId;

        if (action && messageId) {
          e.preventDefault();
          e.stopPropagation();

          switch (action) {
            case "copy":
              this.copyMessage(messageId);
              break;
            case "regenerate":
              this.regenerateMessage(messageId);
              break;
          }
        }
      }
    });

    // Handle edit action (from ChatMessageList callback)
    // The edit action is handled differently - it's triggered when user clicks save in edit mode
  }

  /**
   * Load sessions for sidebar
   */
  private async loadSessions(): Promise<void> {
    this.sessions = await chatHistoryStore.listSessions();
    this.renderSidebarSessions();
  }

  /**
   * Render sessions in sidebar
   */
  private renderSidebarSessions(filter: string = ""): void {
    const container = this.container?.querySelector(".sidebar-sessions");
    if (!container) return;

    const filteredSessions = filter
      ? this.sessions.filter((s) =>
          s.title.toLowerCase().includes(filter.toLowerCase())
        )
      : this.sessions;

    container.innerHTML = filteredSessions
      .map(
        (session) => `
      <div class="session-item ${session.id === this.sessionId ? "active" : ""}"
           data-session-id="${session.id}">
        <div class="session-icon">${session.pinned ? Icons.get(IconName.Pin, { size: 12 }) : Icons.get(IconName.Message, { size: 12 })}</div>
        <div class="session-info">
          <div class="session-title">${this.escapeHtml(session.title)}</div>
          <div class="session-time">${this.formatTime(session.updatedAt)}</div>
        </div>
        <div class="session-count">${session.messageCount}</div>
      </div>
    `
      )
      .join("");
  }

  /**
   * Filter sessions in sidebar
   */
  private filterSessions(query: string): void {
    this.renderSidebarSessions(query);
  }

  /**
   * Update active session highlight in sidebar
   */
  private updateActiveSessionInSidebar(): void {
    const sessionItems = this.container?.querySelectorAll(".session-item");
    sessionItems?.forEach((item: Element) => {
      const isActive = item.getAttribute("data-session-id") === this.sessionId;
      item.classList.toggle("active", isActive);
    });
  }

  /**
   * Update soul selector
   */
  private updateSoulSelector(): void {
    if (!this.soulSelect) return;

    const souls = SoulManager.listSouls();
    this.soulSelect.innerHTML = souls
      .map(
        (s) => `
        <option value="${s.id}" ${s.id === this.soulId ? "selected" : ""}>
          ${this.escapeHtml(s.name)}
        </option>
      `
      )
      .join("");
  }

  /**
   * Render a single message
   */
  private renderMessage(message: ChatMessage): void {
    if (!this.messagesContainer) return;

    const doc = this.nativeWindow?.document;
    if (!doc) return;

    const messageEl = doc.createElement("div");
    messageEl.className = `chat-message message-${message.role}`;
    messageEl.dataset.messageId = message.id;

    const contentHtml = message.role === "assistant"
      ? markdownToHtml(message.content)
      : this.escapeHtml(message.content);

    messageEl.innerHTML = `
      <div class="message-avatar">${this.getRoleAvatar(message.role)}</div>
      <div class="message-body">
        <div class="message-header">
          <span class="message-role">${this.getRoleName(message.role)}</span>
          <span class="message-time">${this.formatTime(message.timestamp)}</span>
        </div>
        <div class="message-content">${contentHtml}</div>
        ${this.renderMessageActions(message)}
      </div>
    `;

    this.messagesContainer.appendChild(messageEl);
  }

  /**
   * Render message action buttons
   */
  private renderMessageActions(message: ChatMessage): string {
    if (message.role === "system") return "";

    return `
      <div class="message-actions">
        <button class="action-btn" data-action="copy" title="Copy">
          ${Icons.get(IconName.Copy, { size: 12 })}
        </button>
        ${message.role === "assistant" ? `
          <button class="action-btn" data-action="regenerate" title="Regenerate">
            ${Icons.get(IconName.Refresh, { size: 12 })}
          </button>
        ` : ""}
      </div>
    `;
  }

  /**
   * Update window state
   */
  private updateState(state: ChatWindowInternalState): void {
    this.internalState = state;

    if (!this.statusElement) return;

    const statusDot = this.statusElement.querySelector(".status-dot");
    const statusText = this.statusElement.querySelector(".status-text");

    this.statusElement.className = "chat-status";

    switch (state) {
      case "idle":
        this.statusElement.classList.add("status-idle");
        if (statusDot) (statusDot as HTMLElement).className = "status-dot status-idle";
        if (statusText) statusText.textContent = "Ready";
        break;
      case "thinking":
        this.statusElement.classList.add("status-thinking");
        if (statusDot) (statusDot as HTMLElement).className = "status-dot status-thinking";
        if (statusText) statusText.textContent = "Thinking...";
        break;
      case "error":
        this.statusElement.classList.add("status-error");
        if (statusDot) (statusDot as HTMLElement).className = "status-dot status-error";
        if (statusText) statusText.textContent = "Error";
        break;
      case "streaming":
        this.statusElement.classList.add("status-streaming");
        if (statusDot) (statusDot as HTMLElement).className = "status-dot status-streaming";
        if (statusText) statusText.textContent = "Streaming...";
        break;
    }
  }

  /**
   * Update window title
   */
  private updateTitle(title: string): void {
    if (this.nativeWindow) {
      try {
        (this.nativeWindow as any).document.documentElement.setAttribute("title", title);
      } catch (e) {
        // Ignore
      }
    }
  }

  /**
   * Setup window event listeners
   */
  private setupWindowListeners(): void {
    if (!this.nativeWindow) return;

    // Save state before closing
    this.windowUnloadHandler = () => {
      // Window state will be saved by ChatWindowManager
    };
    this.nativeWindow.addEventListener("beforeunload", this.windowUnloadHandler);

    // Handle window resize
    this.windowResizeHandler = () => {
      // Update window bounds in state
    };
    this.nativeWindow.addEventListener("resize", this.windowResizeHandler);
  }

  /**
   * Scroll messages to bottom
   */
  private scrollToBottom(): void {
    if (this.messagesContainer) {
      this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }
  }

  /**
   * Get avatar icon for message role
   */
  private getRoleAvatar(role: string): string {
    switch (role) {
      case "user":
        return Icons.get(IconName.User, { size: 16 });
      case "assistant":
        return Icons.get(IconName.Bot, { size: 16 });
      case "error":
        return Icons.get(IconName.AlertCircle, { size: 16 });
      default:
        return Icons.get(IconName.Message, { size: 16 });
    }
  }

  /**
   * Get display name for message role
   */
  private getRoleName(role: string): string {
    switch (role) {
      case "user":
        return "You";
      case "assistant":
        return "Claw";
      case "system":
        return "System";
      case "error":
        return "Error";
      default:
        return role;
    }
  }

  /**
   * Format timestamp for display
   */
  private formatTime(timestamp: number): string {
    const date = new Date(timestamp);
    const now = new Date();
    const diff = now.getTime() - date.getTime();

    // Less than 1 minute
    if (diff < 60000) {
      return "Just now";
    }

    // Less than 1 hour
    if (diff < 3600000) {
      const mins = Math.floor(diff / 60000);
      return `${mins}m ago`;
    }

    // Less than 1 day
    if (diff < 86400000) {
      const hours = Math.floor(diff / 3600000);
      return `${hours}h ago`;
    }

    // Less than 1 week
    if (diff < 604800000) {
      const days = Math.floor(diff / 86400000);
      return `${days}d ago`;
    }

    // Full date
    return date.toLocaleDateString();
  }

  /**
   * Escape HTML to prevent XSS
   */
  private escapeHtml(text: string): string {
    const doc = this.nativeWindow?.document;
    if (!doc) {
      // Fallback: simple text replacement
      return text
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    }
    const div = doc.createElement("div");
    div.textContent = text;
    return div.innerHTML as string;
  }
}

export default ChatWindow;
