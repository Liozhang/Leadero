/**
 * Shared bridge request helper for Research Dashboard React components.
 * Unwraps bridge response: { success, data } → data, or null on failure.
 */

export async function researchRequest<T = any>(method: string, payload?: any): Promise<T | null> {
  const b = (window as any).__bridge;
  if (!b) return null;
  const res = await b.request<{ success?: boolean; data?: T; error?: string }>(method, payload);
  if (res?.success && res.data != null) return res.data;
  if (res?.error) throw new Error(res.error);
  return null;
}