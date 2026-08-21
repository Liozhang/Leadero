/**
 * useCollapseState — collapse/expand maps persisted OUTSIDE the pref system.
 *
 * Replaces the ui.collapsedApiGroups / ui.collapsedProviders prefs: UI
 * collapse caches are per-surface view state, not configuration — they now
 * live in the Hub iframe's localStorage (survives reloads, dies with browser
 * data instead of polluting prefs.js / Zotero sync).
 *
 * Pref-based persistence also had a latent bug: ui.collapsedProviders was
 * read/written by React but never registered in prefs.js.
 */

import { useCallback, useEffect, useState } from "react";

/** Read a Record<string, boolean> from localStorage under `leadero.collapse.<key>`. */
function readMap(key: string): Record<string, boolean> {
  try {
    const raw = window.localStorage.getItem(`leadero.collapse.${key}`);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") return parsed as Record<string, boolean>;
    }
  } catch (e) {
    Zotero.debug("[Leadero] useCollapseState: " + e);
    /* corrupt entry — treat as empty */
  }
  return {};
}

/**
 * @param key     storage namespace (e.g. "apiGroups", "providers")
 * @param initial initial map before hydration resolves (usually {})
 * @returns [map, toggle] where toggle(id) flips one entry and persists.
 */
export function useCollapseState(
  key: string,
  initial: Record<string, boolean> = {},
): [Record<string, boolean>, (id: string) => void] {
  const [map, setMap] = useState<Record<string, boolean>>(initial);

  // Hydrate once on mount (localStorage is sync but guard for SSR-ish frames).
  useEffect(() => {
    setMap(readMap(key));
  }, [key]);

  const toggle = useCallback(
    (id: string) => {
      setMap((prev) => {
        const next = { ...prev, [id]: !prev[id] };
        try {
          window.localStorage.setItem(
            `leadero.collapse.${key}`,
            JSON.stringify(next),
          );
        } catch (e) {
          Zotero.debug("[Leadero] useCollapseState: " + e);
          /* storage full/blocked — state still works in-memory */
        }
        return next;
      });
    },
    [key],
  );

  return [map, toggle];
}
