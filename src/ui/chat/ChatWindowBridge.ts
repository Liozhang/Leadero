/**
 * ChatWindowBridge — Bridges the main esbuild bundle with the React UI.
 *
 * Supports two modes:
 * - Legacy: React in XUL window via BridgeTransport (sidebar)
 * - Iframe: React in iframe via postMessage (chat window)
 *
 * When iframeWindow is provided, progress/stream events are forwarded
 * to the iframe via postMessage, and iframe requests are routed to
 * the registered handlers.
 *
 * Action handlers are delegated to the shared handler layer via BridgeContext.
 * This class retains iframe routing, API query dispatching, throttling,
 * and other ChatWindow-specific infrastructure.
 */

import { buildLeaderoAPI } from "../../bridge/LeaderoAPI";
import { handleLocaleRequest } from "../../bridge/localeHelpers";
import agentEngineFactory from "../../core/agent/AgentEngineFactory";
import PermissionManager from "../../core/security/PermissionManager";
import { DiagramRenderer } from "../../core/utils/DiagramRenderer";
import { BridgeTransport } from "../../bridge/BridgeTransport";
import {
  restoreUndefined,
  replaceUndefined,
} from "../../bridge/PostMessageBridge";
import { buildHandlerMap } from "../../bridge/handlers/index";
import { METHOD_HANDLERS } from "../../bridge/methodHandlers";
import { subscribeTaskRegistryToBridge } from "../../bridge/handlers/tasks";
import taskRegistry from "../../core/agent/TaskRegistry";
import { getDefaultOrchestrator } from "../../core/agent/AgentOrchestrator";
import type { BridgeContext } from "../../bridge/handlers/BridgeContext";
import { startZoteroMonitors } from "../../bridge/zoteroMonitors";

export class ChatWindowBridge {
  private win: Window | null = null;
  private iframeWin: Window | null = null;
  /** true = PDF reader sidebar; false = standalone chat window */
  private _isSidebarMode = false;
  /** Whether running in PDF reader sidebar mode (true) or standalone window (false). */
  get isSidebarMode(): boolean {
    return this._isSidebarMode;
  }
  private sessionId!: string;
  private soulId!: string;
  private destroyCallbacks: Array<() => void> = [];
  /** selection/collection monitor cleanup（仅这些会在切换到 standalone 模式时清掉，
   *  其他 destroyCallbacks 如 TaskRegistry subscribe 在 iframe 模式下需要保留）。 */
  private selectionCleanupCallbacks: Array<() => void> = [];
  private transport: BridgeTransport | null = null;
  private steeringQueue: string[] = [];
  private activeResearchSessionId: string | null = null;
  /** Throttle state for high-frequency progress events (iteration, research_progress) */
  private progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private pendingProgressEvent: any = null;
  /** Throttle state for streaming content_delta events (30ms batching) */
  private streamThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  private streamTokenBuffer = "";
  /** Whether the session has been persisted to DB. */
  private sessionPersisted = false;
  /** Context to pass when session is lazily created in DB. */
  private pendingContext?: Record<string, any>;

  /** BridgeContext for shared handlers */
  private ctx: BridgeContext;

  /** Single source of truth for action handler routing */
  private readonly actionHandlers: Record<
    string,
    (p: any) => Promise<void> | void
  >;

  constructor() {
    // Build the BridgeContext that adapts class state to the shared handler interface
    this.ctx = {
      getApi: () => (this.win as any).leaderoAPI,
      notify: (channel, event) => this.notify(channel, event),
      getState: () => ({
        sessionId: this.sessionId,
        soulId: this.soulId,
        sessionPersisted: this.sessionPersisted,
        steeringQueue: this.steeringQueue,
        activeResearchSessionId: this.activeResearchSessionId,
        isSidebarMode: this.isSidebarMode,
      }),
      setState: (patch) => {
        if (patch.sessionId !== undefined) this.sessionId = patch.sessionId;
        if (patch.soulId !== undefined) this.soulId = patch.soulId;
        if (patch.sessionPersisted !== undefined)
          this.sessionPersisted = patch.sessionPersisted;
        if (patch.steeringQueue !== undefined)
          this.steeringQueue = patch.steeringQueue;
        if (patch.activeResearchSessionId !== undefined)
          this.activeResearchSessionId = patch.activeResearchSessionId;
      },
      ensureSessionPersisted: () => this.ensureSessionPersisted(),
      addSystemMessage: (content) => this.addSystemMessage(content),
      isSidebarMode: () => this.isSidebarMode,
      recommendCancelFn: null,
    };

    // Build shared handler map from context
    this.actionHandlers = buildHandlerMap(this.ctx);
  }

  async initialize(
    win: Window,
    sessionId: string,
    soulId: string,
    iframeWindow?: Window,
    context?: Record<string, any>,
    sessionExists?: boolean,
  ): Promise<void> {
    this.win = win;
    this.sessionId = sessionId;
    this.soulId = soulId;
    this.iframeWin = iframeWindow || null;
    this._isSidebarMode = !iframeWindow; // sidebar mode when no iframe
    this.pendingContext = context;
    if (sessionExists) this.sessionPersisted = true;

    // Create BridgeTransport instance (used for sidebar / legacy mode)
    this.transport = new BridgeTransport(win);

    // Expose transport for React to use (legacy / sidebar)
    (win as any).__bridgeTransport = this.transport;

    // Expose bridge for chatWindow.js to call setIframeWindow()
    (win as any).__chatBridge = this;

    // Expose session info for chatWindow.js to pass to React
    (win as any).__leaderoSession = { sessionId, soulId };

    // Expose API for React (legacy / sidebar)
    (win as any).leaderoAPI = buildLeaderoAPI();

    // Register request handlers — these are invoked by both BridgeTransport and postMessage
    this.registerHandlers();

    // Initialize renderers for React's useRenderers hook (legacy mode)
    await this.initRenderers(win);

    // Monitor Zotero item/collection selection — push chips to React via progress channel.
    // Cleanup 放入独立的 selectionCleanupCallbacks，setIframeWindow 时仅清这个数组，
    // 不影响 TaskRegistry subscribe 等需要跨模式保留的 destroyCallbacks。
    startZoteroMonitors({
      notify: (ch, ev) => this.notify(ch, ev),
      getSessionId: () => this.sessionId,
      addCleanup: (fn) => this.selectionCleanupCallbacks.push(fn),
    });

    // Forward TaskRegistry events to React via progress channel as tasks_update.
    // Unsub is added to destroyCallbacks so it unwires on bridge destroy.
    const unsubTasks = subscribeTaskRegistryToBridge(this.ctx);
    this.destroyCallbacks.push(unsubTasks);
  }

  /** Set iframe window reference (called after iframe loads) */
  setIframeWindow(iframeWin: Window): void {
    this.iframeWin = iframeWin;
    // iframe mode means this is a standalone chat window, not a sidebar
    this._isSidebarMode = false;
    // Standalone window should not receive Zotero main window selection/collection pushes
    this.stopSelectionAndCollectionMonitors();
    // Signal ChatWindowManager that iframe is ready (for initialPrompt dispatch)
    if (this.win) {
      try {
        const evt = new (this.win as any).CustomEvent("leadero-iframe-ready");
        this.win.dispatchEvent(evt);
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        /* non-critical */
      }
    }
  }

  /**
   * Handle a postMessage from the iframe.
   * Routes 'leadero-req' to the registered handler and sends back the response.
   * Called by chatWindow.js.
   */
  handleIframeMessage(data: any, source: Window): void {
    if (data.type === "leadero-req" && data.method) {
      const payload = restoreUndefined(data.payload);
      const method = data.method;

      // Shared locale routing (same pattern as BaseWindowBridge)
      if (method.startsWith("locale.")) {
        const result = handleLocaleRequest(method, payload);
        if (result !== undefined) {
          this.sendResponse(data.id, { success: true, data: result }, source);
          return;
        }
      }

      setTimeout(() => {
        this.handleRequest(data.id, data.method, payload, source).catch(
          (err: any) => {
            // Ensure error responses are sent
            try {
              this.sendResponse(
                data.id,
                { success: false, error: err.message || "Unknown error" },
                source,
              );
            } catch (e) {
              Zotero.debug("[Leadero] " + e);
              /* iframe may be destroyed */
            }
          },
        );
      }, 0);
      return;
    }

    // Handle fire-and-forget notifications from iframe (sendMessage, cancelExecution, etc.)
    // These are sent via PostMessageBridge.notify() → { type: 'leadero-notify', event, payload }
    if (data.type === "leadero-notify" && data.event) {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        // Dispatch directly to action handler — skip handleRequest to avoid
        // a useless sendResponse postMessage round-trip (no id to correlate).
        const handler = this.actionHandlers[data.event];
        if (handler) {
          Promise.resolve(handler(payload)).catch((err: any) => {
            // H-10: log the swallowed fire-and-forget failure. The request
            // path (handleRequest) already has a sendResponse error channel;
            // this notify path had none — at minimum leave a debug trace.
            Zotero.debug(
              "[Leadero] chat window handler error (event=" +
                data.event +
                "): " +
                err,
            );
          });
        }
      }, 0);
    }
  }

  /** Stop selection and collection monitors when switching to standalone window mode.
   *  仅清 selectionCleanupCallbacks — TaskRegistry subscribe 等其他 destroyCallbacks 保留。 */
  private stopSelectionAndCollectionMonitors(): void {
    for (const cb of this.selectionCleanupCallbacks) {
      try {
        cb();
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        /* cleanup */
      }
    }
    this.selectionCleanupCallbacks.length = 0;
  }

  destroy(): void {
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.pendingProgressEvent = null;
    if (this.streamThrottleTimer) {
      clearTimeout(this.streamThrottleTimer);
      this.streamThrottleTimer = null;
    }
    this.streamTokenBuffer = "";

    if (this.win) {
      delete (this.win as any).leaderoAPI;
      delete (this.win as any).__bridgeTransport;
      delete (this.win as any).__chatBridge;
    }

    // Abort in-flight AI provider calls to stop billing immediately.
    // M-11: the factory is process-global — cancelAll() would kill engines
    // owned by other windows' bridges. Only cancel this bridge's own session.
    if (this.sessionId) {
      agentEngineFactory.cancelSession(this.sessionId);
    }
    this.steeringQueue = [];

    this.transport?.destroy();
    this.transport = null;

    for (const cb of this.destroyCallbacks) {
      cb();
    }
    this.destroyCallbacks = [];
    // selection cleanup 也可能在 destroy 时仍未清理（如从未切到 standalone 模式）
    for (const cb of this.selectionCleanupCallbacks) {
      try {
        cb();
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        /* cleanup */
      }
    }
    this.selectionCleanupCallbacks = [];

    // Clear iframe reference so postMessage is never sent to a closed window
    this.iframeWin = null;
    this.win = null;
  }

  /** Register all request handlers on the transport */
  private registerHandlers(): void {
    for (const [method, handler] of Object.entries(this.actionHandlers)) {
      this.transport?.on(method, handler);
    }
  }

  /**
   * Route a request from either BridgeTransport or postMessage to the
   * registered handler by method name.
   *
   * Supports two kinds of methods:
   * 1. Action handlers (no meaningful return) — fire-and-forget
   * 2. API query handlers (return data) — result sent back via leadero-res
   */
  private async handleRequest(
    id: string,
    method: string,
    payload: any,
    source?: Window,
  ): Promise<void> {
    // Action handlers (no meaningful return value)
    const actionHandler = this.actionHandlers[method];
    if (actionHandler) {
      try {
        await actionHandler(payload);
        this.sendResponse(id, { success: true }, source);
      } catch (err: any) {
        this.sendResponse(id, { success: false, error: err.message }, source);
      }
      return;
    }
    // API query handlers (return data to iframe)
    const api = (this.win as any).leaderoAPI;
    if (!api) {
      this.sendResponse(
        id,
        { success: false, error: "API not available" },
        source,
      );
      return;
    }

    // 表驱动查询：57 个方法从 switch 平移至 src/bridge/methodHandlers.ts
    const handler = METHOD_HANDLERS[method];
    if (!handler) {
      this.sendResponse(
        id,
        { success: false, error: "Unknown method: " + method },
        source,
      );
      return;
    }

    try {
      const result = await handler(payload, api, {
        soulId: this.soulId,
        sessionId: this.sessionId,
        iframeWin: this.iframeWin,
      });
      this.sendResponse(id, { success: true, data: result }, source);
    } catch (err: any) {
      this.sendResponse(id, { success: false, error: err.message }, source);
    }
  }

  /** Send a structured response back to the request source (iframe or transport) */
  private sendResponse(id: string, payload: any, source?: Window): void {
    const target = source || this.iframeWin;
    if (target && !target.closed) {
      target.postMessage(
        { type: "leadero-res", id, payload: replaceUndefined(payload) },
        "*",
      );
    }
  }

  /** Initialize MathRenderer and DiagramRenderer for React bridge API (legacy) */
  private async initRenderers(win: Window): Promise<void> {
    try {
      // DiagramRenderer creates an off-screen iframe and loads mermaid into it.
      // Must be awaited — React may call renderDiagram() before init completes.
      await DiagramRenderer.getInstance().initialize(win.document);
      // MathRenderer: lazy-loaded on first formula render
    } catch (e) {
      Zotero.debug("[Leadero] ChatWindowBridge renderer init failed: " + e);
    }
  }

  updateSession(sessionId: string): void {
    this.sessionId = sessionId;
    this.sessionPersisted = true; // switching to an existing session
    PermissionManager.clearSessionCache(sessionId);
    this.notify("progress", { type: "session_changed", sessionId });
  }

  /**
   * Host-initiated session/soul retarget（chat.open 复用路径，融合 Stage 2
   * T2.3）。与 updateSession 的区别：目标通常是新内存会话（首条消息时落库），
   * 且可一并换 soul；React 侧经 session_retarget 事件对齐
   * activeSessionIdAtom/activeSoulIdAtom 并清空消息。
   */
  retarget(sessionId: string, soulId?: string): void {
    this.sessionId = sessionId;
    this.sessionPersisted = false;
    this.pendingContext = undefined;
    if (soulId) {
      this.soulId = soulId;
    }
    (this.win as any).__leaderoSession = {
      ...((this.win as any).__leaderoSession ?? {}),
      sessionId,
      ...(soulId ? { soulId } : {}),
    };
    PermissionManager.clearSessionCache(sessionId);
    this.notify("progress", {
      type: "session_retarget",
      sessionId,
      ...(soulId ? { soulId } : {}),
    });
  }

  /**
   * Ensure the current session exists in DB before writing messages.
   * Sessions created via openChat() are deferred — this persists them on first use.
   */
  private async ensureSessionPersisted(): Promise<void> {
    if (this.sessionPersisted) return;
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    await api.chat.createSession(
      this.soulId,
      this.pendingContext,
      this.sessionId,
    );
    this.sessionPersisted = true;
    this.pendingContext = undefined;
  }

  /** Send initial prompt and trigger AI response (used by ChatWindowManager for menu commands) */
  async sendInitialPrompt(content: string): Promise<void> {
    const handler = this.actionHandlers["sendMessage"];
    if (handler) {
      await handler({ content, sessionId: this.sessionId });
    }
  }

  /** Add a system message (used by hooks.ts for action results) */
  async addSystemMessage(content: string): Promise<void> {
    const api = (this.win as any).leaderoAPI;
    if (!api) return;
    await this.ensureSessionPersisted();
    await api.chat.addMessage(this.sessionId, this.soulId, "system", content);
    this.notify("progress", {
      type: "user_message_added",
      sessionId: this.sessionId,
    });
  }

  /** Clear messages in current session (used by shortcuts) */
  async clearMessages(): Promise<void> {
    this.notify("progress", {
      type: "clear_messages",
      sessionId: this.sessionId,
    });
  }

  /** Export current session as markdown (used by shortcuts) */
  async exportSession(_format: string): Promise<string> {
    const api = (this.win as any).leaderoAPI;
    if (!api) return "";
    const msgs = await api.chat.getMessages(this.sessionId);
    return msgs.map((m: any) => `[${m.role}] ${m.content}`).join("\n\n");
  }

  /** Toggle sidebar (used by shortcuts) — React will handle internally */
  toggleSidebar(): void {
    this.notify("progress", {
      type: "toggle_sidebar",
      sessionId: this.sessionId,
    });
  }

  /** Send a structured notification via BridgeTransport + iframe postMessage */
  private notify(
    channel: "progress" | "stream" | "navigateToPdfFailed",
    event: any,
  ): void {
    // High-frequency research_progress and iteration events are throttled to
    // prevent iframe OOM from excessive postMessage + React re-renders.
    // State-transition events (execution_start/end, error, approval, etc.)
    // are sent immediately to keep UI state consistent.
    const isThrottleable =
      channel === "progress" &&
      (event.type === "research_progress" || event.type === "iteration") &&
      event.info?.type !== "phase";

    if (isThrottleable) {
      this.pendingProgressEvent = event;
      if (!this.progressThrottleTimer) {
        this.progressThrottleTimer = setTimeout(() => {
          this.progressThrottleTimer = null;
          const ev = this.pendingProgressEvent;
          this.pendingProgressEvent = null;
          if (ev) this.sendNotification(channel, ev);
        }, 200);
      }
      return;
    }

    // Stream content_delta events are batched at 30ms intervals to reduce
    // postMessage overhead while maintaining smooth visual updates.
    // stream_end and tool_call_delta are sent immediately.
    if (channel === "stream" && event.type === "content_delta" && event.token) {
      this.streamTokenBuffer += event.token;
      if (!this.streamThrottleTimer) {
        this.streamThrottleTimer = setTimeout(() => {
          this.streamThrottleTimer = null;
          const buffered = this.streamTokenBuffer;
          this.streamTokenBuffer = "";
          if (buffered) {
            this.sendNotification("stream", {
              type: "content_delta",
              token: buffered,
            });
          }
        }, 30);
      }
      return;
    }

    this.sendNotification(channel, event);
  }

  private sendNotification(
    channel: "progress" | "stream" | "navigateToPdfFailed",
    event: any,
  ): void {
    // Use transport for sidebar / legacy React subscribers
    this.transport?.notify(channel, event);
    // Forward to iframe via postMessage
    if (this.iframeWin) {
      try {
        this.iframeWin.postMessage(
          {
            type: "leadero-notify",
            event: channel,
            payload: replaceUndefined(event),
          },
          "*",
        );
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        /* iframe may be destroyed */
      }
    }
  }

  /**
   * sendNotifyToIframe 适配器：让 ChatWindowBridge 暴露与 BaseWindowBridge 一致的接口，
   * 使 broadcastPrefChanged 能向 Chat iframe 推送 'leadero:prefChanged' 等通用事件。
   *
   * Chat 的 sendNotification 签名要求 channel: "progress" | "stream"（强类型），
   * 而广播机制传任意 event 字符串。这里用类型断言绕开，内部走 sendNotification。
   */
  sendNotifyToIframe(event: string, payload: any): void {
    if (this.iframeWin) {
      try {
        this.iframeWin.postMessage(
          { type: "leadero-notify", event, payload: replaceUndefined(payload) },
          "*",
        );
      } catch (e) {
        Zotero.debug("[Leadero] " + e);
        /* iframe may be destroyed */
      }
    }
  }
}
