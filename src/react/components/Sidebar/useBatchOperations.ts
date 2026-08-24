/** Extracted from SessionPane.tsx */
import type React from "react";
import { useSetAtom } from "jotai";
import { getString } from "../../utils/locale";
import { zoteroProgressStart } from "../../utils/zoteroNotification";
import { activeSessionIdAtom } from "../../atoms/chat";
import { sessionsAtom } from "../../atoms/sidebar";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import type { ChatSession } from "../../../types/chat";
import type { LeaderoAPI } from "../../../bridge/types";
import { safeDebug } from "../../../utils/logger";

export interface UseBatchOperationsArgs {
  sessions: ChatSession[];
  activeSessionId: string | null;
  api: LeaderoAPI | null;
  selectedIds: Set<string>;
  abortBatchRef: React.MutableRefObject<boolean>;
  setBatchMode: React.Dispatch<React.SetStateAction<boolean>>;
  setSelectedIds: React.Dispatch<React.SetStateAction<Set<string>>>;
  setBatchProgress: React.Dispatch<
    React.SetStateAction<{ current: number; total: number } | null>
  >;
}

export function useBatchOperations(args: UseBatchOperationsArgs) {
  const {
    sessions,
    activeSessionId,
    api,
    selectedIds,
    abortBatchRef,
    setBatchMode,
    setSelectedIds,
    setBatchProgress,
  } = args;

  const setSessions = useSetAtom(sessionsAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const confirm = useConfirm();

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

    // Single-shot modal confirmation (consistent with single-session delete).
    const ok = await confirm({
      message: getString("session-batch-delete-confirm", { count: ids.length }),
      danger: true,
    });
    if (!ok) return;

    abortBatchRef.current = false;
    setBatchProgress({ current: 0, total: ids.length });
    const deletedIds: string[] = [];
    let failCount = 0;
    let aborted = false;
    const progress = zoteroProgressStart(getString("session-batch-delete-title") || "Batch Delete");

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
        progress.addLine(`Deleted: ${ids[i]}`);
      } catch (e) {
        safeDebug("[Leadero] " + e);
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
      progress.addLine(getString("session-batch-delete-aborted", { count: deletedIds.length }));
    } else if (failCount === 0) {
      progress.addLine(getString("session-batch-delete-success", { count: deletedIds.length }));
    } else {
      progress.addLine(getString("session-batch-delete-partial", { success: deletedIds.length, total: ids.length, failed: failCount }));
    }
    progress.close();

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
