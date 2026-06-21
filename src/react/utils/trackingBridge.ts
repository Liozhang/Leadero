/**
 * trackingBridge — Bridge communication for Page Monitor Dashboard.
 *
 * Provides `trackRequest<T>()` which unwraps the { success, data/error } envelope
 * from PostMessageBridge. Mirrors discoveryBridge.ts exactly.
 *
 * Response flow:
 *   TrackingWindowBridge.sendResponse sends:
 *     { type: 'leadero-res', id, payload: { success, data/error } }
 *   PostMessageBridge.handleMessage resolves pending with:
 *     restoreUndefined(data.payload)  →  { success, data/error }
 *
 * @module react/utils/trackingBridge
 */

import type { PostMessageBridge } from '../../bridge/PostMessageBridge';

function getBridge(): PostMessageBridge | null {
  return (window as any).__bridge ?? null;
}

/**
 * Unwrap a bridge response envelope { success, data?, error? }.
 *
 * Returns the unwrapped data or null.
 * Throws on explicit errors from the bridge.
 */
async function trackRequest<T = any>(method: string, payload?: any, timeoutMs?: number): Promise<T | null> {
  const b = getBridge();
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: any; error?: string }>(method, payload, timeoutMs);

  // Explicit error from bridge
  if (res?.error) throw new Error(res.error);

  // Success response with data — unwrap
  if (res?.success && res.data != null) {
    return res.data as T;
  }

  return null;
}

/**
 * Fire-and-forget request — no return value needed.
 * Does not throw on error.
 */
async function trackNotify(method: string, payload?: any): Promise<void> {
  try {
    await trackRequest(method, payload);
  } catch { /* fire-and-forget */ }
}

export { trackRequest, trackNotify };
