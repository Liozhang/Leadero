/**
 * Chat Window Manager - Manages independent chat windows
 *
 * Provides a dual-layer architecture:
 * 1. Independent windows using nsIWindowMediator.openWindow()
 * 2. Tab fallback using Zotero's native tab system when windows aren't available
 */

// Declare Components for TypeScript
declare const Components: {
  classes: any;
  interfaces: any;
};

import { log, logError } from "../../utils/logger";
import { getPref, setPref, setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import type { ChatSession, ChatWindowState, ChatWindowOptions } from "../../types/chat";
import chatHistoryStore from "../../core/memory/ChatHistoryStore";
import ChatWindow from "./ChatWindow";

/**
 * Chat window instance wrapper
 */
class ManagedChatWindow {
  id: string;
  nativeWindow: Window | null = null;
  sessionId: string;
  soulId: string;
  state: ChatWindowState;
  chatWindow: ChatWindow | null = null;

  constructor(id: string, sessionId: string, soulId: string) {
    this.id = id;
    this.sessionId = sessionId;
    this.soulId = soulId;
    this.state = {
      windowId: id,
      sessionId,
      soulId,
      bounds: {
        x: getPref("chat.window.defaultX") as number || 100,
        y: getPref("chat.window.defaultY") as number || 100,
        width: getPref("chat.window.defaultWidth") as number || 800,
        height: getPref("chat.window.defaultHeight") as number || 600,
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
        // Window may already be closed
      }
      this.nativeWindow = null;
    }
  }
}

/**
 * Chat window manager
 */
class ChatWindowManager {
  private windows: Map<string, ManagedChatWindow> = new Map();
  private activeWindowId: string | null = null;
  private initialized = false;
  private fallbackMode = false;

  /**
   * Initialize the window manager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Initialize chat history store
    await chatHistoryStore.initialize();

    // Try to detect if independent windows are available
    this.fallbackMode = !(await this.canOpenIndependentWindow());

    if (this.fallbackMode) {
      log("ChatWindowManager: Using tab fallback mode");
    } else {
      log("ChatWindowManager: Independent window mode available");
    }

    this.initialized = true;
  }

  /**
   * Open a chat window
   */
  async openChat(options: ChatWindowOptions = {}): Promise<ChatWindow | null> {
    const { sessionId, soulId, context, initialPrompt } = options;

    // Get or create session
    let finalSessionId = sessionId;
    if (!finalSessionId) {
      const activeSoulId = soulId || getPref("soul.active") as string || "default";
      const session = await chatHistoryStore.createSession(activeSoulId, undefined, context);
      finalSessionId = session.id;
    }

    // Check if window already exists for this session
    const existingWindow = this.findWindowBySession(finalSessionId);
    if (existingWindow) {
      this.focusWindow(existingWindow.id);
      return existingWindow.chatWindow;
    }

    // Create new window
    const windowId = `chat-window-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const managedWindow = new ManagedChatWindow(
      windowId,
      finalSessionId,
      soulId || getPref("soul.active") as string || "default"
    );

    this.windows.set(windowId, managedWindow);

    try {
      if (this.fallbackMode) {
        await this.openTabFallback(managedWindow);
      } else {
        await this.openIndependentWindow(managedWindow);
      }

      this.activeWindowId = windowId;
      log(`Chat window opened: ${windowId} (session: ${finalSessionId})`);

      // If initialPrompt provided, send it after window is ready
      if (initialPrompt && managedWindow.chatWindow) {
        await managedWindow.chatWindow.sendMessage(initialPrompt);
      }

      return managedWindow.chatWindow;
    } catch (e) {
      logError("Failed to open chat window:", e);

      // Clean up on failure
      this.windows.delete(windowId);
      throw e;
    }
  }

  /**
   * Close a chat window
   */
  closeChat(windowId: string): void {
    const chatWindow = this.windows.get(windowId);
    if (!chatWindow) return;

    chatWindow.destroy();
    this.windows.delete(windowId);

    if (this.activeWindowId === windowId) {
      this.activeWindowId = null;
    }

    log(`Chat window closed: ${windowId}`);
  }

  /**
   * Get the active chat window
   */
  getActiveChat(): ChatWindow | null {
    if (!this.activeWindowId) return null;
    const managedWindow = this.windows.get(this.activeWindowId);
    return managedWindow?.chatWindow || null;
  }

  /**
   * Switch to a different session
   */
  async switchSession(windowId: string, sessionId: string): Promise<void> {
    const managedWindow = this.windows.get(windowId);
    if (!managedWindow) {
      logError(`Cannot switch session: window not found (${windowId})`);
      return;
    }

    managedWindow.sessionId = sessionId;

    // Load the new session in the chat window
    if (managedWindow.chatWindow) {
      await managedWindow.chatWindow.loadSession(sessionId);
    }

    log(`Switched to session: ${sessionId} in window ${windowId}`);
  }

  /**
   * Focus a chat window
   */
  focusWindow(windowId: string): void {
    const managedWindow = this.windows.get(windowId);
    if (!managedWindow) return;

    // Set active window ID even if there's no native window (fallback mode)
    this.activeWindowId = windowId;

    if (managedWindow.nativeWindow) {
      try {
        managedWindow.nativeWindow.focus();
      } catch (e) {
        logError("Failed to focus window:", e);
      }
    }
  }

  /**
   * Save window states to preferences
   */
  saveWindowState(): void {
    const states: ChatWindowState[] = [];

    for (const window of this.windows.values()) {
      states.push(window.state);
    }

    setPrefDynamic("chat.windowStates", JSON.stringify(states));

    // Save active window ID
    if (this.activeWindowId) {
      setPrefDynamic("chat.activeWindow", this.activeWindowId);
    }

    log(`Saved ${states.length} window states`);
  }

  /**
   * Restore window states from preferences
   */
  async restoreWindowState(): Promise<void> {
    const statesJson = getPrefDynamic("chat.windowStates") as string;
    if (!statesJson) return;

    try {
      const states: ChatWindowState[] = JSON.parse(statesJson);
      const activeWindowId = getPrefDynamic("chat.activeWindow") as string;

      log(`Restoring ${states.length} window states...`);

      // Restore windows (but don't auto-open them, just save the states)
      for (const state of states) {
        const managedWindow = new ManagedChatWindow(state.windowId, state.sessionId, state.soulId);
        managedWindow.state = state;
        this.windows.set(state.windowId, managedWindow);
      }

      this.activeWindowId = activeWindowId || null;

      log(`Window states restored (windows not auto-opened)`);
    } catch (e) {
      logError("Failed to restore window states:", e);
    }
  }

  /**
   * Get all window states
   */
  getAllWindowStates(): ChatWindowState[] {
    const states: ChatWindowState[] = [];
    for (const window of this.windows.values()) {
      states.push(window.state);
    }
    return states;
  }

  /**
   * Close all windows
   */
  closeAll(): void {
    for (const windowId of this.windows.keys()) {
      this.closeChat(windowId);
    }
    log("All chat windows closed");
  }

  /**
   * Get window by session ID
   */
  findWindowBySession(sessionId: string): ManagedChatWindow | null {
    for (const window of this.windows.values()) {
      if (window.sessionId === sessionId) {
        return window;
      }
    }
    return null;
  }

  // ==================== Private Methods ====================

  /**
   * Check if independent windows can be opened
   */
  private async canOpenIndependentWindow(): Promise<boolean> {
    try {
      // Check if nsIWindowMediator is available
      const windowMediator = Components.classes?.["@mozilla.org/appshell/window-mediator;1"];
      return !!windowMediator;
    } catch (e) {
      return false;
    }
  }

  /**
   * Open an independent window using nsIWindowMediator
   */
  private async openIndependentWindow(managedWindow: ManagedChatWindow): Promise<void> {
    try {
      const windowMediator = (Components.classes as any)[
        "@mozilla.org/appshell/window-mediator;1"
      ].getService(Components.interfaces.nsIWindowMediator);

      const browserWindow = windowMediator.getMostRecentWindow("navigator:browser");
      if (!browserWindow) {
        throw new Error("No browser window found");
      }

      // Window features
      const features = [
        "chrome",
        "dialog=no",
        "all",
        "resizable",
        "centerscreen",
        `width=${managedWindow.state.bounds.width}`,
        `height=${managedWindow.state.bounds.height}`,
      ].join(",");

      const url = "chrome://zoteroclaw/content/chat/chatWindow.xhtml";

      // Open the window
      const newWindow = browserWindow.openDialog(
        url,
        `zoteroclaw-chat-${managedWindow.id}`,
        features,
        {
          windowManager: this,
          windowId: managedWindow.id,
          sessionId: managedWindow.sessionId,
          soulId: managedWindow.soulId,
        }
      );

      if (!newWindow) {
        throw new Error("openDialog returned null");
      }

      managedWindow.nativeWindow = newWindow;

      // Wait for window to load
      await new Promise((resolve) => {
        if (newWindow.document.readyState === "complete") {
          resolve(void 0);
        } else {
          newWindow.addEventListener("load", () => resolve(void 0), { once: true });
        }
      });

      // Create and initialize ChatWindow component
      const chatWindow = new ChatWindow(managedWindow.id, managedWindow.sessionId, managedWindow.soulId);
      chatWindow.state = managedWindow.state;
      await chatWindow.initialize(newWindow);
      managedWindow.chatWindow = chatWindow;

    } catch (e) {
      logError("Failed to open independent window, falling back to tabs:", e);
      this.fallbackMode = true;
      await this.openTabFallback(managedWindow);
    }
  }

  /**
   * Open a tab as fallback when windows aren't available
   */
  private async openTabFallback(managedWindow: ManagedChatWindow): Promise<void> {
    // In fallback mode, we'll use the existing ItemPane section
    // This is a simplified version - the full implementation would integrate
    // with the existing chat panel system

    log(`Opening chat in tab fallback mode for session: ${managedWindow.sessionId}`);

    // Create ChatWindow component without native window
    const chatWindow = new ChatWindow(managedWindow.id, managedWindow.sessionId, managedWindow.soulId);
    chatWindow.state = managedWindow.state;
    managedWindow.chatWindow = chatWindow;

    // The chat window will be embedded in the ItemPane section
    // This is handled by the existing chat panel registration
  }

  /**
   * Handle window close event
   */
  onWindowClose(windowId: string): void {
    this.closeChat(windowId);
  }

  /**
   * Handle window move/resize events
   */
  onWindowMove(windowId: string, bounds: { x: number; y: number; width: number; height: number }): void {
    const managedWindow = this.windows.get(windowId);
    if (managedWindow) {
      managedWindow.state.bounds = bounds;
    }
  }

  /**
   * Get default window bounds
   */
  private getDefaultBounds(): { x: number; y: number; width: number; height: number } {
    return {
      x: getPref("chat.window.defaultX") as number || 100,
      y: getPref("chat.window.defaultY") as number || 100,
      width: getPref("chat.window.defaultWidth") as number || 800,
      height: getPref("chat.window.defaultHeight") as number || 600,
    };
  }
}

// Singleton instance
const chatWindowManager = new ChatWindowManager();

export default chatWindowManager;
export { ChatWindowManager, ManagedChatWindow };
