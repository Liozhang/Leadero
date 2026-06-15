/**
 * Chat Window Manager - Manages independent chat windows
 *
 * Opens chat as independent OS-level windows using nsIWindowMediator.
 * Each window is a real XUL window (chatWindow.xhtml) with native
 * drag, resize, minimize, maximize support.
 */

// Declare Components for TypeScript
declare const Components: {
  classes: any;
  interfaces: any;
};

import { getPref, setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import type { ChatWindowState, ChatWindowOptions } from "../../types/chat";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import appStateManager from "../../core/state/AppStateManager";
import { ChatWindowBridge } from "./ChatWindowBridge";

class ManagedChatWindow {
  id: string;
  nativeWindow: Window | null = null;
  sessionId: string;
  soulId: string;
  state: ChatWindowState;
  chatWindow: ChatWindowBridge | null = null;
  /** Context to pass when session is lazily created in DB. */
  pendingContext?: Record<string, any>;
  /** True if session was created in memory and not yet persisted. */
  isNewSession = false;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
    this.state = {
      windowId: id,
      sessionId,
      soulId,
      bounds: {
        x: (getPref("chat.window.defaultX") as number) ?? 100,
        y: (getPref("chat.window.defaultY") as number) ?? 100,
        width: (getPref("chat.window.defaultWidth") as number) ?? 800,
        height: (getPref("chat.window.defaultHeight") as number) ?? 600,
      },
      state: "normal",
    };
  }

  destroy(): void {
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
        const { itemId, selectedItems, selectedText, ...generic } = ctx;
        pendingContext = Object.keys(generic).length > 0 ? generic : undefined;
      }
    }

    // Check if window already exists for this session
    const existingWindow = this.findWindowBySession(finalSessionId);
    if (existingWindow) {
      this.focusWindow(existingWindow.id);
      return existingWindow.chatWindow;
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
          let safetyTimer: ReturnType<typeof setTimeout> | null = null;
          const onReady = () => {
            chatWin.removeEventListener("leadero-iframe-ready", onReady);
            if (safetyTimer) clearTimeout(safetyTimer);
            // Small delay to let React mount and subscribe to events
            setTimeout(dispatchPrompt, 200);
          };
          chatWin.addEventListener("leadero-iframe-ready", onReady);
          // Safety timeout: dispatch anyway after 3s to avoid hanging
          safetyTimer = setTimeout(() => {
            chatWin.removeEventListener("leadero-iframe-ready", onReady);
            dispatchPrompt();
          }, 3000);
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

  saveWindowState(): void {
    const states: ChatWindowState[] = [];

    for (const window of this.windows.values()) {
      states.push(window.state);
    }

    setPrefDynamic("chat.windowStates", JSON.stringify(states));

    if (this.activeWindowId) {
      setPrefDynamic("chat.activeWindow", this.activeWindowId);
    }

  }

  async restoreWindowState(): Promise<void> {
    const statesJson = getPrefDynamic("chat.windowStates") as string;
    if (!statesJson) return;

    try {
      const states: ChatWindowState[] = JSON.parse(statesJson);
      const activeWindowId = getPrefDynamic("chat.activeWindow") as string;


      // Restore windows (but don't auto-open them, just save the states)
      for (const state of states) {
        const managedWindow = new ManagedChatWindow(state.windowId, state.sessionId, state.soulId || "default");
        managedWindow.state = state;
        this.windows.set(state.windowId, managedWindow);
      }

      this.activeWindowId = activeWindowId || null;

    } catch (e) {
      Zotero.debug("[Leadero] Window state restore error: " + e);
    }
  }

  getAllWindowStates(): ChatWindowState[] {
    const states: ChatWindowState[] = [];
    for (const window of this.windows.values()) {
      if (!window.nativeWindow) continue; // Skip restored-but-not-opened ghosts
      states.push(window.state);
    }
    return states;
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

  // ==================== Private Methods ====================

  private async openIndependentWindow(managedWindow: ManagedChatWindow): Promise<void> {
    const mainWindow = (Zotero as any).getMainWindow();
    if (!mainWindow) {
      throw new Error("No Zotero window found");
    }

    // openDialog — no window.arguments needed
    const chatWin = mainWindow.openDialog(
      "chrome://leadero/content/chat/chatWindow.xhtml",
      "leadero-chat-window",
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

    // Listen for window close to clean up
    chatWin.addEventListener("beforeunload", () => {
      this.closeChat(managedWindow.id);
    });
  }

  onWindowClose(windowId: string): void {
    this.closeChat(windowId);
  }

  onWindowMove(windowId: string, bounds: { x: number; y: number; width: number; height: number }): void {
    const managedWindow = this.windows.get(windowId);
    if (managedWindow) {
      managedWindow.state.bounds = bounds;
    }
  }
}

const chatWindowManager = new ChatWindowManager();

export default chatWindowManager;
export { ChatWindowManager, ManagedChatWindow };
