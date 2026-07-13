/**
 * BaseWindowBridge — Abstract base class for iframe WindowBridge implementations.
 *
 * Provides shared infrastructure for all non-Chat WindowBridge classes:
 * - iframe lifecycle (initialize, setIframeWindow, destroy)
 * - postMessage routing (handleIframeMessage, sendResponse)
 * - iframe notification (sendNotifyToIframe, dispatchNotify)
 * - Optional throttle support for high-frequency progress events
 *
 * Subclasses only need to implement handleRequest() with their business logic.
 *
 * NOT used by ChatWindowBridge (dual-mode architecture is fundamentally different).
 */

import { replaceUndefined, restoreUndefined } from './PostMessageBridge';
import { toErrorMessage } from '../utils/error';
import { handleLocaleRequest } from './localeHelpers';
// Re-export for subclass convenience (avoids double import from PostMessageBridge)
export { restoreUndefined } from './PostMessageBridge';

export abstract class BaseWindowBridge {
  protected iframeWindow: Window | null = null;
  protected destroyed = false;

  /** Throttle state for high-frequency progress events (optional, used by subclass). */
  protected progressThrottleTimer: ReturnType<typeof setTimeout> | null = null;
  protected pendingProgressEvent: any = null;

  /**
   * Initialize the bridge on a XUL parent window.
   * @param bridgeKey - Property name to expose on win (e.g. 'brainBridge' → win.__brainBridge)
   */
  protected initialize(win: Window, bridgeKey: string): void {
    (win as any)[`__${bridgeKey}`] = this;
  }

  setIframeWindow(iframeWindow: Window): void {
    this.iframeWindow = iframeWindow;
  }

  /**
   * Handle a postMessage from the iframe.
   * Routes 'leadero-req' to handleRequest(), 'leadero-notify' to handleNotify().
   * Uses setTimeout(0) to decouple Promise rejections from Gecko event handlers.
   */
  handleIframeMessage(data: any, source: Window): void {
    if (this.destroyed) return;
    if (!data || typeof data !== 'object') return;

    const type = data.type || '';
    if (type === 'leadero-req' && data.id != null) {
      const payload = restoreUndefined(data.payload);
      const method = data.method as string | undefined;

      // Shared locale routing (all Bridges handle locale.* the same way)
      if (method?.startsWith('locale.')) {
        const result = handleLocaleRequest(method, payload);
        if (result !== undefined) {
          this.sendResponse(data.id, result, null, source);
          return;
        }
      }

      if (!method) {
        this.sendResponse(data.id, null, 'method is required', source);
        return;
      }

      setTimeout(() => {
        this.handleRequest(method, payload, data.id, source).catch((e: any) => {
          this.sendResponse(data.id, null, toErrorMessage(e), source);
        });
      }, 0);
    } else if (type === 'leadero-notify') {
      const payload = restoreUndefined(data.payload);
      setTimeout(() => {
        try { this.handleNotify(data.event, payload); }
        catch (_e) { Zotero.debug(`[Leadero] bridge handleNotify error: ${_e}`); }
      }, 0);
    }
  }

  /**
   * Handle an incoming request from the iframe.
   * Subclasses must implement their own try/catch and call sendResponse() themselves.
   * The .catch() in handleIframeMessage provides a fallback error response.
   */
  protected abstract handleRequest(
    method: string,
    payload: any,
    id: string | number,
    source: Window,
  ): Promise<void>;

  /** Send a structured response back to the iframe. */
  protected sendResponse(
    id: string | number,
    result: any,
    error: string | null,
    source: Window,
  ): void {
    if (this.destroyed) return;
    try {
      if (source.closed) return;
      source.postMessage(
        {
          type: 'leadero-res',
          id,
          payload: replaceUndefined(error
            ? { success: false, error }
            : { success: true, data: result }),
        },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  /** Handle a fire-and-forget notification from the iframe. Default: no-op. */
  protected handleNotify(_event: string, _payload: any): void {}

  /**
   * Push a notification to the iframe via postMessage.
   * Override in subclasses that need throttling.
   */
  sendNotifyToIframe(event: string, payload: any): void {
    if (this.destroyed) return;
    this.dispatchNotify(event, payload);
  }

  /** Low-level dispatch: send a leadero-notify message to the iframe. */
  protected dispatchNotify(event: string, payload: any): void {
    if (this.destroyed) return;
    try {
      const target = this.iframeWindow;
      if (!target || (target as any).closed) return;
      target.postMessage(
        { type: 'leadero-notify', event, payload: replaceUndefined(payload) },
        '*',
      );
    } catch {
      // Window may have closed
    }
  }

  /**
   * Throttled notification helper for high-frequency progress events.
   * Coalesces events over 200ms intervals; non-throttleable events dispatch immediately.
   * @param shouldThrottle - Whether this specific event should be throttled
   */
  protected throttleNotify(event: string, payload: any, shouldThrottle: boolean): void {
    if (this.destroyed) return;

    if (shouldThrottle) {
      this.pendingProgressEvent = payload;
      if (!this.progressThrottleTimer) {
        this.progressThrottleTimer = setTimeout(() => {
          this.progressThrottleTimer = null;
          const ev = this.pendingProgressEvent;
          this.pendingProgressEvent = null;
          if (ev && !this.destroyed) this.dispatchNotify(event, ev);
        }, 200);
      }
      return;
    }

    this.dispatchNotify(event, payload);
  }

  /** Clear throttle timer and pending event. Call in destroy() before super.destroy(). */
  protected destroyThrottle(): void {
    if (this.progressThrottleTimer) {
      clearTimeout(this.progressThrottleTimer);
      this.progressThrottleTimer = null;
    }
    this.pendingProgressEvent = null;
  }

  /** Destroy the bridge. Subclasses may override; BaseWindowBridge handles
   *  throttle cleanup automatically — subclasses only need to add their own
   *  cleanup (abort controllers, pending operations, etc.). */
  destroy(): void {
    this.destroyThrottle();
    this.destroyed = true;
    this.iframeWindow = null;
  }
}
