/**
 * SidebarBridge — Lightweight bridge for sidebar React ↔ backend communication.
 *
 * Unlike ChatWindowBridge (which supports iframe + XUL window with full lifecycle
 * management), SidebarBridge is a simple factory that:
 * 1. Creates a BridgeTransport on the given window
 * 2. Constructs a BridgeContext from closure state
 * 3. Registers shared action handlers via registerHandlers()
 * 4. Sets window.__bridgeTransport so React's sendToBackend() works
 *
 * The bridge is created once per Zotero main window and shared between
 * library and reader sidebar mounts.
 *
 * NOTE: Sidebar state (sessionId, soulId) is managed entirely by React atoms.
 * The bridge handlers read sessionId from payload, not from internal state.
 */

import { BridgeTransport } from './BridgeTransport';
import AgentEngine from '../core/agent/AgentEngine';
import { registerHandlers } from './handlers/index';
import type { BridgeContext } from './handlers/BridgeContext';

export function createSidebarBridge(win: Window): BridgeTransport {
  const transport = new BridgeTransport(win);

  // Expose for React's getBridge() in utils/bridge.ts
  (win as any).__bridgeTransport = transport;

  // --- Mutable state (shared across handlers within this bridge) ---
  let state = {
    sessionId: '',
    soulId: '',
    sessionPersisted: false,
    steeringQueue: [] as string[],
    activeResearchSessionId: null as string | null,
    isSidebarMode: true, // SidebarBridge is always sidebar mode
  };

  /** Notify React via progress/stream channel */
  function notify(channel: 'progress' | 'stream', event: any): void {
    transport.notify(channel, event);
  }

  /** Get the LeaderoAPI from the window */
  function getApi(): any {
    return (win as any).leaderoAPI;
  }

  /** Ensure session exists in DB before writing messages */
  async function ensureSessionPersisted(): Promise<void> {
    if (state.sessionPersisted) return;
    const api = getApi();
    if (!api) return;
    await api.chat.createSession(state.soulId, undefined, state.sessionId);
    state.sessionPersisted = true;
  }

  /** Add a system message to the current session and notify frontend */
  async function addSystemMessage(content: string): Promise<void> {
    const api = getApi();
    if (!api) return;
    await ensureSessionPersisted();
    await api.chat.addMessage(state.sessionId, state.soulId, 'system', content);
    notify('progress', { type: 'user_message_added', sessionId: state.sessionId });
  }

  // Construct BridgeContext from closure state
  const ctx: BridgeContext = {
    getApi,
    notify,
    getState: () => state,
    setState: (patch) => {
      state = { ...state, ...patch };
    },
    ensureSessionPersisted,
    addSystemMessage,
    isSidebarMode: () => true, // SidebarBridge is always sidebar mode
  };

  // Register all shared action handlers
  registerHandlers(transport, ctx);

  // --- Zotero selection/collection monitoring (push chips to React) ---
  const cleanupCallbacks: Array<() => void> = [];

  function startSelectionMonitor(): void {
    try {
      const zp = (Zotero as any).getActiveZoteroPane?.();
      if (!zp?.itemsView) return;
      const itemsView = zp.itemsView;

      const notifySelection = () => {
        try {
          const selected = zp.getSelectedItems();
          if (!selected?.length) return;
          const items = selected.map((item: any) => ({
            id: item.id,
            title: item.getDisplayTitle(),
            itemType: item.itemType,
          }));
          notify('progress', {
            type: 'zotero_selection_changed',
            sessionId: state.sessionId,
            info: { items },
          });
        } catch (e) { Zotero.debug("[Leadero] SidebarBridge selection error: " + e); }
      };

      itemsView.onSelect.addListener(notifySelection);
      cleanupCallbacks.push(() => {
        try { itemsView.onSelect.removeListener(notifySelection); } catch (e) { Zotero.debug("[Leadero] SidebarBridge removeListener error: " + e); }
      });

      // Emit initial selection state so chips appear for already-selected items
      notifySelection();
    } catch (e) { Zotero.debug("[Leadero] SidebarBridge itemsView setup error: " + e); }
  }

  function startCollectionMonitor(): void {
    try {
      const zp = (Zotero as any).getActiveZoteroPane?.();
      if (!zp) return;

      const notifyCollection = () => {
        try {
          const col = zp.getSelectedCollection?.();
          if (!col) return;
          notify('progress', {
            type: 'zotero_collection_changed',
            sessionId: state.sessionId,
            info: {
              collection: {
                id: col.id,
                name: col.name,
                itemCount: col.getChildItems?.()?.length ?? 0,
              },
            },
          });
        } catch (e) { Zotero.debug("[Leadero] SidebarBridge collection error: " + e); }
      };

      if (zp.collectionsView?.onSelect) {
        zp.collectionsView.onSelect.addListener(notifyCollection);
        cleanupCallbacks.push(() => {
          try { zp.collectionsView?.onSelect.removeListener(notifyCollection); } catch { /* cleanup */ }
        });
      }

      // Emit initial collection state so chip appears for already-selected collection
      notifyCollection();
    } catch (e) { Zotero.debug("[Leadero] SidebarBridge collection monitor setup error: " + e); }
  }

  startSelectionMonitor();
  startCollectionMonitor();

  // Clean up pending approvals and monitors when the window closes
  win.addEventListener('unload', () => {
    // Abort in-flight AI provider calls to stop billing immediately
    AgentEngine.cancelStream();
    AgentEngine.clearAllPending();
    for (const cb of cleanupCallbacks) cb();
  });

  return transport;
}
