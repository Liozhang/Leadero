/**
 * PostMessageBridge — Communication layer between iframe (React) and parent (XUL) via postMessage.
 *
 * API mirrors BridgeTransport for drop-in replacement:
 * - `request<T>(type, payload)` → Promise<T>
 * - `notify(type, payload)` → void
 * - `on(type, handler)` → unsubscribe function
 *
 * Protocol:
 *   iframe → parent:  { type: 'leadero-req', id, method, payload }
 *   parent → iframe:  { type: 'leadero-res', id, payload }
 *   parent → iframe:  { type: 'leadero-notify', event, payload }
 */

import { z } from "zod";

let _idCounter = 0;
function nextId(): string {
  return `pm-${++_idCounter}-${Date.now()}`;
}

/** Sentinel to preserve undefined across structured clone (undefined → null) */
const UNDEFINED_SENTINEL = { __leadero_undefined__: true };

const RequestEnvelopeSchema = z.object({
  type: z.literal("leadero-req"),
  id: z.string(),
  method: z.string(),
  payload: z.any(),
});

const ResponseEnvelopeSchema = z.object({
  type: z.literal("leadero-res"),
  id: z.string(),
  payload: z.any(),
});

const NotifyEnvelopeSchema = z.object({
  type: z.literal("leadero-notify"),
  event: z.string(),
  payload: z.any(),
});

export function replaceUndefined(obj: any): any {
  if (obj === undefined) return UNDEFINED_SENTINEL;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(replaceUndefined);
  const out: any = {};
  for (const k of Object.keys(obj)) {
    out[k] = replaceUndefined(obj[k]);
  }
  return out;
}

export function restoreUndefined(obj: any): any {
  if (obj && typeof obj === 'object' && obj.__leadero_undefined__ === true && Object.keys(obj).length === 1) return undefined;
  if (obj === null || typeof obj !== 'object') return obj;
  if (Array.isArray(obj)) return obj.map(restoreUndefined);
  const out: any = {};
  for (const k of Object.keys(obj)) {
    out[k] = restoreUndefined(obj[k]);
  }
  return out;
}

const LEADERO_ENVELOPE_SCHEMAS = [
  RequestEnvelopeSchema,
  ResponseEnvelopeSchema,
  NotifyEnvelopeSchema,
] as const;

export class PostMessageBridge {
  private parent: Window;
  private origin: string;
  private pending = new Map<
    string,
    { resolve: (v: any) => void; reject: (r: any) => void; timer: number }
  >();
  private handlers = new Map<string, Set<(payload: any) => void>>();
  private boundListener: ((e: MessageEvent) => void) | null = null;
  private destroyed = false;

  constructor(parentWindow?: Window) {
    this.parent = parentWindow ?? window.parent;
    // Use '*' for chrome:// same-origin (Zotero plugin context)
    this.origin = '*';
    this.boundListener = (e: MessageEvent) => this.handleMessage(e);
    window.addEventListener('message', this.boundListener);
  }

  /**
   * Send a request to parent and wait for response.
   */
  request<T = any>(method: string, payload?: any, timeoutMs = 30000): Promise<T> {
    if (this.destroyed) return Promise.reject(new Error('PostMessageBridge destroyed'));
    this.ensureListener();
    return new Promise((resolve, reject) => {
      const id = nextId();
      const timer = window.setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`PostMessageBridge request timeout: ${method}`));
      }, timeoutMs);

      this.pending.set(id, { resolve, reject, timer });
      this.parent.postMessage(
        { type: 'leadero-req', id, method, payload: replaceUndefined(payload) },
        this.origin,
      );
    });
  }

  /**
   * Send a one-way notification to parent.
   */
  notify(event: string, payload?: any): void {
    if (this.destroyed) return;
    this.parent.postMessage(
      { type: 'leadero-notify', event, payload: replaceUndefined(payload) },
      this.origin,
    );
  }

  /**
   * Register a handler for notifications from parent.
   * Returns an unsubscribe function.
   */
  on(event: string, handler: (payload: any) => void): () => void {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event)!.add(handler);
    this.ensureListener();
    return () => {
      const set = this.handlers.get(event);
      if (set) {
        set.delete(handler);
        if (set.size === 0) {
          this.handlers.delete(event);
          // Remove window listener when no handlers and no pending requests remain
          if (this.handlers.size === 0 && this.pending.size === 0 && this.boundListener) {
            window.removeEventListener('message', this.boundListener);
            this.boundListener = null;
          }
        }
      }
    };
  }

  /** Re-attach window message listener if it was removed (e.g. all handlers unsubscribed). */
  private ensureListener(): void {
    if (!this.boundListener) {
      this.boundListener = (e: MessageEvent) => this.handleMessage(e);
      window.addEventListener('message', this.boundListener);
    }
  }

  /** Destroy all listeners and pending requests. */
  destroy(): void {
    this.destroyed = true;
    if (this.boundListener) {
      window.removeEventListener('message', this.boundListener);
      this.boundListener = null;
    }
    for (const [, { timer }] of this.pending) {
      clearTimeout(timer);
    }
    this.pending.clear();
    this.handlers.clear();
  }

  private handleMessage(e: MessageEvent): void {
    const data = e.data;
    if (!data || typeof data !== 'object') return;
    // Validate by message type prefix instead of e.source reference comparison.
    // In Firefox chrome:// privileged context, e.source returns XPCNativeWrapper
    // objects that never === window.parent, silently dropping all messages.
    const t = (data.type as string) || '';
    if (!t.startsWith('leadero-')) return;

    // Runtime schema validation: reject malformed envelopes before dispatch.
    // Uses Zod so violations are caught early in debug output instead of
    // surfacing as cryptic undefined errors downstream.
    const schema =
      t === 'leadero-req'
        ? RequestEnvelopeSchema
        : t === 'leadero-res'
          ? ResponseEnvelopeSchema
          : t === 'leadero-notify'
            ? NotifyEnvelopeSchema
            : null;
    if (schema) {
      const parsed = schema.safeParse(data);
      if (!parsed.success) {
        console.warn("[PostMessageBridge] Invalid envelope:", parsed.error.issues, data);
        return;
      }
    }

    // Response to a pending request
    if (data.type === 'leadero-res' && data.id) {
      const pending = this.pending.get(data.id);
      if (pending) {
        this.pending.delete(data.id);
        window.clearTimeout(pending.timer);
        pending.resolve(restoreUndefined(data.payload));
      }
      return;
    }

    // Notification from parent
    if (data.type === 'leadero-notify' && data.event) {
      const handlers = this.handlers.get(data.event);
      if (handlers) {
        const payload = restoreUndefined(data.payload);
        for (const handler of handlers) {
          try { handler(payload); } catch (_e) { /* handler error — ignore in iframe context */ }
        }
      }
      // Wildcard — intentionally dispatched AFTER specific handlers.
      // Callers registering both a specific event and '*' will receive two
      // notifications. This matches BridgeTransport.ts:112-118 wildcard-dispatch behavior.
      const wildcard = this.handlers.get('*');
      if (wildcard) {
        for (const handler of wildcard) {
          try { handler(data); } catch (_e) { /* wildcard handler error — ignore in iframe context */ }
        }
      }
    }
  }
}
