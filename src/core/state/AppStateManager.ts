/**
 * AppStateManager - Singleton State Manager for Leadero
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
// Service Registry
// ============================================================================

type ServiceStatus = "healthy" | "degraded" | "failed";

/** Services whose failure should block plugin initialization */
const CRITICAL_SERVICES = new Set([
  "MemoryManager",
  "ChatHistoryStore",
  "SoulManager",
]);

// ============================================================================
// ============================================================================

class AppStateManager {
  private static instance: AppStateManager | null = null;

  readonly app: Store<AppState>;

  /** Service name → current status */
  private serviceStatuses = new Map<string, ServiceStatus>();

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
  // Service Registry
  // ========================================================================

  /**
   * Register a service with "healthy" status by default.
   * Call during startup before initialization begins.
   */
  registerService(name: string): void {
    if (!this.serviceStatuses.has(name)) {
      this.serviceStatuses.set(name, "healthy");
    }
  }

  /** Update the status of a named service. */
  setServiceStatus(name: string, status: ServiceStatus): void {
    this.serviceStatuses.set(name, status);
  }

  /** Get the current status, or undefined if never registered. */
  getServiceStatus(name: string): ServiceStatus | undefined {
    return this.serviceStatuses.get(name);
  }

  /** Return all services currently in "failed" state. */
  getFailedServices(): string[] {
    const failed: string[] = [];
    for (const [name, status] of this.serviceStatuses) {
      if (status === "failed") failed.push(name);
    }
    return failed;
  }

  /** True when every CRITICAL service is NOT "failed". */
  isCriticalReady(): boolean {
    for (const name of CRITICAL_SERVICES) {
      if (this.serviceStatuses.get(name) === "failed") return false;
    }
    return true;
  }

  /** Check whether a specific service is available for use. */
  isServiceReady(name: string): boolean {
    const status = this.serviceStatuses.get(name);
    return status === "healthy" || status === "degraded";
  }

  // ========================================================================
  // General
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
export type { AppState, AIState, ChatState, UIState, ProgressState, ConfigState, ServiceStatus };
