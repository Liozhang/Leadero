/**
 * SessionPane — Full session list view with search, grouping, and agent selector.
 *
 * Used both in sidebar mode (Zotero's sidebar panel) and window mode (history button).
 * Shares the same Jotai store so data is always consistent.
 */

import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  sessionsAtom,
  groupByAtom,
  sidebarFilterAtom,
  soulsAtom,
  agentsAtom,
  sidebarChatSessionIdAtom,
  sidebarViewAtom,
} from '../../atoms/sidebar';
import { activeSessionIdAtom, activeSoulIdAtom, addToastAtom } from '../../atoms/chat';
import { getString, getSoulName } from '../../utils/locale';
import { getSoulTags } from '../../utils/soulTags';
import { PlusIcon, DownloadIcon, ChevronDownIcon, CheckIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { sendToBackend } from '../../utils/bridge';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { createSession } from '../../utils/sessionHelpers';
import { SessionList } from './SessionList';
import { SessionSearch } from './SessionSearch';

export interface SessionPaneProps {
  location?: 'library' | 'reader';
  /** Called when a session is selected (for window mode to switch back to chat) */
  onSelectSession?: (id: string) => void;
}

export function SessionPane({ location, onSelectSession }: SessionPaneProps) {
  const sessions = useAtomValue(sessionsAtom);
  const groupBy = useAtomValue(groupByAtom);
  const filterQuery = useAtomValue(sidebarFilterAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  const souls = useAtomValue(soulsAtom);
  const agents = useAtomValue(agentsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const setFilter = useSetAtom(sidebarFilterAtom);
  const setGroupBy = useSetAtom(groupByAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const setActiveSoulId = useSetAtom(activeSoulIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const setSidebarView = useSetAtom(sidebarViewAtom);
  const addToast = useSetAtom(addToastAtom);
  const api = useLeaderoAPI();

  const [agentMap, setAgentMap] = useState<Map<string, { name: string; soulId: string }>>(new Map());
  const soulMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of souls) map.set(s.id, getSoulName(s.id, s.name));
    return map;
  }, [souls]);
  const [soulDropdownOpen, setSoulDropdownOpen] = useState(false);
  const soulSelectorRef = useRef<HTMLDivElement>(null);
  const [jumpValue, setJumpValue] = useState('');
  const [jumpError, setJumpError] = useState('');
  const jumpInputRef = useRef<HTMLInputElement>(null);

  // Loading & async operation states
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [pendingBatchDelete, setPendingBatchDelete] = useState(false);
  const [pinningId, setPinningId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [switchingSoul, setSwitchingSoul] = useState(false);

  // Batch mode state
  const [batchMode, setBatchMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number } | null>(null);
  const abortBatchRef = useRef(false);

  // Load sessions on mount
  useEffect(() => {
    async function load() {
      try {
        if (!api?.chat?.listSessions) return;
        const list = await api.chat.listSessions();
        setSessions(list);
      } catch {
        addToast({ message: getString('chat-error-load-sessions'), severity: 'error' });
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [setSessions, addToast]);

  // Build agent name map (soulId -> agent name for display)
  useEffect(() => {
    const map = new Map<string, { name: string; soulId: string }>();
    for (const a of agents) map.set(a.soulId, { name: getSoulName(a.soulId || a.id, a.name), soulId: a.soulId });
    setAgentMap(map);
  }, [agents]);

  // Close soul dropdown on outside click
  useEffect(() => {
    if (!soulDropdownOpen) return;
    function handleClickOutside(e: MouseEvent) {
      if (soulSelectorRef.current && !soulSelectorRef.current.contains(e.target as Node)) {
        setSoulDropdownOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [soulDropdownOpen]);

  function handleSelectSession(id: string) {
    setActiveSessionId(id);
    if (onSelectSession) {
      onSelectSession(id);
    } else {
      setSidebarChatSession(id);
    }
  }

  async function handleNewSession() {
    try {
      // Create session in memory only — persisted to DB on first message
      const { id, session } = createSession(activeSoulId || 'default');
      setSessions([session, ...sessions]);
      setActiveSessionId(id);
      if (onSelectSession) {
        onSelectSession(id);
      } else {
        setSidebarChatSession(id);
      }
    } catch {
      addToast({ message: getString('chat-error-create-session'), severity: 'error' });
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
      setActiveSoulId(previousSoulId);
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
    [sessions, activeSessionId, deletingId],
  );
  const handlePinCallback = useCallback(
    (id: string) => handlePinSession(id),
    [sessions, pinningId],
  );
  const handleRenameCallback = useCallback(
    (id: string, title: string) => handleRenameSession(id, title),
    [sessions, renamingId],
  );
  const handleExportCallback = useCallback(
    (id: string) => handleExportSession(id),
    [],
  );

  // Batch mode handlers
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
      // If active session was deleted, switch to another
      if (deletedSet.has(activeSessionId)) {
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

  const activeAgentInfo = agentMap.get(activeSoulId);
  const activeSoulName = activeAgentInfo?.name || activeSoulId || getString('settings-default');

  return (
    <div className="sidebar-container">
      <div className="sidebar-header">
        <span className="sidebar-title">Leadero</span>
        <div className="sidebar-header-actions">
          <button className="new-session-btn" onClick={() => setSidebarView('recommend')}>
            {getString('recommend-panel-button')}
          </button>
          <button className="new-session-btn" onClick={handleNewSession}>
            <PlusIcon size={ICON.base} />
            {getString('chat-sidebar-new-session')}
          </button>
        </div>
      </div>

      {/* Agent Selector */}
      {agents.length > 0 && (
        <div className="sidebar-soul-selector" ref={soulSelectorRef}>
          <div
            className="soul-select-trigger"
            style={switchingSoul ? { opacity: 0.6, pointerEvents: 'none' } : undefined}
            onClick={() => setSoulDropdownOpen(!soulDropdownOpen)}
          >
            <span className="soul-select-label">{getString('sidebar-agent-label')}</span>
            <span className="soul-select-value">{activeSoulName}</span>
            <ChevronDownIcon size={ICON.sm} className={`soul-select-arrow ${soulDropdownOpen ? 'open' : ''}`} />
          </div>
          {soulDropdownOpen && (
            <div className="soul-select-dropdown">
              {agents.map((agent) => (
                <div
                  key={agent.id}
                  className={`soul-select-option ${agent.soulId === activeSoulId ? 'selected' : ''}`}
                  onClick={() => handleAgentSelect(agent.soulId)}
                >
                  <span className="soul-option-name">{getSoulName(agent.soulId || agent.id, agent.name)}</span>
                  {(() => {
                    const count = agent.tools?.length ?? 0;
                    const tags = getSoulTags(agent.id);
                    if (!count && !tags) return null;
                    return (
                      <span className="soul-option-tags">
                        {count ? `(${count})` : ''}
                        {count && tags ? ' ' : ''}
                        {tags}
                      </span>
                    );
                  })()}
                  {agent.description && (
                    <span className="soul-option-desc">{agent.description}</span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      <SessionSearch value={filterQuery} onChange={setFilter} />

      <div className="sidebar-actions">
        <div className="sidebar-actions-row">
          <div className="group-select" onClick={() => {
            const next = groupBy === 'date' ? 'soul' : groupBy === 'soul' ? 'none' : 'date';
            setGroupBy(next);
          }}>
            <span>
              {groupBy === 'date' ? getString('chat-sidebar-group-date') : groupBy === 'soul' ? getString('chat-sidebar-group-soul') : getString('chat-sidebar-group-all')}
            </span>
          </div>
          <div className="sidebar-action-btns">
            {!batchMode && (
              <button className="sidebar-icon-btn" onClick={handleToggleBatchMode} title={getString('session-batch-select')}>
                <CheckIcon size={ICON.sm} />
              </button>
            )}
            <button className="sidebar-icon-btn" onClick={() => handleExportSession(activeSessionId)} title={getString('sidebar-export-chat')}>
              <DownloadIcon size={ICON.sm} />
            </button>
            <button className="sidebar-icon-btn" onClick={handleAttachItems} title={getString('sidebar-attach-items')}>
              <DownloadIcon size={ICON.sm} style={{ transform: 'rotate(180deg)' }} />
            </button>
          </div>
        </div>
      </div>

      <SessionList
        sessions={sessions}
        activeSessionId={activeSessionId}
        groupBy={groupBy}
        filterQuery={filterQuery}
        loading={loading}
        onSelect={handleSelectSession}
        onDelete={handleDeleteCallback}
        onPin={handlePinCallback}
        onRename={handleRenameCallback}
        onExport={handleExportCallback}
        deletingId={deletingId}
        pinningId={pinningId}
        renamingId={renamingId}
        soulMap={soulMap}
        batchMode={batchMode}
        selectedIds={selectedIds}
        onBatchSelect={handleBatchSelect}
      />

      {/* Batch action bar */}
      {batchMode && (
        <div className="batch-action-bar">
          <div className="batch-action-left">
            <button className="batch-action-btn small" onClick={handleBatchSelectAll}>
              {getString('session-batch-select-all')}
            </button>
            <button className="batch-action-btn small" onClick={handleBatchDeselectAll}>
              {getString('session-batch-deselect-all')}
            </button>
          </div>
          <div className="batch-action-right">
            {batchProgress ? (
              <span className="batch-progress-text">
                {getString('session-batch-delete-progress', { current: batchProgress.current, total: batchProgress.total })}
              </span>
            ) : (
              <button
                className="batch-action-btn danger"
                disabled={selectedIds.size === 0}
                onClick={handleBatchDelete}
              >
                {getString('session-batch-delete', { count: selectedIds.size })}
              </button>
            )}
            <button className="batch-action-btn small" onClick={() => {
              if (batchProgress) {
                abortBatchRef.current = true;
              } else {
                handleToggleBatchMode();
              }
            }}>
              {getString('session-batch-cancel')}
            </button>
          </div>
        </div>
      )}

      {/* Jump to session ID */}
      <div className="sidebar-jump">
        <input
          ref={jumpInputRef}
          type="text"
          className="sidebar-jump-input"
          placeholder={getString('sidebar-jump-placeholder')}
          value={jumpValue}
          onChange={(e) => { setJumpValue(e.target.value); setJumpError(''); }}
          onKeyDown={(e) => { if (e.key === 'Enter') handleJumpToSession(); }}
        />
        {jumpError && (
          <div className="jump-error">
            {jumpError}
          </div>
        )}
      </div>
    </div>
  );
}
