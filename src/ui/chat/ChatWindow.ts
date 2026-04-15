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

// Declare Mozilla/XPCOM globals for TypeScript
declare const Components: {
  classes: any;
  interfaces: any;
};

import AgentEngine from "../../core/agent/AgentEngine";
import { agentEvents } from "../../core/agent/AgentEventBus";
import SoulManager from "../../core/soul/SoulManager";
import costTracker from "../../core/ai/CostTracker";
import toastManager from "../../ui/notification/ToastManager";
import undoStore from "../../core/agent/UndoStore";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import ProfileManager from "../../core/memory/ProfileManager";
import MemoryManager from "../../core/memory/MemoryManager";
import { markdownToHtml } from "../../utils/markdown";
import { jumpToCitation } from "../../utils/citationJump";
import { renderReviewCard } from "./ReviewCardRenderer";
import { getString, formatRelativeTime } from "../../utils/locale";
import Icons, { IconName } from "../../utils/icons";
import type {
  ChatMessage,
  ChatSession,
  SendOptions,
  ChatWindowState as WindowState,
} from "../../types/chat";
import type { AgentOutput } from "../../types/agent";
import type { FollowerSummary } from "../../types/agentSession";
import AIProviderRegistry from "../../core/ai/AIProviderRegistry";
import modelRouter from "../../core/ai/ModelRouter";
import ConfigManager from "../../utils/config/ConfigManager";
import SkillManager from "../../core/skill/SkillManager";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import { getPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import exportDialog from "../export/ExportDialog";
import progressTracker from "../../core/progress/ProgressTracker";
import type { ProgressEvent } from "../../core/progress/ProgressTracker";
import { VirtualList, type VirtualItem } from "./VirtualList";
import type { ResearchConfig, ResearchProgressEvent } from "../../core/research/types";
import ResearchOrchestrator from "../../core/research/ResearchOrchestrator";

/**
 * Chat window state
 */
type ChatWindowInternalState = "idle" | "thinking" | "error";

/**
 * Chat window class
 */
class ChatWindow {
  id: string;
  nativeWindow: Window | null = null;
  sessionId: string;
  soulId: string;
  internalState: ChatWindowInternalState = "idle";
  userCancelled = false;
  private approvalResolver: ((decision: "block" | "allow_once" | "allow_session") => void) | null = null;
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
  // Math renderer (P0-3)
  private mathRenderer: any = null;  // Lazy-loaded MathRenderer instance
  // Diagram renderer (mermaid)
  private diagramRenderer: any = null;  // Lazy-loaded DiagramRenderer instance
  // Skill selector
  private skillSelect: HTMLElement | null = null;
  // Pending image attachments (base64 data URLs) for vision
  private pendingImages: Array<{ dataUrl: string; name: string }> = [];

  // Store iframe document reference for creating DOM elements in correct context
  private iframeDoc: Document | null = null;
  // Temperature slider elements
  private tempSlider: HTMLInputElement | null = null;
  private tempValue: HTMLElement | null = null;

  // Data
  private messages: ChatMessage[] = [];
  private chatMode: "chat" | "agent" = "chat";
  private sessions: ChatSession[] = [];
  private sidebarVisible = false;

  private attachedItems: Array<{ id: number; title: string; creators: string; year: string; abstract: string; itemType: string }> = [];
  /** Item IDs queued for inclusion in the next agent context (cleared after send) */
  private pendingItemIds: number[] = [];

  // Event handler references for cleanup
  private boundHandlers: Map<string, any> = new Map();
  private windowUnloadHandler: (() => void) | null = null;
  private windowResizeHandler: (() => void) | null = null;

  // Tool badge management
  private progressUnsubscribe?: () => void;
  private activeToolBadges: Map<string, { el: HTMLElement; status: string }> = new Map();

  // Virtual list for messages
  private virtualList: VirtualList<ChatMessage> | null = null;

  // Input history
  private inputHistory: string[] = [];
  private inputHistoryIndex: number = -1;
  private inputDraft: string = "";

  // Session-level custom instructions
  private customInstructions: string = "";

  // Research state
  private researchState: {
    phase: "idle" | "awaiting-answer" | "confirming" | "executing";
    originalQuestion: string;
    clarificationQuestions: Array<{
      id: string;
      question: string;
      category: "essential" | "optional" | "suggestion";
      rationale: string;
      defaultOptions?: string[];
    }>;
    userAnswers: Map<string, string>;
    researchConfig: ResearchConfig | null;
    progressMessageId: string | null;
    graphRenderVersion: number;
  } | null = null;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
  }

  /**
   * Initialize the chat window
   */
  async initialize(window: Window): Promise<void> {
    try {
      this.nativeWindow = window;

      // Access the iframe document (where the actual UI lives)
      const iframe = window.document.getElementById("leadero-chat-iframe") as HTMLIFrameElement;
      if (!iframe) {
        throw new Error("iframe not found in window");
      }

      // Wait for iframe to load if not ready
      if (!iframe.contentDocument || iframe.contentDocument.readyState !== "complete") {
        await new Promise<void>((resolve, reject) => {
          const timeout = setTimeout(() => reject(new Error("iframe load timeout")), 10000);
          iframe.addEventListener("load", () => {
            clearTimeout(timeout);
            resolve();
          }, { once: true });
        });
      }

      const doc = iframe.contentDocument;
      if (!doc) {
        throw new Error("iframe.contentDocument is null");
      }

      // Store iframe document reference for creating DOM elements in correct context
      this.iframeDoc = doc;

      // Inject CSS stylesheets into the iframe document
      this.injectStylesheets(doc);

      // Build and inject UI into the designated container
      const container = doc.getElementById("leadero-chat-container") as HTMLElement | null;
      if (!container) {
        throw new Error("container #leadero-chat-container not found");
      }

      const htmlString = `<div id="wrapper">${this.buildHTML()}</div>`;
      // Use DOMParser + importNode to preserve namespace info
      const parser = new DOMParser();
      const parsedDoc = parser.parseFromString(htmlString, "text/html");
      const wrapper = parsedDoc.getElementById("wrapper");

      // Clear container safely (XUL-compatible)
      while (container.firstChild) {
        container.removeChild(container.firstChild);
      }
      if (wrapper) {
        const children = Array.from(wrapper.children);
        for (const child of children) {
          const imported = doc.importNode(child as Node, true);
          container.appendChild(imported);
        }
      }

      this.container = (container.querySelector("#leadero-chat-window") || container.firstElementChild) as HTMLElement;

      // Initialize toast notification container
      const toastContainer = doc.createElement("div");
      toastContainer.id = "toast-container";
      doc.body.appendChild(toastContainer);
      toastManager.init(toastContainer);

      // Cache DOM references - use container for queries since elements are inside it
      this.cacheDOMReferences(container);

      // Bind events
      this.bindEvents();


      // Load input history
      this.loadInputHistory();

      // Subscribe to progress tracker for tool badges in status indicator
      this.progressUnsubscribe = progressTracker.subscribe((event: ProgressEvent) => {
        this.onToolProgress(event);
      });

      // Initialize virtual list for messages
      if (this.messagesContainer) {
        this.virtualList = new VirtualList<ChatMessage>({
          container: this.messagesContainer,
          itemHeight: (item) => {
            // Estimate height based on role and content length
            const baseHeight = 60; // avatar + header
            const contentLen = (item.data?.content || item.content || "").length;
            const contentLines = Math.ceil(contentLen / 80);
            return baseHeight + Math.max(20, contentLines * 20);
          },
          overscan: 3,
          dynamicHeight: true,
          renderItem: (item, index) => this.renderMessageItem(item, index),
          onItemHeightChange: (id, height) => {},
          onNearBottomChange: (isNear) => {
            if (!isNear) {
              this.showScrollIndicator();
            } else {
              this.hideScrollIndicator();
            }
          },
        });
      }

      // Load sessions for sidebar
      await this.loadSessions();

      // Load current session
      await this.loadSession(this.sessionId);

      // Update soul selector
      this.updateSoulSelector();

      // Update skill selector
      this.updateSkillSelector();
      this.updatePromptSelector();

      // Initialize MathRenderer (P0-3) - lazy load
      this.initMathRenderer();

      // Initialize DiagramRenderer (mermaid) - lazy load
      this.initDiagramRenderer();

      // Set initial state
      this.updateState("idle");

      // Apply font scale from preferences
      this.applyFontScale();

      // Show setup wizard if no AI provider is configured
      this.maybeShowSetupWizard();

      // Setup window event listeners
      this.setupWindowListeners();

    } catch (error: any) {
      // Error handling without logging (per CLAUDE.md guidelines)

      // Show error in the iframe
      try {
        const iframe = window.document.getElementById("leadero-chat-iframe") as HTMLIFrameElement;
        if (iframe?.contentDocument) {
          const container = iframe.contentDocument.getElementById("leadero-chat-container");
          if (container) {
            container.innerHTML = `
              <div style="padding: 20px; color: #c00;">
                <h3>Chat Window Error</h3>
                <p>${error.message}</p>
                <p>Check Browser Console (Ctrl+Shift+J) for details.</p>
              </div>
            `;
          }
        }
      } catch (e) {
        // Last resort
        Services.prompt.alert(null, "Leadero", `Leadero Chat Error: ${error.message}`);
      }
      throw error;
    }
  }

  /**
   * Load a chat session
   */
  async loadSession(sessionId: string): Promise<void> {
    // Extract profile from previous session before switching (fire-and-forget)
    const prevSessionId = this.sessionId;
    if (prevSessionId && prevSessionId !== sessionId && this.soulId) {
      ProfileManager.extractFromSession(prevSessionId).catch(() => {});
    }

    this.sessionId = sessionId;

    const session = await chatHistoryStore.getSession(sessionId);
    if (!session) {
      // Don't create a new session automatically - just set the sessionId
      // The session will be created when the first message is sent
      if (this.messagesContainer) {
        await this.addSystemMessage("Session not found. A new session will be created when you send a message.");
      }
      return;
    }

    // Update soul if different
    if (session.soulId !== this.soulId) {
      this.soulId = session.soulId;
      SoulManager.switchSoul(this.soulId);
    }

    // Load custom instructions
    this.customInstructions = session.context?.customInstructions || "";

    // Load messages
    this.messages = await chatHistoryStore.getMessages(sessionId);

    // Update virtual list with messages
    this.hideEmptyState();

    if (this.messages.length > 0) {
      if (!this.virtualList && this.messagesContainer) {
        // Recreate virtual list if it was destroyed (e.g. empty state was shown)
        this.virtualList = new VirtualList<ChatMessage>({
          container: this.messagesContainer,
          itemHeight: (item) => {
            const baseHeight = 60;
            const contentLen = (item.data?.content || item.content || "").length;
            const contentLines = Math.ceil(contentLen / 80);
            return baseHeight + Math.max(20, contentLines * 20);
          },
          overscan: 3,
          dynamicHeight: true,
          renderItem: (item, index) => this.renderMessageItem(item, index),
          onItemHeightChange: (id, height) => {},
        });
      }
      if (this.virtualList) {
        const virtualItems: VirtualItem<ChatMessage>[] = this.messages.map(msg => ({
          id: msg.id,
          data: msg,
        }));
        this.virtualList.setItems(virtualItems);
        this.virtualList.scrollToBottom();
      }
    } else {
      // Show empty state - destroy virtual list temporarily
      if (this.virtualList) {
        this.virtualList.destroy();
        this.virtualList = null;
      }
      if (this.messagesContainer) {
        this.showEmptyState();
      }
    }

    // Scroll to bottom
    this.scrollToBottom();

    // Show resume prompt if previous execution was cancelled
    const lastUserMessage = (session.context as any)?.lastUserMessage;
    if (lastUserMessage && typeof lastUserMessage === "string" && this.inputElement) {
      await this.addSystemMessage("Previous conversation was interrupted. Your last message has been restored in the input area.");
      this.inputElement.value = lastUserMessage;
      // Auto-resize textarea
      this.inputElement.style.height = "auto";
      this.inputElement.style.height = Math.min(this.inputElement.scrollHeight, 200) + "px";
    }

    // Update title
    this.updateTitle(session.title);

    // Update active session in sidebar
    this.updateActiveSessionInSidebar();
  }

  // ========================================================================
  // Input History
  // ========================================================================

  private loadInputHistory(): void {
    try {
      const raw = getPrefDynamic("chat.input.history");
      if (typeof raw === "string") {
        this.inputHistory = JSON.parse(raw);
      }
    } catch {
      this.inputHistory = [];
    }
    this.inputHistoryIndex = this.inputHistory.length;
  }

  private saveInputHistory(): void {
    const trimmed = this.inputHistory
      .filter(h => h.length > 0)
      .slice(-50);
    setPrefDynamic("chat.input.history", JSON.stringify(trimmed));
  }

  private addToInputHistory(msg: string): void {
    const text = msg.slice(0, 500);
    if (!text) return;
    // Don't duplicate the last entry
    if (this.inputHistory.length > 0 && this.inputHistory[this.inputHistory.length - 1] === text) {
      return;
    }
    this.inputHistory.push(text);
    if (this.inputHistory.length > 50) {
      this.inputHistory = this.inputHistory.slice(-50);
    }
    this.saveInputHistory();
    this.inputHistoryIndex = this.inputHistory.length;
  }

  private navigateInputHistory(dir: "up" | "down"): void {
    if (!this.inputElement) return;

    if (dir === "up") {
      // Save current draft on first navigation
      if (this.inputHistoryIndex === this.inputHistory.length) {
        this.inputDraft = this.inputElement.value;
      }
      if (this.inputHistoryIndex > 0) {
        this.inputHistoryIndex--;
        this.inputElement.value = this.inputHistory[this.inputHistoryIndex];
        this.inputElement.style.height = "auto";
        this.inputElement.style.height = Math.min(this.inputElement.scrollHeight, 120) + "px";
      }
    } else {
      if (this.inputHistoryIndex < this.inputHistory.length) {
        this.inputHistoryIndex++;
        if (this.inputHistoryIndex === this.inputHistory.length) {
          this.inputElement.value = this.inputDraft;
        } else {
          this.inputElement.value = this.inputHistory[this.inputHistoryIndex];
        }
        this.inputElement.style.height = "auto";
        this.inputElement.style.height = Math.min(this.inputElement.scrollHeight, 120) + "px";
      }
    }
  }

  /**
   * Send a message
   */
  async sendMessage(content: string, options: SendOptions = {}): Promise<void> {
    if (!content.trim()) {
      return;
    }

    if (this.internalState === "thinking") {
      await this.addSystemMessage("Please wait for the current response to complete.");
      return;
    }

    // Clear any saved lastUserMessage when user sends a new message
    chatHistoryStore.updateSessionContext(this.sessionId, { lastUserMessage: null }).catch(() => {});

    try {
      // Check for slash commands
      const command = content.trim().toLowerCase();
      if (command === "/help" || command === "/？") {
        const helpText = [
          "## 可用命令",
          "",
          "| 命令 | 说明 |",
          "|------|------|",
          "| `/research <问题>` | 启动深度研究，AI 自主搜索文献并生成综合报告 |",
          "| `/compact` | 压缩对话历史，保留关键信息 |",
          "| `/profile` | 查看当前用户画像 |",
          "| `/clear` | 清空当前对话 |",
          "| `/new` | 创建新会话 |",
          "| `/export` | 导出对话记录 |",
          "",
          "直接输入文字即可与 AI 对话，支持引用选中文本和当前文献。",
        ].join("\n");
        await this.addSystemMessage(helpText);
        return;
      }

      if (command === "/compact") {
        await this.handleCompactCommand();
        return;
      }

      if (command === "/profile") {
        await this.handleProfileCommand();
        return;
      }

      if (command === "/clear") {
        await this.clearMessages();
        return;
      }

      if (command === "/new") {
        await this.createNewSession();
        return;
      }

      if (command === "/export") {
        this.showExportDialog();
        return;
      }

      // /research <question> — start deep research
      if (command.startsWith("/research")) {
        const question = content.trim().slice("/research".length).trim();
        if (!question) {
          await this.addSystemMessage(this.rs("research-usage"));
          return;
        }
        await this.handleResearchCommand(question);
        return;
      }

      // During awaiting-answer phase, user should use per-question inputs and buttons
      if (this.researchState?.phase === "awaiting-answer") {
        return;
      }

      // Inject attached item context into message
      let finalContent = content;
      this.pendingItemIds = [];
      if (this.attachedItems.length > 0) {
        const itemIds = this.attachedItems.map((item) => {
          this.pendingItemIds.push(item.id);
          return item.id;
        });

        // Set paper context on session for paper-grouped sidebar
        if (this.sessionId) {
          const paperId = itemIds[0];
          await chatHistoryStore.updateSessionContext(this.sessionId, { paperItemId: paperId } as any);
        }

        // Build budgeted context with paper metadata, abstracts, and excerpts
        try {
          const { default: budgetManager } = await import("../../core/agent/ContextBudgetManager");
          const contextWindow = (getPrefDynamic("ai.model.maxContext") as number) || 128000;
          const historyEstimate = this.messages
            .filter(m => m.role === "user" || m.role === "assistant")
            .reduce((sum, m) => sum + Math.ceil((m.content || "").length / 3), 0);
          finalContent = await budgetManager.buildBudgetedContext(itemIds, contextWindow, historyEstimate) + "\n" + content;
        } catch {
          // Budget manager unavailable — fallback to simple refs
          const refs = this.attachedItems.map(item =>
            `[Item: "${item.title}" (${item.year}) by ${item.creators}]`
          ).join("\n");
          finalContent = refs + "\n" + content;
        }

        this.clearAttachedItems();
      }

      // Clear input
      if (this.inputElement) {
        this.addToInputHistory(content);
        this.inputElement.value = "";
      }

      // Add user message — save finalContent (includes attached item context for AI and history)
      const userMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "user",
        finalContent,
        options.attachments
      );

      await this.addMessage(userMessage);

      // Check if provider is configured
      const provider = AIProviderRegistry.getActive();

      if (!provider) {
        await this.addSystemMessage("No AI provider configured. Please configure an AI provider in Leadero preferences.");
        return;
      }

      await this.sendMessageNonStream(finalContent, options);
    } catch (e: any) {
      await this.addSystemMessage(`Error: ${e.message || "Failed to send message"}`);
    }
  }

  /**
   * Attach the currently selected Zotero item to the next message
   */
  private async attachSelectedItem(): Promise<void> {
    try {
      const pane = (Zotero as any).getActiveZoteroPane?.();
      if (!pane) {
        await this.addSystemMessage("Zotero pane not available");
        return;
      }

      const items = pane.getSelectedItems?.();
      if (!items || items.length === 0) {
        await this.addSystemMessage("No item selected. Select an item in Zotero first.");
        return;
      }

      const MAX_ATTACH = 10;
      const attachable = items
        .filter((item: any) => item && !item.isNote() && !item.isAttachment())
        .slice(0, MAX_ATTACH);

      if (attachable.length === 0) {
        await this.addSystemMessage("Please select a library item (not a note or attachment).");
        return;
      }

      for (const item of attachable) {
        const creators = item.getCreators?.()
          ?.map((c: any) => c.ref?.lastName || c.ref?.name || "")
          ?.filter(Boolean)
          ?.slice(0, 3)
          ?.join(", ") || "Unknown";

        // Avoid duplicates
        if (this.attachedItems.some(a => a.id === item.id)) continue;

        this.attachedItems.push({
          id: item.id,
          title: item.getField("title") || "Untitled",
          creators,
          year: item.getField("year") || item.getField("date")?.slice(0, 4) || "",
          abstract: item.getField("abstractNote") || "",
          itemType: item.itemType || "unknown",
        });
      }

      this.renderAttachmentPreview();
    } catch (e: any) {
      await this.addSystemMessage(`Failed to attach: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Render the attachment preview in the input area
   */
  private renderAttachmentPreview(): void {
    const previewArea = this.container?.querySelector(".attachment-preview-area") as HTMLElement;
    if (!previewArea || this.attachedItems.length === 0) return;

    const doc = this.iframeDoc;
    if (!doc) return;

    previewArea.style.display = "flex";

    // Clear existing previews safely (XUL-compatible)
    while (previewArea.firstChild) {
      previewArea.removeChild(previewArea.firstChild);
    }

    // Build HTML for all attached items
    const tagsHtml = this.attachedItems.map((item, idx) => `
      <div class="item-preview-tag" data-attach-index="${idx}">
        <span class="item-preview-title">${this.escapeHtml(item.title)}</span>
        <div class="item-preview-remove" data-attach-index="${idx}" title="Remove">✕</div>
      </div>
    `).join("");

    // XUL-safe: use DOMParser + importNode
    const parser = new doc.defaultView!.DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${tagsHtml}</div>`, "text/html");
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;

    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        previewArea.appendChild(imported);
      }
    }

    // Event delegation for remove buttons
    previewArea.addEventListener("click", (e) => {
      const removeBtn = (e.target as HTMLElement).closest?.(".item-preview-remove");
      if (removeBtn) {
        const idx = parseInt(removeBtn.getAttribute("data-attach-index") || "0", 10);
        this.attachedItems.splice(idx, 1);
        if (this.attachedItems.length === 0) {
          this.clearAttachedItems();
        } else {
          this.renderAttachmentPreview();
        }
      }
    });
  }

  /**
   * Clear the attached item
   */
  private clearAttachedItems(): void {
    this.attachedItems = [];
    const previewArea = this.container?.querySelector(".attachment-preview-area") as HTMLElement;
    if (previewArea) {
      previewArea.style.display = "none";
      // Clear safely (XUL-compatible)
      while (previewArea.firstChild) {
        previewArea.removeChild(previewArea.firstChild);
      }
    }
  }

  /**
   * Build a compact summary of tool calls from assistant message metadata.
   * Used to preserve agent context when continuing after max iterations.
   */
  private buildToolCallSummary(message: ChatMessage): string {
    const toolCalls = message.metadata?.toolCalls;
    if (!toolCalls || toolCalls.length === 0) return "";

    const maxShow = 20;
    const maxResultLen = 200;
    const maxTotalLen = 5000;

    const total = toolCalls.length;
    const recent = toolCalls.slice(-maxShow);
    const omitted = total - recent.length;

    const lines: string[] = [];
    let totalChars = 0;

    for (const tc of recent) {
      let resultStr = "";
      if (typeof tc.result === "string") {
        resultStr = tc.result.length > maxResultLen
          ? tc.result.substring(0, maxResultLen) + "..."
          : tc.result;
      } else if (tc.result !== undefined) {
        const json = JSON.stringify(tc.result);
        resultStr = json.length > maxResultLen
          ? json.substring(0, maxResultLen) + "..."
          : json;
      }
      const line = `- ${tc.name}: ${resultStr}`;
      totalChars += line.length;
      if (totalChars > maxTotalLen) break;
      lines.push(line);
    }

    let header = `[Previous round: ${total} tool calls executed`;
    if (omitted > 0) header += `, showing last ${lines.length}`;
    header += "]";

    return header + "\n" + lines.join("\n");
  }

  /**
   * Send message without streaming
   */
  private async sendMessageNonStream(content: string, options: SendOptions): Promise<void> {
    // Set thinking state
    this.updateState("thinking");
    this.userCancelled = false;

    // Create live progress element for real-time tool call display
    const doc = this.iframeDoc;
    let liveEl: HTMLElement | null = null;
    const liveSteps: Array<{ type: "thinking" | "tool" | "system"; content: string; name?: string; success?: boolean; args?: string; result?: string }> = [];

    const createLiveElement = () => {
      if (!doc || !this.messagesContainer) return;
      liveEl = doc.createElement("div");
      liveEl.className = "chat-message message-assistant live-progress";
      liveEl.id = "live-tool-progress";
      liveEl.innerHTML = `
        <div class="message-avatar">🤖</div>
        <div class="message-body">
          <div class="message-header">
            <span class="message-role">${this.getRoleName("assistant")}</span>
            <span class="live-progress-indicator" style="font-size:11px;color:var(--chat-fg-muted,#999)">...</span>
          </div>
          <div class="live-progress-content"></div>
        </div>
      `;
      this.messagesContainer.appendChild(liveEl);
      this.scrollToBottom();
    };

    const updateLiveElement = () => {
      if (!liveEl || !doc) return;
      const contentDiv = liveEl.querySelector(".live-progress-content") as HTMLElement;
      if (!contentDiv) return;

      let html = "";
      for (const step of liveSteps) {
        if (step.type === "thinking" && step.content) {
          html += `<div class="live-thinking-step">${this.escapeHtml(step.content)}</div>`;
        } else if (step.type === "system" && step.content) {
          html += `<div class="live-system-step">${this.escapeHtml(step.content)}</div>`;
        } else if (step.type === "tool") {
          const statusIcon = step.success === false ? "✗" : "✓";
          const statusClass = step.success === false ? "failed" : "success";

          // Show args (truncated)
          let argsHtml = "";
          if (step.args) {
            try {
              const parsed = JSON.parse(step.args);
              const summary = Object.entries(parsed)
                .map(([k, v]) => `${k}: ${typeof v === "string" ? (v.length > 40 ? v.slice(0, 40) + "…" : v) : JSON.stringify(v)}`)
                .join(", ");
              argsHtml = `<div class="live-tool-args">${this.escapeHtml(summary)}</div>`;
            } catch {
              argsHtml = step.args.length > 80
                ? `<div class="live-tool-args">${this.escapeHtml(step.args.slice(0, 80))}…</div>`
                : `<div class="live-tool-args">${this.escapeHtml(step.args)}</div>`;
            }
          }

          // Show error detail on failure
          let errorHtml = "";
          if (step.success === false && step.result) {
            const errMsg = typeof step.result === "string" ? step.result : JSON.stringify(step.result);
            errorHtml = `<div class="live-tool-error">${this.escapeHtml(errMsg.length > 120 ? errMsg.slice(0, 120) + "…" : errMsg)}</div>`;
          }

          html += `<div class="live-tool-step ${statusClass}">
            <span class="live-tool-name">🔧 ${this.escapeHtml(step.name || "")} ${statusIcon}</span>
            ${argsHtml}${errorHtml}
          </div>`;
        }
      }
      contentDiv.innerHTML = html;
      this.scrollToBottom();
    };

    const removeLiveElement = () => {
      if (liveEl && liveEl.parentNode) {
        liveEl.parentNode.removeChild(liveEl);
      }
      liveEl = null;
    };

    try {
      // Execute via AgentEngine
      // Convert image attachments to AIMessage images format
      const images = (options.attachments || [])
        .filter(a => a.type === "image")
        .map(a => ({ type: "image_url" as const, dataUrl: a.content }));

      const result = await AgentEngine.execute({
        message: content,
        soulId: this.soulId,
        mode: this.chatMode,
        ...(images.length > 0 ? { images } : {}),
        customInstructions: this.customInstructions || undefined,
        conversationHistory: this.messages
          .filter((m) => m.role === "user" || m.role === "assistant")
          .map((m) => {
            const base = { role: m.role as "user" | "assistant", content: m.content };
            // Agent mode: inject tool call summary for context continuity
            if (this.chatMode === "agent" && m.role === "assistant" && m.metadata?.toolCalls?.length) {
              const summary = this.buildToolCallSummary(m);
              if (summary) {
                base.content = summary + "\n\n" + m.content;
              }
            }
            return base;
          }),
        context: {
          sessionId: this.sessionId,
          ...(this.pendingItemIds.length > 0 ? { selectedItems: this.pendingItemIds } : {}),
        },
        onToolApproval: (skillId, argsSummary) => this.showApprovalCard(skillId, argsSummary),
        onIteration: (iteration, info) => {
          // Create live element on first iteration with activity
          if (!liveEl) {
            createLiveElement();
          }
          if (info.thinking) {
            liveSteps.push({ type: "thinking", content: info.thinking });
          }
          if (info.tools) {
            for (const tool of info.tools) {
              liveSteps.push({
                type: "tool",
                content: tool.name,
                name: tool.name,
                success: tool.success,
                args: typeof tool.arguments === "string" ? tool.arguments : JSON.stringify(tool.arguments),
                result: tool.result,
              });
              // Show review card for literature search results
              if (tool.success && tool.name === "search-academic-literature" && tool.result && this.messagesContainer) {
                try {
                  const data = typeof tool.result === "string" ? JSON.parse(tool.result) : tool.result;
                  if (data?.articles?.length > 0) {
                    const articles = data.articles.slice(0, 20);
                    renderReviewCard(
                      articles,
                      async (selected) => {
                        for (const article of selected) {
                          try {
                            const id = article.doi || article.url || article.title;
                            if (id) {
                              await SkillManager.executeToolCall({
                                id: `import-${Date.now()}`,
                                type: "function",
                                function: { name: "import-article", arguments: JSON.stringify({ identifier: id }) },
                              });
                            }
                          } catch { /* skip */ }
                        }
                      },
                      (selected) => {
                        const text = selected.map(a => `- ${a.title || "Untitled"} (${a.year || ""}) ${a.doi ? `DOI: ${a.doi}` : ""}`).join("\n");
                        this.sendMessage(text);
                      },
                      () => {},
                      this.messagesContainer,
                    );
                  }
                } catch { /* not JSON, skip */ }
              }
              // Show undo toast for successful write operations
              if (tool.success && tool.name && this.sessionId && (SkillManager as any).isWriteSkill(tool.name)) {
                const depth = undoStore.getDepth(this.sessionId);
                if (depth > 0) {
                  toastManager.show(getString("undo-toast-message"), {
                    type: "info",
                    duration: 10000,
                    action: {
                      label: getString("undo-action-label"),
                      callback: () => {
                        const entry = undoStore.pop(this.sessionId);
                        if (entry) {
                          entry.undoAction().then(() => {
                            toastManager.success(getString("undo-success"));
                          }).catch(() => {
                            toastManager.error(getString("undo-failed"));
                          });
                        }
                      },
                    },
                  });
                }
              }
            }
          }
          if (info.compaction) {
            liveSteps.push({
              type: "system",
              content: `Context compacted: ${info.compaction.truncatedCount} results truncated (saved ${(info.compaction.savedChars / 1000).toFixed(1)}K chars)`,
            });
          }
          updateLiveElement();
        },
      });

      // User cancelled — save last message for potential resume
      if (this.userCancelled) {
        removeLiveElement();
        // Save the last user message so user can resume later
        try {
          await chatHistoryStore.updateSessionContext(this.sessionId, { lastUserMessage: content });
        } catch { /* ignore */ }
        this.userCancelled = false;
        this.updateState("idle");
        return;
      }

      // Remove live progress element
      removeLiveElement();

      // Add assistant message
      const assistantMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "assistant",
        result.content || "",
        {
          model: result.usage ? "unknown" : undefined,
          tokens: result.usage,
          thinkingSteps: result.thinkingSteps,
          toolCalls: (result.actions ?? []).map((a) => ({
            id: a.toolCallId,
            name: a.toolName,
            arguments: a.arguments,
            result: a.result,
            success: a.success,
          })),
        }
      );

      await this.addMessage(assistantMessage);

      // Clear pending item IDs after agent execution
      this.pendingItemIds = [];

      // Agent reached iteration limit — prompt user to continue
      if (result.needsMore) {
        await this.addSystemMessage(getString("chat-agent-max-iterations"));
      }

      // Clear saved lastUserMessage on successful completion
      try {
        await chatHistoryStore.updateSessionContext(this.sessionId, { lastUserMessage: null });
      } catch { /* ignore */ }

      this.updateState("idle");

    } catch (e: any) {
      removeLiveElement();
      if (this.userCancelled) {
        this.userCancelled = false;
        this.updateState("idle");
        return;
      }
      const errorMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "error",
        `Error: ${e.message || "Failed to get response"}`
      );

      await this.addMessage(errorMessage);
      this.updateState("error");
    }
  }

  /**
   * Handle /compact command - summarize older conversation history
   * Strategy: Keep recent 5 rounds (user+assistant pairs), summarize rest into a single system message
   */
  private async handleCompactCommand(): Promise<void> {
    this.updateState("thinking");
    await this.addSystemMessage(getString("chat-compact-starting"));

    try {
      // 1. Fetch ALL messages for current session (use large limit to get all)
      const allMessages = await chatHistoryStore.getMessages(this.sessionId, 999);

      if (allMessages.length <= 10) {
        await this.addSystemMessage(getString("chat-compact-too-short"));
        this.updateState("idle");
        return;
      }

      // 2. Split: recent (last 5 user+assistant pairs) vs older
      const recentCount = 10; // 5 rounds × 2 roles
      const recentMessages = allMessages.slice(-recentCount);
      const olderMessages = allMessages.slice(0, -recentCount);

      // 3. Build summary prompt from older messages
      const olderText = olderMessages
        .map((m) => `[${m.role}]: ${m.content}`)
        .join("\n\n");

      const summaryPrompt = `请将以下对话历史压缩为一段简洁的摘要，保留所有关键信息、决策和上下文。摘要应作为系统消息插入，帮助 AI 理解之前的讨论。\n\n对话历史：\n${olderText}`;

      // 4. Call AI to generate summary (use current soul, non-streaming)
      const summaryResult = await AgentEngine.execute({
        message: summaryPrompt,
        soulId: this.soulId,
        mode: "chat", // Use chat mode for summary
      });

      // 5. Insert summary as a system message into the database
      const summaryMessage = await chatHistoryStore.addMessage(
        this.sessionId,
        this.soulId,
        "system",
        `[${getString("chat-compact-summary-label")}]\n${summaryResult.content}`,
        { compressed: true, originalCount: olderMessages.length }
      );

      // 6. Delete older messages from database (keep only recent + summary)
      const messagesToKeep = [...recentMessages, summaryMessage];
      const keepIds = messagesToKeep.map((m) => m.id);

      // Delete all messages for this session that are not in keepIds
      const placeholders = keepIds.map(() => "?").join(",");
      await Zotero.DB.queryAsync(
        `DELETE FROM leadero_chat_messages
         WHERE session_id = ? AND id NOT IN (${placeholders})`,
        [this.sessionId, ...keepIds]
      );

      // Update session timestamp
      await chatHistoryStore.updateSessionTimestamp(this.sessionId);

      // 7. Reload and refresh UI
      this.messages = await chatHistoryStore.getMessages(this.sessionId, 999);
      if (this.virtualList) {
        const virtualItems: VirtualItem<ChatMessage>[] = this.messages.map(msg => ({
          id: msg.id,
          data: msg,
        }));
        this.virtualList.setItems(virtualItems);
      }
      this.scrollToBottom();

      await this.addSystemMessage(getString("chat-compact-done", { args: { count: olderMessages.length } }));
      this.updateState("idle");

    } catch (e: any) {
      await this.addSystemMessage(getString("chat-compact-failed", { args: { error: e.message || "unknown" } }));
      this.updateState("error");
    }
  }

  /**
   * Handle /profile command - display user profile summary
   */
  private async handleProfileCommand(): Promise<void> {
    if (!this.soulId) return;

    const profile = await ProfileManager.getProfile();
    const facts = await MemoryManager.getFacts();

    if (!profile && facts.length === 0) {
      await this.addSystemMessage(getString("profile-empty" as any));
      return;
    }

    const parts: string[] = [getString("profile-section-title" as any)];

    if (profile) {
      const dims: Array<{ label: string; data: { observations: string[]; sourceCount: number; summary?: string } }> = [
        { label: getString("profile-preferences" as any), data: profile.preferences },
        { label: getString("profile-interests" as any), data: profile.interests },
        { label: getString("profile-emotions" as any), data: profile.emotions },
        { label: getString("profile-comprehension" as any), data: profile.comprehension },
        { label: getString("profile-ideas" as any), data: profile.ideas },
      ];

      const totalSessions = Math.max(...dims.map(d => d.data.sourceCount));
      parts.push(getString("profile-sources" as any, { args: { $count: totalSessions } }));

      for (const dim of dims) {
        if (dim.data.observations.length === 0) continue;
        const items = dim.data.observations.map(o => `- ${o}`).join("\n");
        parts.push(`**${dim.label}**\n${items}`);
      }
    }

    if (facts.length > 0) {
      const factItems = facts.slice(0, 15).map(f => `- **${f.key}**: ${f.content}`).join("\n");
      parts.push(`**Facts**\n${factItems}`);
    }

    await this.addSystemMessage(parts.join("\n\n"));
  }

  // === Deep Research ===

  /** Shorthand for research i18n strings (keys added in i18n step) */
  private rs(key: string, args?: any): string {
    return getString(key as any, args);
  }

  /**
   * Handle /research command — start shallow research phase
   */
  private async handleResearchCommand(question: string): Promise<void> {
    const provider = modelRouter.resolve("research.clarify");
    if (!provider) {
      await this.addSystemMessage(this.rs("research-no-provider"));
      return;
    }

    this.updateState("thinking");
    await this.addSystemMessage(this.rs("research-scoping"));

    try {
      const { z } = await import("zod");
      const { FALLBACK_CLARIFICATION_PROMPT } = await import("../../core/research/prompts");

      const template = promptTemplateManager.getTemplate("research-clarification");
      const systemPrompt = template?.content || FALLBACK_CLARIFICATION_PROMPT;

      const schema = z.object({
        questions: z.array(z.object({
          id: z.string(),
          question: z.string(),
          category: z.enum(["essential", "optional", "suggestion"]),
          rationale: z.string(),
          defaultOptions: z.array(z.string()).optional(),
        })),
      });

      const messages = [
        { role: "system" as const, content: systemPrompt },
        { role: "user" as const, content: question },
      ];

      const result = provider.generateObject
        ? await provider.generateObject({ messages }, schema)
        : await this.structuredGenerateFallback(provider, messages, schema);

      type ClarificationQ = { id: string; question: string; category: "essential" | "optional" | "suggestion"; rationale: string; defaultOptions?: string[] };
      const rawQuestions = (result.object.questions || []) as ClarificationQ[];
      // Force unique IDs — AI may generate duplicate ids
      const questions = rawQuestions.map((q, i) => ({ ...q, id: `q${i + 1}` }));
      if (!questions || questions.length === 0) {
        // No clarification needed — question is clear enough
        await this.addSystemMessage(this.rs("research-no-clarification"));
        await this.startDeepResearch({ question });
        return;
      }

      this.researchState = {
        phase: "awaiting-answer",
        originalQuestion: question,
        clarificationQuestions: questions,
        userAnswers: new Map(),
        researchConfig: null,
        progressMessageId: null,
        graphRenderVersion: 0,
      };

      // Render clarification questions card
      await this.renderClarificationCard(questions);
      this.updateState("idle");
    } catch (e: any) {
      await this.addSystemMessage(`Error generating clarification questions: ${e.message}`);
      this.updateState("idle");
    }
  }

  /**
   * Fallback for providers without generateObject: use execute() + JSON parse
   */
  private async structuredGenerateFallback(
    provider: any,
    messages: Array<{ role: string; content: string }>,
    schema: any,
  ): Promise<{ object: any; usage: any }> {
    const jsonInstruction = "\n\nIMPORTANT: Respond ONLY with valid JSON matching the expected schema. No markdown, no explanation, no code fences.";
    const response = await provider.execute({
      messages: messages.map(m => ({
        ...m,
        content: m.role === "user" ? m.content + jsonInstruction : m.content,
      })),
    });
    const text = typeof response.content === "string"
      ? response.content
      : JSON.stringify(response.content);
    // Strip markdown code fences if present
    const cleaned = text.replace(/^```(?:json)?\s*\n?/i, "").replace(/\n?```\s*$/i, "").trim();
    const parsed = JSON.parse(cleaned);
    return { object: parsed, usage: response.usage || { promptTokens: 0, completionTokens: 0, totalTokens: 0 } };
  }

  /**
   * Render the clarification questions card as a system message
   */
  private async renderClarificationCard(questions: Array<{
    id: string; question: string; category: "essential" | "optional" | "suggestion";
    rationale: string; defaultOptions?: string[];
  }>): Promise<void> {
    const doc = this.iframeDoc;
    if (!doc) return;

    let html = '<div class="research-card">';

    // Title
    html += `<div class="research-card-title">${this.rs("research-clarification-title")}</div>`;

    // Flat question list — each question with its own input
    for (const q of questions) {
      html += `<div class="research-question" data-qid="${q.id}">`;
      html += `<div class="research-q-text"><span class="research-cat-dot ${q.category}"></span>${this.escapeHtml(q.question)}</div>`;
      html += `<div class="research-q-rationale">${this.escapeHtml(q.rationale)}</div>`;

      // Default option tags
      if (q.defaultOptions && q.defaultOptions.length > 0) {
        html += `<div class="research-q-options">`;
        for (const opt of q.defaultOptions) {
          html += `<span class="research-tag" data-qid="${q.id}" data-value="${this.escapeHtml(opt)}">${this.escapeHtml(opt)}</span>`;
        }
        html += `</div>`;
      }

      html += `<input class="research-q-input" data-qid="${q.id}" type="text" placeholder="${this.rs("research-input-placeholder")}" />`;
      html += `</div>`;
    }

    // Action buttons
    html += `<div class="research-card-actions">`;
    html += `<div class="action-btn research-skip-btn" data-action="skip">${this.rs("research-skip-clarification")}</div>`;
    html += `<div class="action-btn research-confirm-btn" data-action="confirm">${this.rs("research-confirm-direction")}</div>`;
    html += `</div>`;
    html += `</div>`;

    const systemMsg: ChatMessage = {
      id: `sys_research_${Date.now()}`,
      sessionId: this.sessionId,
      soulId: this.soulId,
      role: "system",
      content: html,
      timestamp: Date.now(),
      isHtml: true,
    };
    await this.addMessage(systemMsg);
  }

  /**
   * Synthesize user answers into refined research config and show confirmation
   */
  private async handleResearchConfirm(): Promise<void> {
    if (!this.researchState) return;

    this.updateState("thinking");
    this.researchState.phase = "confirming";

    try {
      const provider = modelRouter.resolve("research.brief");
      if (!provider) {
        await this.startDeepResearch({ question: this.researchState.originalQuestion });
        return;
      }

      const { z } = await import("zod");
      const { FALLBACK_BRIEF_PROMPT } = await import("../../core/research/prompts");

      const answersStr = this.researchState.clarificationQuestions
        .filter(q => {
          const answer = this.researchState.userAnswers.get(q.id);
          return answer && answer.trim();
        })
        .map(q => `Q: ${q.question}\nA: ${this.researchState.userAnswers.get(q.id)}`)
        .join("\n\n");

      const briefSchema = z.object({
        refinedQuestion: z.string(),
        scope: z.string(),
        constraints: z.string(),
      });

      const briefMessages = [
        { role: "system" as const, content: FALLBACK_BRIEF_PROMPT },
        { role: "user" as const, content: [
          `Original question: ${this.researchState.originalQuestion}`,
          `User's answers:\n${answersStr || "(no answers provided)"}`,
        ].join("\n") },
      ];

      const result = provider.generateObject
        ? await provider.generateObject({ messages: briefMessages }, briefSchema)
        : await this.structuredGenerateFallback(provider, briefMessages, briefSchema);

      const config: ResearchConfig = {
        question: result.object.refinedQuestion,
        scope: result.object.scope,
        constraints: result.object.constraints,
      };

      this.researchState.researchConfig = config;

      // Show confirmation card
      let html = '<div class="research-card">';
      html += `<div class="research-card-title">${this.rs("research-confirm-title")}</div>`;
      html += `<div class="research-brief">`;
      html += `<div class="research-brief-label">${this.rs("research-refined-question")}</div>`;
      html += `<div class="research-brief-text">${this.escapeHtml(config.question)}</div>`;
      if (config.scope) {
        html += `<div class="research-brief-label">${this.rs("research-scope")}</div>`;
        html += `<div class="research-brief-text">${this.escapeHtml(config.scope)}</div>`;
      }
      if (config.constraints) {
        html += `<div class="research-brief-label">${this.rs("research-constraints")}</div>`;
        html += `<div class="research-brief-text">${this.escapeHtml(config.constraints)}</div>`;
      }
      html += `</div>`;
      html += `<div class="research-card-actions">`;
      html += `<div class="action-btn research-edit-btn" data-action="research-edit">${this.rs("research-edit")}</div>`;
      html += `<div class="action-btn research-start-btn" data-action="start">${this.rs("research-start")}</div>`;
      html += `</div>`;
      html += `</div>`;

      const confirmMsg: ChatMessage = {
        id: `sys_confirm_${Date.now()}`,
        sessionId: this.sessionId,
        soulId: this.soulId,
        role: "system",
        content: html,
        timestamp: Date.now(),
        isHtml: true,
      };
      await this.addMessage(confirmMsg);
      this.updateState("idle");
    } catch {
      // Fallback: start research with original question
      await this.startDeepResearch({ question: this.researchState.originalQuestion });
    }
  }

  /**
   * Start deep research execution via ResearchOrchestrator
   */
  private async startDeepResearch(config: ResearchConfig): Promise<void> {
    this.researchState = {
      phase: "executing",
      originalQuestion: config.question,
      clarificationQuestions: [],
      userAnswers: new Map(),
      researchConfig: config,
      progressMessageId: `sys_progress_${Date.now()}`,
      graphRenderVersion: 0,
    };

    this.updateState("thinking");

    const progressMsg: ChatMessage = {
      id: this.researchState.progressMessageId,
      sessionId: this.sessionId,
      soulId: this.soulId,
      role: "system",
      content: this.rs("research-starting"),
      timestamp: Date.now(),
      isHtml: true,
    };
    await this.addMessage(progressMsg);

    try {
      const orchestrator = ResearchOrchestrator.getInstance();

      const result = await orchestrator.startResearch(config, (event: ResearchProgressEvent) => {
        this.updateResearchProgress(event);
      });

      if (result.cancelled) {
        await this.addSystemMessage(this.rs("research-cancelled"));
      } else if (result.report) {
        // Display final report as assistant message
        let displayContent = result.report.fullContent || result.report.summary || result.report.title || this.rs("research-complete");

        // Append bibliography as markdown links (safe through markdownToHtml pipeline)
        if (result.report.bibliography.length > 0) {
          const bibLinks = result.report.bibliography
            .map(b => `- ${b.citation}`)
            .join("\n");
          displayContent += `\n\n---\n### ${this.rs("research-bibliography")}\n${bibLinks}\n`;
        }

        const assistantMsg = await chatHistoryStore.addMessage(
          this.sessionId, this.soulId, "assistant",
          displayContent,
        );

        // Mark as research message for special rendering (persisted via metadata)
        if (assistantMsg?.metadata) {
          assistantMsg.metadata.type = "research";
        } else if (assistantMsg) {
          assistantMsg.metadata = { type: "research" };
        }

        await this.addMessage(assistantMsg);

        // Auto-save as standalone Zotero note (fire-and-forget)
        if (result.report.fullContent) {
          try {
            const { marked } = await import("marked");
            const noteHtml = marked.parse(result.report.fullContent, { async: false });
            const note = new Zotero.Item("note");
            note.setNote(`<h1>${this.escapeHtml(result.report.title)}</h1>${noteHtml}`);
            await note.saveTx();
            const noteUrl = `zotero://select?item=${note.id}`;
            await this.addSystemMessage(`${this.rs("research-note-saved")} [${this.rs("research-note-open")}](${noteUrl})`);
          } catch {
            // Note saving is best-effort
          }
        }
      }
    } catch (e: any) {
      await this.addSystemMessage(`Research failed: ${e.message}`);
    } finally {
      this.researchState = null;
      this.updateState("idle");
    }
  }

  /**
   * Translate raw research progress detail to localized text.
   * Raw format: "iter-1-executing", "正在启动深度研究 agent..."
   */
  private localizeResearchDetail(event: ResearchProgressEvent): string {
    const d = event.detail;
    const iterMatch = d.match(/^iter-(\d+)-(.+)$/);
    if (iterMatch && event.statusCode) {
      const iter = iterMatch[1];
      const key = `research-status-${event.statusCode}`;
      const statusText = this.rs(key);
      // If no translation found, rs() returns the key itself
      const display = statusText.startsWith("research-status-") ? event.statusCode : statusText;
      return `${this.rs("research-iteration")} ${iter}: ${display}`;
    }
    // Non-iteration detail (e.g. "正在启动深度研究 agent...") — return as-is
    return d;
  }

  /**
   * Update research progress message in-place
   */
  private updateResearchProgress(event: ResearchProgressEvent): Promise<void> {
    if (!this.researchState?.progressMessageId) return Promise.resolve();

    const messageId = this.researchState.progressMessageId;

    // Translate raw detail (e.g. "iter-1-executing") to localized text
    const localizedDetail = this.localizeResearchDetail(event);

    if (event.type === "graph" && (event.keywordGraph || event.flowGraph)) {
      // Build content with mermaid diagrams (no status text in message body)
      const parts: string[] = [];

      if (event.flowGraph) {
        parts.push("**研究方向演化**");
        parts.push("```mermaid");
        parts.push(event.flowGraph);
        parts.push("```");
        parts.push("");
      }

      if (event.keywordGraph) {
        parts.push("**关键词网络**");
        parts.push("```mermaid");
        parts.push(event.keywordGraph);
        parts.push("```");
        parts.push("");
      }

      const content = parts.join("\n");

      // Update message data + VirtualList item
      const msg = this.messages.find(m => m.id === messageId);
      if (msg) {
        msg.content = content;
        msg.isHtml = false;
        this.virtualList?.updateItem(messageId, { content, isHtml: false });
      }

      // Render mermaid diagrams via DiagramRenderer
      if (this.diagramRenderer?.isReady()) {
        // Bump version so stale renders are discarded
        const renderVersion = ++this.researchState.graphRenderVersion;
        this.diagramRenderer
          .renderTextAsync(content)
          .then((rendered: string) => {
            // Discard if a newer render has been started
            if (renderVersion !== this.researchState?.graphRenderVersion) return;
            if (rendered !== content) {
              const m = this.messages.find(m2 => m2.id === messageId);
              if (m) {
                m.content = rendered;
                m.isHtml = true;
                this.virtualList?.updateItem(messageId, { content: rendered, isHtml: true });
              }
            }
          })
          .catch(() => {});
      }
    }

    if (event.type === "detail") {
      // Update status bar with iteration progress
      if (this.statusElement && localizedDetail) {
        const statusText = this.statusElement.querySelector(".status-text");
        if (statusText) {
          statusText.textContent = localizedDetail;
          this.statusElement.className = "chat-status status-thinking";
        }
      }

      // Plain text progress — skip if message already shows graphs
      const msg = this.messages.find(m => m.id === messageId);
      if (msg && !msg.content.includes("```mermaid") && !msg.content.includes('class="mermaid"')) {
        const text = localizedDetail || event.detail;
        msg.content = text;
        this.virtualList?.updateItem(messageId, { content: text });
      }
    }

    return Promise.resolve();
  }

  /**
   * Handle research card button clicks (delegated from event handler)
   */
  private async handleResearchAction(action: string): Promise<void> {
    if (!this.researchState) return;

    switch (action) {
      case "skip":
        // Skip clarification, start research with original question
        await this.startDeepResearch({ question: this.researchState.originalQuestion });
        break;
      case "confirm":
        await this.handleResearchConfirm();
        break;
      case "start":
        if (this.researchState.researchConfig) {
          await this.startDeepResearch(this.researchState.researchConfig);
        }
        break;
      case "research-edit":
        if (this.researchState?.clarificationQuestions?.length) {
          this.researchState.phase = "awaiting-answer";
          this.researchState.researchConfig = null;
          await this.renderClarificationCard(this.researchState.clarificationQuestions);
        }
        break;
    }
  }

  /**
   * Add a message to the display
   */
  async addMessage(message: ChatMessage): Promise<void> {
    this.messages.push(message);
    this.hideEmptyState();

    // Re-create VirtualList if it was destroyed (e.g., empty state was shown)
    if (!this.virtualList && this.messagesContainer) {
      this.virtualList = new VirtualList<ChatMessage>({
        container: this.messagesContainer,
        itemHeight: (item) => {
          const baseHeight = 60;
          const contentLen = (item.data?.content || item.content || "").length;
          const contentLines = Math.ceil(contentLen / 80);
          return baseHeight + Math.max(20, contentLines * 20);
        },
        overscan: 3,
        dynamicHeight: true,
        renderItem: (item, index) => this.renderMessageItem(item, index),
        onItemHeightChange: (id, height) => {},
      });
      // Set ALL existing messages (VirtualList.render() clears the container)
      const virtualItems: VirtualItem<ChatMessage>[] = this.messages.map(msg => ({
        id: msg.id,
        data: msg,
      }));
      this.virtualList.setItems(virtualItems);
      this.virtualList.scrollToBottom();

      // Diagram rendering for all existing messages
      if (this.diagramRenderer) {
        for (const msg of this.messages) {
          if (msg.role === "assistant" && msg.content.includes("```mermaid")) {
            this.updateDiagramForMessage(msg.id);
          }
        }
      }
    } else if (this.virtualList) {
      const virtualItem: VirtualItem<ChatMessage> = {
        id: message.id,
        data: message,
      };
      this.virtualList.appendItems([virtualItem]);
      this.virtualList.scrollToBottom();

      // Diagram rendering for virtual list path
      if (this.diagramRenderer) {
        this.updateDiagramForMessage(message.id);
      }
    } else {
      // Fallback to legacy rendering
      await this.renderMessage(message);
      this.scrollToBottom();
    }

    // Auto-generate title after 2 real messages (non-system)
    const chatMsgCount = this.messages.filter(m => m.role === "user" || m.role === "assistant").length;
    if (chatMsgCount === 2) {
      this.autoGenerateTitle();
    }

    this.updateStatusBar();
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
   * Show the empty state placeholder
   */
  private showEmptyState(): void {
    if (!this.messagesContainer) return;

    const emptyStateHTML = `
      <div class="chat-empty-state">
        <div class="empty-state-icon">${Icons.get(IconName.Bot, { size: 40 })}</div>
        <div class="empty-state-title">Leadero</div>
        <div class="empty-state-text">Ask me anything about your library</div>
        <div class="quick-skills">
          <div class="quick-skill-card" data-prompt="Summarize the selected items in my library">
            ${Icons.get(IconName.Search, { size: 16 })}
            <span>Summarize</span>
          </div>
          <div class="quick-skill-card" data-prompt="Find related papers on a specific topic">
            ${Icons.get(IconName.Search, { size: 16 })}
            <span>Find Related</span>
          </div>
          <div class="quick-skill-card" data-prompt="Generate reading notes for current paper">
            ${Icons.get(IconName.Note, { size: 16 })}
            <span>Notes</span>
          </div>
          <div class="quick-skill-card" data-prompt="Explain the selected text">
            ${Icons.get(IconName.Code, { size: 16 })}
            <span>Explain</span>
          </div>
        </div>
      </div>
    `;
    const parser = new DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${emptyStateHTML}</div>`, "text/html");
    const wrapper = parsedDoc.body.firstChild as HTMLElement;
    if (wrapper) {
      const children = Array.from(wrapper.children);
      for (const child of children) {
        const imported = this.iframeDoc?.importNode(child, true) || child;
        this.messagesContainer.appendChild(imported);
      }
    }
  }

  /**
   * Copy message content to clipboard
   */
  async copyMessage(messageId: string): Promise<void> {
    const message = this.messages.find((m) => m.id === messageId);
    if (message) {
      try {
        // Try Zotero's clipboard helper
        const Zotero = (this.nativeWindow as any)?.Zotero || (globalThis as any).Zotero;
        if (Zotero?.Clipboard) {
          Zotero.Clipboard.copy(message.content);
        } else if (this.nativeWindow?.navigator?.clipboard) {
          await this.nativeWindow.navigator.clipboard.writeText(message.content);
        } else {
          // Fallback: use hidden textarea
          const doc = this.nativeWindow?.document;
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
        await this.addSystemMessage("Copied to clipboard");
      } catch (e: any) {
        await this.addSystemMessage(`Failed to copy: ${e.message || "Unknown error"}`);
      }
    }
  }

  /**
   * Quote a message — inserts a blockquote into the input
   */
  private quoteMessage(messageId: string): void {
    const message = this.messages.find((m) => m.id === messageId);
    if (!message || !this.inputElement) return;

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
    const textarea = this.inputElement;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const before = textarea.value.substring(0, start);
    const after = textarea.value.substring(end);

    textarea.value = before + quoteBlock + after;
    textarea.selectionStart = textarea.selectionEnd = start + quoteBlock.length;
    textarea.focus();
    this.adjustHeightInput();
  }

  /**
   * Adjust textarea height (called after programmatic value changes)
   */
  private adjustHeightInput(): void {
    if (!this.inputElement) return;
    this.inputElement.style.height = "auto";
    const scrollHeight = this.inputElement.scrollHeight;
    this.inputElement.style.height = Math.min(scrollHeight, 120) + "px";
  }

  /**
   * Add image from File object (paste/drop) to pending images
   */
  private addImageFromFile(file: File): void {
    const reader = new FileReader();
    reader.onload = (e: any) => {
      this.pendingImages.push({ dataUrl: e.target.result as string, name: file.name });
      this.renderImagePreview();
    };
    reader.readAsDataURL(file);
  }

  /**
   * Remove a pending image by index
   */
  private removePendingImage(index: number): void {
    this.pendingImages.splice(index, 1);
    this.renderImagePreview();
  }

  /**
   * Clear all pending images
   */
  private clearPendingImages(): void {
    this.pendingImages = [];
    this.renderImagePreview();
  }

  /**
   * Render pending image previews in the attachment preview area
   */
  private renderImagePreview(): void {
    const previewArea = this.container?.querySelector(".attachment-preview-area") as HTMLElement;
    if (!previewArea) return;

    // Remove existing previews
    while (previewArea.firstChild) {
      previewArea.removeChild(previewArea.firstChild);
    }

    if (this.pendingImages.length === 0) {
      previewArea.style.display = "none";
      return;
    }

    previewArea.style.display = "flex";

    this.pendingImages.forEach((img, idx) => {
      const wrapper = previewArea.ownerDocument.createElement("div");
      wrapper.style.cssText = "position:relative;display:inline-block;margin:4px;border-radius:6px;overflow:hidden;border:1px solid var(--chat-border, #e0e0e0);";

      const imgEl = previewArea.ownerDocument.createElement("img");
      imgEl.src = img.dataUrl;
      imgEl.style.cssText = "width:60px;height:60px;object-fit:cover;display:block;";
      imgEl.alt = img.name;

      const removeBtn = previewArea.ownerDocument.createElement("div");
      removeBtn.textContent = "\u00d7";
      removeBtn.style.cssText = "position:absolute;top:2px;right:2px;width:18px;height:18px;background:rgba(0,0,0,0.6);color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;cursor:pointer;font-size:12px;line-height:1;";
      removeBtn.addEventListener("click", () => this.removePendingImage(idx));

      wrapper.appendChild(imgEl);
      wrapper.appendChild(removeBtn);
      previewArea.appendChild(wrapper);
    });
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
        await this.addSystemMessage("Error: Message not found.");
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
          // Use iframe document for consistency
          const doc = this.iframeDoc || this.nativeWindow?.document;
          if (message && doc) {
            const newMessageEl = doc.createElement("div");
            newMessageEl.className = `chat-message message-${message.role}`;
            newMessageEl.dataset.messageId = message.id;

            const contentHtml = this.escapeHtml(message.content);

            const htmlString = `
              <div class="message-avatar">${this.getRoleAvatar(message.role)}</div>
              <div class="message-body">
                <div class="message-header">
                  <span class="message-role">${this.getRoleName(message.role)}</span>
                  <span class="message-time">${this.formatTime(message.timestamp)}</span>
                </div>
                <div class="message-content leadero-markdown">${contentHtml}</div>
                ${this.renderMessageActions(message)}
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

      await this.addSystemMessage("Message edited");
    } catch (e: any) {
      await this.addSystemMessage(`Error editing message: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Add a system message
   */
  async addSystemMessage(content: string): Promise<void> {
    const systemMessage: ChatMessage = {
      id: `sys_${Date.now()}`,
      sessionId: this.sessionId,
      soulId: this.soulId,
      role: "system",
      content,
      timestamp: Date.now(),
    };
    await this.addMessage(systemMessage);
  }

  /**
   * Clear all messages from current session
   */
  async clearMessages(): Promise<void> {
    await chatHistoryStore.clearSessionMessages(this.sessionId);
    this.messages = [];

    if (this.virtualList) {
      this.virtualList.setItems([]);
    }

    // XUL-safe: Use DOMParser for empty state HTML
    if (this.messagesContainer) {
      const emptyStateHTML = `
        <div class="chat-empty-state">
          <div class="empty-state-icon">${Icons.get(IconName.Bot, { size: 40 })}</div>
          <div class="empty-state-title">Leadero</div>
          <div class="empty-state-text">Ask me anything about your library</div>
        </div>
      `;
      const parser = new DOMParser();
      const parsedDoc = parser.parseFromString(`<div>${emptyStateHTML}</div>`, "text/html");
      const wrapper = parsedDoc.body.firstChild as HTMLElement;
      if (wrapper) {
        const children = Array.from(wrapper.children);
        for (const child of children) {
          const imported = this.iframeDoc?.importNode(child, true) || child;
          this.messagesContainer.appendChild(imported);
        }
      }
    }

    await this.addSystemMessage("Chat cleared");
  }

  /**
   * Regenerate an AI response
   * Deletes the specified assistant message and all subsequent messages,
   * then re-sends the user's prompt to get a new response
   */
  async regenerateMessage(messageId: string): Promise<void> {
    // Prevent regeneration if already busy
    if (this.internalState === "thinking") {
      await this.addSystemMessage("Please wait for the current response to complete before regenerating.");
      return;
    }

    try {
      // Get the message to regenerate
      const targetMessage = await chatHistoryStore.getMessage(messageId);
      if (!targetMessage) {
        await this.addSystemMessage("Error: Message not found.");
        return;
      }

      // Verify it's an assistant message
      if (targetMessage.role !== "assistant") {
        await this.addSystemMessage("Error: Only assistant messages can be regenerated.");
        return;
      }

      // Get all messages in the session before this one
      const allMessages = await chatHistoryStore.getMessages(this.sessionId);
      const targetIndex = allMessages.findIndex((m) => m.id === messageId);

      if (targetIndex === -1) {
        await this.addSystemMessage("Error: Message not found in current session.");
        return;
      }

      // Find the user prompt that triggered this response
      let userPrompt: ChatMessage | null = null;
      for (let i = targetIndex - 1; i >= 0; i--) {
        if (allMessages[i].role === "user") {
          userPrompt = allMessages[i];
          break;
        }
      }

      if (!userPrompt) {
        await this.addSystemMessage("Error: Could not find the user prompt for this response.");
        return;
      }

      // Delete the target message and all subsequent messages
      await chatHistoryStore.deleteMessagesFrom(this.sessionId, messageId);

      // Reload messages from database
      this.messages = await chatHistoryStore.getMessages(this.sessionId);

      // Update virtual list
      if (this.virtualList) {
        const virtualItems: VirtualItem<ChatMessage>[] = this.messages.map(msg => ({
          id: msg.id,
          data: msg,
        }));
        this.virtualList.setItems(virtualItems);
      }

      this.scrollToBottom();

      // Re-send the user prompt
      await this.sendMessageNonStream(userPrompt.content, {});

    } catch (e: any) {
      await this.addSystemMessage(`Error regenerating message: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Start inline editing a user message
   */
  private startEditMessage(messageId: string): void {
    const message = this.messages.find(m => m.id === messageId);
    if (!message || message.role !== "user") return;

    const messageEl = this.messagesContainer?.querySelector(
      `[data-message-id="${messageId}"]`
    ) as HTMLElement;
    if (!messageEl) return;

    const contentEl = messageEl.querySelector(".message-content") as HTMLElement;
    if (!contentEl) return;

    // Use iframe document for consistency
    const doc = this.iframeDoc || this.nativeWindow?.document;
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
   * Save a message as a Zotero note
   */
  private async saveMessageAsNote(messageId: string): Promise<void> {
    const message = this.messages.find(m => m.id === messageId);
    if (!message || message.role !== "assistant") return;

    try {
      const noteContent = markdownToHtml(message.content);

      const note = new (Zotero as any).Item("note");
      note.setNote(noteContent);

      // Attach to parent item if session has context
      const session = this.sessions.find(s => s.id === this.sessionId);
      if (session?.context?.itemId) {
        const parent = await (Zotero as any).Items.getAsync(session.context.itemId);
        if (parent) {
          note.parentID = parent.id;
        }
      }

      await note.saveTx();
      await this.addSystemMessage(`Saved as Zotero note (ID: ${note.id})`);
    } catch (e: any) {
      await this.addSystemMessage(`Failed to save: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Toggle between rendered and source (raw markdown) view
   */
  private toggleMessageSource(messageId: string): void {
    const messageEl = this.messagesContainer?.querySelector(
      `[data-message-id="${messageId}"]`
    ) as HTMLElement;
    if (!messageEl) return;

    const contentEl = messageEl.querySelector(".message-content") as HTMLElement;
    if (!contentEl) return;

    const message = this.messages.find(m => m.id === messageId);
    if (!message) return;

    if (contentEl.classList.contains("source-mode")) {
      contentEl.classList.remove("source-mode");
      const html = markdownToHtml(message.content || "");
      const doc = this.iframeDoc || contentEl.ownerDocument;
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
        void this.addSystemMessage(`Exported to ${filename}`);
      },
    }, this.iframeDoc || undefined);
  }

  /**
   * Create a new session
   */
  async createNewSession(): Promise<void> {
    const newSession = await chatHistoryStore.createSession(this.soulId);
    await this.loadSessions();
    await this.loadSession(newSession.id);
    await this.addSystemMessage("New session created");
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

    await this.addSystemMessage(`Switched to soul: ${soulId}`);
  }

  /**
   * Toggle sidebar visibility
   */
  toggleSidebar(): void {
    this.sidebarVisible = !this.sidebarVisible;

    if (this.sidebar) {
      this.sidebar.classList.toggle("visible", this.sidebarVisible);
    }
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
    // Extract profile before closing (fire-and-forget)
    if (this.sessionId && this.soulId) {
      ProfileManager.extractFromSession(this.sessionId).catch(() => {});
    }
    this.destroy();
    if (this.nativeWindow) {
      this.nativeWindow.close();
    }
  }

  /**
   * Destroy the window and cleanup
   */
  destroy(): void {
    // Remove Zotero global event listeners (agent events) BEFORE clearing boundHandlers
    const followerUpdateHandler = this.boundHandlers.get("agent:followerUpdate");
    if (followerUpdateHandler) {
      agentEvents.off("agent:leader:followerUpdate", followerUpdateHandler as any);
    }

    // Unbind all DOM events
    for (const [selector, handler] of this.boundHandlers) {
      // Skip non-DOM handlers (like "agent:*" which are already handled)
      if (selector.startsWith("agent:")) continue;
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

    // Unsubscribe from progress tracker
    if (this.progressUnsubscribe) {
      this.progressUnsubscribe();
      this.progressUnsubscribe = null;
    }

    // Destroy virtual list
    if (this.virtualList) {
      this.virtualList.destroy();
      this.virtualList = null;
    }

    // Clear references
    this.container = null;
    this.messagesContainer = null;
    this.iframeDoc = null;
    this.inputElement = null;
    this.sendButton = null;
    this.statusElement = null;
    this.soulSelect = null;
    this.sidebar = null;
    this.sidebarToggle = null;
    this.searchInput = null;
    this.skillSelect = null;

    // Resolve any pending approval card as "block" to unblock AgentEngine
    if (this.approvalResolver) {
      this.approvalResolver("block");
      this.approvalResolver = null;
    }

    // Clear undo stack for this session
    if (this.sessionId) {
      undoStore.clear(this.sessionId);
    }

    // Destroy math renderer (P0-3)
    if (this.mathRenderer) {
      this.mathRenderer.destroy();
      this.mathRenderer = null;
    }

    // Destroy diagram renderer (mermaid)
    if (this.diagramRenderer) {
      this.diagramRenderer.destroy();
      this.diagramRenderer = null;
    }
  }

  /**
   * Asynchronously update diagrams in a specific message element
   * Called after message is rendered to DOM (virtual list path)
   */
  private async updateDiagramForMessage(messageId: string): Promise<void> {
    if (!this.diagramRenderer?.isReady()) return;

    const message = this.messages.find(m => m.id === messageId);
    if (!message) return;

    if (!message.content.includes("```mermaid")) return;

    try {
      const rendered = await this.diagramRenderer.renderTextAsync(message.content);
      if (rendered !== message.content) {
        // Update message content in-place (survives VirtualList scroll re-renders)
        message.content = rendered;
        // Trigger VirtualList re-render with updated content
        this.virtualList?.updateItem(messageId, { content: rendered });
      }
    } catch {
      // Silently fail - diagram will remain as code block
    }
  }

  // ==================== Multi-Agent UI ====================

  /**
   * Update follower summary display
   */
  private updateFollowerSummary(summaries: FollowerSummary[]): void {
    const followerBar = this.boundHandlers.get("follower-bar") as HTMLElement | undefined;
    const container = this.boundHandlers.get("follower-summary-container") as HTMLElement | undefined;

    if (!followerBar || !container) return;

    if (summaries.length === 0) {
      followerBar.style.display = "none";
      return;
    }

    followerBar.style.display = "flex";

    // Clear existing (XUL-compatible)
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    for (const summary of summaries) {
      const el = this.createFollowerSummaryElement(summary);
      container.appendChild(el);
    }
  }

  /**
   * Create a single follower summary element
   */
  private createFollowerSummaryElement(summary: FollowerSummary): HTMLElement {
    const doc = this.iframeDoc || document;
    const div = doc.createElement("div");
    div.className = `follower-status follower-status-${summary.status}`;
    div.dataset.sessionId = summary.id;

    const nameSpan = doc.createElement("span");
    nameSpan.className = "follower-name";
    nameSpan.textContent = summary.name;

    const abbrSpan = doc.createElement("span");
    abbrSpan.className = "follower-abbr";
    abbrSpan.textContent = `(${summary.abbreviation})`;

    const statusSpan = doc.createElement("span");
    statusSpan.className = "follower-state";
    statusSpan.textContent = this.getFollowerStatusLabel(summary.status);

    const progressSpan = doc.createElement("span");
    progressSpan.className = "follower-progress";
    if (summary.progress) {
      progressSpan.textContent = `${summary.progress.currentStep} iters`;
    }

    div.appendChild(nameSpan);
    div.appendChild(abbrSpan);
    div.appendChild(statusSpan);
    if (summary.progress) {
      div.appendChild(progressSpan);
    }

    // Click to expand details (future)
    div.addEventListener("click", () => {
      this.showFollowerDetails(summary);
    });

    return div;
  }

  /**
   * Get human-readable status label
   */
  private getFollowerStatusLabel(status: string): string {
    const labels: Record<string, string> = {
      queued: "Queued",
      waiting: "Waiting",
      running: "Running",
      completed: "Done",
      failed: "Failed",
      timeout: "Timeout",
      cancelled: "Cancelled",
    };
    return labels[status] || status;
  }

  /**
   * Show follower details popup (placeholder)
   */
  private showFollowerDetails(summary: any): void {
    // TODO: Implement detailed view (logs, actions, result)
  }

  // ==================== Private Methods ====================

  /**
   * Inject CSS stylesheets into the XUL window document
   * Required because <?xml-stylesheet?> doesn't reliably style HTML-ns elements in XUL
   */
  private injectStylesheets(doc: Document): void {
    const XHTML_NS = "http://www.w3.org/1999/xhtml";
    const cssFiles = [
      "chrome://leadero/content/css/chat.css",
      "chrome://leadero/content/chat/chatWindow.css",
      "chrome://leadero/content/chat/chatInput.css",
      "chrome://leadero/content/chat/chatSidebar.css",
      "chrome://leadero/content/chat/exportDialog.css",
      "chrome://leadero/content/css/markdown.css",
    ];

    // Append to doc.head (HTML windows) or documentElement (XUL windows).
    // Never append inside a content container - that position is unreliable in XUL.
    const target = doc.head || doc.documentElement;

    for (const href of cssFiles) {
      try {
        const link = doc.createElementNS(XHTML_NS, "link");
        link.setAttribute("rel", "stylesheet");
        link.setAttribute("href", href);
        link.setAttribute("type", "text/css");
        target.appendChild(link);
      } catch (e) {
        // Silently ignore stylesheet injection failures
      }
    }
  }

  /**
   * Build the HTML for the chat window
   */
  buildHTML(): string {
    return `
      <div id="leadero-chat-window">
        <!-- Main Content Area -->
        <div class="chat-main">
          <!-- Sidebar (floating overlay) -->
          <div class="chat-sidebar">
            <div class="sidebar-header">
              <div class="sidebar-search">
                <span class="search-icon">${Icons.get(IconName.Search, { size: 14 })}</span>
                <input type="text" placeholder="Search sessions..." />
              </div>
              <select class="soul-quick-select"></select>
            </div>
            <div class="sidebar-actions">
              <div class="new-session-btn" data-action="newSession">
                ${Icons.get(IconName.Plus, { size: 14 })} New Chat
              </div>
              <div class="sidebar-btn" data-action="export" title="Export chat">
                ${Icons.get(IconName.Download, { size: 14 })}
              </div>
              <div class="sidebar-btn" data-action="import" title="Import history">
                ${Icons.get(IconName.Download, { size: 14 })}
              </div>
            </div>
            <div class="sidebar-sessions"></div>
            <div class="sidebar-jump">
              <input type="text" class="sidebar-jump-input" placeholder="Jump to session ID..." data-action="jumpSession" />
            </div>
          </div>

          <!-- Chat Area -->
          <div class="chat-area">
            <div class="sidebar-toggle-btn" data-action="toggleSidebar" title="Toggle sidebar">
              <span>☰</span>
            </div>

            <!-- Messages -->
            <div class="chat-messages">
              <div class="chat-empty-state">
                <div class="empty-state-icon">${Icons.get(IconName.Bot, { size: 40 })}</div>
                <div class="empty-state-title">Leadero</div>
                <div class="empty-state-text">Ask me anything about your library</div>
              </div>
            </div>

            <!-- Follower Status Bar (multi-agent) -->
            <div class="follower-bar" style="display: none;">
              <label class="follower-bar-label">Agents:</label>
              <div class="follower-summary-container"></div>
            </div>

            <!-- Status -->
            <div class="chat-status status-idle">
              <span class="status-dot"></span>
              <span class="status-text">Ready</span>
              <span class="tool-badges"></span>
            </div>

            <!-- Toolbar -->
            <div class="chat-toolbar">
              <div class="mode-selector">
                <div class="mode-btn active" data-mode="chat" title="${getString("chat-mode-chat")}">Chat</div>
                <div class="mode-btn" data-mode="agent" title="${getString("chat-mode-agent")}">Agent</div>
              </div>
              <div class="custom-select dropdown-up" id="leadero-skill-select" data-value="">
                <div class="custom-select-trigger">
                  <span class="custom-select-text">Skills...</span>
                  <span class="custom-select-arrow">&#9662;</span>
                </div>
                <div class="custom-select-options"></div>
              </div>
              <div class="custom-select dropdown-up" id="leadero-prompt-select" data-value="">
                <div class="custom-select-trigger">
                  <span class="custom-select-text">Prompts...</span>
                  <span class="custom-select-arrow">&#9662;</span>
                </div>
                <div class="custom-select-options"></div>
              </div>
              <div class="prompt-toggle-btn" data-action="togglePrompt" title="${getString("chat-prompt-toggle")}">
                <span>&#9998;</span>
              </div>
              <div class="attachment-btn" data-action="attachItem" title="${getString("chat-attach-item")}">
                <span>📎</span>
              </div>
            </div>

            <!-- Custom Instructions Panel (collapsible) -->
            <div class="chat-prompt-panel" style="display:none;">
              <textarea class="custom-instructions-input" placeholder="${getString("chat-custom-instructions-placeholder")}" rows="3"></textarea>
            </div>

            <!-- Scroll to bottom indicator -->
            <div class="scroll-to-bottom-btn" style="display:none;" data-action="scrollToBottom">
              <span>↓</span>
            </div>

            <!-- Status Bar -->
            <div class="chat-status-bar" id="chat-status-bar">
              <span class="status-bar-item status-bar-model" id="status-bar-model"></span>
              <span class="status-bar-item status-bar-tokens" id="status-bar-tokens"></span>
              <span class="status-bar-item status-bar-cost" id="status-bar-cost"></span>
              <span class="status-bar-item status-bar-connection status-idle" id="status-bar-connection"></span>
              <div class="font-scale-controls">
                <div class="font-scale-btn" data-action="font-decrease" title="${getString("chat-font-decrease")}" role="button" tabindex="0">A-</div>
                <div class="font-scale-btn" data-action="font-increase" title="${getString("chat-font-increase")}" role="button" tabindex="0">A+</div>
              </div>
            </div>

            <!-- Input -->
            <div class="chat-input-container">
              <div class="attachment-preview-area" style="display:none;"></div>
              <textarea placeholder="${getString("chat-placeholder")}" rows="1"></textarea>
              <div class="send-btn" data-action="send" title="${getString("chat-action-send")}">${Icons.get(IconName.Send, { size: 18 })}</div>
            </div>
          </div>
        </div>
      </div>
    `;
  }

  /**
   * Cache DOM element references
   */
  cacheDOMReferences(root: Element | Document): void {
    // Use root.querySelector for reliable element finding
    this.messagesContainer = root.querySelector(".chat-messages");
    this.inputElement = root.querySelector(".chat-input-container textarea");
    this.sendButton = root.querySelector(".chat-input-container .send-btn");
    this.statusElement = root.querySelector(".chat-status");
    this.soulSelect = root.querySelector(".soul-quick-select");
    this.sidebar = root.querySelector(".chat-sidebar");
    this.sidebarToggle = root.querySelector(".sidebar-toggle-btn");
    this.searchInput = root.querySelector(".sidebar-search input");
    // Progress container
    this.boundHandlers.set("progress-container", root.querySelector(".progress-container-wrapper"));
    // Follower status bar
    this.boundHandlers.set("follower-bar", root.querySelector(".follower-bar"));
    this.boundHandlers.set("follower-summary-container", root.querySelector(".follower-summary-container"));

    // Get skill select
    let skillElem = root.querySelector("#leadero-skill-select");

    // If not found in root, try in document (for iframe context)
    if (!skillElem && 'document' in root) {
      skillElem = (root as Document).getElementById("leadero-skill-select");
    }

    this.skillSelect = skillElem as HTMLElement;
  }

  /**
   * Bind event listeners
   */
  bindEvents(): void {
    if (!this.container) {
      return;
    }

    // Send/Stop button (unified handler)
    const handleSendOrStop = () => {
      const action = this.sendButton?.getAttribute("data-action");
      if (action === "stop") {
        this.userCancelled = true;
        AgentEngine.cancelStream();
        // Cancel active research if running
        if (this.researchState?.phase === "executing") {
          ResearchOrchestrator.getInstance().cancel();
          // Don't switch to idle yet — let orchestrator's catch block handle state
        } else {
          this.updateState("idle");
        }
      } else if (this.inputElement) {
        const attachments = this.pendingImages.length > 0
          ? this.pendingImages.map(img => ({ type: "image" as const, content: img.dataUrl, name: img.name }))
          : undefined;
        this.sendMessage(this.inputElement.value, { attachments });
        this.clearPendingImages();
      }
    };
    this.boundHandlers.set(".send-btn", handleSendOrStop);
    if (!this.sendButton) {
      // sendButton not found - will be checked at runtime
    } else {
      this.sendButton.addEventListener("click", handleSendOrStop as EventListener);
    }

    // Attachment button - attach Zotero item
    const attachBtn = this.container.querySelector(".attachment-btn");
    const handleAttach = () => {
      this.attachSelectedItem();
    };
    this.boundHandlers.set(".attachment-btn", handleAttach);
    attachBtn?.addEventListener("click", handleAttach as EventListener);

    // Image paste on textarea
    if (this.inputElement) {
      this.inputElement.addEventListener("paste", (e: ClipboardEvent) => {
        const files = e.clipboardData?.files;
        if (!files?.length) return;
        for (const file of files) {
          if (file.type.startsWith("image/")) {
            e.preventDefault();
            this.addImageFromFile(file);
          }
        }
      });

      // Image drop on textarea
      this.inputElement.addEventListener("drop", (e: DragEvent) => {
        const files = e.dataTransfer?.files;
        if (!files?.length) return;
        for (const file of files) {
          if (file.type.startsWith("image/")) {
            e.preventDefault();
            this.addImageFromFile(file);
          }
        }
      });
    }

    // Mode selector (chat / agent)
    const modeSelector = this.container.querySelector(".mode-selector");
    modeSelector?.addEventListener("click", (e: Event) => {
      const target = (e.target as HTMLElement).closest(".mode-btn");
      if (!target) return;
      const mode = target.getAttribute("data-mode") as "chat" | "agent";
      if (!mode) return;
      this.chatMode = mode;
      modeSelector.querySelectorAll(".mode-btn").forEach((btn: Element) => {
        btn.classList.toggle("active", btn === target);
      });
    });

    // Input: Enter to send, Shift+Enter for newline, Up/Down for history
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        handleSendOrStop();
        return;
      }
      if (e.key === "ArrowUp" && this.inputElement) {
        const beforeCursor = this.inputElement.value.substring(0, this.inputElement.selectionStart);
        if (beforeCursor.indexOf("\n") === -1) {
          e.preventDefault();
          this.navigateInputHistory("up");
        }
        return;
      }
      if (e.key === "ArrowDown" && this.inputElement) {
        const afterCursor = this.inputElement.value.substring(this.inputElement.selectionEnd);
        if (afterCursor.indexOf("\n") === -1) {
          e.preventDefault();
          this.navigateInputHistory("down");
        }
        return;
      }
    };
    this.boundHandlers.set("textarea", handleKeyDown);
    this.inputElement?.addEventListener("keydown", handleKeyDown);

    // Textarea auto-resize
    const handleTextareaInput = () => {
      if (this.inputElement) {
        this.inputElement.style.height = "auto";
        this.inputElement.style.height =
          Math.min(this.inputElement.scrollHeight, 120) + "px";
      }
    };
    this.boundHandlers.set("textarea-resize", handleTextareaInput);
    this.inputElement?.addEventListener("input", handleTextareaInput);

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

    // Close sidebar when clicking in chat area
    const chatArea = this.container.querySelector(".chat-area");
    chatArea?.addEventListener("click", (e: Event) => {
      if (this.sidebarVisible) {
        const target = e.target as HTMLElement;
        if (!target.closest(".sidebar-toggle-btn")) {
          this.sidebarVisible = false;
          if (this.sidebar) {
            this.sidebar.classList.remove("visible");
          }
        }
      }
    });

    // Sidebar: Export button
    const exportBtn = this.container.querySelector(".sidebar-btn[data-action='export']");
    if (exportBtn) {
      const handler = () => this.showExportDialog();
      this.boundHandlers.set(".sidebar-btn[data-action='export']", handler);
      exportBtn.addEventListener("click", handler as EventListener);
    }

    // Sidebar: Import button
    const importBtn = this.container.querySelector(".sidebar-btn[data-action='import']");
    if (importBtn) {
      const handler = () => this.importHistory();
      this.boundHandlers.set(".sidebar-btn[data-action='import']", handler);
      importBtn.addEventListener("click", handler as EventListener);
    }

    // Sidebar: New session button
    const newSessionBtn = this.container.querySelector(".new-session-btn");
    if (newSessionBtn) {
      const handler = () => this.createNewSession();
      this.boundHandlers.set(".new-session-btn", handler);
      newSessionBtn.addEventListener("click", handler as EventListener);
    }

    // Sidebar: Session actions (delegation) - click, delete, pin, title edit
    const sessionsContainer = this.container.querySelector(".sidebar-sessions");
    sessionsContainer?.addEventListener("click", (e: Event) => {
      const target = e.target as HTMLElement;

      // Delete button
      const deleteBtn = target.closest(".session-action-btn.delete-btn") as HTMLElement;
      if (deleteBtn) {
        e.stopPropagation();
        const sessionItem = deleteBtn.closest(".session-item") as HTMLElement;
        const sid = sessionItem?.dataset.sessionId;
        if (sid) this.deleteSession(sid);
        return;
      }

      // Pin button
      const pinBtn = target.closest(".session-action-btn.pin-btn") as HTMLElement;
      if (pinBtn) {
        e.stopPropagation();
        const sessionItem = pinBtn.closest(".session-item") as HTMLElement;
        const sid = sessionItem?.dataset.sessionId;
        if (sid) this.toggleSessionPin(sid);
        return;
      }

      // Clear button (clear messages, keep session)
      const clearBtn = target.closest(".session-action-btn.clear-btn") as HTMLElement;
      if (clearBtn) {
        e.stopPropagation();
        this.clearMessages();
        return;
      }

      // Session click (load session)
      const sessionItem = target.closest(".session-item") as HTMLElement;
      if (sessionItem) {
        const sessionId = sessionItem.dataset.sessionId;
        if (sessionId) {
          this.loadSession(sessionId);
          // Close sidebar after selecting
          this.sidebarVisible = false;
          if (this.sidebar) this.sidebar.classList.remove("visible");
        }
      }
    });

    // Sidebar: Jump to session by ID
    const jumpInput = this.container?.querySelector(".sidebar-jump-input") as HTMLInputElement;
    jumpInput?.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const sessionId = jumpInput.value.trim();
        jumpInput.value = "";
        if (sessionId) {
          this.loadSession(sessionId).then(() => {
            this.sidebarVisible = false;
            if (this.sidebar) this.sidebar.classList.remove("visible");
          }).catch(() => {
            toastManager.warning("Session not found: " + sessionId);
          });
        }
      }
    });

    // Sidebar: Session title double-click to edit
    sessionsContainer?.addEventListener("dblclick", (e: Event) => {
      const target = e.target as HTMLElement;
      if (target.classList.contains("session-title")) {
        const sessionItem = target.closest(".session-item") as HTMLElement;
        const sid = sessionItem?.dataset.sessionId;
        if (sid) this.startEditSessionTitle(sid, target as HTMLElement);
      }
    });

    // Sidebar: Search input
    this.searchInput?.addEventListener("input", (e: Event) => {
      const query = (e.target as HTMLInputElement).value;
      this.filterSessions(query);
    });

    // Quick skill cards in empty state
    this.messagesContainer?.addEventListener("click", (e: Event) => {
      const quickSkillCard = (e.target as HTMLElement).closest(".quick-skill-card") as HTMLElement;
      if (quickSkillCard) {
        const prompt = quickSkillCard.dataset.prompt;
        if (prompt && this.inputElement) {
          this.inputElement.value = prompt;
          this.sendMessage(prompt);
        }
        return;
      }
    });

    // Research clarification input persistence (VirtualList compatible)
    this.messagesContainer?.addEventListener("input", (e: Event) => {
      const input = e.target as HTMLInputElement;
      const qid = input.getAttribute("data-qid");
      if (qid && this.researchState) {
        this.researchState.userAnswers.set(qid, input.value);
      }
    });

    // Message actions (delegation)
    this.messagesContainer?.addEventListener("click", (e: Event) => {
      const target = e.target as HTMLElement;
      const messageEl = target.closest(".chat-message") as HTMLElement;

      // Handle thinking/tools section toggle (outside .action-btn)
      const ttSection = target.closest(".thinking-tools-section") as HTMLElement;
      if (ttSection && !target.closest(".action-btn")) {
        ttSection.classList.toggle("expanded");
        return;
      }

      // Handle citation link clicks
      const citationLink = target.closest(".citation-link") as HTMLElement;
      if (citationLink) {
        e.preventDefault();
        e.stopPropagation();

        // Extract context from surrounding text for page location
        const messageContent = citationLink.closest(".message-content") as HTMLElement;
        const surroundingText = messageContent?.textContent?.slice(0, 200) || "";

        if (citationLink.classList.contains("citation-author-year")) {
          // (Author, Year) format — resolve via author+year search
          const author = citationLink.getAttribute("data-author") || "";
          const year = citationLink.getAttribute("data-year") || "";
          if (author && year) {
            jumpToCitation({ author, year, searchText: surroundingText })
              .then((ok) => {
                if (!ok) {
                  toastManager.error(getString("citation-not-found"));
                }
              })
              .catch(() => {
                toastManager.error(getString("citation-not-found"));
              });
          }
        } else {
          // [[itemId:N]] format — navigate directly
          const itemId = parseInt(citationLink.getAttribute("data-item-id") || "", 10);
          if (itemId) {
            jumpToCitation({ itemId, searchText: surroundingText })
              .then((ok) => {
                if (!ok) {
                  toastManager.error(getString("citation-not-found"));
                }
              })
              .catch(() => {
                toastManager.error(getString("citation-not-found"));
              });
          }
        }
        return;
      }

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
            case "quote":
              this.quoteMessage(messageId);
              break;
            case "edit":
              this.startEditMessage(messageId);
              break;
            case "regenerate":
              this.regenerateMessage(messageId);
              break;
            case "saveAsNote":
              this.saveMessageAsNote(messageId);
              break;
            case "toggleSource":
              this.toggleMessageSource(messageId);
              break;
            case "skip":
            case "confirm":
            case "start":
            case "research-edit":
              this.handleResearchAction(action);
              break;
          }
        }
      }

      // Research tag clicks (fill per-question input)
      const researchTag = (e.target as HTMLElement).closest(".research-tag") as HTMLElement;
      if (researchTag) {
        e.preventDefault();
        e.stopPropagation();
        const qid = researchTag.getAttribute("data-qid");
        const value = researchTag.getAttribute("data-value");
        if (qid && value && this.researchState) {
          const input = this.messagesContainer?.querySelector(`input[data-qid="${qid}"]`) as HTMLInputElement;
          if (input) {
            input.value = value;
            this.researchState.userAnswers.set(qid, value);
          }
        }
      }
    });

    // Handle edit action (from ChatMessageList callback)
    // The edit action is handled differently - it's triggered when user clicks save in edit mode

    // Custom dropdown: Skill select toggle
    const skillDropdown = this.container?.querySelector("#leadero-skill-select") as HTMLElement;
    if (skillDropdown) {
      const trigger = skillDropdown.querySelector(".custom-select-trigger") as HTMLElement;
      trigger?.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        this.toggleDropdown(skillDropdown);
      });
    }

    // Prompt template dropdown
    const promptDropdown = this.container?.querySelector("#leadero-prompt-select") as HTMLElement;
    if (promptDropdown) {
      const promptTrigger = promptDropdown.querySelector(".custom-select-trigger") as HTMLElement;
      promptTrigger?.addEventListener("click", (e: Event) => {
        e.stopPropagation();
        this.toggleDropdown(promptDropdown);
      });
    }

    // Close dropdowns when clicking outside
    this.nativeWindow?.document.addEventListener("click", () => {
      this.closeAllDropdowns();
    });

    // Custom instructions toggle
    this.container?.querySelector("[data-action='togglePrompt']")?.addEventListener("click", () => {
      this.togglePromptPanel();
    });

    // Custom instructions save on blur
    const instructionsInput = this.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
    instructionsInput?.addEventListener("blur", () => {
      this.customInstructions = instructionsInput.value.trim();
      chatHistoryStore.updateSessionContext(this.sessionId, { customInstructions: this.customInstructions || undefined });
    });

    // Scroll to bottom indicator
    this.container?.querySelector("[data-action='scrollToBottom']")?.addEventListener("click", () => {
      this.virtualList?.scrollToBottom();
      this.hideScrollIndicator();
    });

    // Font scale controls
    this.container?.querySelector("[data-action='font-decrease']")?.addEventListener("click", () => {
      this.changeFontScale(-10);
    });
    this.container?.querySelector("[data-action='font-increase']")?.addEventListener("click", () => {
      this.changeFontScale(10);
    });

    // Agent events - multi-agent coordination
    const handleFollowerUpdate = (event: string, data: { leaderId: string; summary: any[] }) => {
      // Only update if this window's session is the leader
      if (data.leaderId === this.sessionId) {
        this.updateFollowerSummary(data.summary);
      }
    };

    agentEvents.on("agent:leader:followerUpdate", handleFollowerUpdate as any);

    // Store bound handlers for cleanup
    this.boundHandlers.set("agent:followerUpdate", handleFollowerUpdate);

    // Temperature control
    const handleTempChange = () => {
      if (this.tempSlider && this.tempValue) {
        const val = parseInt(this.tempSlider.value, 10);
        const normalized = val / 100;
        this.tempValue.textContent = `${val}%`;
        this.tempSlider.title = `Temperature: ${normalized.toFixed(2)}`;
        // Save to dynamic pref
        setPrefDynamic("ai.temperature", normalized);
      }
    };
  }

  /**
   * Initialize MathRenderer (P0-3)
   * Lazy-load KaTeX and enable LaTeX rendering in messages
   */
  private async initMathRenderer(): Promise<void> {
    try {
      const { MathRenderer } = await import("../../core/utils/MathRenderer");
      this.mathRenderer = MathRenderer.getInstance();
      await this.mathRenderer.initialize();
    } catch (error) {
      this.mathRenderer = null;
    }
  }

  /**
   * Initialize DiagramRenderer (mermaid)
   * Lazy-load Mermaid and enable diagram rendering in messages
   */
  private async initDiagramRenderer(): Promise<void> {
    if (!this.iframeDoc) return;

    try {
      const { DiagramRenderer } = await import("../../core/utils/DiagramRenderer");
      this.diagramRenderer = DiagramRenderer.getInstance();
      this.diagramRenderer.setHtmlDocument(this.iframeDoc);
      await this.diagramRenderer.initialize();
    } catch (error) {
      this.diagramRenderer = null;
    }
  }

  /**
   * Load sessions for sidebar
   */
  async loadSessions(): Promise<void> {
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

    // XUL-safe: Use DOMParser + importNode instead of innerHTML
    const htmlString = filteredSessions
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
        <div class="session-actions">
          <div class="session-action-btn pin-btn" title="${session.pinned ? "Unpin" : "Pin"}">
            ${Icons.get(IconName.Pin, { size: 11 })}
          </div>
          ${session.id === this.sessionId ? `
            <div class="session-action-btn clear-btn" title="Clear chat">
              ${Icons.get(IconName.Trash, { size: 11 })}
            </div>
          ` : ""}
          <div class="session-action-btn delete-btn" title="Delete">
            ${Icons.get(IconName.Trash, { size: 11 })}
          </div>
        </div>
      </div>
    `
      )
      .join("");

    const doc = this.iframeDoc || container.ownerDocument;
    if (!doc || !doc.defaultView) return;

    // Clear container (XUL-safe)
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }

    const parser = new doc.defaultView.DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${htmlString}</div>`, "text/html");
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        container.appendChild(imported);
      }
    }
  }

  /**
   * Filter sessions in sidebar
   */
  private filterSessions(query: string): void {
    this.renderSidebarSessions(query);
  }

  /**
   * Delete a session
   */
  private async deleteSession(sessionId: string): Promise<void> {
    try {
      await chatHistoryStore.deleteSession(sessionId);
      await this.loadSessions();
      // If deleted current session, create new one
      if (sessionId === this.sessionId) {
        await this.createNewSession();
      }
    } catch (e: any) {
      await this.addSystemMessage(`Error deleting session: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Toggle session pin
   */
  private async toggleSessionPin(sessionId: string): Promise<void> {
    try {
      await chatHistoryStore.toggleSessionPin(sessionId);
      await this.loadSessions();
    } catch (e: any) {
      // Ignore pin toggle errors
    }
  }

  /**
   * Start editing session title inline
   */
  private startEditSessionTitle(sessionId: string, titleEl: HTMLElement): void {
    const session = this.sessions.find(s => s.id === sessionId);
    if (!session) return;

    // Use iframe document for consistency
    const doc = this.iframeDoc || this.nativeWindow?.document;
    if (!doc) return;

    const input = doc.createElement("input");
    input.type = "text";
    input.className = "session-title-input";
    input.value = session.title;

    const save = async () => {
      const newTitle = input.value.trim();
      if (newTitle && newTitle !== session.title) {
        await chatHistoryStore.updateSessionTitle(sessionId, newTitle);
        session.title = newTitle;
      }
      // Restore title element
      const span = doc.createElement("div");
      span.className = "session-title";
      span.textContent = newTitle || session.title;
      input.replaceWith(span);
      // Update current session title if applicable
      if (sessionId === this.sessionId) {
        this.updateTitle(newTitle || session.title);
      }
    };

    input.addEventListener("blur", save);
    input.addEventListener("keydown", (e: KeyboardEvent) => {
      if (e.key === "Enter") {
        e.preventDefault();
        input.blur();
      } else if (e.key === "Escape") {
        // Cancel - restore original
        const span = doc.createElement("div");
        span.className = "session-title";
        span.textContent = session.title;
        input.replaceWith(span);
      }
    });

    titleEl.replaceWith(input);
    input.focus();
    input.select();
  }

  /**
   * Import history from JSON file
   */
  private async importHistory(): Promise<void> {
    try {
      const { openFile } = await import("../../utils/filePicker");
      const filePath = await openFile({
        title: "Import Chat History",
        filters: [{ name: "JSON Files", extensions: ["json"] }],
      });
      if (!filePath) return;

      const content = await Zotero.File.getContentsAsync(filePath as string) as string;

      // Import via ChatHistoryStore
      const count = await chatHistoryStore.importSessions(content);
      await this.loadSessions();
      await this.addSystemMessage(`Imported ${count} session(s)`);
    } catch (e: any) {
      await this.addSystemMessage(`Import error: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Auto-generate session title using AI after 2 messages
   */
  private async autoGenerateTitle(): Promise<void> {
    // Only non-system messages
    const chatMessages = this.messages.filter(m => m.role === "user" || m.role === "assistant");
    if (chatMessages.length < 2) return;

    // Check if current title is still default ("Chat ...")
    const currentSession = this.sessions.find(s => s.id === this.sessionId);
    if (!currentSession || !currentSession.title.startsWith("Chat ")) return;

    try {
      const provider = modelRouter.resolve("bg.session-title");
      if (!provider) return;

      const preview = chatMessages.slice(0, 2).map(m =>
        `${m.role}: ${m.content.slice(0, 200)}`
      ).join("\n");

      const result = await provider.execute({
        messages: [{
          role: "user",
          content: `Based on the following conversation, generate a short title (5-15 characters, no punctuation, no quotes):\n\n${preview}\n\nTitle:`,
        }],
        tools: [],
      });

      let title = (result.content || "").trim().replace(/^["']|["']$/g, "");
      if (title && title.length <= 50) {
        await chatHistoryStore.updateSessionTitle(this.sessionId, title);
        currentSession.title = title;
        this.updateTitle(title);
        this.renderSidebarSessions();
      }
    } catch (e: any) {
      // Silently fail - title generation is non-critical
    }
  }

  // ==================== Provider/Model Selector ====================

  /**
   * Toggle a custom dropdown open/closed
   */
  private toggleDropdown(selectEl: HTMLElement): void {
    const isOpen = selectEl.classList.contains("open");
    this.closeAllDropdowns();
    if (!isOpen) {
      selectEl.classList.add("open");
    }
  }

  /**
   * Close all open custom dropdowns
   */
  private closeAllDropdowns(): void {
    this.container?.querySelectorAll(".custom-select.open").forEach((el: Element) => {
      el.classList.remove("open");
    });
  }

  /**
   * Update skill selector with available skills
   */
  updateSkillSelector(): void {
    const selectEl = this.container?.querySelector("#leadero-skill-select") as HTMLElement;
    if (!selectEl) return;

    const skills = SkillManager.listSkills().sort((a, b) => {
      // Custom skills first, then preset
      if (a.isPreset !== b.isPreset) return a.isPreset ? 1 : -1;
      return a.name.localeCompare(b.name);
    });
    const optionsContainer = selectEl.querySelector(".custom-select-options") as HTMLElement;
    if (!optionsContainer) return;
    while (optionsContainer.firstChild) {
      optionsContainer.removeChild(optionsContainer.firstChild);
    }

    const doc = this.iframeDoc || selectEl.ownerDocument || document;

    // Group by category
    const grouped = new Map<string, typeof skills>();
    for (const skill of skills) {
      const cat = skill.category || "other";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(skill);
    }

    for (const [category, categorySkills] of grouped) {
      // Category header
      const header = doc.createElement("div");
      header.className = "custom-select-option skill-category-header";
      header.textContent = category;
      header.style.fontWeight = "600";
      header.style.fontSize = "11px";
      header.style.color = "var(--chat-fg-muted, #999)";
      header.style.textTransform = "uppercase";
      header.style.cursor = "default";
      header.style.pointerEvents = "none";
      optionsContainer.appendChild(header);

      for (const skill of categorySkills) {
        const option = doc.createElement("div");
        option.className = "custom-select-option";
        option.setAttribute("data-value", skill.id);
        option.textContent = skill.name;
        option.title = skill.description || "";
        option.addEventListener("click", (e: Event) => {
          e.stopPropagation();
          if (this.inputElement && skill.description) {
            this.inputElement.value = skill.description;
            this.inputElement.focus();
            // Trigger auto-resize
            this.inputElement.style.height = "auto";
            this.inputElement.style.height = Math.min(this.inputElement.scrollHeight, 120) + "px";
          }
          this.closeAllDropdowns();
        });
        optionsContainer.appendChild(option);
      }
    }

    // Update trigger text
    const textEl = selectEl.querySelector(".custom-select-text") as HTMLElement;
    if (textEl) textEl.textContent = `Skills (${skills.length})`;
  }

  /**
   * Update prompt template selector with available templates
   */
  updatePromptSelector(): void {
    const selectEl = this.container?.querySelector("#leadero-prompt-select") as HTMLElement;
    if (!selectEl) return;

    const templates = promptTemplateManager.listTemplates().sort((a, b) => {
      if (a.source !== b.source) return a.source === "builtin" ? -1 : 1;
      return a.name.localeCompare(b.name);
    });
    const optionsContainer = selectEl.querySelector(".custom-select-options") as HTMLElement;
    if (!optionsContainer) return;
    while (optionsContainer.firstChild) {
      optionsContainer.removeChild(optionsContainer.firstChild);
    }

    const doc = this.iframeDoc || selectEl.ownerDocument || document;

    // "None" option to clear selection
    const noneOption = doc.createElement("div");
    noneOption.className = "custom-select-option";
    noneOption.setAttribute("data-value", "");
    noneOption.textContent = "(none)";
    noneOption.addEventListener("click", (e: Event) => {
      e.stopPropagation();
      this.customInstructions = "";
      const instructionsInput = this.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
      if (instructionsInput) instructionsInput.value = "";
      chatHistoryStore.updateSessionContext(this.sessionId, { customInstructions: undefined });
      this.closeAllDropdowns();
    });
    optionsContainer.appendChild(noneOption);

    // Group by category
    const grouped = new Map<string, typeof templates>();
    for (const tpl of templates) {
      const cat = tpl.category || "general";
      if (!grouped.has(cat)) grouped.set(cat, []);
      grouped.get(cat)!.push(tpl);
    }

    for (const [category, categoryTemplates] of grouped) {
      const header = doc.createElement("div");
      header.className = "custom-select-option skill-category-header";
      header.textContent = category;
      header.style.fontWeight = "600";
      header.style.fontSize = "11px";
      header.style.color = "var(--chat-fg-muted, #999)";
      header.style.textTransform = "uppercase";
      header.style.cursor = "default";
      header.style.pointerEvents = "none";
      optionsContainer.appendChild(header);

      for (const tpl of categoryTemplates) {
        const option = doc.createElement("div");
        option.className = "custom-select-option";
        option.setAttribute("data-value", tpl.id);
        option.textContent = tpl.name;
        option.title = tpl.description || "";
        option.addEventListener("click", (e: Event) => {
          e.stopPropagation();
          // Inject template content into customInstructions
          this.customInstructions = tpl.content;
          const instructionsInput = this.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
          if (instructionsInput) instructionsInput.value = tpl.content;
          chatHistoryStore.updateSessionContext(this.sessionId, { customInstructions: tpl.content });
          // Update trigger text
          const textSpan = selectEl.querySelector(".custom-select-text") as HTMLElement;
          if (textSpan) textSpan.textContent = tpl.name;
          this.closeAllDropdowns();
        });
        optionsContainer.appendChild(option);
      }
    }

    // Update trigger text
    const textEl = selectEl.querySelector(".custom-select-text") as HTMLElement;
    if (textEl) textEl.textContent = `Prompts (${templates.length})`;
  }

  /**
   * Toggle the custom instructions panel
   */
  private togglePromptPanel(): void {
    const panel = this.container?.querySelector(".chat-prompt-panel") as HTMLElement;
    if (!panel) return;
    const isVisible = panel.style.display !== "none";
    panel.style.display = isVisible ? "none" : "flex";

    const btn = this.container?.querySelector(".prompt-toggle-btn");
    btn?.classList.toggle("active", !isVisible);

    // Load current session instructions on first show
    if (!isVisible) {
      this.loadCustomInstructions();
    }
  }

  /**
   * Load custom instructions into the textarea
   */
  private loadCustomInstructions(): void {
    const input = this.container?.querySelector(".custom-instructions-input") as HTMLTextAreaElement | null;
    if (input) {
      input.value = this.customInstructions;
    }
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
  updateSoulSelector(): void {
    if (!this.soulSelect) return;

    const souls = SoulManager.listSouls();

    // Clear existing options
    while (this.soulSelect.options.length > 0) {
      this.soulSelect.remove(0);
    }

    // Add new options using DOM API
    // Use stored iframe document to ensure correct context
    const doc = this.iframeDoc || this.soulSelect.ownerDocument || document;
    for (const soul of souls) {
      const option = doc.createElement("option") as HTMLOptionElement;
      option.value = soul.id;
      option.textContent = soul.name;
      if (soul.id === this.soulId) {
        option.selected = true;
      }
      this.soulSelect.add(option);
    }
  }

  /**
   * Render a single message item (for VirtualList)
   */
  private renderMessageItem(item: VirtualItem<ChatMessage>, index: number): HTMLElement {
    // VirtualList passes VirtualItem, extract actual ChatMessage from item.data
    const message = item.data;

    // CRITICAL: Must use iframe document to avoid XUL security removing buttons
    const doc = this.iframeDoc;
    if (!doc) {
      // Fallback: create a minimal element without buttons if iframe doc not available
      const fallback = document.createElement("div");
      fallback.className = `chat-message message-${message.role}`;
      fallback.textContent = message.content;
      return fallback;
    }

    const messageEl = doc.createElement("div");
    messageEl.className = `chat-message message-${message.role}`;
    if (message.metadata?.type === "research") {
      messageEl.classList.add("research-report");
    }
    messageEl.dataset.messageId = message.id;

    // Markdown rendering for assistant and system, escape for user
    // Skip markdown if message content is already HTML
    let contentHtml = (message.role === "assistant" || message.role === "system")
      ? (message.isHtml ? message.content : markdownToHtml(message.content))
      : this.escapeHtml(message.content);

    // LaTeX rendering (P0-3) - apply after markdown
    if (this.mathRenderer) {
      contentHtml = this.mathRenderer.renderText(contentHtml);
    }

    const tokenFooter = message.metadata?.tokens ? (() => {
      const parts = [`${message.metadata.tokens.prompt || 0} in / ${message.metadata.tokens.completion || 0} out`];
      const costStr = costTracker.formatCost(this.sessionId);
      const costNum = costTracker.estimateCost(this.sessionId);
      if (costNum > 0) {
        parts.push(costStr);
      }
      return `
        <div class="message-footer">
          <span class="token-usage">${parts.join(" · ")}</span>
        </div>
      `;
    })() : "";

    // Separate thinking-tools HTML from the main string to prevent DOMParser
    // from mangling it when contentHtml (markdown) contains unclosed tags.
    const thinkingToolsHtml = this.renderThinkingAndToolsSection(message);

    const htmlString = `
      <div class="message-avatar">${this.getRoleAvatar(message.role)}</div>
      <div class="message-body">
        <div class="message-header">
          <span class="message-role">${this.getRoleName(message.role)}</span>
          <span class="message-time">${this.formatTime(message.timestamp)}</span>
        </div>
        <div class="message-content leadero-markdown">${contentHtml}</div>
        ${this.renderMessageActions(message)}
        ${tokenFooter}
      </div>
    `;

    // XUL-safe: Use DOMParser + importNode instead of innerHTML
    const parser = new doc.defaultView!.DOMParser();
    const parsedDoc = parser.parseFromString(`<div>${htmlString}</div>`, "text/html");
    const sourceDiv = parsedDoc.body.firstChild as HTMLElement;
    if (sourceDiv) {
      const children = Array.from(sourceDiv.childNodes);
      for (const child of children) {
        const imported = doc.importNode(child, true);
        messageEl.appendChild(imported);
      }
    }

    // Append thinking-tools section via separate DOMParser call to isolate it
    // from any malformed HTML in markdown content
    if (thinkingToolsHtml) {
      const ttParser = new doc.defaultView!.DOMParser();
      const ttDoc = ttParser.parseFromString(`<div>${thinkingToolsHtml}</div>`, "text/html");
      const ttSource = ttDoc.body.firstChild as HTMLElement;
      if (ttSource) {
        // Find the .message-body element and insert before .message-actions
        const messageBody = messageEl.querySelector(".message-body");
        const actionsEl = messageEl.querySelector(".message-actions") as HTMLElement;
        if (messageBody && actionsEl) {
          const ttChildren = Array.from(ttSource.childNodes);
          for (const child of ttChildren) {
            const imported = doc.importNode(child, true);
            messageBody.insertBefore(imported, actionsEl);
          }
        } else if (messageBody) {
          // Fallback: just append to message-body
          const ttChildren = Array.from(ttSource.childNodes);
          for (const child of ttChildren) {
            const imported = doc.importNode(child, true);
            messageBody.appendChild(imported);
          }
        }
      }
    }

    // Pre-fill research clarification inputs (VirtualList re-render loses input values)
    if (this.researchState?.phase === "awaiting-answer" && message.id.startsWith("sys_research_")) {
      const inputs = messageEl.querySelectorAll("input[data-qid]");
      for (const input of inputs) {
        const saved = this.researchState.userAnswers.get(input.getAttribute("data-qid"));
        if (saved) (input as HTMLInputElement).value = saved;
      }
    }

    return messageEl;
  }

  /**
   * Render a single message (legacy - for non-virtual list operations)
   */
  private async renderMessage(message: ChatMessage): Promise<void> {
    if (!this.messagesContainer) return;

    // CRITICAL: Must use iframe document to avoid XUL security removing buttons
    const doc = this.iframeDoc;
    if (!doc) return;

    const messageEl = this.renderMessageItem({ id: message.id, data: message }, 0);
    this.messagesContainer.appendChild(messageEl);
  }

  /**
   * Render collapsible thinking & tool calls section for assistant messages.
   */
  private renderThinkingAndToolsSection(message: ChatMessage): string {
    const toolCalls = message.metadata?.toolCalls;
    const thinkingSteps = message.metadata?.thinkingSteps;
    const hasThinking = thinkingSteps && thinkingSteps.length > 0;
    const hasTools = toolCalls && toolCalls.length > 0;

    if (!hasThinking && !hasTools) return "";

    // Build summary text
    let summaryText = "";
    if (hasThinking && hasTools) {
      summaryText = getString("chat-thinking-and-tools", {
        args: { count: String(toolCalls!.length) },
      });
    } else if (hasThinking) {
      summaryText = getString("chat-thinking-label");
    } else {
      const successCount = toolCalls!.filter(tc => tc.success !== false).length;
      const failCount = toolCalls!.length - successCount;
      summaryText = getString("chat-tool-calls-summary", {
        args: {
          count: String(toolCalls!.length),
          success: String(successCount),
          failed: String(failCount),
        },
      });
    }

    // Build content
    let contentHtml = "";

    if (hasThinking) {
      const thinkingHtml = thinkingSteps!.map(step =>
        `<div class="thinking-block">${this.escapeHtml(step)}</div>`
      ).join("");
      contentHtml += `<div class="thinking-label">${getString("chat-thinking-label")}</div>${thinkingHtml}`;
    }

    if (hasTools) {
      const maxArgLen = 200;
      const maxResultLen = 300;
      const toolCardsHtml = toolCalls!.map(tc => {
        const isSuccess = tc.success !== false;
        const statusClass = isSuccess ? "success" : "failed";
        const statusIcon = isSuccess ? "\u2713" : "\u2717";

        let argsStr = "";
        if (tc.arguments !== undefined) {
          try {
            const json = typeof tc.arguments === "string" ? tc.arguments : JSON.stringify(tc.arguments, null, 2);
            argsStr = json.length > maxArgLen ? json.substring(0, maxArgLen) + "..." : json;
          } catch {
            argsStr = String(tc.arguments).substring(0, maxArgLen);
          }
        }

        let resultStr = "";
        if (tc.result !== undefined) {
          const raw = typeof tc.result === "string" ? tc.result : JSON.stringify(tc.result, null, 2);
          resultStr = raw.length > maxResultLen ? raw.substring(0, maxResultLen) + "..." : raw;
        }

        return `<div class="tool-call-card ${statusClass}">
          <div class="tool-call-header">
            <span class="tool-call-name">${this.escapeHtml(tc.name)}</span>
            <span class="tool-call-status">${statusIcon}</span>
          </div>
          ${argsStr ? `<div class="tool-call-detail"><span class="tool-call-detail-label">${getString("chat-tool-args")}</span><pre class="tool-call-pre">${this.escapeHtml(argsStr)}</pre></div>` : ""}
          ${resultStr ? `<div class="tool-call-detail"><span class="tool-call-detail-label">${getString("chat-tool-result")}</span><pre class="tool-call-pre">${this.escapeHtml(resultStr)}</pre></div>` : ""}
        </div>`;
      }).join("");

      contentHtml += `<div class="tools-label">${getString("chat-tool-calls-label", {
        args: { count: String(toolCalls!.length) },
      })}</div>${toolCardsHtml}`;
    }

    return `<div class="thinking-tools-section" data-action="toggleThinkingTools">
      <div class="thinking-tools-summary">${summaryText}</div>
      <div class="thinking-tools-content">${contentHtml}</div>
    </div>`;
  }

  /**
   * Render message action buttons
   */
  private renderMessageActions(message: ChatMessage): string {
    if (message.role === "system") return "";

    return `
      <div class="message-actions">
        <div class="action-btn" data-action="copy" title="${getString("chat-action-copy-markdown")}">
          ${Icons.get(IconName.Copy, { size: 12 })}
        </div>
        <div class="action-btn" data-action="quote" title="${getString("chat-action-quote")}">
          ${Icons.get(IconName.Quote, { size: 12 })}
        </div>
        ${message.role === "user" ? `
          <div class="action-btn" data-action="edit" title="${getString("chat-action-edit")}">
            ${Icons.get(IconName.Pencil, { size: 12 })}
          </div>
        ` : ""}
        ${message.role === "assistant" ? `
          <div class="action-btn" data-action="regenerate" title="${getString("chat-action-regenerate")}">
            ${Icons.get(IconName.Refresh, { size: 12 })}
          </div>
          <div class="action-btn" data-action="saveAsNote" title="${getString("chat-action-save-as-note")}">
            ${Icons.get(IconName.Note, { size: 12 })}
          </div>
          <div class="action-btn" data-action="toggleSource" title="${getString("chat-action-view-source")}">
            ${Icons.get(IconName.Code, { size: 12 })}
          </div>
        ` : ""}
      </div>
    `;
  }

  /**
   * Update window state
   */
  updateState(state: ChatWindowInternalState): void {
    this.internalState = state;

    // Update send/stop button appearance
    if (this.sendButton) {
      if (state === "thinking") {
        this.sendButton.setAttribute("data-action", "stop");
        this.sendButton.title = getString("chat-action-stop");
        this.sendButton.classList.add("stop-btn");
        this.sendButton.innerHTML = Icons.get(IconName.Square, { size: 14 });
      } else {
        this.sendButton.setAttribute("data-action", "send");
        this.sendButton.title = getString("chat-action-send");
        this.sendButton.classList.remove("stop-btn");
        this.sendButton.innerHTML = Icons.get(IconName.Send, { size: 18 });
      }
    }

    if (!this.statusElement) return;

    const statusDot = this.statusElement.querySelector(".status-dot");
    const statusText = this.statusElement.querySelector(".status-text");

    this.statusElement.className = "chat-status";

    switch (state) {
      case "idle":
        this.statusElement.classList.add("status-idle");
        if (statusText) statusText.textContent = getString("chat-status-ready");
        this.clearToolBadges();
        break;
      case "thinking":
        this.statusElement.classList.add("status-thinking");
        if (statusText) statusText.textContent = getString("chat-status-thinking");
        break;
      case "error":
        this.statusElement.classList.add("status-error");
        if (statusText) statusText.textContent = getString("chat-status-error");
        break;
    }

    this.updateStatusBar();
  }

  /**
   * Update the status bar with current model, tokens, cost, and connection status.
   */
  private updateStatusBar(): void {
    const doc = this.iframeDoc;
    if (!doc) return;

    const feature = this.chatMode === "agent" ? "agent" : "chat";
    const modelId = ConfigManager.getModelForFeature(feature);
    const modelEl = doc.getElementById("status-bar-model");
    if (modelEl) {
      modelEl.textContent = modelId ? modelId.split("/").pop() || modelId : "";
    }

    const stats = costTracker.getTotal(this.sessionId);
    const tokensEl = doc.getElementById("status-bar-tokens");
    if (tokensEl) {
      if (stats) {
        const total = (stats.inputTokens || 0) + (stats.outputTokens || 0);
        tokensEl.textContent = total > 0 ? `${(total / 1000).toFixed(1)}K tokens` : "";
      } else {
        tokensEl.textContent = "";
      }
    }

    const costEl = doc.getElementById("status-bar-cost");
    if (costEl) {
      costEl.textContent = stats ? costTracker.formatCost(this.sessionId) : "";
    }

    const connEl = doc.getElementById("status-bar-connection");
    if (connEl) {
      connEl.className = `status-bar-item status-bar-connection status-${this.internalState}`;
      connEl.textContent = this.internalState === "thinking" ? "Processing" :
                            this.internalState === "error" ? "Error" : "Ready";
    }
  }

  /**
   * Apply font scale from preferences to the chat UI.
   */
  private applyFontScale(): void {
    const doc = this.iframeDoc;
    if (!doc) return;
    const scale = Math.max(80, Math.min(180, getPrefDynamic("chat.fontScale") as number || 100));
    (doc.documentElement as HTMLElement).style.setProperty("--chat-font-scale", (scale / 100).toString());
  }

  private changeFontScale(delta: number): void {
    const current = (getPrefDynamic("chat.fontScale") as number) || 100;
    const next = Math.max(80, Math.min(180, current + delta));
    setPrefDynamic("chat.fontScale", next);
    this.applyFontScale();
  }

  // --- Tool Badge Management ---

  private onToolProgress(event: ProgressEvent): void {
    const badgeContainer = this.statusElement?.querySelector(".tool-badges") as HTMLElement;
    if (!badgeContainer) return;

    switch (event.type) {
      case "start":
        this.addToolBadge(badgeContainer, event.data.id, event.data.name, "running");
        break;
      case "complete":
        this.updateToolBadge(badgeContainer, event.data.id, "complete");
        break;
      case "error":
        this.updateToolBadge(badgeContainer, event.data.id, "failed");
        break;
    }
    this.enforceBadgeLimit(badgeContainer);
  }

  private addToolBadge(container: HTMLElement, id: string, name: string, status: string): void {
    if (this.activeToolBadges.has(id)) return;
    const badge = container.ownerDocument!.createElement("span");
    badge.className = `tool-badge tool-${status}`;
    badge.textContent = name;
    container.appendChild(badge);
    this.activeToolBadges.set(id, { el: badge, status });
  }

  private updateToolBadge(container: HTMLElement, id: string, status: string): void {
    const entry = this.activeToolBadges.get(id);
    if (!entry) return;
    entry.el.className = `tool-badge tool-${status}`;
    entry.status = status;

    if (status === "complete" || status === "failed") {
      setTimeout(() => {
        if (entry.el.parentNode) {
          entry.el.remove();
        }
        this.activeToolBadges.delete(id);
        this.updateOverflowBadge(container);
      }, status === "complete" ? 1500 : 5000);
    }
  }

  private enforceBadgeLimit(container: HTMLElement): void {
    const MAX_VISIBLE = 3;
    const badges = Array.from(this.activeToolBadges.values());
    if (badges.length <= MAX_VISIBLE) {
      // Show all if under limit
      badges.forEach(b => { b.el.style.display = ""; });
      this.updateOverflowBadge(container);
      return;
    }

    badges.forEach((b, i) => {
      b.el.style.display = i < MAX_VISIBLE ? "" : "none";
    });
    this.updateOverflowBadge(container);
  }

  private updateOverflowBadge(container: HTMLElement): void {
    let overflow = container.querySelector(".tool-overflow") as HTMLElement;
    const hiddenCount = Array.from(this.activeToolBadges.values())
      .filter(b => b.el.style.display === "none").length;

    if (hiddenCount > 0) {
      if (!overflow) {
        overflow = container.ownerDocument!.createElement("span");
        overflow.className = "tool-badge tool-overflow";
        container.appendChild(overflow);
      }
      overflow.textContent = `…+${hiddenCount}`;
    } else if (overflow) {
      overflow.remove();
    }
  }

  private clearToolBadges(): void {
    const container = this.statusElement?.querySelector(".tool-badges") as HTMLElement;
    if (!container) return;
    while (container.firstChild) container.removeChild(container.firstChild);
    this.activeToolBadges.clear();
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

    // Drag-and-drop for Zotero items (on outer document to catch cross-window drags)
    this.setupDragDrop();
  }

  /**
   * Setup drag-and-drop for Zotero items on the outer window document.
   * Zotero drags use application/x-moz-item-id or text/x-moz-url data.
   */
  private setupDragDrop(): void {
    const outerDoc = this.nativeWindow?.document;
    if (!outerDoc) return;

    const handleDragOver = (e: DragEvent) => {
      // Check if drag data contains Zotero item identifiers
      const types = Array.from(e.dataTransfer?.types || []);
      const hasZoteroItem = types.some(t =>
        t === "application/x-moz-item-id" ||
        t === "text/x-moz-url" ||
        t === "application/x-moz-file-promise"
      );
      if (hasZoteroItem) {
        e.preventDefault();
        e.dataTransfer!.dropEffect = "copy";
        // Add visual feedback to the input area
        this.container?.classList.add("drag-over");
      }
    };

    const handleDragLeave = (e: DragEvent) => {
      this.container?.classList.remove("drag-over");
    };

    const handleDrop = async (e: DragEvent) => {
      this.container?.classList.remove("drag-over");

      const dt = e.dataTransfer;
      if (!dt) return;

      e.preventDefault();

      const itemIds: number[] = [];

      // Try application/x-moz-item-id first (Zotero-specific)
      const mozItemId = dt.getData("application/x-moz-item-id");
      if (mozItemId) {
        const id = parseInt(mozItemId, 10);
        if (id) itemIds.push(id);
      }

      // Try text/x-moz-url (may contain zotero://select/item/{id})
      if (itemIds.length === 0) {
        const mozUrl = dt.getData("text/x-moz-url");
        if (mozUrl) {
          const match = mozUrl.match(/zotero:\/\/select\/items\/(\d+)/);
          if (match) itemIds.push(parseInt(match[1], 10));
        }
      }

      // Try extracting item IDs from text/plain as last resort
      if (itemIds.length === 0) {
        const text = dt.getData("text/plain");
        if (text) {
          const matches = text.matchAll(/zotero:\/\/select\/items\/(\d+)/g);
          for (const m of matches) {
            itemIds.push(parseInt(m[1], 10));
          }
        }
      }

      if (itemIds.length > 0) {
        this.addAttachedItems(itemIds);
      }
    };

    outerDoc.addEventListener("dragover", handleDragOver);
    outerDoc.addEventListener("dragleave", handleDragLeave);
    outerDoc.addEventListener("drop", handleDrop);

    // Store references for cleanup
    this.boundHandlers.set("dragover", handleDragOver);
    this.boundHandlers.set("dragleave", handleDragLeave);
    this.boundHandlers.set("drop", handleDrop);
  }

  /**
   * Add Zotero items by ID to the attachment list (used by drag-drop and external APIs)
   */
  addAttachedItems(itemIds: number[]): void {
    const MAX_ATTACH = 10;
    let added = 0;

    for (const id of itemIds) {
      if (added >= MAX_ATTACH) break;
      if (this.attachedItems.some(a => a.id === id)) continue;

      const item = Zotero.Items.get(id);
      if (!item || item.isNote() || item.isAttachment()) continue;

      const creators = item.getCreators?.()
        ?.map((c: any) => c.ref?.lastName || c.ref?.name || "")
        ?.filter(Boolean)
        ?.slice(0, 3)
        ?.join(", ") || "Unknown";

      this.attachedItems.push({
        id: item.id,
        title: item.getField("title") || "Untitled",
        creators,
        year: item.getField("year") || item.getField("date")?.slice(0, 4) || "",
        abstract: item.getField("abstractNote") || "",
        itemType: item.itemType || "unknown",
      });
      added++;
    }

    if (added > 0) {
      this.renderAttachmentPreview();
    }
  }

  /**
   * Scroll messages to bottom
   */
  private scrollToBottom(): void {
    if (this.virtualList) {
      this.virtualList.scrollToBottom();
    } else if (this.messagesContainer) {
      this.messagesContainer.scrollTop = this.messagesContainer.scrollHeight;
    }
  }

  private showScrollIndicator(): void {
    const indicator = this.container?.querySelector(".scroll-to-bottom-btn") as HTMLElement;
    if (indicator) indicator.style.display = "flex";
  }

  private hideScrollIndicator(): void {
    const indicator = this.container?.querySelector(".scroll-to-bottom-btn") as HTMLElement;
    if (indicator) indicator.style.display = "none";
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
        return getString("chat-msg-role-user");
      case "assistant":
        return getString("chat-msg-role-assistant");
      case "system":
        return getString("chat-msg-role-system");
      case "error":
        return getString("chat-msg-role-error");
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
   * Check if setup wizard should be shown (no API key configured).
   */
  private maybeShowSetupWizard(): void {
    const modelForChat = ConfigManager.getModelForFeature("chat");
    if (!modelForChat) {
      this.showSetupWizard();
    }
  }

  /**
   * Show a setup wizard card in the messages area to guide first-time configuration.
   */
  private showSetupWizard(): void {
    const doc = this.iframeDoc;
    if (!doc || !this.messagesContainer) return;

    // Remove existing wizard if any
    const existing = doc.getElementById("setup-wizard-card");
    if (existing) existing.remove();

    const card = doc.createElement("div");
    card.className = "setup-wizard";
    card.id = "setup-wizard-card";

    // Header
    const header = doc.createElement("div");
    header.className = "setup-wizard-header";
    header.textContent = getString("setup-wizard-header");
    card.appendChild(header);

    // Description
    const desc = doc.createElement("div");
    desc.className = "setup-wizard-desc";
    desc.textContent = getString("setup-wizard-desc");
    card.appendChild(desc);

    // Provider list (top providers with API key auth)
    const providers = ConfigManager.getAllProviders()
      .filter(p => !p.authMode || p.authMode === "api_key")
      .slice(0, 8);

    const providerList = doc.createElement("div");
    providerList.className = "setup-wizard-providers";

    let selectedProviderId = providers[0]?.id || "";

    for (const provider of providers) {
      const item = doc.createElement("div");
      item.className = `setup-wizard-provider${provider.id === selectedProviderId ? " selected" : ""}`;
      item.dataset.providerId = provider.id;
      item.textContent = provider.name;
      item.addEventListener("click", () => {
        // Deselect all
        for (const el of providerList.querySelectorAll(".setup-wizard-provider")) {
          el.classList.remove("selected");
        }
        item.classList.add("selected");
        selectedProviderId = provider.id;
        // Update placeholder
        if (keyInput) {
          keyInput.placeholder = getString("setup-wizard-enter-key", { args: { provider: provider.name } });
        }
      });
      providerList.appendChild(item);
    }
    card.appendChild(providerList);

    // API Key input
    const keyInput = doc.createElement("input");
    keyInput.type = "password";
    keyInput.className = "setup-wizard-input";
    keyInput.placeholder = getString("setup-wizard-enter-key", { args: { provider: providers[0]?.name || "provider" } });
    card.appendChild(keyInput);

    // Model selector
    const modelRow = doc.createElement("div");
    modelRow.className = "setup-wizard-model-row";
    const modelLabel = doc.createElement("span");
    modelLabel.className = "setup-wizard-model-label";
    modelLabel.textContent = getString("setup-wizard-model");
    const modelSelect = doc.createElement("select");
    modelSelect.className = "setup-wizard-select";
    const populateModels = (providerId: string) => {
      const models = ConfigManager.getModelsByProvider(providerId);
      modelSelect.textContent = "";
      for (const model of models) {
        const opt = doc.createElement("option");
        opt.value = model.id;
        opt.textContent = model.name;
        modelSelect.appendChild(opt);
      }
    };
    populateModels(selectedProviderId);
    modelRow.appendChild(modelLabel);
    modelRow.appendChild(modelSelect);
    card.appendChild(modelRow);

    // Status message
    const statusEl = doc.createElement("div");
    statusEl.className = "setup-wizard-status";
    card.appendChild(statusEl);

    // Action buttons
    const actions = doc.createElement("div");
    actions.className = "setup-wizard-actions";

    const testBtn = doc.createElement("div");
    testBtn.setAttribute("role", "button");
    testBtn.setAttribute("tabindex", "0");
    testBtn.className = "setup-wizard-btn setup-wizard-btn-test";
    testBtn.textContent = getString("setup-wizard-test");

    const saveBtn = doc.createElement("div");
    saveBtn.setAttribute("role", "button");
    saveBtn.setAttribute("tabindex", "0");
    saveBtn.className = "setup-wizard-btn setup-wizard-btn-save";
    saveBtn.textContent = getString("setup-wizard-save");

    const dismissBtn = doc.createElement("div");
    dismissBtn.setAttribute("role", "button");
    dismissBtn.setAttribute("tabindex", "0");
    dismissBtn.className = "setup-wizard-btn setup-wizard-btn-dismiss";
    dismissBtn.textContent = getString("setup-wizard-skip");

    // Helper to repopulate models when provider changes
    const origProviderClick = (el: HTMLElement) => {
      el.addEventListener("click", () => {
        populateModels(el.dataset.providerId || "");
      });
    };
    for (const el of providerList.querySelectorAll(".setup-wizard-provider")) {
      origProviderClick(el as HTMLElement);
    }

    let isTesting = false;
    testBtn.addEventListener("click", async () => {
      if (isTesting) return;
      const apiKey = keyInput.value.trim();
      if (!apiKey) {
        statusEl.textContent = getString("setup-wizard-no-key");
        statusEl.className = "setup-wizard-status status-error";
        return;
      }
      isTesting = true;
      testBtn.style.opacity = "0.5";
      testBtn.style.pointerEvents = "none";
      statusEl.textContent = getString("setup-wizard-testing");
      statusEl.className = "setup-wizard-status status-loading";
      try {
        const provider = ConfigManager.getProvider(selectedProviderId);
        if (!provider) {
          statusEl.textContent = getString("setup-wizard-provider-not-found");
          statusEl.className = "setup-wizard-status status-error";
          return;
        }
        // Save temporarily for test — use updateProvider to avoid mutation issues
        const origKey = provider.apiKey;
        provider.apiKey = apiKey;
        AIProviderRegistry.invalidateAll();
        try {
          const testProvider = AIProviderRegistry.getProviderForFeature("chat");
          if (testProvider) {
            await testProvider.execute({ messages: [{ role: "user", content: "Hi" }] });
            statusEl.textContent = getString("setup-wizard-test-success");
            statusEl.className = "setup-wizard-status status-success";
          } else {
            statusEl.textContent = getString("setup-wizard-no-model");
            statusEl.className = "setup-wizard-status status-error";
          }
        } finally {
          provider.apiKey = origKey;
          AIProviderRegistry.invalidateAll();
        }
      } catch (e: any) {
        statusEl.textContent = getString("setup-wizard-test-failed", { args: { error: (e?.message || String(e)).slice(0, 80) } });
        statusEl.className = "setup-wizard-status status-error";
      } finally {
        isTesting = false;
        testBtn.style.opacity = "";
        testBtn.style.pointerEvents = "";
      }
    });

    saveBtn.addEventListener("click", () => {
      const apiKey = keyInput.value.trim();
      if (!apiKey) {
        statusEl.textContent = getString("setup-wizard-no-key");
        statusEl.className = "setup-wizard-status status-error";
        return;
      }
      const provider = ConfigManager.getProvider(selectedProviderId);
      if (provider) {
        provider.apiKey = apiKey;
        ConfigManager.updateProvider(provider);
      }
      const modelId = modelSelect.value;
      if (modelId) {
        ConfigManager.setModelForFeature("chat", modelId);
        ConfigManager.setModelForFeature("agent", modelId);
      }
      AIProviderRegistry.invalidateAll();
      card.remove();
      this.updateStatusBar();
      toastManager.success(getString("setup-wizard-configured"));
    });

    dismissBtn.addEventListener("click", () => {
      card.remove();
    });

    actions.appendChild(testBtn);
    actions.appendChild(saveBtn);
    actions.appendChild(dismissBtn);
    card.appendChild(actions);

    this.messagesContainer.appendChild(card);
    this.scrollToBottom();
  }

  /**
   * Show an in-chat approval card for tool call permission.
   * Returns a Promise that resolves when the user clicks a button.
   */
  private showApprovalCard(skillId: string, argsSummary: string): Promise<"block" | "allow_once" | "allow_session"> {
    return new Promise((resolve) => {
      this.approvalResolver = resolve;

      const doc = this.iframeDoc;
      if (!doc || !this.messagesContainer) {
        resolve("block");
        return;
      }

      // Auto-resolve as "block" after 5 minutes if user doesn't respond
      const timeout = (globalThis as any).setTimeout(() => {
        if (this.approvalResolver === resolve) {
          this.approvalResolver = null;
          const expiredCard = doc?.getElementById("approval-card-active");
          if (expiredCard) expiredCard.remove();
          resolve("block");
        }
      }, 300000);
      if (timeout.unref) timeout.unref();

      // Remove any existing approval card
      const existing = doc.getElementById("approval-card-active");
      if (existing) existing.remove();

      const card = doc.createElement("div");
      card.className = "approval-card";
      card.id = "approval-card-active";

      const header = doc.createElement("div");
      header.className = "approval-card-header";
      header.textContent = `${skillId}`;

      const desc = doc.createElement("div");
      desc.className = "approval-card-desc";
      desc.textContent = argsSummary;

      const actions = doc.createElement("div");
      actions.className = "approval-card-actions";

      const buttons: Array<{ label: string; value: "block" | "allow_once" | "allow_session"; cls: string }> = [
        { label: getString("approval-card-block"), value: "block", cls: "approval-btn-block" },
        { label: getString("approval-card-allow-once"), value: "allow_once", cls: "approval-btn-once" },
        { label: getString("approval-card-allow-session"), value: "allow_session", cls: "approval-btn-session" },
      ];

      for (const btn of buttons) {
        const el = doc.createElement("div");
        el.setAttribute("role", "button");
        el.setAttribute("tabindex", "0");
        el.className = `approval-btn ${btn.cls}`;
        el.textContent = btn.label;
        el.addEventListener("click", () => {
          (globalThis as any).clearTimeout(timeout);
          card.remove();
          this.approvalResolver = null;
          resolve(btn.value);
        });
        el.addEventListener("keydown", (e) => {
          if ((e as KeyboardEvent).key === "Enter") el.click();
        });
        actions.appendChild(el);
      }

      card.appendChild(header);
      card.appendChild(desc);
      card.appendChild(actions);
      this.messagesContainer.appendChild(card);
      this.scrollToBottom();
    });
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
