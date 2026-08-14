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
 * NOTE: Handlers sync sessionId from payload before each operation, but the
 * bridge maintains a local state copy used by non-request-driven monitors
 * (Zotero selection/collection pushes).  React atoms are the primary source
 * of truth — they push sessionId to the bridge via sendToBackend('loadSession').
 */

import { BridgeTransport } from "./BridgeTransport";
import agentEngineFactory from "../core/agent/AgentEngineFactory";
import { registerHandlers } from "./handlers/index";
import { subscribeTaskRegistryToBridge } from "./handlers/tasks";
import type { BridgeContext } from "./handlers/BridgeContext";
import { startZoteroMonitors } from "./zoteroMonitors";

export function createSidebarBridge(win: Window): BridgeTransport {
  const transport = new BridgeTransport(win);

  // Expose for React's getBridge() in utils/bridge.ts
  (win as any).__bridgeTransport = transport;

  // --- Mutable state (shared across handlers within this bridge) ---
  let state = {
    sessionId: "",
    soulId: "",
    sessionPersisted: false,
    steeringQueue: [] as string[],
    activeResearchSessionId: null as string | null,
    isSidebarMode: true, // SidebarBridge is always sidebar mode
  };

  /** Notify React via progress/stream/navigateToPdfFailed channel */
  function notify(channel: "progress" | "stream" | "navigateToPdfFailed", event: any): void {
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
    await api.chat.addMessage(state.sessionId, state.soulId, "system", content);
    notify("progress", {
      type: "user_message_added",
      sessionId: state.sessionId,
    });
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
    recommendCancelFn: null,
  };

  // Register all shared action handlers
  registerHandlers(transport, ctx);

  // --- Zotero selection/collection monitoring (push chips to React) ---
  const cleanupCallbacks: Array<() => void> = [];

  startZoteroMonitors({
    notify,
    getSessionId: () => state.sessionId,
    addCleanup: (fn) => cleanupCallbacks.push(fn),
  });

  // Forward TaskRegistry events to React via progress channel as tasks_update.
  // Unsub is added to cleanupCallbacks so it unwires on window unload.
  cleanupCallbacks.push(subscribeTaskRegistryToBridge(ctx));

  // Clean up pending approvals, monitors, and transport when the window closes
  win.addEventListener("unload", () => {
    // Abort in-flight AI provider calls to stop billing immediately.
    // M-11: the factory is process-global — cancelAll() would kill engines
    // owned by other windows' bridges (every Zotero main window runs one of
    // these). Only cancel the session this bridge owns.
    if (state.sessionId) {
      agentEngineFactory.cancelSession(state.sessionId);
    }
    for (const cb of cleanupCallbacks) cb();
    transport.destroy();
  });

  return transport;
}
