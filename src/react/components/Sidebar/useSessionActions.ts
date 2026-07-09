/** Extracted from SessionPane.tsx */
import { useCallback } from 'react';
import { useSetAtom } from 'jotai';
import { getString } from '../../utils/locale';
import { sendToBackend } from '../../utils/bridge';
import { addToastAtom, activeSessionIdAtom, activeSoulIdAtom } from '../../atoms/chat';
import { sessionsAtom, sidebarChatSessionIdAtom } from '../../atoms/sidebar';
import type { ChatSession } from '../../../types/chat';
import type { LeaderoAPI } from '../../../bridge/types';

export interface UseSessionActionsArgs {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeSoulId: string | null;
  onSelectSession?: (id: string) => void;
  api: LeaderoAPI | null;
  setDeletingId: (id: string | null) => void;
  setPendingDeleteId: (id: string | null) => void;
  pendingDeleteId: string | null;
  setPinningId: (id: string | null) => void;
  setRenamingId: (id: string | null) => void;
  setSwitchingSoul: (v: boolean) => void;
  setSoulDropdownOpen: (v: boolean) => void;
  jumpValue: string;
  setJumpValue: (v: string) => void;
  setJumpError: (v: string) => void;
}

export function useSessionActions(args: UseSessionActionsArgs) {
  const {
    sessions,
    activeSessionId,
    activeSoulId,
    onSelectSession,
    api,
    setDeletingId,
    setPendingDeleteId,
    pendingDeleteId,
    setPinningId,
    setRenamingId,
    setSwitchingSoul,
    setSoulDropdownOpen,
    jumpValue,
    setJumpValue,
    setJumpError,
  } = args;

  const setSessions = useSetAtom(sessionsAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const setActiveSoulId = useSetAtom(activeSoulIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const addToast = useSetAtom(addToastAtom);

  function handleSelectSession(id: string) {
    setActiveSessionId(id);
    if (onSelectSession) {
      onSelectSession(id);
    } else {
      setSidebarChatSession(id);
    }
  }

  async function handleDeleteSession(id: string) {
    if (pendingDeleteId === id) {
      setPendingDeleteId(null);
    } else {
      setPendingDeleteId(id);
      setTimeout(() => setPendingDeleteId(null), 3000);
      return;
    }

    const sessionToRemove = sessions.find((s) => s.id === id);
    // Optimistic removal
    setSessions(sessions.filter((s) => s.id !== id));
    setDeletingId(id);
    try {
      if (!api?.chat?.deleteSession) return;
      await api.chat.deleteSession(id);
      addToast({ message: getString('session-batch-delete-success', { count: 1 }), severity: 'success' });
      if (activeSessionId === id) {
        const remaining = sessions.filter((s) => s.id !== id);
        if (remaining.length > 0) {
          setActiveSessionId(remaining[0].id);
        }
      }
    } catch {
      // Revert optimistic removal
      if (sessionToRemove) {
        setSessions((prev) => {
          const idx = prev.findIndex((s) => s.updatedAt <= sessionToRemove.updatedAt);
          if (idx === -1) return [...prev, sessionToRemove];
          const next = [...prev];
          next.splice(idx, 0, sessionToRemove);
          return next;
        });
      }
      addToast({ message: getString('chat-error-delete-session'), severity: 'error' });
    } finally {
      setDeletingId(null);
    }
  }

  async function handlePinSession(id: string) {
    const session = sessions.find((s) => s.id === id);
    // Optimistic toggle
    const oldPinned = session?.pinned ?? false;
    setSessions(sessions.map((s) => (s.id === id ? { ...s, pinned: !oldPinned } : s)));
    setPinningId(id);
    try {
      if (!api?.session?.toggleSessionPin) return;
      const pinned = await api.session.toggleSessionPin(id);
      // Use server result to ensure consistency
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, pinned } : s)));
    } catch {
      // Revert optimistic toggle
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, pinned: oldPinned } : s)));
      addToast({ message: getString('chat-error-toggle-pin'), severity: 'error' });
    } finally {
      setPinningId(null);
    }
  }

  async function handleRenameSession(id: string, title: string) {
    const session = sessions.find((s) => s.id === id);
    const oldTitle = session?.title ?? '';
    // Optimistic update
    setSessions(sessions.map((s) => (s.id === id ? { ...s, title } : s)));
    setRenamingId(id);
    try {
      if (!api?.chat?.updateSessionTitle) return;
      await api.chat.updateSessionTitle(id, title);
    } catch {
      // Revert title
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title: oldTitle } : s)));
      addToast({ message: getString('chat-error-rename-session'), severity: 'error' });
    } finally {
      setRenamingId(null);
    }
  }

  function handleExportSession(id: string) {
    try {
      sendToBackend('exportChat', { sessionId: id, format: 'markdown' });
    } catch {
      addToast({ message: getString('sidebar-error-export'), severity: 'error' });
    }
  }

  function handleAttachItems() {
    try {
      sendToBackend('attachItems');
    } catch {
      addToast({ message: getString('sidebar-error-import'), severity: 'error' });
    }
  }

  async function handleAgentSelect(soulId: string) {
    const previousSoulId = activeSoulId;
    setActiveSoulId(soulId);
    setSoulDropdownOpen(false);
    setSwitchingSoul(true);
    try {
      await sendToBackend('switchSoul', { soulId });
    } catch {
      setActiveSoulId(previousSoulId ?? 'default');
      addToast({ message: getString('sidebar-error-switch-soul'), severity: 'error' });
    } finally {
      setSwitchingSoul(false);
    }
  }

  function handleJumpToSession() {
    const id = jumpValue.trim();
    if (!id) return;
    const found = sessions.find((s) => s.id === id);
    if (found) {
      handleSelectSession(found.id);
      setJumpError('');
    } else {
      setJumpError(getString('sidebar-jump-not-found'));
    }
    setJumpValue('');
  }

  const handleDeleteCallback = useCallback(
    (id: string) => handleDeleteSession(id),
    [sessions, activeSessionId, pendingDeleteId],
  );
  const handlePinCallback = useCallback(
    (id: string) => handlePinSession(id),
    [sessions],
  );
  const handleRenameCallback = useCallback(
    (id: string, title: string) => handleRenameSession(id, title),
    [sessions],
  );
  const handleExportCallback = useCallback(
    (id: string) => handleExportSession(id),
    [],
  );

  return {
    handleSelectSession,
    handleDeleteSession,
    handlePinSession,
    handleRenameSession,
    handleExportSession,
    handleAttachItems,
    handleAgentSelect,
    handleJumpToSession,
    handleDeleteCallback,
    handlePinCallback,
    handleRenameCallback,
    handleExportCallback,
  };
}
