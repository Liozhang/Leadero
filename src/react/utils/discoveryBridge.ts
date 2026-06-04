/**
 * discoveryBridge — Shared helper for Discovery Dashboard bridge communication.
 *
 * Provides `discRequest<T>()` which wraps PostMessageBridge for the
 * Discovery iframe, unwrapping the { success, data/error } envelope.
 *
 * @module react/utils/discoveryBridge
 */

async function getBridge(): Promise<any> {
  return (window as any).__bridge;
}

async function discRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = await getBridge();
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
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
