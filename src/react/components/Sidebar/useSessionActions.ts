/** Extracted from SessionPane.tsx */
import { useCallback, useRef } from "react";
import { useSetAtom } from "jotai";
import { getString } from "../../utils/locale";
import { sendToBackend } from "../../utils/bridge";
import {
  addToastAtom,
  activeSessionIdAtom,
  isExecutingAtom,
  progressStepsAtom,
  streamingContentAtom,
  isStreamingAtom,
  pendingAssistantAtom,
} from "../../atoms/chat";
import { executionStateAtom } from "../../atoms/agent";
import { getStore } from "../../store";
import { sessionsAtom, sidebarChatSessionIdAtom } from "../../atoms/sidebar";
import { useAgentSwitch } from "../../hooks/useAgentSwitch";
import type { ChatSession } from "../../../types/chat";
import type { LeaderoAPI } from "../../../bridge/types";

export interface UseSessionActionsArgs {
  sessions: ChatSession[];
  activeSessionId: string | null;
  activeSoulId: string | null;
  onSelectSession?: (id: string) => void;
  api: LeaderoAPI | null;
  setDeletingId: (id: string | null) => void;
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
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const addToast = useSetAtom(addToastAtom);

  // 共享 agent 切换实现（三入口单源，见 useAgentSwitch）
  const { selectAgent } = useAgentSwitch({
    onSwitching: setSwitchingSoul,
    onSelected: () => setSoulDropdownOpen(false),
  });

  // Refs capture the latest values of state used inside callbacks so the callbacks
  // can have empty dependency arrays (stable identity). This lets child components
  // wrapped in React.memo skip re-renders when only `sessions` changes.
  const sessionsRef = useRef(sessions);
  sessionsRef.current = sessions;
  const activeSessionIdRef = useRef(activeSessionId);
  activeSessionIdRef.current = activeSessionId;
  const apiRef = useRef(api);
  apiRef.current = api;
  const onSelectSessionRef = useRef(onSelectSession);
  onSelectSessionRef.current = onSelectSession;

  const handleSelectSession = useCallback((id: string) => {
    // H-17: mirror the execution-state cleanup useSessionManager does when
    // switching sessions. Without this, `execution_end` for the OLD session
    // (skipped by useProgressEvents' isCurrentSession guard) left
    // isExecutingAtom stuck true → permanent ghost spinner in the newly
    // selected session.
    const store = getStore();
    store.set(isExecutingAtom, false);
    store.set(executionStateAtom, "idle");
    store.set(progressStepsAtom, []);
    store.set(streamingContentAtom, "");
    store.set(isStreamingAtom, false);
    store.set(pendingAssistantAtom, null);
    setActiveSessionId(id);
    if (onSelectSessionRef.current) {
      onSelectSessionRef.current(id);
    } else {
      setSidebarChatSession(id);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function handleDeleteSession(id: string) {
    const cur = sessionsRef.current;
    const sessionToRemove = cur.find((s) => s.id === id);
    if (!apiRef.current?.chat?.deleteSession) {
      // M-27: rollback the optimistic removal — the API is unavailable, so
      // the backend never deleted anything (ghost-delete otherwise persists
      // until the next refresh).
      return;
    }
    // Optimistic removal
    setSessions(cur.filter((s) => s.id !== id));
    setDeletingId(id);
    try {
      await apiRef.current.chat.deleteSession(id);
      addToast({
        message: getString("session-batch-delete-success", { count: 1 }),
        severity: "success",
      });
      if (activeSessionIdRef.current === id) {
        const remaining = cur.filter((s) => s.id !== id);
        if (remaining.length > 0) {
          setActiveSessionId(remaining[0].id);
          // M-28: sidebarChatSessionIdAtom is what actually drives ChatPane's
          // mount — without syncing it the pane stayed attached to the
          // deleted session's id.
          setSidebarChatSession(remaining[0].id);
        } else {
          // No sessions left — return to the session list view instead of
          // leaving both atoms pointing at the deleted id. activeSessionIdAtom
          // is atom<string>, so '' is its "no session" value.
          setActiveSessionId("");
          setSidebarChatSession(null);
        }
      }
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // Revert optimistic removal
      if (sessionToRemove) {
        setSessions((prev) => {
          const idx = prev.findIndex(
            (s) => s.updatedAt <= sessionToRemove.updatedAt,
          );
          if (idx === -1) return [...prev, sessionToRemove];
          const next = [...prev];
          next.splice(idx, 0, sessionToRemove);
          return next;
        });
      }
      addToast({
        message: getString("chat-error-delete-session"),
        severity: "error",
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handlePinSession(id: string) {
    const cur = sessionsRef.current;
    const session = cur.find((s) => s.id === id);
    // M-27: bail BEFORE the optimistic toggle when the API is unavailable —
    // the old early-return left a ghost pinned-state that reverted on refresh.
    if (!apiRef.current?.session?.toggleSessionPin) return;
    // Optimistic toggle
    const oldPinned = session?.pinned ?? false;
    setSessions(
      cur.map((s) => (s.id === id ? { ...s, pinned: !oldPinned } : s)),
    );
    setPinningId(id);
    try {
      const pinned = await apiRef.current.session.toggleSessionPin(id);
      // Use server result to ensure consistency
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, pinned } : s)),
      );
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // Revert optimistic toggle
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, pinned: oldPinned } : s)),
      );
      addToast({
        message: getString("chat-error-toggle-pin"),
        severity: "error",
      });
    } finally {
      setPinningId(null);
    }
  }

  async function handleRenameSession(id: string, title: string) {
    const cur = sessionsRef.current;
    const session = cur.find((s) => s.id === id);
    const oldTitle = session?.title ?? "";
    // M-27: bail BEFORE the optimistic rename when the API is unavailable.
    if (!apiRef.current?.chat?.updateSessionTitle) return;
    // Optimistic update
    setSessions(cur.map((s) => (s.id === id ? { ...s, title } : s)));
    setRenamingId(id);
    try {
      await apiRef.current.chat.updateSessionTitle(id, title);
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // Revert title
      setSessions((prev) =>
        prev.map((s) => (s.id === id ? { ...s, title: oldTitle } : s)),
      );
      addToast({
        message: getString("chat-error-rename-session"),
        severity: "error",
      });
    } finally {
      setRenamingId(null);
    }
  }

  function handleExportSession(id: string) {
    try {
      sendToBackend("exportChat", { sessionId: id, format: "markdown" });
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      addToast({
        message: getString("sidebar-error-export"),
        severity: "error",
      });
    }
  }

  function handleAttachItems() {
    try {
      sendToBackend("attachItems");
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      addToast({
        message: getString("sidebar-error-import"),
        severity: "error",
      });
    }
  }

  async function handleAgentSelect(soulId: string) {
    // 共享实现见 useAgentSwitch：setActiveSoulIdAtom（UI 高亮 + prompt/history）
    // + setSelectedAgentIdAtom（agentId 路由，漏掉则工具白名单/权限矩阵静默丢失）
    // + switchSoul + 失败回滚。三处入口（AgentRail/Toolbar/SessionPane）单源。
    await selectAgent(soulId, activeSoulId);
  }

  function handleJumpToSession() {
    const id = jumpValue.trim();
    if (!id) return;
    const found = sessionsRef.current.find((s) => s.id === id);
    if (found) {
      handleSelectSession(found.id);
      setJumpError("");
    } else {
      setJumpError(getString("sidebar-jump-not-found"));
    }
    setJumpValue("");
  }

  // Stable callbacks — empty deps so child components memoized with React.memo
  // don't re-render just because `sessions` changed. They read fresh state via refs.
  const handleDeleteCallback = useCallback(
    (id: string) => handleDeleteSession(id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const handlePinCallback = useCallback(
    (id: string) => handlePinSession(id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const handleRenameCallback = useCallback(
    (id: string, title: string) => handleRenameSession(id, title),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );
  const handleExportCallback = useCallback(
    (id: string) => handleExportSession(id),
    // eslint-disable-next-line react-hooks/exhaustive-deps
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
