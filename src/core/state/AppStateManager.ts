/**
 * AppStateManager - Singleton State Manager for Zotero Claw
 *
 * Provides a centralized state management system with:
 * - Single source of truth for application state
 * - Type-safe state access
 * - Convenience methods for common operations
 * - Automatic persistence
 *
 * @module core/state/AppStateManager
 */

import { createStore, Store, clearState, clearAllState } from "./AppState";
import type { AppState, AIState, ChatState, UIState, ProgressState, ConfigState } from "./AppState";
import { defaultState } from "./AppState";
import { log, logError } from "../../utils/logger";

// ============================================================================
// AppStateManager Class
// ============================================================================

class AppStateManager {
  private static instance: AppStateManager | null = null;

  /**
   * Main application store
   */
  readonly app: Store<AppState>;

  private constructor() {
    // Create the main store with persistence
    this.app = createStore<AppState>(
      defaultState,
      "main", // Persist key
      ({ newState, oldState }) => {
        // Log state changes in debug mode
        if (newState.config.debugMode) {
          log(`AppState changed:`, { oldState, newState });
        }
      }
    );
  }

  /**
   * Get the singleton instance
   */
  static getInstance(): AppStateManager {
    if (!this.instance) {
      this.instance = new AppStateManager();
    }
    return this.instance;
  }

  // ========================================================================
  // AI State Convenience Methods
  // ========================================================================

  /**
   * Get current AI provider ID
   */
  getAIProvider(): string {
    return this.app.getState().ai.currentProvider;
  }

  /**
   * Set current AI provider
   */
  setAIProvider(providerId: string): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, currentProvider: providerId },
    }));
  }

  /**
   * Get current Soul ID
   */
  getCurrentSoul(): string {
    return this.app.getState().ai.currentSoul;
  }

  /**
   * Set current Soul
   */
  setCurrentSoul(soulId: string): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, currentSoul: soulId },
    }));
  }

  /**
   * Check if AI is currently streaming
   */
  isAIStreaming(): boolean {
    return this.app.getState().ai.isStreaming;
  }

  /**
   * Set AI streaming state
   */
  setAIStreaming(isStreaming: boolean): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, isStreaming },
    }));
  }

  /**
   * Set current request ID
   */
  setCurrentRequest(requestId: string | null): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, currentRequest: requestId },
    }));
  }

  // ========================================================================
  // Chat State Convenience Methods
  // ========================================================================

  /**
   * Get current session ID
   */
  getCurrentSessionId(): string | null {
    return this.app.getState().chat.currentSessionId;
  }

  /**
   * Set current session
   */
  setCurrentSession(sessionId: string | null): void {
    this.app.setState((state) => ({
      ...state,
      chat: { ...state.chat, currentSessionId: sessionId },
    }));
  }

  /**
   * Add a new session to the list
   */
  addSession(session: {
    id: string;
    soulId: string;
    title: string;
    pinned?: boolean;
  }): void {
    this.app.setState((state) => {
      const newSession = {
        id: session.id,
        soulId: session.soulId,
        title: session.title,
        pinned: session.pinned || false,
        createdAt: Date.now(),
        updatedAt: Date.now(),
      };

      // Add to front of list
      const sessions = [newSession, ...state.chat.sessions];

      return {
        ...state,
        chat: {
          ...state.chat,
          sessions,
          messageCount: state.chat.messageCount + 1,
        },
      };
    });
  }

  /**
   * Update a session
   */
  updateSession(
    sessionId: string,
    updates: {
      title?: string;
      pinned?: boolean;
    }
  ): void {
    this.app.setState((state) => {
      const sessions = state.chat.sessions.map((s) =>
        s.id === sessionId
          ? { ...s, ...updates, updatedAt: Date.now() }
          : s
      );

      return {
        ...state,
        chat: { ...state.chat, sessions },
      };
    });
  }

  /**
   * Remove a session
   */
  removeSession(sessionId: string): void {
    this.app.setState((state) => {
      const sessions = state.chat.sessions.filter((s) => s.id !== sessionId);

      return {
        ...state,
        chat: {
          ...state.chat,
          sessions,
          currentSessionId:
            state.chat.currentSessionId === sessionId
              ? null
              : state.chat.currentSessionId,
        },
      };
    });
  }

  /**
   * Get all sessions
   */
  getSessions(): AppState["chat"]["sessions"] {
    return this.app.getState().chat.sessions;
  }

  // ========================================================================
  // UI State Convenience Methods
  // ========================================================================

  /**
   * Get current active panel
   */
  getActivePanel(): AppState["ui"]["activePanel"] {
    return this.app.getState().ui.activePanel;
  }

  /**
   * Set active panel
   */
  setActivePanel(panel: AppState["ui"]["activePanel"]): void {
    this.app.setState((state) => ({
      ...state,
      ui: { ...state.ui, activePanel: panel },
    }));
  }

  /**
   * Toggle sidebar visibility
   */
  toggleSidebar(): void {
    this.app.setState((state) => ({
      ...state,
      ui: { ...state.ui, sidebarVisible: !state.ui.sidebarVisible },
    }));
  }

  /**
   * Set sidebar width
   */
  setSidebarWidth(width: number): void {
    this.app.setState((state) => ({
      ...state,
      ui: { ...state.ui, sidebarWidth: width },
    }));
  }

  /**
   * Add active window
   */
  addActiveWindow(windowId: string): void {
    this.app.setState((state) => ({
      ...state,
      ui: {
        ...state.ui,
        activeWindows: [...state.ui.activeWindows, windowId],
      },
    }));
  }

  /**
   * Remove active window
   */
  removeActiveWindow(windowId: string): void {
    this.app.setState((state) => ({
      ...state,
      ui: {
        ...state.ui,
        activeWindows: state.ui.activeWindows.filter((id) => id !== windowId),
      },
    }));
  }

  // ========================================================================
  // Progress State Convenience Methods
  // ========================================================================

  /**
   * Add an active operation
   */
  addActiveOperation(operationId: string): void {
    this.app.setState((state) => ({
      ...state,
      progress: {
        ...state.progress,
        activeOperations: [...state.progress.activeOperations, operationId],
      },
    }));
  }

  /**
   * Remove an active operation
   */
  removeActiveOperation(operationId: string): void {
    this.app.setState((state) => ({
      ...state,
      progress: {
        ...state.progress,
        activeOperations: state.progress.activeOperations.filter(
          (id) => id !== operationId
        ),
      },
    }));
  }

  /**
   * Check if any operations are active
   */
  hasActiveOperations(): boolean {
    return this.app.getState().progress.activeOperations.length > 0;
  }

  // ========================================================================
  // Config State Convenience Methods
  // ========================================================================

  /**
   * Set auto-save preference
   */
  setAutoSave(enabled: boolean): void {
    this.app.setState((state) => ({
      ...state,
      config: { ...state.config, autoSave: enabled },
    }));
  }

  /**
   * Set debug mode
   */
  setDebugMode(enabled: boolean): void {
    this.app.setState((state) => ({
      ...state,
      config: { ...state.config, debugMode: enabled },
    }));
  }

  /**
   * Set theme
   */
  setTheme(theme: AppState["config"]["theme"]): void {
    this.app.setState((state) => ({
      ...state,
      config: { ...state.config, theme },
    }));
  }

  // ========================================================================
  // State Management Utilities
  // ========================================================================

  /**
   * Reset all state to defaults
   */
  reset(): void {
    // We need to access the internal setState, so we'll use the store directly
    const currentState = this.app.getState();
    this.app.setState(() => defaultState);
    log("AppState reset to defaults");
  }

  /**
   * Clear persisted state (requires restart)
   */
  clearPersistence(): void {
    clearState("main");
    log("AppState persistence cleared");
  }

  /**
   * Get full state snapshot (for debugging)
   */
  getSnapshot(): AppState {
    return { ...this.app.getState() };
  }

  /**
   * Subscribe to state changes
   */
  subscribe(
    listener: (state: AppState) => void
  ): () => void {
    return this.app.subscribe(listener);
  }

  /**
   * Subscribe to AI state changes
   */
  subscribeAI(
    listener: (aiState: AIState) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai,
      listener
    );
  }

  /**
   * Subscribe to chat state changes
   */
  subscribeChat(
    listener: (chatState: ChatState) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.chat,
      listener
    );
  }

  /**
   * Subscribe to UI state changes
   */
  subscribeUI(
    listener: (uiState: UIState) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ui,
      listener
    );
  }

  /**
   * Subscribe to streaming state changes
   */
  subscribeStreaming(
    listener: (isStreaming: boolean) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai.isStreaming,
      listener
    );
  }

  /**
   * Subscribe to Soul changes
   */
  subscribeSoul(
    listener: (soulId: string) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai.currentSoul,
      listener
    );
  }

  /**
   * Subscribe to provider changes
   */
  subscribeProvider(
    listener: (providerId: string) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai.currentProvider,
      listener
    );
  }
}

// ============================================================================
// Export Singleton Instance
// ============================================================================

export default AppStateManager.getInstance();
export type { AppState, AIState, ChatState, UIState, ProgressState, ConfigState };
