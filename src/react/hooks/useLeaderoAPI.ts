/**
 * Hook for typed access to window.leaderoAPI.
 * Returns null if API is not yet loaded (instead of throwing).
 */

import type { LeaderoAPI } from '../../bridge/types';

declare global {
  interface Window {
    leaderoAPI?: LeaderoAPI;
  }
}

/**
 * Returns the typed LeaderoAPI from the bridge, or null if not yet loaded.
 * Callers must handle the null case.
 */
export function useLeaderoAPI(): LeaderoAPI | null {
  const api = (typeof window !== 'undefined' ? window.leaderoAPI : undefined) as
    | LeaderoAPI
    | undefined;
  return api ?? null;
}
