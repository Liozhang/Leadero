/** Extracted from SessionPane.tsx */
import type React from 'react';
import { useSetAtom } from 'jotai';
import { getString } from '../../utils/locale';
import { addToastAtom, activeSessionIdAtom } from '../../atoms/chat';
import { sessionsAtom } from '../../atoms/sidebar';
import type { ChatSession } from '../../../types/chat';
import type { LeaderoAPI } from '../../../bridge/types';

export interface UseBatchOperationsArgs {
  sessions: ChatSession[];
  activeSessionId: string | null;
  api: LeaderoAPI | null;
  selectedIds: Set<string>;
  pendingBatchDelete: boolean;
  abortBatchRef: React.MutableRefObject<boolean>;
  setBatchMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setBatchProgress: React.Dispatch<React.SetStateAction<{ current: number; total: number } | null>>;
  setPendingBatchDelete: React.Dispatch<React.SetStateAction<boolean>>;
}

export function useBatchOperations(args: UseBatchOperationsArgs) {
  const {
    sessions,
    activeSessionId,
    api,
    selectedIds,
    pendingBatchDelete,
    abortBatchRef,
    setBatchMode,
    setSelectedIds,
    setBatchProgress,
    setPendingBatchDelete,
  } = args;

  const setSessions = useSetAtom(sessionsAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const addToast = useSetAtom(addToastAtom);

  function handleToggleBatchMode() {
    setBatchMode((prev) => !prev);
    setSelectedIds(new Set());
    setBatchProgress(null);
  }

  function handleBatchSelect(id: string) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  function handleBatchSelectAll() {
    const allIds = sessions.map((s) => s.id);
    setSelectedIds(new Set(allIds));
  }

  function handleBatchDeselectAll() {
    setSelectedIds(new Set());
  }

  async function handleBatchDelete() {
    const ids = Array.from(selectedIds);
    if (ids.length === 0) return;

    if (!pendingBatchDelete) {
      setPendingBatchDelete(true);
      setTimeout(() => setPendingBatchDelete(false), 3000);
      return;
    }
    setPendingBatchDelete(false);

    abortBatchRef.current = false;
    setBatchProgress({ current: 0, total: ids.length });
    const deletedIds: string[] = [];
    let failCount = 0;
    let aborted = false;

    for (let i = 0; i < ids.length; i++) {
      if (abortBatchRef.current) {
        aborted = true;
        break;
      }
      setBatchProgress({ current: i + 1, total: ids.length });
      try {
        if (!api?.chat?.deleteSession) continue;
        await api.chat.deleteSession(ids[i]);
        deletedIds.push(ids[i]);
      } catch {
        failCount++;
      }
    }

    setBatchProgress(null);

    // Remove successfully deleted sessions from list
    if (deletedIds.length > 0) {
      const deletedSet = new Set(deletedIds);
      setSessions((prev) => prev.filter((s) => !deletedSet.has(s.id)));
      // if active session was deleted, switch to another
      if (deletedSet.has(activeSessionId as string)) {
        const remaining = sessions.filter((s) => !deletedSet.has(s.id));
        if (remaining.length > 0) {
          setActiveSessionId(remaining[0].id);
        }
      }
    }

    if (aborted) {
      addToast({ message: getString('session-batch-delete-aborted', { count: deletedIds.length }), severity: 'warning' });
    } else if (failCount === 0) {
      addToast({ message: getString('session-batch-delete-success', { count: deletedIds.length }), severity: 'success' });
    } else {
      addToast({ message: getString('session-batch-delete-partial', { success: deletedIds.length, total: ids.length, failed: failCount }), severity: 'warning' });
    }

    // Exit batch mode
    setBatchMode(false);
    setSelectedIds(new Set());
  }

  return {
    handleToggleBatchMode,
    handleBatchSelect,
    handleBatchSelectAll,
    handleBatchDeselectAll,
    handleBatchDelete,
  };
}
