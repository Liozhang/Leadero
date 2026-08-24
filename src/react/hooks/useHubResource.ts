/**
 * useHubResource — unified data-fetching hook for Hub panes.
 *
 * Eliminates the fetch/loading/error/stale-guard/refresh-on-activate quintet
 * that was copy-pasted across 5 panes (GraphPane, HomePane, UsageDashboard,
 * BrainPane, FollowingPane). Each had its own reqIdRef + mountedRef + double-
 * effect; this hook unifies them.
 *
 * Features:
 *   - Stale-request guard (reqId): concurrent fetches from keep-alive activation
 *     flapping don't overwrite newer data.
 *   - mount-once fetch + refresh-on-activate (skips first activate to avoid
 *     double-fetch on initial mount, mirroring the mountedRef pattern).
 *   - loading / error / data state.
 *
 * Usage:
 *   const { data, loading, error, refresh } = useHubResource(
 *     'hub.getHomeStats',
 *     { isActive: func === 'home' },
 *   );
 *
 * @module react/hooks/useHubResource
 */

import { useState, useCallback, useEffect, useRef } from "react";
import { hubRequest } from "../utils/hubBridge";
import { bridgeRequest } from "../utils/bridge";
import { toErrorMessage } from "../utils/error";

export interface UseHubResourceOptions {
  /** When true (panel visible), triggers a refresh. The first transition to
   *  active is skipped (mount effect already fetched) to avoid double-fetch. */
  isActive?: boolean;
  /** Request timeout in ms (default 8000). */
  timeoutMs?: number;
  /** Payload to pass with the request. */
  payload?: any;
  /** Transport: 'hub' uses hubRequest (HubWindowBridge), 'bridge' uses
   *  bridgeRequest (ChatWindowBridge/SidebarBridge). Default 'hub'.
   *  Use 'bridge' for RPCs only registered on the Chat bridge (e.g. brain.*). */
  transport?: 'hub' | 'bridge';
}

export interface UseHubResourceResult<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

/**
 * Hub 列表/统计类 RPC 的标准超时（v1.53 审计批 B2：原 6000 魔数散布 4 处）。
 * 长任务（如 brain 抽取轮询）应显式传更大的 timeoutMs，勿改此常量。
 */
export const HUB_RESOURCE_TIMEOUT_MS = 6000;

export function useHubResource<T = any>(
  rpcMethod: string,
  options: UseHubResourceOptions = {},
): UseHubResourceResult<T> {
  const { isActive, timeoutMs = 8000, payload, transport = 'hub' } = options;

  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Stale-request guard: keep-alive activation flapping triggers concurrent
  // fetches; only the latest one's result is kept.
  const reqIdRef = useRef(0);

  // mountedRef: skip the first isActive transition (mount effect already fired).
  const mountedRef = useRef(false);

  // initialMountRef: only flash the loading spinner on the very first mount.
  // Keep-alive re-activations and explicit retries should silently refresh
  // in the background when data already exists.
  const initialMountRef = useRef(true);

  const refresh = useCallback(async () => {
    const myId = ++reqIdRef.current;
    if (initialMountRef.current) {
      setLoading(true);
    }
    setError(null);
    try {
      const fn = transport === 'bridge' ? bridgeRequest<T> : hubRequest<T>;
      const result = await fn(rpcMethod, payload, timeoutMs);
      if (myId !== reqIdRef.current) return; // stale, discard
      setData(result ?? null);
    } catch (e: any) {
      if (myId !== reqIdRef.current) return;
      setData(null);
      setError(toErrorMessage(e));
    } finally {
      if (myId === reqIdRef.current) {
        if (initialMountRef.current) initialMountRef.current = false;
        setLoading(false);
      }
    }
  }, [rpcMethod, payload, timeoutMs, transport]);

  // Mount: fetch once.
  useEffect(() => {
    refresh();
  }, [refresh]);

  // Activate: refresh on re-entry, skip first (mount already fetched).
  useEffect(() => {
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    if (isActive) refresh();
  }, [isActive, refresh]);

  return { data, loading, error, refresh };
}
