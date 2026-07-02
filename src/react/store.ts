/**
 * Jotai store — Shared atomic state management for React UI.
 *
 * Store is shared via Zotero global for cross-window consistency.
 */

import { createStore } from 'jotai';

let store: ReturnType<typeof createStore> | null = null;

export function getStore() {
  if (store) return store;

  if (typeof Zotero !== 'undefined') {
    // @ts-expect-error Zotero global has no type for plugin-specific expando properties
    if (!Zotero.__leaderoJotaiStore) {
      // @ts-expect-error Zotero global has no type for plugin-specific expando properties
      Zotero.__leaderoJotaiStore = createStore();
    }
    // @ts-expect-error Zotero global has no type for plugin-specific expando properties
    store = Zotero.__leaderoJotaiStore;
  } else {
    store = createStore();
  }

  return store;
}
