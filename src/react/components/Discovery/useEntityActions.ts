/** Extracted from DomainDetail.tsx */
import { useState, useCallback } from 'react';
import { discRequest } from '../../utils/discoveryBridge';
import type { DomainEntity, EntityType } from '../../../types/discovery';
import { getString } from '../../utils/locale';
import { useConfirm } from '../ui/ConfirmDialog';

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
 * 删除操作走公用 ConfirmDialog 弹窗（useConfirm），不再行内二次点击。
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
  const confirm = useConfirm();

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

  const handleDeleteEntityClick = useCallback(async (entity: DomainEntity) => {
    const ok = await confirm({
      message: getString('discovery-delete-domain-confirm-again'),
      confirmLabel: getString('discovery-delete-domain'),
      danger: true,
    });
    if (ok) await handleDeleteEntity(entity);
  }, [confirm, handleDeleteEntity]);

  const handleDeleteDomainClick = useCallback(async () => {
    setHeaderMenuOpen(false);
    const ok = await confirm({
      message: getString('discovery-delete-domain-confirm-again'),
      confirmLabel: getString('discovery-delete-domain'),
      danger: true,
    });
    if (ok) onDeleteDomain?.(domainId);
  }, [confirm, onDeleteDomain, domainId, setHeaderMenuOpen]);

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
    handleSaveEntity,
    handleDeleteEntity,
    handleDeleteEntityClick,
    handleDeleteDomainClick,
    handleCancelMining,
  };
}
