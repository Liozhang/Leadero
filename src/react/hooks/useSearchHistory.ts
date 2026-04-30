/**
 * Hook for search history management.
 * Persisted via leaderoAPI.prefs, max 20 entries.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import type { SearchHistoryEntry } from '../atoms/search';

const MAX_HISTORY = 20;
const PREF_KEY = 'chat.search.history';

export function useSearchHistory() {
  const [history, setHistory] = useState<SearchHistoryEntry[]>([]);
  const loaded = useRef(false);

  useEffect(() => {
    if (loaded.current) return;
    loaded.current = true;
    try {
      const api = (window as any).leaderoAPI;
      if (api?.prefs?.getDynamic) {
        const saved: string | null = api.prefs.getDynamic(PREF_KEY);
        if (typeof saved === 'string') {
          const parsed = JSON.parse(saved) as SearchHistoryEntry[];
          if (Array.isArray(parsed)) {
            setHistory(parsed.slice(0, MAX_HISTORY));
          }
        }
      }
    } catch {
      // Prefs not available
    }
  }, []);

  const save = useCallback((entries: SearchHistoryEntry[]) => {
    try {
      const api = (window as any).leaderoAPI;
      if (api?.prefs?.setDynamic) {
        api.prefs.setDynamic(PREF_KEY, JSON.stringify(entries));
      }
    } catch {
      // Prefs not available
    }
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
