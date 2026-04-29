/**
 * Hook for typed access to window.leaderoAPI.
 */

import type { LeaderoAPI } from '../../bridge/types';

declare global {
  interface Window {
    leaderoAPI?: LeaderoAPI;
  }
}

/**
 * Returns the typed LeaderoAPI from the bridge.
 * Throws if the API is not yet loaded.
 */
export function useLeaderoAPI(): LeaderoAPI {
  const api = (typeof window !== 'undefined' ? window.leaderoAPI : undefined) as
    | LeaderoAPI
    | undefined;
  if (!api) {
    throw new Error('Leadero API not loaded. Ensure ChatWindowBridge has initialized.');
  }
  return api;
}
