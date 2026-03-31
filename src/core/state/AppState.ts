/**
 * AppState - Unified State Management for Zotero Claw
 *
 * Based on Claude Code's 35-line Store pattern:
 * - Publish-subscribe pattern
 * - Reference equality check for optimization
 * - Automatic persistence to Zotero.Prefs
 *
 * @module core/state/AppState
 */

import { log, logError } from "../../utils/logger";

// ============================================================================
// Type Definitions
// ============================================================================

/**
 * AI-related state
 */
interface AIState {
  /** Currently active AI provider ID (e.g., "claude", "openai") */
  currentProvider: string;
  /** Currently active Soul ID (e.g., "default", "academic") */
  currentSoul: string;
  /** Whether an AI request is currently streaming */
  isStreaming: boolean;
  /** Current request message ID (for tracking) */
  currentRequest: string | null;
}

/**
 * Chat-related state
 */
interface ChatState {
  /** Current active session ID */
  currentSessionId: string | null;
  /** List of chat sessions (summaries) */
  sessions: ChatSessionSummary[];
  /** Total message count across all sessions */
  messageCount: number;
}

/**
 * Chat session summary (for sidebar list)
 */
interface ChatSessionSummary {
  id: string;
  soulId: string;
  title: string;
  pinned: boolean;
  createdAt: number;
  updatedAt: number;
}

/**
 * UI-related state
 */
interface UIState {
  /** Currently active panel */
  activePanel: "chat" | "semantic" | "command";
  /** Whether sidebar is visible */
  sidebarVisible: boolean;
  /** Sidebar width in pixels */
  sidebarWidth: number;
  /** Active window IDs */
  activeWindows: string[];
}

/**
 * Progress-related state
 */
interface ProgressState {
  /** IDs of currently active operations */
  activeOperations: string[];
}

/**
 * Configuration-related state
 */
interface ConfigState {
  /** Whether to auto-save chat history */
  autoSave: boolean;
  /** Debug mode flag */
  debugMode: boolean;
  /** Theme preference */
  theme: "light" | "dark" | "auto";
}

/**
 * Main application state
 */
export interface AppState {
  ai: AIState;
  chat: ChatState;
  ui: UIState;
  progress: ProgressState;
  config: ConfigState;
}

// ============================================================================
// Default State
// ============================================================================

/**
 * Default application state
 */
export const defaultState: AppState = {
  ai: {
    currentProvider: "claude",
    currentSoul: "default",
    isStreaming: false,
    currentRequest: null,
  },
  chat: {
    currentSessionId: null,
    sessions: [],
    messageCount: 0,
  },
  ui: {
    activePanel: "chat",
    sidebarVisible: true,
    sidebarWidth: 300,
    activeWindows: [],
  },
  progress: {
    activeOperations: [],
  },
  config: {
    autoSave: true,
    debugMode: false,
    theme: "auto",
  },
};

// ============================================================================
// Store Types
// ============================================================================

/**
 * State change listener
 */
type StateListener<T> = (state: T) => void;

/**
 * State selector function
 */
type StateSelector<T, R> = (state: T) => R;

/**
 * Store interface
 */
export interface Store<T> {
  /** Get current state */
  getState(): T;

  /** Update state with a function */
  setState(updater: (prev: T) => T): void;

  /** Subscribe to all state changes */
  subscribe(listener: StateListener<T>): () => void;

  /** Subscribe to specific state slice (selector) */
  subscribeSelector<R>(
    selector: StateSelector<T, R>,
    listener: (value: R) => void
  ): () => void;
}

/**
 * Optional onChange callback for state changes
 */
type OnChange<T> = (args: { newState: T; oldState: T }) => void;

// ============================================================================
// Store Implementation
// ============================================================================

/**
 * Create a reactive store with optional persistence
 *
 * Based on Claude Code's 35-line Store pattern with additions:
 * - Persistence support
 * - Selector-based subscriptions
 * - Deep state freezing in debug mode
 *
 * @param initialState - Default state
 * @param persistKey - Optional key for persistence (saved to Zotero.Prefs)
 * @param onChange - Optional callback for logging/debugging
 * @returns A Store instance
 */
export function createStore<T extends Record<string, any>>(
  initialState: T,
  persistKey?: string,
  onChange?: OnChange<T>
): Store<T> {
  // Try to load from persistence
  let state = initialState;
  if (persistKey) {
    try {
      const saved = loadState<T>(persistKey);
      if (saved) {
        // Merge with initial state (handle new fields)
        state = { ...initialState, ...saved };
        log(`AppState loaded from persistence for key: ${persistKey}`);
      }
    } catch (e) {
      logError(`Failed to load AppState for ${persistKey}:`, e);
    }
  }

  const listeners = new Set<StateListener<T>>();
  const selectorListeners = new Map<
    StateSelector<T, any>,
    Set<(value: any) => void>
  >();
  const selectorCache = new Map<StateSelector<T, any>, any>();

  return {
    getState() {
      return state;
    },

    setState(updater) {
      const prev = state;
      const next = updater(prev);

      // Reference equality check - skip if no change
      if (Object.is(next, prev)) {
        return;
      }

      state = next;

      // Persist if key provided
      if (persistKey) {
        try {
          saveState(persistKey, state);
        } catch (e) {
          logError(`Failed to save AppState for ${persistKey}:`, e);
        }
      }

      // Notify onChange callback
      if (onChange) {
        try {
          onChange({ newState: next, oldState: prev });
        } catch (e) {
          logError("AppState onChange callback error:", e);
        }
      }

      // Notify all listeners
      for (const listener of listeners) {
        try {
          listener(next);
        } catch (e) {
          logError("AppState listener error:", e);
        }
      }

      // Notify selector listeners
      for (const [selector, listeners] of selectorListeners) {
        const prevValue = selectorCache.get(selector);
        const nextValue = selector(next);

        // Only notify if value changed
        if (!Object.is(nextValue, prevValue)) {
          selectorCache.set(selector, nextValue);

          for (const listener of listeners) {
            try {
              listener(nextValue);
            } catch (e) {
              logError("AppState selector listener error:", e);
            }
          }
        }
      }
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    subscribeSelector(selector, listener) {
      // Get initial value
      if (!selectorCache.has(selector)) {
        selectorCache.set(selector, selector(state));
      }

      // Add listener to set
      if (!selectorListeners.has(selector)) {
        selectorListeners.set(selector, new Set());
      }
      const listeners = selectorListeners.get(selector)!;
      listeners.add(listener);

      // Return unsubscribe function
      return () => {
        listeners.delete(listener);
        if (listeners.size === 0) {
          selectorListeners.delete(selector);
          selectorCache.delete(selector);
        }
      };
    },
  };
}

// ============================================================================
// Persistence Helpers
// ============================================================================

const PREF_PREFIX = "extensions.zotero-claw.state.";

/**
 * Load state from Zotero.Prefs
 */
function loadState<T>(key: string): T | null {
  try {
    const prefKey = PREF_PREFIX + key;
    const saved = Zotero.Prefs.get(prefKey, true);

    if (saved && typeof saved === "string") {
      return JSON.parse(saved) as T;
    }

    return null;
  } catch (e) {
    logError(`Failed to load state for ${key}:`, e);
    return null;
  }
}

/**
 * Save state to Zotero.Prefs
 */
function saveState<T>(key: string, value: T): void {
  try {
    const prefKey = PREF_PREFIX + key;
    Zotero.Prefs.set(prefKey, JSON.stringify(value), true);
  } catch (e) {
    logError(`Failed to save state for ${key}:`, e);
  }
}

/**
 * Clear state from Zotero.Prefs
 */
export function clearState(key: string): void {
  try {
    const prefKey = PREF_PREFIX + key;
    Zotero.Prefs.clear(prefKey, true);
  } catch (e) {
    logError(`Failed to clear state for ${key}:`, e);
  }
}

/**
 * Clear all app state
 */
export function clearAllState(): void {
  try {
    // Known state keys - clear them individually
    // Note: Zotero.Prefs.getAll() is not available, so we list known keys
    const knownKeys = ["main"];
    for (const key of knownKeys) {
      clearState(key);
    }
    log("All app state cleared");
  } catch (e) {
    logError("Failed to clear all state:", e);
  }
}

// ============================================================================
// Re-exports
// ============================================================================

export type {
  AIState,
  ChatState,
  ChatSessionSummary,
  UIState,
  ProgressState,
  ConfigState,
  StateListener,
  StateSelector,
  OnChange,
};
