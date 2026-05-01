/**
 * Hook for input history management.
 * Persisted via leaderoAPI.prefs (legacy) or PostMessageBridge (iframe).
 * Max 50 entries, max 500 chars each. Deduplicates consecutive entries.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { runningInIframe } from '../utils/bridge';

const MAX_HISTORY = 50;
const MAX_ENTRY_LENGTH = 500;
const PREF_KEY = 'chat.input.history';

async function prefsGetDynamic(key: string): Promise<any> {
  if (runningInIframe()) {
    const bridge = (window as any).__bridge;
    if (bridge) {
      const res = await bridge.request('prefs.getDynamic', { key });
      return res?.data;
    }
    return null;
  }
  return (window as any).leaderoAPI?.prefs?.getDynamic?.(key) ?? null;
}

async function prefsSetDynamic(key: string, value: any): Promise<void> {
  if (runningInIframe()) {
    const bridge = (window as any).__bridge;
    if (bridge) {
      await bridge.request('prefs.setDynamic', { key, value });
    }
    return;
  }
  (window as any).leaderoAPI?.prefs?.setDynamic?.(key, value);
}

export function useInputHistory() {
  const [history, setHistory] = useState<string[]>([]);
  const currentIndex = useRef(-1);
  const draft = useRef('');
  const loaded = useRef(false);

  // Load history from prefs on mount
  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    (async () => {
      try {
        const saved = await prefsGetDynamic(PREF_KEY);
        if (Array.isArray(saved)) {
          setHistory(saved.slice(0, MAX_HISTORY));
        }
      } catch {
        // Prefs not available yet
      }
    })();
  }, []);

  const saveHistory = useCallback((entries: string[]) => {
    prefsSetDynamic(PREF_KEY, entries).catch(() => {});
  }, []);

  const add = useCallback(
    (text: string) => {
      const trimmed = text.trim().slice(0, MAX_ENTRY_LENGTH);
      if (!trimmed) return;

      setHistory((prev) => {
        // Deduplicate consecutive entries
        const filtered = prev.filter((entry) => entry !== trimmed);
        const next = [trimmed, ...filtered].slice(0, MAX_HISTORY);
        saveHistory(next);
        return next;
      });
      currentIndex.current = -1;
      draft.current = '';
    },
    [saveHistory],
  );

  const navigate = useCallback(
    (dir: 'up' | 'down'): string | null => {
      if (history.length === 0) return null;

      if (dir === 'up') {
        // Save current draft on first navigation up
        if (currentIndex.current === -1) {
          draft.current = '';
          // draft is managed by the caller
        }
        const nextIndex = Math.min(currentIndex.current + 1, history.length - 1);
        currentIndex.current = nextIndex;
        return history[nextIndex];
      } else {
        if (currentIndex.current <= 0) {
          currentIndex.current = -1;
          return draft.current;
        }
        currentIndex.current -= 1;
        return history[currentIndex.current];
      }
    },
    [history],
  );

  const setDraft = useCallback((text: string) => {
    draft.current = text;
  }, []);

  const resetIndex = useCallback(() => {
    currentIndex.current = -1;
  }, []);

  return { history, currentIndex: currentIndex.current, navigate, add, setDraft, resetIndex };
}
