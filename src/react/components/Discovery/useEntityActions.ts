/** Extracted from DomainDetail.tsx */
import { useState, useCallback, useRef, useEffect } from 'react';
import { discRequest } from '../../utils/discoveryBridge';
import type { DomainEntity, EntityType } from '../../../types/discovery';

interface SaveEntityInput {
  domainId: string;
  entityType: EntityType;
  name: string;
  description: string;
  metadata: Record<string, any>;
}

/**
 * All entity CRUD + mining control handlers for DomainDetail.
 *
 * Each pending-* flag implements a two-step confirm: first click arms the
 * action, second click within 3s commits it.
 */
export function useEntityActions(
  domainId: string,
  editEntity: DomainEntity | null,
  fetchEntities: () => Promise<void>,
  fetchDomain: () => Promise<void>,
  setEditEntity: (e: DomainEntity | null) => void,
  setShowAddForm: (v: boolean) => void,
  setHeaderMenuOpen: (v: boolean) => void,
  setDomainError: (v: string | null) => void,
  onDeleteDomain?: (domainId: string) => void,
) {
  const [cancellingMining, setCancellingMining] = useState(false);
  const [pendingDeleteEntityId, setPendingDeleteEntityId] = useState<number | null>(null);
  const [pendingDeleteDomain, setPendingDeleteDomain] = useState(false);

  // Two-step confirm timers — cleared on unmount so no setState fires
  // against an unmounted component (React warning / no-op).
  const entityConfirmTimerRef = useRef<number | null>(null);
  const domainConfirmTimerRef = useRef<number | null>(null);
  useEffect(() => {
    return () => {
      if (entityConfirmTimerRef.current !== null) clearTimeout(entityConfirmTimerRef.current);
      if (domainConfirmTimerRef.current !== null) clearTimeout(domainConfirmTimerRef.current);
    };
  }, []);

  const handleSaveEntity = useCallback(async (data: SaveEntityInput): Promise<boolean> => {
    if (editEntity) {
      // Edit mode — call updateEntity (W5)
      const ok = await discRequest<any>('discovery.updateEntity', {
        entityId: editEntity.id,
        patch: {
          name: data.name,
          description: data.description,
          metadata: JSON.stringify(data.metadata),
        },
      });
      if (ok) {
        setEditEntity(null);
        fetchEntities();
        fetchDomain();
        return true;
      }
      return false;
    }
    // Add mode
    const result = await discRequest<any>('discovery.addEntity', data);
    if (result) {
      setShowAddForm(false);
      fetchEntities();
      fetchDomain();
      return true;
    }
    return false;
  }, [editEntity, fetchEntities, fetchDomain, setEditEntity, setShowAddForm]);

  const handleDeleteEntity = useCallback(async (entity: DomainEntity) => {
    try {
      await discRequest('discovery.deleteEntity', { entityId: entity.id });
      fetchEntities();
      fetchDomain();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e);
      setDomainError(msg);
    }
  }, [fetchEntities, fetchDomain, setDomainError]);

  const handleDeleteEntityClick = useCallback((entity: DomainEntity) => {
    if (pendingDeleteEntityId === entity.id) {
      if (entityConfirmTimerRef.current !== null) {
        clearTimeout(entityConfirmTimerRef.current);
        entityConfirmTimerRef.current = null;
      }
      setPendingDeleteEntityId(null);
      handleDeleteEntity(entity);
    } else {
      setPendingDeleteEntityId(entity.id);
      entityConfirmTimerRef.current = window.setTimeout(() => {
        entityConfirmTimerRef.current = null;
        setPendingDeleteEntityId(null);
      }, 3000);
    }
  }, [pendingDeleteEntityId, handleDeleteEntity]);

  const handleDeleteDomainClick = useCallback(() => {
    setHeaderMenuOpen(false);
    if (pendingDeleteDomain) {
      if (domainConfirmTimerRef.current !== null) {
        clearTimeout(domainConfirmTimerRef.current);
        domainConfirmTimerRef.current = null;
      }
      setPendingDeleteDomain(false);
      onDeleteDomain?.(domainId);
    } else {
      setPendingDeleteDomain(true);
      domainConfirmTimerRef.current = window.setTimeout(() => {
        domainConfirmTimerRef.current = null;
        setPendingDeleteDomain(false);
      }, 3000);
    }
  }, [pendingDeleteDomain, onDeleteDomain, domainId, setHeaderMenuOpen]);

  const handleCancelMining = useCallback(async () => {
    if (cancellingMining) return;
    setCancellingMining(true);
    setDomainError(null);
    try {
      await discRequest('discovery.cancelMining', { domainId });
      await fetchDomain();
    } catch (e: any) {
      const msg = typeof e?.message === 'string' ? e.message : String(e?.message || e);
      setDomainError(msg);
    } finally {
      setCancellingMining(false);
    }
  }, [cancellingMining, domainId, fetchDomain, setDomainError]);

  return {
    cancellingMining,
    pendingDeleteEntityId,
    pendingDeleteDomain,
    handleSaveEntity,
    handleDeleteEntity,
    handleDeleteEntityClick,
    handleDeleteDomainClick,
    handleCancelMining,
  };
}
