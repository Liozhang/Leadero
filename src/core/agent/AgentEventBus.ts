/**
 * AgentEventBus - Lightweight event bus for agent system
 *
 * Replaces Zotero.on/off/notify which are not available in Zotero 8.
 * Used for custom agent events like agent:follower:created, agent:permission:request, etc.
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
    this.handlers.get(event)?.delete(handler);
  }

  emit(event: string, data?: any): void {
    const handlers = this.handlers.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(event, data);
        } catch (e) {
          // Swallow errors in event handlers
        }
      }
    }
  }
}

export const agentEvents = new AgentEventBus();
