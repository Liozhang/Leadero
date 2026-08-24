/**
 * Hook for search history management.
 * Persisted via leaderoAPI.prefs (legacy) or PostMessageBridge (iframe).
 * Max 20 entries.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { prefsGetDynamic, prefsSetDynamic } from '../utils/prefsHelpers';
import type { SearchHistoryEntry } from '../atoms/search';
import { safeDebug } from "../../utils/logger";

const MAX_HISTORY = 20;
const PREF_KEY = 'chat.search.history';

export function useSearchHistory() {
  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    (async () => {
      try {
        const saved = await prefsGetDynamic(PREF_KEY);
        if (typeof saved === 'string') {
          const parsed = JSON.parse(saved) as SearchHistoryEntry[];
          if (Array.isArray(parsed)) {
            setHistory(parsed.slice(0, MAX_HISTORY));
          }
        }
      } catch (e) {
        safeDebug("[Leadero] useSearchHistory: " + e);
        // Prefs not available
      }
    })();
  }, []);

  const save = useCallback((entries: SearchHistoryEntry[]) => {
    prefsSetDynamic(PREF_KEY, JSON.stringify(entries)).catch(() => {});
  }, []);

  const add = useCallback(
    (query: string, count: number) => {
      const trimmed = query.trim();
      if (!trimmed) return;

      setHistory((prev) => {
        // Remove existing entry with same query
        const filtered = prev.filter((e) => e.query !== trimmed);
        const entry: SearchHistoryEntry = {
          query: trimmed,
          resultCount: count,
          timestamp: Date.now(),
        };
        const next = [entry, ...filtered].slice(0, MAX_HISTORY);
        save(next);
        return next;
      });
    },
    [save],
  );

  const remove = useCallback(
    (query: string) => {
      setHistory((prev) => {
        const next = prev.filter((e) => e.query !== query);
        save(next);
        return next;
      });
    },
    [save],
  );

  const clear = useCallback(() => {
    setHistory([]);
    save([]);
  }, [save]);

  return { history, add, remove, clear };
}
