/**
 * Sidebar — Unified entry point for all Leadero UI contexts.
 *
 * Matches beaver-zotero's Sidebar pattern:
 * - library: Session list in Zotero's main sidebar
 * - reader: Session list in Zotero's reader sidebar
 * - isWindow: Full chat UI in standalone window
 */

import React, { useState, useEffect, useCallback } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  sessionsAtom,
  groupByAtom,
  sidebarFilterAtom,
  soulsAtom,
  sidebarChatSessionIdAtom,
} from '../../atoms/sidebar';
import { activeSessionIdAtom, activeSoulIdAtom } from '../../atoms/chat';
import { getString } from '../../utils/locale';
import { PlusIcon } from '../../utils/icons';
import { sendToBackend } from '../../utils/bridge';
import { SessionList } from './SessionList';
import { SessionSearch } from './SessionSearch';
import { ChatPane } from './ChatPane';
import { DialogContainer } from '../ui/DialogContainer';
import { ToastContainer } from '../Toast/ToastContainer';

export interface SidebarProps {
  location: 'library' | 'reader';
  isWindow?: boolean;
  sessionId?: string;
  soulId?: string;
}

/** Session list view (used in sidebar context) */
function SessionPane({ location }: { location: 'library' | 'reader' }) {
  const sessions = useAtomValue(sessionsAtom);
  const groupBy = useAtomValue(groupByAtom);
  const filterQuery = useAtomValue(sidebarFilterAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  const souls = useAtomValue(soulsAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const setFilter = useSetAtom(sidebarFilterAtom);
  const setGroupBy = useSetAtom(groupByAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const setActiveSoulId = useSetAtom(activeSoulIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);

  const [soulMap, setSoulMap] = useState<Map<string, string>>(new Map());

  // Load sessions on mount
  useEffect(() => {
    async function load() {
      try {
        const api = (window as any).leaderoAPI;
        if (api?.chat?.listSessions) {
          const list = await api.chat.listSessions();
          setSessions(list);
        }
      } catch {}
    }
    load();
  }, [setSessions]);

  // Build soul name map
  useEffect(() => {
    const map = new Map<string, string>();
    for (const s of souls) map.set(s.id, s.name);
    setSoulMap(map);
  }, [souls]);

  function handleSelectSession(id: string) {
    setActiveSessionId(id);
    setSidebarChatSession(id);
  }

  async function handleNewSession() {
    try {
      const api = (window as any).leaderoAPI;
      if (api?.chat?.createSession) {
        const session = await api.chat.createSession('default');
        setSessions([session, ...sessions]);
        setActiveSessionId(session.id);
        setSidebarChatSession(session.id);
      }
    } catch {}
  }

  async function handleDeleteSession(id: string) {
    try {
      const api = (window as any).leaderoAPI;
      if (api?.chat?.deleteSession) {
        await api.chat.deleteSession(id);
        setSessions(sessions.filter((s) => s.id !== id));
        if (activeSessionId === id) {
          const remaining = sessions.filter((s) => s.id !== id);
          if (remaining.length > 0) {
            setActiveSessionId(remaining[0].id);
          }
        }
      }
    } catch {}
  }

  async function handlePinSession(id: string) {
    try {
      const api = (window as any).leaderoAPI;
      if (api?.session?.toggleSessionPin) {
        const pinned = await api.session.toggleSessionPin(id);
        setSessions(sessions.map((s) => (s.id === id ? { ...s, pinned } : s)));
      }
    } catch {}
  }

  async function handleRenameSession(id: string, title: string) {
    try {
      const api = (window as any).leaderoAPI;
      if (api?.chat?.updateSessionTitle) {
        await api.chat.updateSessionTitle(id, title);
        setSessions(sessions.map((s) => (s.id === id ? { ...s, title } : s)));
      }
    } catch {}
  }

  function handleExportSession(id: string) {
    sendToBackend('exportChat', { sessionId: id, format: 'markdown' });
  }

  return (
    <div className="sidebar-container">
      <div className="sidebar-header">
        <span className="sidebar-title">Leadero</span>
        <button className="new-session-btn" onClick={handleNewSession}>
          <PlusIcon size={14} />
          {getString('chat-sidebar-new-session')}
        </button>
      </div>

      <SessionSearch value={filterQuery} onChange={setFilter} />

      <div className="sidebar-actions">
        <div className="group-select" onClick={() => {
          const next = groupBy === 'date' ? 'soul' : groupBy === 'soul' ? 'none' : 'date';
          setGroupBy(next);
        }}>
          <span style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-secondary)', cursor: 'pointer' }}>
            {groupBy === 'date' ? getString('chat-sidebar-group-date') : groupBy === 'soul' ? getString('chat-sidebar-group-soul') : getString('chat-sidebar-group-all')}
          </span>
        </div>
      </div>

      <SessionList
        sessions={sessions}
        activeSessionId={activeSessionId}
        groupBy={groupBy}
        filterQuery={filterQuery}
        onSelect={handleSelectSession}
        onDelete={handleDeleteSession}
        onPin={handlePinSession}
        onRename={handleRenameSession}
        onExport={handleExportSession}
        soulMap={soulMap}
      />
    </div>
  );
}

export function Sidebar({ location, isWindow, sessionId, soulId }: SidebarProps) {
  const sidebarChatSessionId = useAtomValue(sidebarChatSessionIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);

  function handleBackToList() {
    setSidebarChatSession(null);
  }

  return (
    <>
      {isWindow ? (
        <ChatPane sessionId={sessionId!} soulId={soulId!} isWindow />
      ) : sidebarChatSessionId ? (
        <ChatPane
          sessionId={sidebarChatSessionId}
          soulId={activeSoulId}
          onClose={handleBackToList}
        />
      ) : (
        <SessionPane location={location} />
      )}
      <DialogContainer />
      <ToastContainer />
    </>
  );
}
