/** Extracted from DomainDetail.tsx */
import { useState, useEffect, useCallback, useMemo } from 'react';
import { PostMessageBridge } from '../../../bridge/PostMessageBridge';
import { getString } from '../../utils/locale';
import { discRequest } from '../../utils/discoveryBridge';
import type { ResearchDomain, DomainEntity, EntityType } from '../../../types/discovery';

// This runs inside the iframe. __bridge is set by index.tsx on the iframe window
// when the 'leadero-discovery-init' message is received (not __discoveryBridge which is on the XUL parent).
const bridge = (): PostMessageBridge => (window as any).__bridge;

export const PAGE_SIZE = 20;

/**
 * Loads domain state + paginated entities, subscribes to mining/task progress
 * events, and exposes aggregate counts.
 */
export function useDomainData(
  domainId: string,
  activeTab: EntityType | 'overview',
  page: number,
) {
  const [domain, setDomain] = useState<ResearchDomain | null>(null);
  const [entities, setEntities] = useState<DomainEntity[]>([]);
  const [entityCounts, setEntityCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(true);
  const [totalEntities, setTotalEntities] = useState(0);
  const [entityError, setEntityError] = useState<string | null>(null);
  const [activeTaskSession, setActiveTaskSession] = useState<{ sessionId: string; domainId: string } | null>(null);
  const [miningError, setMiningError] = useState<string | null>(null);

  const fetchDomain = useCallback(async () => {
    try {
      const state = await discRequest<any>('discovery.getDomainState', { domainId });
      if (state) {
        setDomain(state.domain);
        setEntityCounts(state.entityCounts || {});
      }
    } catch (e: any) {
      setEntityError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-entities-load-error')));
    }
  }, [domainId]);

  const fetchEntities = useCallback(async () => {
    if (activeTab === 'overview') return;
    setLoading(true);
    setEntityError(null);
    try {
      const result = await discRequest<{ items: DomainEntity[]; total: number }>(
        'discovery.getEntities',
        { domainId, entityType: activeTab, page, pageSize: PAGE_SIZE, sortBy: 'confidence' },
      );
      if (result) {
        setEntities(result.items);
        setTotalEntities(result.total);
      }
    } catch (e: any) {
      setEntityError(typeof e?.message === 'string' ? e.message : String(e?.message || e || getString('discovery-entities-load-error')));
    }
    setLoading(false);
  }, [domainId, activeTab, page]);

  useEffect(() => { fetchDomain(); }, [fetchDomain]);
  useEffect(() => { fetchEntities(); }, [fetchEntities]);

  // Clear activeTaskSession when switching domains
  useEffect(() => { setActiveTaskSession(null); }, [domainId]);

  // Listen for mining progress notifications
  useEffect(() => {
    const b = bridge();
    if (!b) return;
    const unsub = b.on('discovery.miningProgress', (payload: any) => {
      if (payload?.domainId === domainId) {
        fetchDomain();
        if (activeTab !== 'overview') fetchEntities();
      }
    });
    const unsub2 = b.on('discovery.miningComplete', (payload: any) => {
      if (payload?.domainId === domainId) {
        fetchDomain();
        if (activeTab !== 'overview') fetchEntities();
      }
    });
    const unsub3 = b.on('discovery.miningError', (payload: any) => {
      if (payload?.domainId === domainId) {
        // Bridge rolls back domain status to 'active'; refresh state so UI
        // doesn't stay stuck on 'mining'. Surface the error message, too.
        setMiningError(typeof payload?.error === 'string' && payload.error
          ? payload.error
          : getString('discovery-mining-start-failed'));
        fetchDomain();
        if (activeTab !== 'overview') fetchEntities();
      }
    });
    return () => { unsub(); unsub2(); unsub3(); };
  }, [domainId, activeTab, fetchDomain, fetchEntities]);

  // Listen for task progress — auto-set activeTaskSession when a task starts
  useEffect(() => {
    const b = bridge();
    if (!b) return;
    const unsub = b.on('discovery.taskProgress', (payload: any) => {
      if (payload?.domainId === domainId && payload?.sessionId) {
        setActiveTaskSession((prev) => {
          if (prev?.sessionId === payload.sessionId) return prev;
          return { sessionId: payload.sessionId, domainId };
        });
        // Clear on completion or error
        if (payload.stage === 'done' || payload.stage === 'error') {
          // Don't clear immediately — let user see the completed report
        }
      }
    });
    return () => { unsub(); };
  }, [domainId]);

  const totalEntityCount = useMemo(
    () => Object.values(entityCounts).reduce((a, b) => a + b, 0),
    [entityCounts],
  );

  return {
    domain,
    setDomain,
    entities,
    entityCounts,
    loading,
    totalEntities,
    entityError,
    setEntityError,
    activeTaskSession,
    setActiveTaskSession,
    fetchDomain,
    fetchEntities,
    totalEntityCount,
    miningError,
    setMiningError,
  };
}
