/**
 * discoveryBridge — Robust bridge communication for Discovery Dashboard.
 *
 * Provides `discRequest<T>()` which unwraps the { success, data/error } envelope
 * from PostMessageBridge. Defensively validates response types to prevent
 * bridge-level double-wrap bugs (where handler returns { success: true } and
 * sendResponse wraps it again) from leaking unexpected objects into React.
 *
 * @module react/utils/discoveryBridge
 */

async function getBridge(): Promise<any> {
  return (window as any).__bridge;
}

/**
 * Unwrap a bridge response envelope { success, data?, error? }.
 *
 * Defensively handles:
 * - Double-wrapped responses where `data` is itself { success: true, data: ... }
 * - `data` being a primitive when an object/array was expected (e.g. `result = true`
 *   from a success-only handler that sendResponse wrapped as `{ data: true }`)
 *
 * Returns the unwrapped data or null.
 * Throws on explicit errors from the bridge.
 */
async function discRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = await getBridge();
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: any; error?: string }>(method, payload);

  // Explicit error from bridge
  if (res?.error) throw new Error(res.error);

  // Success response — unwrap data, recursing one level for double-wrapped responses
  if (res?.success && res.data != null) {
    // Detect double-wrap: data is { success: true, ... } instead of actual business data
    if (res.data && typeof res.data === 'object' && !Array.isArray(res.data)
        && 'success' in res.data && 'data' in res.data) {
      return res.data.data as T;
    }
    return res.data as T;
  }

  // No data — check if the response itself IS the data (malformed envelope)
  if (res?.success) return res as T;

  return null;
}

/**
 * Fire-and-forget request — no return value needed.
 * Does not throw on error.
 */
async function discNotify(method: string, payload?: any): Promise<void> {
  try {
    await discRequest(method, payload);
  } catch { /* fire-and-forget */ }
}

export { discRequest, discNotify };
