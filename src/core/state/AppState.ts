/**
 * AppState - Unified State Management for Leadero
 *
 * Publish-subscribe pattern with reference equality optimization
 * and automatic persistence to Zotero.Prefs.
 *
 * @module core/state/AppState
 */

// ============================================================================
// ============================================================================

interface AIState {
  /** Currently active AI provider ID (e.g., "claude", "openai") */
  currentProvider: string;
  /** Currently active Soul ID (e.g., "default", "academic") */
  currentSoul: string;
  /** Current request message ID (for tracking) */
  currentRequest: string | null;
}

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

interface UIState {
  /** Currently active panel */
  activePanel: "chat" | "semantic" | "command";
  /** Whether sidebar is visible */
  sidebarVisible: boolean;
  /** Active window IDs */
  activeWindows: string[];
}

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
// ============================================================================

export const defaultState: AppState = {
  ai: {
    currentProvider: "claude",
    currentSoul: "default",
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
// ============================================================================

type StateListener<T> = (state: T) => void;

type StateSelector<T, R> = (state: T) => R;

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

type OnChange<T> = (args: { newState: T; oldState: T }) => void;

// ============================================================================
// ============================================================================

/**
 * Create a reactive store with optional persistence
 *
 * Features:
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
  let state = initialState;
  if (persistKey) {
    try {
      const saved = loadState<T>(persistKey);
      if (saved) {
        // Deep merge with initial state (handle new fields in nested objects)
        state = deepMerge(initialState, saved);
      }
    } catch (e) {
      Zotero.debug("[Leadero] State persistence load error: " + e);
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

      if (persistKey) {
        try {
          saveState(persistKey, state);
        } catch (e) {
          Zotero.debug("[Leadero] State persistence save error: " + e);
        }
      }

      if (onChange) {
        try {
          onChange({ newState: next, oldState: prev });
        } catch (e) {
          Zotero.debug("[Leadero] State onChange error: " + e);
        }
      }

      for (const listener of listeners) {
        try {
          listener(next);
        } catch (e) {
          Zotero.debug("[Leadero] State listener error: " + e);
        }
      }

      for (const [selector, listeners] of selectorListeners) {
        const prevValue = selectorCache.get(selector);
        const nextValue = selector(next);

        if (!Object.is(nextValue, prevValue)) {
          selectorCache.set(selector, nextValue);

          for (const listener of listeners) {
            try {
              listener(nextValue);
            } catch (e) {
              Zotero.debug("[Leadero] State selector listener error: " + e);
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
      if (!selectorCache.has(selector)) {
        selectorCache.set(selector, selector(state));
      }

      if (!selectorListeners.has(selector)) {
        selectorListeners.set(selector, new Set());
      }
      const listeners = selectorListeners.get(selector)!;
      listeners.add(listener);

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
// ============================================================================

import { PREF_PREFIX as BASE_PREF_PREFIX } from "../../utils/constants";

const PREF_PREFIX = BASE_PREF_PREFIX + ".state.";

/**
 * Recursively merge saved state into initial state.
 *
 * - Plain objects are merged recursively (saved values win)
 * - Arrays are replaced entirely by the saved value (no element-wise merge)
 * - Primitives are overwritten by saved values
 * - Keys present only in initial keep their defaults
 */
function deepMerge<T extends Record<string, any>>(initial: T, saved: Record<string, any>): T {
  const result = { ...initial };
  for (const key of Object.keys(saved)) {
    const savedVal = saved[key];
    const initVal = (initial as Record<string, any>)[key];
    if (
      isPlainObject(savedVal) &&
      isPlainObject(initVal)
    ) {
      (result as Record<string, any>)[key] = deepMerge(initVal, savedVal);
    } else {
      (result as Record<string, any>)[key] = savedVal;
    }
  }
  return result;
}

function isPlainObject(value: unknown): value is Record<string, any> {
  return (
    typeof value === "object" &&
    value !== null &&
    !Array.isArray(value) &&
    Object.prototype.toString.call(value) === "[object Object]"
  );
}

/**
 * React iframe 内只有部分 Zotero shim（无 Prefs）——该模块经
 * HubShellV2 → AppStateManager 被打进 reactBundle，持久化在此环境静默降级
 * 为无操作（对齐 locale/localStorage 的 iframe 安全原则），不再刷红字。
 */
function prefsAvailable(): boolean {
  return typeof Zotero !== "undefined" && !!Zotero.Prefs;
}

function loadState<T>(key: string): T | null {
  if (!prefsAvailable()) return null;
  try {
    const prefKey = PREF_PREFIX + key;
    const saved = Zotero.Prefs.get(prefKey, true);

    if (saved && typeof saved === "string") {
      return JSON.parse(saved) as T;
    }

    return null;
  } catch (e) {
    Zotero.debug("[Leadero] State persistence load error: " + e);
    return null;
  }
}

function saveState<T>(key: string, value: T): void {
  if (!prefsAvailable()) return;
  try {
    const prefKey = PREF_PREFIX + key;
    Zotero.Prefs.set(prefKey, JSON.stringify(value), true);
  } catch (e) {
    Zotero.debug("[Leadero] State persistence save error: " + e);
  }
}

export function clearState(key: string): void {
  if (!prefsAvailable()) return;
  try {
    const prefKey = PREF_PREFIX + key;
    Zotero.Prefs.clear(prefKey, true);
  } catch (e) {
    Zotero.debug("[Leadero] State persistence clear error: " + e);
  }
}

export function clearAllState(): void {
  try {
    // Known state keys - clear them individually
    // Note: Zotero.Prefs.getAll() is not available, so we list known keys
    const knownKeys = ["main"];
    for (const key of knownKeys) {
      clearState(key);
    }
  } catch (e) {
    Zotero.debug("[Leadero] State persistence clearAll error: " + e);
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
