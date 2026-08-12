/**
 * BridgeContext — Shared context interface for bridge handler functions.
 *
 * Both SidebarBridge (closure-based) and ChatWindowBridge (class-based)
 * construct a BridgeContext to expose their state and capabilities to
 * the shared handler layer. This allows identical handler logic to work
 * across both bridge implementations.
 */

export interface BridgeState {
  sessionId: string;
  soulId: string;
  sessionPersisted: boolean;
  steeringQueue: string[];
  activeResearchSessionId: string | null;
  /** true when running in PDF reader sidebar; false for standalone chat window */
  isSidebarMode: boolean;
}

export interface BridgeNotify {
  (
    channel: 'progress' | 'stream' | 'navigateToPdfFailed',
    event: any,
  ): void;
}

export interface BridgeContext {
  /** Get the LeaderoAPI instance */
  getApi(): any;
  /** Send a notification to the frontend */
  notify: BridgeNotify;
  /** Read the current bridge state */
  getState(): BridgeState;
  /** Mutate bridge state (shallow merge) */
  setState(patch: Partial<BridgeState>): void;
  /** Ensure the current session is persisted to DB before writing messages */
  ensureSessionPersisted(): Promise<void>;
  /** Add a system message to the current session and notify frontend */
  addSystemMessage(content: string): Promise<void>;
  /** Whether this bridge runs in PDF reader sidebar mode (true) or standalone window (false) */
  isSidebarMode(): boolean;
  /** Cancel function for active recommendation polling (per-bridge instance) */
  recommendCancelFn: (() => void) | null;
}
