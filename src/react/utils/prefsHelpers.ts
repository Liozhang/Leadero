/**
 * Shared prefs helpers for reading/writing dynamic preferences.
 * Used by useInputHistory and useSearchHistory to avoid duplication.
 */
import { runningInIframe } from './bridge';

export async function prefsGetDynamic(key: string): Promise<any> {
  if (runningInIframe()) {
    const bridge = (window as any).__bridge;
    if (bridge) {
      const res = await bridge.request('prefs.getDynamic', { key });
      return res?.data;
    }
    return null;
  }
  return (window as any).leaderoAPI?.prefs?.getDynamic?.(key) ?? null;
}

export async function prefsSetDynamic(key: string, value: any): Promise<void> {
  if (runningInIframe()) {
    const bridge = (window as any).__bridge;
    if (bridge) {
      await bridge.request('prefs.setDynamic', { key, value });
    }
    return;
  }
  (window as any).leaderoAPI?.prefs?.setDynamic?.(key, value);
}
