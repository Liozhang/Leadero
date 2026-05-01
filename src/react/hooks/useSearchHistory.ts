/**
 * Hook for search history management.
 * Persisted via leaderoAPI.prefs (legacy) or PostMessageBridge (iframe).
 * Max 20 entries.
 */

import { useState, useCallback, useEffect, useRef } from 'react';
import { runningInIframe } from '../utils/bridge';
import type { SearchHistoryEntry } from '../atoms/search';

const MAX_HISTORY = 20;
const PREF_KEY = 'chat.search.history';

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
      } catch {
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
