/**
 * Hook for input history management.
 * Persisted via leaderoAPI.prefs (legacy) or PostMessageBridge (iframe).
 * Max 50 entries, max 500 chars each. Deduplicates consecutive entries.
 */

import { useState, useCallback, useRef, useEffect } from 'react';
import { prefsGetDynamic, prefsSetDynamic } from '../utils/prefsHelpers';
import { safeDebug } from "../../utils/logger";

const MAX_HISTORY = 50;
const MAX_ENTRY_LENGTH = 500;
const PREF_KEY = 'chat.input.history';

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
        if (typeof saved === 'string') {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed)) {
            setHistory(parsed.slice(0, MAX_HISTORY));
          }
        }
      } catch (e) {
        safeDebug("[Leadero] useInputHistory: " + e);
        // Prefs not available yet
      }
    })();
  }, []);

  const saveHistory = useCallback((entries: string[]) => {
    prefsSetDynamic(PREF_KEY, JSON.stringify(entries)).catch(() => {});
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

  return { history, navigate, add, setDraft, resetIndex };
}
