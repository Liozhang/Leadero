/**
 * Chat Window Manager - Manages independent chat windows
 *
 * Opens chat as independent OS-level windows using nsIWindowMediator.
 * Each window is a real XUL window (chatWindow.xhtml) with native
 * drag, resize, minimize, maximize support.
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
      if (finalSessionId && anyOpen.sessionId !== finalSessionId) {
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
        const chatWin = managedWindow.nativeWindow;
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

      return managedWindow.chatWindow;
    } catch (e) {
      this.windows.delete(windowId);
      throw e instanceof Error ? e : new Error(String(e ?? 'Unknown error'));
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
    // (详见 BrainWindowManager 注释). 即使有 focus+return 保护,程序化调用或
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
