/**
 * AgentEventBus - Lightweight event bus for agent system
 *
 * Replaces Zotero.on/off/notify which are not available in Zotero 8.
 * Used for custom agent events like agent:follower:created, agent:permission:request, etc.
 *
 * Event namespaces:
 * - System events: agent:error, session:end, agent:follower:created, agent:permission:request
 * - Stream events (Pi-style fine-grained): agent:turn:start, agent:turn:end,
 *   agent:message:start, agent:message:delta, agent:message:end,
 *   agent:tool:start, agent:tool:end, agent:stream:end,
 *   agent:reasoning:delta (whitebox CoT),
 *   agent:interrupt:request, agent:interrupt:resolved (whitebox HITL),
 *   agent:user:intervention (audit log for user decisions)
 */

type EventHandler = (event: string, data: any) => void;

class AgentEventBus {
  private handlers = new Map<string, Set<EventHandler>>();

  on(event: string, handler: EventHandler): void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
  }

  off(event: string, handler: EventHandler): void {
    const handlers = this.handlers.get(event);
    if (handlers) {
      handlers.delete(handler);
      if (handlers.size === 0) {
        this.handlers.delete(event);
      }
    }
  }

  emit(event: string, data?: any): void {
    const handlers = this.handlers.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(event, data);
        } catch (e) {
          Zotero.debug("[Leadero] AgentEventBus: handler error (event=" + event + "): " + e);
          // Swallow errors in event handlers
        }
      }
    }
  }
}

export const agentEvents = new AgentEventBus();

// ── Pi-style stream event names ──────────────────────────
// These emit fine-grained progress events for real-time UI updates.
export const STREAM_EVENTS = {
  TURN_START: "agent:turn:start",
  TURN_END: "agent:turn:end",
  MESSAGE_START: "agent:message:start",
  MESSAGE_DELTA: "agent:message:delta",
  MESSAGE_END: "agent:message:end",
  TOOL_START: "agent:tool:start",
  TOOL_END: "agent:tool:end",
  STREAM_END: "agent:stream:end",
  /** Agent reasoning (CoT) delta — distinct from content delta for whitebox UI */
  REASONING_DELTA: "agent:reasoning:delta",
  /** Whitebox interrupt request — emitted before a risky tool batch executes */
  INTERRUPT_REQUEST: "agent:interrupt:request",
  /** Whitebox interrupt resolved — emitted when user approves/rejects an interrupt */
  INTERRUPT_RESOLVED: "agent:interrupt:resolved",
  /** User intervention recorded — emitted when user makes an interrupt decision */
  USER_INTERVENTION: "agent:user:intervention",
  /** Whitebox alternative path — emitted when agent evaluates multiple tool paths
   *  but only executes a subset (e.g. user rejected some during interrupt). */
  PATH_EVALUATED: "agent:path:evaluated",
} as const;
