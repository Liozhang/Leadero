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
 *   agent:tool:start, agent:tool:end, agent:stream:end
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
        } catch {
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
} as const;
