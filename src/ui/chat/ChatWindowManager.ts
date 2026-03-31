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

import { log, logError } from "../../utils/logger";
import { getPref, setPrefDynamic, getPrefDynamic } from "../../utils/prefs";
import type { ChatWindowState, ChatWindowOptions } from "../../types/chat";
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

  /**
   * Initialize the window manager
   */
  async initialize(): Promise<void> {
    if (this.initialized) return;

    // Initialize chat history store
    await chatHistoryStore.initialize();

    this.initialized = true;
    log("ChatWindowManager initialized (independent window mode)");
  }

  /**
   * Open a chat window as an independent OS-level window
   */
  async openChat(options: ChatWindowOptions = {}): Promise<ChatWindow | null> {
    console.log("[Claw ChatWindowManager] openChat called with options:", options);
    log("[ChatWindowManager] openChat called");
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
      await this.openIndependentWindow(managedWindow);

      this.activeWindowId = windowId;
      log(`Chat window opened: ${windowId} (session: ${finalSessionId})`);

      // If initialPrompt provided, send it after window is ready
      if (initialPrompt && managedWindow.chatWindow) {
        await managedWindow.chatWindow.sendMessage(initialPrompt);
      }

      return managedWindow.chatWindow;
    } catch (e) {
      logError("Failed to open chat window:", e);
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

    this.activeWindowId = windowId;

    if (managedWindow.nativeWindow) {
      try {
        (managedWindow.nativeWindow as any).focus();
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
   * Open chat as an independent XUL window
   */
  private async openIndependentWindow(managedWindow: ManagedChatWindow): Promise<void> {
    const wm = Components.classes["@mozilla.org/appshell/window-mediator;1"]
      .getService(Components.interfaces.nsIWindowMediator);

    // Get the main Zotero window as parent
    const mainWindow = wm.getMostRecentWindow("navigator:browser");
    if (!mainWindow) {
      throw new Error("No Zotero window found");
    }

    // Open independent window as pure HTML (not XUL)
    // Use window.open instead of openDialog to avoid XUL document flattening
    log("[ChatWindowManager] Opening chat window with window.open...");
    const chatWin = mainWindow.open(
      "chrome://zoteroclaw/content/chat/chatWindow.html",
      "zoteroclaw-chat-window",
      "chrome=yes,centerscreen,resizable,width=800,height=600"
    );

    if (!chatWin) {
      throw new Error("Failed to open chat window");
    }

    log("[ChatWindowManager] Chat window opened, waiting for load...");
    managedWindow.nativeWindow = chatWin;

    // Wait for the window to finish loading
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => {
        log("[ChatWindowManager] Window load timeout, proceeding anyway");
        resolve();
      }, 5000); // 5 second timeout

      if (chatWin.document.readyState === "complete") {
        log("[ChatWindowManager] Window already loaded");
        clearTimeout(timeout);
        resolve();
      } else {
        log("[ChatWindowManager] Waiting for window load event...");
        chatWin.addEventListener("load", () => {
          log("[ChatWindowManager] Window load event fired");
          clearTimeout(timeout);
          resolve();
        }, { once: true });
      }
    });

    log("[ChatWindowManager] Window loaded, initializing ChatWindow...");

    // Create ChatWindow and initialize using the existing XUL window
    const chatWindow = new ChatWindow(managedWindow.id, managedWindow.sessionId, managedWindow.soulId);
    chatWindow.state = managedWindow.state;
    managedWindow.chatWindow = chatWindow;

    // ChatWindow.initialize() handles: find container, inject HTML, cache DOM, bind events, load sessions
    await chatWindow.initialize(chatWin);

    // Listen for window close to clean up
    chatWin.addEventListener("beforeunload", () => {
      this.closeChat(managedWindow.id);
    });

    log(`Independent chat window opened (session: ${managedWindow.sessionId})`);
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
}

// Singleton instance
const chatWindowManager = new ChatWindowManager();

export default chatWindowManager;
export { ChatWindowManager, ManagedChatWindow };
