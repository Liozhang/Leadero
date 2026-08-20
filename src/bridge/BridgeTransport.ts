/**
 * BridgeTransport — Notification layer over CustomEvent for sidebar mode.
 *
 * Provides:
 * - `notify(type, payload)` → void (fire-and-forget notification)
 * - `on(type, handler)` → unsubscribe function
 *
 * NOTE: `request()` is intentionally unsupported — sidebar mode uses
 * synchronous `window.leaderoAPI` for data access.
 *
 * Both backend and React create instances that communicate via the same `window`.
 */

let messageIdCounter = 0;

function generateId(): string {
  return `bridge-${++messageIdCounter}-${Date.now()}`;
}

export class BridgeTransport {
  private handlers = new Map<string, Set<(payload: any) => void>>();
  private boundListener: ((e: Event) => void) | null = null;
  // M-14: set by destroy() — checked in dispatch() to stop notifying a dead
  // transport (dispatching a CustomEvent on a closed window throws).
  private destroyed = false;

  constructor(private windowObj: Window) {}

  /**
   * Send a request and wait for a response.
   * NOT IMPLEMENTED: sidebar mode uses synchronous window.leaderoAPI instead.
   * Throws immediately to fail fast rather than silently timing out after 30s.
   */
  request<T = any>(type: string, payload?: any, _timeoutMs = 30000): Promise<T> {
    return Promise.reject(new Error(
      `BridgeTransport.request("${type}") is not supported. ` +
      `Sidebar mode uses synchronous window.leaderoAPI — no async bridge needed.`
    ));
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

  /** Destroy all pending requests and handlers */
  destroy(): void {
    this.destroyed = true; // M-14
    if (this.boundListener) {
      this.windowObj.removeEventListener('leadero:bridge', this.boundListener);
      this.boundListener = null;
    }
    this.handlers.clear();
  }

  private dispatch(message: any): void {
    // M-14: guard the single send point — after destroy() or once the window
    // is closed, dispatching a CustomEvent would throw into unrelated callers.
    if (this.destroyed || this.windowObj?.closed) return;
    const evt = new (this.windowObj as any).CustomEvent('leadero:bridge', {
      detail: message,
    });
    this.windowObj.dispatchEvent(evt);
  }

  private handleEvent(e: Event): void {
    const message = (e as CustomEvent).detail;
    if (!message) return;

    // Handle notification by type
    const type = message.type?.replace('notify:', '') || '';
    const handlers = this.handlers.get(type);
    if (handlers) {
      for (const handler of handlers) {
        Promise.resolve(handler(message.payload)).catch((err: any) => {
          // H-10: sidebar mode previously swallowed handler exceptions with no
          // error channel at all. Log it and push an error event back to the
          // window (same message shape notify() produces) so the UI can react.
          Zotero.debug(
            "[Leadero] sidebar handler error (type=" + type + "): " + err
          );
          try {
            this.notify("progress", {
              type: "error",
              error: "Handler failed: " + type,
            });
          } catch {
            // Zotero integration: window may already be dead — nothing more to do
          }
        });
      }
    }

    // Also dispatch to wildcard handlers
    const wildcardHandlers = this.handlers.get('*');
    if (wildcardHandlers) {
      for (const handler of wildcardHandlers) {
        Promise.resolve(handler(message)).catch(() => {
          // wildcard 监听器是 best-effort：typed handler 已在上面处理并记录错误
        });
      }
    }
  }
}
