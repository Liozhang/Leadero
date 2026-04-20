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
import AIProviderRegistry from "../../core/ai/AIProviderRegistry";
import modelRouter from "../../core/ai/ModelRouter";
import ConfigManager from "../../utils/config/ConfigManager";
import SkillManager from "../../core/skill/SkillManager";
import { SkillManager as _SkillManagerClass } from "../../core/skill/SkillManager";
import promptTemplateManager from "../../core/prompt/PromptTemplateManager";
import { getPref, getPrefDynamic, setPrefDynamic } from "../../utils/prefs";
import exportDialog from "../export/ExportDialog";
import progressTracker from "../../core/progress/ProgressTracker";
import type { ProgressEvent } from "../../core/progress/ProgressTracker";
import { VirtualList, type VirtualItem } from "./VirtualList";
import type { ResearchConfig, ResearchProgressEvent } from "../../core/research/types";
import ResearchOrchestrator from "../../core/research/ResearchOrchestrator";
import { SessionManager } from "./SessionManager";
import { InputController } from "./InputController";
import { SidebarController } from "./SidebarController";
import { MessageRenderer } from "./MessageRenderer";
import { ToolProgressManager } from "./ToolProgressManager";
import { escapeHtml as escapeHtmlUtil, getRoleAvatar as getRoleAvatarUtil, getRoleName as getRoleNameUtil, formatTime as formatTimeUtil } from "./utils";
import type { ChatWindowContext, ChatWindowInternalState } from "./ChatWindowContext";
import { buildChatWindowHTML } from "./templates/chatWindowTemplate";
import { injectStylesheets } from "./StyleInjector";
import { EventBinder } from "./EventBinder";
import { MessageActionsController } from "./MessageActionsController";
import { AgentExecutor } from "./AgentExecutor";
import { ResearchController } from "./ResearchController";
import { SetupWizard } from "./SetupWizard";
import { ApprovalCard } from "./ApprovalCard";
import { ChatWindowInitializer } from "./ChatWindowInitializer";

/**
 * Chat window state
 */

/**
 * Chat window class
 */
class ChatWindow implements ChatWindowContext {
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
  container: HTMLElement | null = null;
  messagesContainer: HTMLElement | null = null;
  inputElement: HTMLTextAreaElement | null = null;
  sendButton: HTMLButtonElement | null = null;
  statusElement: HTMLElement | null = null;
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

  // Store iframe document reference for creating DOM elements in correct context
  iframeDoc: Document | null = null;
  // Temperature slider elements
  private tempSlider: HTMLInputElement | null = null;
  private tempValue: HTMLElement | null = null;

  // Data
  messages: ChatMessage[] = [];
  chatMode: "chat" | "agent" = "chat";
  sessions: ChatSession[] = [];

  /** Item IDs for the current send operation (cleared after agent execution) */
  private activeItemIds: number[] = [];

  // Event handler references for cleanup
  private boundHandlers: Map<string, any> = new Map();
  private windowUnloadHandler: (() => void) | null = null;
  private windowResizeHandler: (() => void) | null = null;

  // Tool badge management
  private progressUnsubscribe?: () => void;

  // Virtual list for messages
  private virtualList: VirtualList<ChatMessage> | null = null;

  // Session-level custom instructions
  customInstructions: string = "";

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

  // Sub-module instances
  private sessionManager: SessionManager;
  private inputController: InputController;
  private sidebarController: SidebarController;
  private messageRenderer: MessageRenderer;
  private toolProgressManager: ToolProgressManager;
  private _eventBinder: EventBinder;
  private _messageActionsController: MessageActionsController;
  private _agentExecutor: AgentExecutor;
  private _researchController: ResearchController;
  private _setupWizard: SetupWizard;
  private _approvalCard: ApprovalCard;
  private _initializer: ChatWindowInitializer;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
    this.sessionManager = new SessionManager(this);
    this.inputController = new InputController(this);
    this.sidebarController = new SidebarController(this);
    this.messageRenderer = new MessageRenderer(this);
    this.toolProgressManager = new ToolProgressManager();
    this._eventBinder = new EventBinder(this);
    this._messageActionsController = new MessageActionsController(this);
    this._agentExecutor = new AgentExecutor(this);
    this._researchController = new ResearchController(this);
    this._setupWizard = new SetupWizard(this);
    this._approvalCard = new ApprovalCard(this);
    this._initializer = new ChatWindowInitializer(this);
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
      injectStylesheets(doc);

      // Build and inject UI into the designated container
      const container = doc.getElementById("leadero-chat-container") as HTMLElement | null;
      if (!container) {
        throw new Error("container #leadero-chat-container not found");
      }

      const htmlString = `<div id="wrapper">${buildChatWindowHTML()}</div>`;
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
          renderItem: (item, index) => this.messageRenderer.renderMessageItem(item, index, this.mathRenderer, this.researchState),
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

      // Show setup wizard if no AI provider is configured
      this.maybeShowSetupWizard();

      // Test search provider connectivity (non-blocking)
      void this.runProviderHealthCheck();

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
          renderItem: (item, index) => this.messageRenderer.renderMessageItem(item, index, this.mathRenderer, this.researchState),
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
    this.inputController.loadInputHistory();
  }

  private addToInputHistory(msg: string): void {
    this.inputController.addToInputHistory(msg);
  }

  private navigateInputHistory(dir: "up" | "down"): void {
    this.inputController.navigateInputHistory(dir);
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
          await this.addSystemMessage(getString("research-usage" as any));
          return;
        }
        await this._researchController.handleResearchCommand(question);
        return;
      }

      // During awaiting-answer phase, user should use per-question inputs and buttons
      if (this.researchState?.phase === "awaiting-answer") {
        return;
      }

      // Inject attached item context into message
      let finalContent = content;
      const attachedItems = this.inputController.getAttachedItems();
      const itemIds = attachedItems.length > 0 ? attachedItems.map((item) => item.id) : [];
      this.activeItemIds = itemIds;
      if (attachedItems.length > 0) {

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
          const refs = attachedItems.map(item =>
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

      await this._agentExecutor.execute(finalContent, options);
    } catch (e: any) {
      await this.addSystemMessage(`Error: ${e.message || "Failed to send message"}`);
    }
  }

  /**
   * Attach the currently selected Zotero item to the next message
   */
  private async attachSelectedItem(): Promise<void> {
    return this.inputController.attachSelectedItem();
  }

  /**
   * Render the attachment preview in the input area
   */
  private renderAttachmentPreview(): void {
    this.inputController.renderAttachmentPreview();
  }

  /**
   * Clear the attached item
   */
  private clearAttachedItems(): void {
    this.inputController.clearAttachedItems();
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
    return this._researchController.rs(key, args);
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
    return this._researchController.localizeResearchDetail(event);
  }

  /**
   * Update research progress message in-place
   */
  private updateResearchProgress(event: ResearchProgressEvent): Promise<void> {
    return this._researchController.updateResearchProgress(event);
  }

  /**
   * Handle research card button clicks (delegated from event handler)
   */
  private async handleResearchAction(action: string): Promise<void> {
    return this._researchController.handleResearchAction(action);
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
        <div class="empty-state-icon"><img src="chrome://leadero/content/icons/icon.svg" style="width:48px;height:48px;" /></div>
        <div class="empty-state-title">Leadero</div>
        <div class="empty-state-text">Leading open academic agent for Zotero</div>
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
    return this._messageActionsController.copyMessage(messageId);
  }

  /**
   * Quote a message — inserts a blockquote into the input
   */
  private quoteMessage(messageId: string): void {
    this._messageActionsController.quoteMessage(messageId);
  }

  /**
   * Adjust textarea height (called after programmatic value changes)
   */
  private adjustHeightInput(): void {
    this.inputController.adjustHeightInput();
  }

  /**
   * Add image from File object (paste/drop) to pending images
   */
  private addImageFromFile(file: File): void {
    this.inputController.addImageFromFile(file);
  }

  /**
   * Remove a pending image by index
   */
  private removePendingImage(index: number): void {
    this.inputController.removePendingImage(index);
  }

  /**
   * Clear all pending images
   */
  private clearPendingImages(): void {
    this.inputController.clearPendingImages();
  }

  /**
   * Render pending image previews in the attachment preview area
   */
  private renderImagePreview(): void {
    this.inputController.renderImagePreview();
  }

  /**
   * Edit a user message
   * Updates the message content in the database and refreshes the display
   */
  async editMessage(messageId: string, newContent: string): Promise<void> {
    return this._messageActionsController.editMessage(messageId, newContent);
  }

  /**
   * Test search provider connectivity and notify user of unreachable ones.
   * Runs asynchronously, does not block chat window.
   */
  private async runProviderHealthCheck(): Promise<void> {
    try {
      const { default: providerHealthChecker } = await import("../../core/search/ProviderHealthChecker");
      await providerHealthChecker.runAllTests();

      const unavailableWeb = providerHealthChecker.getUnavailableWebProviders();
      const unavailableAcademic = providerHealthChecker.getUnavailableProviders()
        .filter(id => !unavailableWeb.includes(id));

      if (unavailableWeb.length > 0 || unavailableAcademic.length > 0) {
        const parts: string[] = [];
        if (unavailableWeb.length > 0) parts.push(`Web: ${unavailableWeb.join(", ")}`);
        if (unavailableAcademic.length > 0) parts.push(`Academic: ${unavailableAcademic.join(", ")}`);
        await this.addSystemMessage(`Unreachable search providers (disabled in this session): ${parts.join("; ")}`);
      }
    } catch {
      // Silently ignore — health check failure should not break chat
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
          <div class="empty-state-icon"><img src="chrome://leadero/content/icons/icon.svg" style="width:48px;height:48px;" /></div>
          <div class="empty-state-title">Leadero</div>
          <div class="empty-state-text">Leading open academic agent for Zotero</div>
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
      await this._agentExecutor.execute(userPrompt.content, {});

    } catch (e: any) {
      await this.addSystemMessage(`Error regenerating message: ${e.message || "Unknown error"}`);
    }
  }

  /**
   * Start inline editing a user message
   */
  private startEditMessage(messageId: string): void {
    this._messageActionsController.startEditMessage(messageId);
  }

  /**
   * Save a message as a Zotero note
   */
  private async saveMessageAsNote(messageId: string): Promise<void> {
    return this._messageActionsController.saveMessageAsNote(messageId);
  }

  /**
   * Toggle between rendered and source (raw markdown) view
   */
  private toggleMessageSource(messageId: string): void {
    this._messageActionsController.toggleMessageSource(messageId);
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
    return this.sessionManager.createNewSession();
  }

  /**
   * Switch to a different soul
   */
  async switchSoul(soulId: string): Promise<void> {
    return this.sessionManager.switchSoul(soulId);
  }

  /**
   * Toggle sidebar visibility
   */
  toggleSidebar(): void {
    this.sidebarController.toggleSidebar();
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
    this._initializer.destroy();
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

  // ==================== Private Methods ====================

  /**
   * Cache DOM element references
   */
  cacheDOMReferences(root: Element | Document): void {
    this._initializer.cacheDOMReferences(root);
  }

  /**
   * Bind event listeners
   */
  bindEvents(): void {
    this._eventBinder.bindAll();
  }

  /**
   * Initialize MathRenderer (P0-3)
   * Lazy-load KaTeX and enable LaTeX rendering in messages
   */
  private async initMathRenderer(): Promise<void> {
    return this._initializer.initMathRenderer();
  }

  private async initDiagramRenderer(): Promise<void> {
    return this._initializer.initDiagramRenderer();
  }

  /**
   * Load sessions for sidebar
   */
  async loadSessions(): Promise<void> {
    this.sessions = await chatHistoryStore.listSessions();
    this.sidebarController.renderSidebarSessions();
  }

  private renderSidebarSessions(filter: string = ""): void {
    this.sidebarController.renderSidebarSessions(filter);
  }

  private filterSessions(query: string): void {
    this.sidebarController.filterSessions(query);
  }

  /** Execute full-text search across sessions + messages, render results. */
  private async executeGlobalSearch(query: string): Promise<void> {
    try {
      const results = await chatHistoryStore.searchSessionsWithSnippets(query);
      this.sidebarController.renderSearchResults(results, query);
    } catch {
      this.sidebarController.clearSearch();
    }
  }

  /**
   * Delete a session
   */
  private async deleteSession(sessionId: string): Promise<void> {
    return this.sessionManager.deleteSession(sessionId);
  }

  /**
   * Toggle session pin
   */
  private async toggleSessionPin(sessionId: string): Promise<void> {
    return this.sessionManager.toggleSessionPin(sessionId);
  }

  /**
   * Start editing session title inline
   */
  private startEditSessionTitle(sessionId: string, titleEl: HTMLElement): void {
    this.sidebarController.startEditSessionTitle(sessionId, titleEl);
  }

  /**
   * Import history from JSON file
   */
  private async importHistory(): Promise<void> {
    return this.sessionManager.importHistory();
  }

  /**
   * Auto-generate session title using AI after 2 messages
   */
  private async autoGenerateTitle(): Promise<void> {
    return this.sessionManager.autoGenerateTitle();
  }

  // ==================== Provider/Model Selector ====================

  /**
   * Toggle a custom dropdown open/closed
   */
  private toggleDropdown(selectEl: HTMLElement): void {
    this.sidebarController.toggleDropdown(selectEl);
  }

  private closeAllDropdowns(): void {
    this.sidebarController.closeAllDropdowns();
  }

  /**
   * Update skill selector with available skills
   */
  updateSkillSelector(): void {
    this.sidebarController.updateSkillSelector();
  }

  /**
   * Update prompt template selector with available templates
   */
  updatePromptSelector(): void {
    this.sidebarController.updatePromptSelector();
  }

  /**
   * Toggle the custom instructions panel
   */
  private togglePromptPanel(): void {
    this.sidebarController.togglePromptPanel();
  }

  private loadCustomInstructions(): void {
    this.sidebarController.loadCustomInstructions();
  }

  /**
   * Update active session highlight in sidebar
   */
  private updateActiveSessionInSidebar(): void {
    this.sidebarController.updateActiveSessionInSidebar();
  }

  /**
   * Update soul selector
   */
  updateSoulSelector(): void {
    this.sidebarController.updateSoulSelector(this.soulSelect);
  }

  /**
   * Render a single message item (for VirtualList)
   */
  private renderMessageItem(item: VirtualItem<ChatMessage>, index: number): HTMLElement {
    return this.messageRenderer.renderMessageItem(item, index, this.mathRenderer, this.researchState);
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
    // Delegate to MessageRenderer — accessed via private method for now
    return "";
  }

  private renderMessageActions(message: ChatMessage): string {
    // Delegated to MessageRenderer.renderMessageItem
    return "";
  }

  /**
   * Update window state
   */
  updateState(state: ChatWindowInternalState): void {
    this.internalState = state;

    // Update send/stop button appearance (guard against detached elements in XUL/iframe)
    if (this.sendButton?.isConnected) {
      if (state === "thinking") {
        this.sendButton.setAttribute("data-action", "stop");
        this.sendButton.title = getString("chat-action-stop");
        this.sendButton.classList.add("stop-btn");
        this.setButtonIcon(IconName.Square, 14);
      } else {
        this.sendButton.setAttribute("data-action", "send");
        this.sendButton.title = getString("chat-action-send");
        this.sendButton.classList.remove("stop-btn");
        this.setButtonIcon(IconName.Send, 18);
      }
    }

    if (!this.statusElement?.isConnected) return;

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

  /** Set send button icon via safe DOM insertion (avoids innerHTML NS_ERROR_FAILURE in XUL). */
  private setButtonIcon(iconName: string, size: number): void {
    if (!this.sendButton?.isConnected) return;
    const doc = this.sendButton.ownerDocument;
    const svg = Icons.getElement(iconName);
    if (svg) {
      // adoptNode imports the SVG into the button's document context
      const adopted = doc.adoptNode(svg) as SVGSVGElement;
      if (size) {
        adopted.setAttribute("width", String(size));
        adopted.setAttribute("height", String(size));
      }
      this.sendButton.replaceChildren(adopted);
    }
  }

  /**
   * Update the status meta (model name, tokens, cost) in the status bar.
   */
  updateStatusBar(): void {
    const doc = this.iframeDoc;
    if (!doc) return;

    const feature = this.chatMode === "agent" ? "agent" : "chat";
    const modelId = ConfigManager.getModelForFeature(feature);
    const modelEl = doc.getElementById("status-meta-model");
    if (modelEl) {
      if (modelId) {
        const fullConfig = ConfigManager.getModelFullConfig(modelId);
        modelEl.textContent = fullConfig?.model.name || modelId.split("/").pop() || modelId;
      } else {
        modelEl.textContent = "";
      }
    }

    const stats = costTracker.getTotal(this.sessionId);
    const tokensEl = doc.getElementById("status-meta-tokens");
    if (tokensEl) {
      if (stats) {
        const total = (stats.inputTokens || 0) + (stats.outputTokens || 0);
        tokensEl.textContent = total > 0 ? `${(total / 1000).toFixed(1)}K tokens` : "";
      } else {
        tokensEl.textContent = "";
      }
    }

    const costEl = doc.getElementById("status-meta-cost");
    if (costEl) {
      costEl.textContent = stats ? costTracker.formatCost(this.sessionId) : "";
    }
  }

  // --- Tool Badge Management ---

  private onToolProgress(event: ProgressEvent): void {
    this.toolProgressManager.onToolProgress(event, this.statusElement);
  }

  private clearToolBadges(): void {
    this.toolProgressManager.clearToolBadges(this.statusElement);
  }

  /**
   * Update window title
   */
  updateTitle(title: string): void {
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
    this._initializer.setupWindowListeners();
  }

  /**
   * Setup drag-and-drop for Zotero items on the outer window document.
   * Zotero drags use application/x-moz-item-id or text/x-moz-url data.
   */
  private setupDragDrop(): void {
    this._initializer.setupDragDrop();
  }

  /**
   * Add Zotero items by ID to the attachment list (used by drag-drop and external APIs)
   */
  addAttachedItems(itemIds: number[]): void {
    this.inputController.addAttachedItems(itemIds);
  }

  /**
   * Scroll messages to bottom
   */
  scrollToBottom(): void {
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
  /**
   * Check if setup wizard should be shown (no API key configured).
   */
  private maybeShowSetupWizard(): void {
    this._setupWizard.maybeShow();
  }

  private showSetupWizard(): void {
    this._setupWizard.show();
  }

  private showApprovalCard(skillId: string, argsSummary: string): Promise<"block" | "allow_once" | "allow_session"> {
    return this._approvalCard.show(skillId, argsSummary);
  }

  /**
   * Escape HTML to prevent XSS
   */
  escapeHtml(text: string): string {
    return escapeHtmlUtil(text, this.iframeDoc || this.nativeWindow?.document || undefined);
  }

  private getRoleAvatar(role: string): string {
    return getRoleAvatarUtil(role);
  }

  private getRoleName(role: string): string {
    return getRoleNameUtil(role);
  }

  private formatTime(timestamp: number): string {
    return formatTimeUtil(timestamp);
  }
}

export default ChatWindow;
