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

  // Clean up pending approvals when the window closes
  win.addEventListener('unload', () => {
    AgentEngine.clearAllPending();
  });

  return transport;
}
