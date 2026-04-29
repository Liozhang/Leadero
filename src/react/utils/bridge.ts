/**
 * Bridge helper — provides typed send/receive utilities over BridgeTransport.
 *
 * React side uses `sendToBackend(type, payload)` instead of raw CustomEvents.
 * Falls back to direct CustomEvent dispatch if transport is not yet available.
 */

import { BridgeTransport } from '../../bridge/BridgeTransport';

/** Get the shared BridgeTransport instance (set by ChatWindowBridge on window) */
function getTransport(): BridgeTransport | null {
  return (window as any).__bridgeTransport ?? null;
}

/**
 * Send a notification to the backend.
 * Uses BridgeTransport when available, falls back to direct CustomEvent.
 */
export function sendToBackend(type: string, payload?: any): void {
  const transport = getTransport();
  if (transport) {
    transport.notify(type, payload);
  } else {
    // Fallback: direct CustomEvent (backward compat during initialization)
    window.dispatchEvent(new CustomEvent(`leadero:${type}`, { detail: payload }));
  }
}

/**
 * Subscribe to backend events via BridgeTransport.
 * Falls back to direct CustomEvent listener if transport is not yet available.
 */
export function onBackendEvent(
  type: string,
  handler: (payload: any) => void,
): () => void {
  const transport = getTransport();
  if (transport) {
    return transport.on(type, handler);
  }

  // Fallback: direct CustomEvent listener
  const eventHandler = (e: Event) => {
    handler((e as CustomEvent).detail);
  };
  window.addEventListener(`leadero:${type}`, eventHandler);
  return () => window.removeEventListener(`leadero:${type}`, eventHandler);
}
