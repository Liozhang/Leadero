/**
 * BridgeTransport — Structured communication layer over CustomEvent.
 *
 * Provides:
 * - `request<T>(type, payload)` → Promise<T> (request/response with correlation)
 * - `notify(type, payload)` → void (fire-and-forget notification)
 * - `on(type, handler)` → unsubscribe function
 *
 * Both backend and React create instances that communicate via the same `window`.
 */

let messageIdCounter = 0;

function generateId(): string {
  return `bridge-${++messageIdCounter}-${Date.now()}`;
}

export class BridgeTransport {
  private pending = new Map<
    string,
    { resolve: (value: any) => void; reject: (reason: any) => void; timer: number }
  >();
  private handlers = new Map<string, Set<(payload: any) => void>>();
  private boundListener: ((e: Event) => void) | null = null;

  constructor(private windowObj: Window) {}

  /**
   * Send a request and wait for a response.
   * Returns a Promise that resolves when the backend sends a response
   * with matching correlationId.
   */
  request<T = any>(type: string, payload?: any, timeoutMs = 30000): Promise<T> {
    return new Promise((resolve, reject) => {
      const id = generateId();
      const message = {
        id,
        type: `req:${type}`,
        payload,
        timestamp: Date.now(),
      };

      const timer = (this.windowObj as any).setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Bridge request timeout: ${type}`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.dispatch(message);
    });
  }

  /**
   * Send a one-way notification (no response expected).
   * Used for progress events, streaming, etc.
   */
  notify(type: string, payload?: any): void {
    const message = {
      id: generateId(),
      type: `notify:${type}`,
      payload,
      timestamp: Date.now(),
    };
    this.dispatch(message);
  }

  /**
   * Register a handler for a specific event type.
   * Returns an unsubscribe function.
   */
  on(type: string, handler: (payload: any) => void): () => void {
    if (!this.handlers.has(type)) {
      this.handlers.set(type, new Set());
    }
    this.handlers.get(type)!.add(handler);

    // Lazy-initialize the global listener
    if (!this.boundListener) {
      this.boundListener = (e: Event) => this.handleEvent(e);
      this.windowObj.addEventListener('leadero:bridge', this.boundListener);
    }

    return () => {
      const typeHandlers = this.handlers.get(type);
      if (typeHandlers) {
        typeHandlers.delete(handler);
        if (typeHandlers.size === 0) {
          this.handlers.delete(type);
        }
      }
      if (this.handlers.size === 0 && this.boundListener) {
        this.windowObj.removeEventListener('leadero:bridge', this.boundListener);
        this.boundListener = null;
      }
    };
  }

  /**
   * Respond to a pending request (used by backend).
   */
  respond(requestId: string, payload: any): void {
    const pending = this.pending.get(requestId);
    if (!pending) return;

    const { timer } = pending;
    this.pending.delete(requestId);
    (this.windowObj as any).clearTimeout(timer);
    pending.resolve(payload);
  }

  /** Destroy all pending requests and handlers */
  destroy(): void {
    if (this.boundListener) {
      this.windowObj.removeEventListener('leadero:bridge', this.boundListener);
      this.boundListener = null;
    }
    for (const [, { timer }] of this.pending) {
      (this.windowObj as any).clearTimeout(timer);
    }
    this.pending.clear();
    this.handlers.clear();
  }

  private dispatch(message: any): void {
    const evt = new (this.windowObj as any).CustomEvent('leadero:bridge', {
      detail: message,
    });
    this.windowObj.dispatchEvent(evt);
  }

  private handleEvent(e: Event): void {
    const message = (e as CustomEvent).detail;
    if (!message) return;

    // Handle response to a pending request
    if (message.correlationId && this.pending.has(message.correlationId)) {
      const pending = this.pending.get(message.correlationId)!;
      const { timer } = pending;
      this.pending.delete(message.correlationId);
      (this.windowObj as any).clearTimeout(timer);
      pending.resolve(message.payload);
      return;
    }

    // Handle notification by type
    const type = message.type?.replace('notify:', '') || '';
    const handlers = this.handlers.get(type);
    if (handlers) {
      for (const handler of handlers) {
        try {
          handler(message.payload);
        } catch (e) {
          Zotero.debug("[Leadero] BridgeTransport handler error: " + e);
        }
      }
    }

    // Also dispatch to wildcard handlers
    const wildcardHandlers = this.handlers.get('*');
    if (wildcardHandlers) {
      for (const handler of wildcardHandlers) {
        try {
          handler(message);
        } catch (e) {
          Zotero.debug("[Leadero] BridgeTransport wildcard error: " + e);
        }
      }
    }
  }
}
