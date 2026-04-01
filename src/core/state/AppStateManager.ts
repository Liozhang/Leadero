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

// ============================================================================
// ============================================================================

class AppStateManager {
  private static instance: AppStateManager | null = null;

  readonly app: Store<AppState>;

  private constructor() {
    // Create the main store with persistence
    this.app = createStore<AppState>(
      defaultState,
      "main", // Persist key
      ({ newState, oldState }) => {
        // Log state changes in debug mode
        if (newState.config.debugMode) {
        }
      }
    );
  }

  static getInstance(): AppStateManager {
    if (!this.instance) {
      this.instance = new AppStateManager();
    }
    return this.instance;
  }

  // ========================================================================
  // ========================================================================

  getAIProvider(): string {
    return this.app.getState().ai.currentProvider;
  }

  setAIProvider(providerId: string): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, currentProvider: providerId },
    }));
  }

  getCurrentSoul(): string {
    return this.app.getState().ai.currentSoul;
  }

  setCurrentSoul(soulId: string): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, currentSoul: soulId },
    }));
  }

  isAIStreaming(): boolean {
    return this.app.getState().ai.isStreaming;
  }

  setAIStreaming(isStreaming: boolean): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, isStreaming },
    }));
  }

  setCurrentRequest(requestId: string | null): void {
    this.app.setState((state) => ({
      ...state,
      ai: { ...state.ai, currentRequest: requestId },
    }));
  }

  // ========================================================================
  // Chat State Convenience Methods
  // ========================================================================

  getCurrentSessionId(): string | null {
    return this.app.getState().chat.currentSessionId;
  }

  setCurrentSession(sessionId: string | null): void {
    this.app.setState((state) => ({
      ...state,
      chat: { ...state.chat, currentSessionId: sessionId },
    }));
  }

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

  getSessions(): AppState["chat"]["sessions"] {
    return this.app.getState().chat.sessions;
  }

  // ========================================================================
  // ========================================================================

  getActivePanel(): AppState["ui"]["activePanel"] {
    return this.app.getState().ui.activePanel;
  }

  setActivePanel(panel: AppState["ui"]["activePanel"]): void {
    this.app.setState((state) => ({
      ...state,
      ui: { ...state.ui, activePanel: panel },
    }));
  }

  toggleSidebar(): void {
    this.app.setState((state) => ({
      ...state,
      ui: { ...state.ui, sidebarVisible: !state.ui.sidebarVisible },
    }));
  }

  setSidebarWidth(width: number): void {
    this.app.setState((state) => ({
      ...state,
      ui: { ...state.ui, sidebarWidth: width },
    }));
  }

  addActiveWindow(windowId: string): void {
    this.app.setState((state) => ({
      ...state,
      ui: {
        ...state.ui,
        activeWindows: [...state.ui.activeWindows, windowId],
      },
    }));
  }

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

  addActiveOperation(operationId: string): void {
    this.app.setState((state) => ({
      ...state,
      progress: {
        ...state.progress,
        activeOperations: [...state.progress.activeOperations, operationId],
      },
    }));
  }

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

  hasActiveOperations(): boolean {
    return this.app.getState().progress.activeOperations.length > 0;
  }

  // ========================================================================
  // Config State Convenience Methods
  // ========================================================================

  setAutoSave(enabled: boolean): void {
    this.app.setState((state) => ({
      ...state,
      config: { ...state.config, autoSave: enabled },
    }));
  }

  setDebugMode(enabled: boolean): void {
    this.app.setState((state) => ({
      ...state,
      config: { ...state.config, debugMode: enabled },
    }));
  }

  setTheme(theme: AppState["config"]["theme"]): void {
    this.app.setState((state) => ({
      ...state,
      config: { ...state.config, theme },
    }));
  }

  // ========================================================================
  // ========================================================================

  reset(): void {
    // We need to access the internal setState, so we'll use the store directly
    const currentState = this.app.getState();
    this.app.setState(() => defaultState);
  }

  clearPersistence(): void {
    clearState("main");
  }

  getSnapshot(): AppState {
    return { ...this.app.getState() };
  }

  subscribe(
    listener: (state: AppState) => void
  ): () => void {
    return this.app.subscribe(listener);
  }

  subscribeAI(
    listener: (aiState: AIState) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai,
      listener
    );
  }

  subscribeChat(
    listener: (chatState: ChatState) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.chat,
      listener
    );
  }

  subscribeUI(
    listener: (uiState: UIState) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ui,
      listener
    );
  }

  subscribeStreaming(
    listener: (isStreaming: boolean) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai.isStreaming,
      listener
    );
  }

  subscribeSoul(
    listener: (soulId: string) => void
  ): () => void {
    return this.app.subscribeSelector(
      (state) => state.ai.currentSoul,
      listener
    );
  }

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
// ============================================================================

export default AppStateManager.getInstance();
export type { AppState, AIState, ChatState, UIState, ProgressState, ConfigState };
