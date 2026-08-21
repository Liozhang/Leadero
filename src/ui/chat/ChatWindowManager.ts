/**
 * ChatWindowManager — 管理唯一 Chat 窗口。
 *
 * Leadero 的 Chat 不支持多开：同一时间只有一个聊天会话窗口。
 * 本类负责创建、聚焦和管理该唯一窗口，并在窗口关闭时清理对应会话状态。
 * 窗口通过 nsIWindowMediator 打开为独立 XUL 窗口（chatWindow.xhtml），
 * 支持原生拖拽、缩放、最小化、最大化。
 */

// Declare Components for TypeScript
declare const _Components: {
  classes: any;
  interfaces: any;
};

import type { ChatWindowOptions } from "../../types/chat";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import appStateManager from "../../core/state/AppStateManager";
import { ChatWindowBridge } from "./ChatWindowBridge";

class ManagedChatWindow {
  id: string;
  nativeWindow: Window | null = null;
  sessionId: string;
  soulId: string;
  chatWindow: ChatWindowBridge | null = null;
  /** Context to pass when session is lazily created in DB. */
  pendingContext?: Record<string, any>;
  /** True if session was created in memory and not yet persisted. */
  isNewSession = false;
  /** Safety timer for initialPrompt dispatch, cleared on close. */
  safetyTimer: ReturnType<typeof setTimeout> | null = null;
  /** Delay timer for post-ready dispatchPrompt, cleared on close. */
  readyDelayTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
  }

  destroy(): void {
    if (this.safetyTimer) {
      clearTimeout(this.safetyTimer);
      this.safetyTimer = null;
    }
    if (this.readyDelayTimer) {
      clearTimeout(this.readyDelayTimer);
      this.readyDelayTimer = null;
    }
    if (this.chatWindow) {
      this.chatWindow.destroy();
      this.chatWindow = null;
    }
    if (this.nativeWindow) {
      try {
        this.nativeWindow.close();
      } catch (e) {
        Zotero.debug("[Leadero] Window close error: " + e);
      }
      this.nativeWindow = null;
    }
  }
}

class ChatWindowManager {
  private windows: Map<string, ManagedChatWindow> = new Map();
  private activeWindowId: string | null = null;
  private initialized = false;

  async initialize(): Promise<void> {
    if (this.initialized) return;

    await chatHistoryStore.initialize();

    this.initialized = true;
  }

  async openChat(options: ChatWindowOptions = {}): Promise<ChatWindowBridge | null> {
    const { sessionId, soulId, context, initialPrompt } = options;

    let finalSessionId = sessionId;
    let pendingContext: Record<string, any> | undefined;
    if (!finalSessionId) {
      // Generate ID in memory — session is created in DB lazily on first message
      finalSessionId = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      // Standalone window should not carry item-specific context (itemId, selectedItems);
      // those belong to sidebar/reader mode. Only pass generic context fields.
      if (context) {
        const ctx = context as Record<string, any>;
        const { _itemId, _selectedItems, _selectedText, ...generic } = ctx;
        pendingContext = Object.keys(generic).length > 0 ? generic : undefined;
      }
    }

    // Check if window already exists for this session
    const existingWindow = this.findWindowBySession(finalSessionId);
    if (existingWindow) {
      this.focusWindow(existingWindow.id);
      return existingWindow.chatWindow;
    }

    // Chat 不支持多开:有任何已开的 Chat 窗口则复用.每次 openChat 生成新 sessionId,
    // 若放任创建会重复调 openDialog('leadero-chat-window') 触发 Gecko 同名窗口机制
    // (复用/关闭已有窗口的不确定行为导致 loading 卡死).命中已有窗口时:若调用方传了
    // 不同 sessionId 则切换会话,否则纯 focus.
    const anyOpen = this.findAnyOpenWindow();
    if (anyOpen) {
      // 2026-08-21 修复（融合 Stage 2 T2.3）：复用路径此前静默丢弃
      // soulId/initialPrompt（窗口已开时 HomePane 助手卡/GraphPane/讨论室
      // 「单独继续」的 soul 与种子全不生效）。携带任一时走 retarget：切到
      // 目标会话（默认新生成）+ 应用 soul + 延迟派发 prompt；两者皆空则
      // 保持原 switchSession/focus 语义。
      if (soulId || initialPrompt) {
        anyOpen.sessionId = finalSessionId!;
        anyOpen.isNewSession = !sessionId;
        anyOpen.pendingContext = undefined;
        if (soulId) {
          anyOpen.soulId = soulId;
        }
        anyOpen.chatWindow?.retarget(finalSessionId!, soulId);
        if (initialPrompt) {
          // 等 React 消化 session_retarget（atom 对齐）再派发，避免首段
          // 流式事件被 React 侧 sessionId 过滤器丢弃
          setTimeout(() => {
            this.dispatchInitialPromptWhenReady(anyOpen, initialPrompt);
          }, 250);
        }
      } else if (finalSessionId && anyOpen.sessionId !== finalSessionId) {
        await this.switchSession(anyOpen.id, finalSessionId);
      }
      this.focusWindow(anyOpen.id);
      return anyOpen.chatWindow;
    }

    const windowId = `chat-window-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const managedWindow = new ManagedChatWindow(
      windowId,
      finalSessionId,
      soulId || appStateManager.getCurrentSoul()
    );
    managedWindow.pendingContext = pendingContext;
    managedWindow.isNewSession = !sessionId;

    this.windows.set(windowId, managedWindow);

    try {
      await this.openIndependentWindow(managedWindow);

      this.activeWindowId = windowId;

      // If initialPrompt provided, send via bridge after iframe is ready.
      // Wait for iframe to be fully initialized so the session is persisted
      // and React has mounted before triggering AI response.
      if (initialPrompt && managedWindow.nativeWindow) {
        this.dispatchInitialPromptWhenReady(managedWindow, initialPrompt);
      }

      return managedWindow.chatWindow;
    } catch (e) {
      this.windows.delete(windowId);
      throw e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
    }
  }

  /** initialPrompt 派发：等 iframe bridge 就绪（ready 事件 + 200ms React
   *  挂载余量 / 3s 安全兜底）后发送。openDialog 与复用（retarget）两路径共用。 */
  private dispatchInitialPromptWhenReady(
    managedWindow: ManagedChatWindow,
    initialPrompt: string,
  ): void {
    const chatWin = managedWindow.nativeWindow;
    if (!chatWin) return;
    const bridge = managedWindow.chatWindow;
    let dispatched = false;
    const dispatchPrompt = () => {
      if (dispatched) return;
      dispatched = true;
      try {
        if (bridge) {
          bridge.sendInitialPrompt(initialPrompt);
        }
      } catch (e) { Zotero.debug("[Leadero] initialPrompt dispatch error: " + e); }

    };

    // If iframe bridge is already ready, dispatch immediately
    if ((chatWin as any).__chatBridge?.iframeWin) {
      dispatchPrompt();
    } else {
      // Otherwise wait for the bridge to signal iframe readiness
      managedWindow.safetyTimer = setTimeout(() => {
        chatWin.removeEventListener("leadero-iframe-ready", onReady);
        managedWindow.safetyTimer = null;
        dispatchPrompt();
      }, 3000);
      const onReady = () => {
        chatWin.removeEventListener("leadero-iframe-ready", onReady);
        if (managedWindow.safetyTimer) {
          clearTimeout(managedWindow.safetyTimer);
          managedWindow.safetyTimer = null;
        }
        // Small delay to let React mount and subscribe to events
        managedWindow.readyDelayTimer = setTimeout(() => {
          managedWindow.readyDelayTimer = null;
          dispatchPrompt();
        }, 200);
      };
      chatWin.addEventListener("leadero-iframe-ready", onReady);
    }
  }

  closeChat(windowId: string): void {
    const chatWindow = this.windows.get(windowId);
    if (!chatWindow) return;

    chatWindow.destroy();
    this.windows.delete(windowId);

    if (this.activeWindowId === windowId) {
      this.activeWindowId = null;
    }

  }

  getActiveChat(): ChatWindowBridge | null {
    if (!this.activeWindowId) return null;
    const managedWindow = this.windows.get(this.activeWindowId);
    return managedWindow?.chatWindow || null;
  }

  async switchSession(windowId: string, sessionId: string): Promise<void> {
    const managedWindow = this.windows.get(windowId);
    if (!managedWindow) {
      return;
    }

    managedWindow.sessionId = sessionId;

    // Update the bridge's active session
    if (managedWindow.chatWindow) {
      managedWindow.chatWindow.updateSession(sessionId);
    }

  }

  focusWindow(windowId: string): void {
    const managedWindow = this.windows.get(windowId);
    if (!managedWindow) return;

    this.activeWindowId = windowId;

    if (managedWindow.nativeWindow) {
      try {
        (managedWindow.nativeWindow as any).focus();
      } catch (e) {
        Zotero.debug("[Leadero] Window focus error: " + e);
      }
    }
  }

  closeAll(): void {
    for (const windowId of this.windows.keys()) {
      this.closeChat(windowId);
    }
  }

  findWindowBySession(sessionId: string): ManagedChatWindow | null {
    for (const window of this.windows.values()) {
      if (!window.nativeWindow) continue; // Skip restored-but-not-opened ghosts
      if (window.sessionId === sessionId) {
        return window;
      }
    }
    return null;
  }

  /** Find any currently-open chat window (regardless of session). */
  private findAnyOpenWindow(): ManagedChatWindow | null {
    for (const w of this.windows.values()) {
      if (w.nativeWindow && !(w.nativeWindow as any).closed) return w;
    }
    return null;
  }

  // ==================== Private Methods ====================

  private async openIndependentWindow(managedWindow: ManagedChatWindow): Promise<void> {
    const mainWindow = (Zotero as any).getMainWindow();
    if (!mainWindow) {
      throw new Error("No Zotero window found");
    }

    // openDialog — 用唯一 name 避免 Gecko 同名窗口复用 reload 清除 window 属性
    // (详见 brainHandlers.ts). 即使有 focus+return 保护,程序化调用或
    // 边缘时序仍可能走到这里,唯一 name 是防御性兜底.
    const chatWin = mainWindow.openDialog(
      "chrome://leadero/content/chat/chatWindow.xhtml",
      `leadero-chat-window-${Date.now()}`,
      "chrome,resizable,centerscreen,dialog=false"
    );

    if (!chatWin) {
      throw new Error("Failed to open chat window");
    }

    managedWindow.nativeWindow = chatWin;

    // Create ChatWindowBridge for transport/API (chatWindow.js handles React rendering)
    const bridge = new ChatWindowBridge();
    bridge.initialize(chatWin, managedWindow.sessionId, managedWindow.soulId, undefined, managedWindow.pendingContext, !managedWindow.isNewSession);
    managedWindow.chatWindow = bridge;

    // Clean up Manager state on window close.
    // 注意：不在 Manager 的 beforeunload handler 里 destroy bridge——
    // Gecko openDialog 同名窗口机制会让 unload 事件在新窗口创建过程中同步触发，
    // 此时 destroy 会误杀刚创建的新 bridge，导致 handleIframeMessage 静默丢弃请求
    // → iframe 裸 key。bridge.destroy 由 chatWindow.js 的 onUnload 处理
    // （模块级 _bridge 变量，不会跨窗口混淆）。
    chatWin.addEventListener("beforeunload", () => {
      // Only clean up Manager-side state; do NOT call closeChat()/destroy()
      // (those would tear down the bridge prematurely).
      if (managedWindow.safetyTimer) {
        clearTimeout(managedWindow.safetyTimer);
        managedWindow.safetyTimer = null;
      }
      if (managedWindow.readyDelayTimer) {
        clearTimeout(managedWindow.readyDelayTimer);
        managedWindow.readyDelayTimer = null;
      }
      managedWindow.chatWindow = null;
      managedWindow.nativeWindow = null;
      this.windows.delete(managedWindow.id);
      if (this.activeWindowId === managedWindow.id) {
        this.activeWindowId = null;
      }
    });
  }
}

const chatWindowManager = new ChatWindowManager();

export default chatWindowManager;
export { ChatWindowManager, ManagedChatWindow };
