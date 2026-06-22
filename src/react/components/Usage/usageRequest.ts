import { bridgeRequest } from '../../utils/bridge';

/** Usage-specific bridge request with default 10 s timeout. */
export async function usageRequest<T = any>(method: string, payload?: any, timeoutMs?: number): Promise<T | null> {
  return bridgeRequest<T>(method, payload, timeoutMs ?? 10000);
}
