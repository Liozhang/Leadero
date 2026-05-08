/**
 * Sidebar — Unified entry point for all Leadero UI contexts.
 *
 * Matches beaver-zotero's Sidebar pattern:
 * - library: Session list in Zotero's main sidebar
 * - reader: Session list in Zotero's reader sidebar
 * - isWindow: Full chat UI in standalone window
 */

import React, { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  sessionsAtom,
  groupByAtom,
  sidebarFilterAtom,
  soulsAtom,
  agentsAtom,
  sidebarChatSessionIdAtom,
} from '../../atoms/sidebar';
import { activeSessionIdAtom, activeSoulIdAtom, inputTextAtom } from '../../atoms/chat';
import { readerPendingActionAtom, sidebarLocationAtom, readerItemAtom } from '../../atoms/reader';
import { getStore } from '../../store';
import { getString } from '../../utils/locale';
import { PlusIcon, DownloadIcon, ChevronDownIcon } from '../../utils/icons';
import { sendToBackend, onBackendEvent } from '../../utils/bridge';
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
  const agents = useAtomValue(agentsAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const setFilter = useSetAtom(sidebarFilterAtom);
  const setGroupBy = useSetAtom(groupByAtom);
  const setActiveSessionId = useSetAtom(activeSessionIdAtom);
  const setActiveSoulId = useSetAtom(activeSoulIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);

  const [agentMap, setAgentMap] = useState<Map<string, { name: string; soulId: string }>>(new Map());
  const soulMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of souls) map.set(s.id, s.name);
    return map;
  }, [souls]);
  const [soulDropdownOpen, setSoulDropdownOpen] = useState(false);
  const [jumpValue, setJumpValue] = useState('');
  const jumpInputRef = useRef<HTMLInputElement>(null);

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

  // Build agent name map (soulId -> agent name for display)
  useEffect(() => {
    const map = new Map<string, { name: string; soulId: string }>();
    for (const a of agents) map.set(a.soulId, { name: a.name, soulId: a.soulId });
    setAgentMap(map);
  }, [agents]);

  function handleSelectSession(id: string) {
    setActiveSessionId(id);
    setSidebarChatSession(id);
  }

  async function handleNewSession() {
    try {
      // Create session in memory only — persisted to DB on first message
      const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const now = Date.now();
      const session = {
        id,
        soulId: activeSoulId || 'default',
        title: `${getString('chat-session-title-prefix')} ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        createdAt: now,
        updatedAt: now,
        messageCount: 0,
        pinned: false,
      };
      setSessions([session, ...sessions]);
      setActiveSessionId(id);
      setSidebarChatSession(id);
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

  function handleExportAll() {
    sendToBackend('exportChat', { sessionId: activeSessionId, format: 'markdown' });
  }

  function handleImportHistory() {
    sendToBackend('attachItems');
  }

  function handleAgentSelect(soulId: string) {
    setActiveSoulId(soulId);
    setSoulDropdownOpen(false);
    sendToBackend('switchSoul', { soulId });
  }

  function handleJumpToSession() {
    const id = jumpValue.trim();
    if (!id) return;
    const found = sessions.find((s) => s.id === id);
    if (found) {
      handleSelectSession(found.id);
    }
    setJumpValue('');
  }

  const activeAgentInfo = agentMap.get(activeSoulId);
  const activeSoulName = activeAgentInfo?.name || activeSoulId || getString('settings-default');

  return (
    <div className="sidebar-container">
      <div className="sidebar-header">
        <span className="sidebar-title">Leadero</span>
        <button className="new-session-btn" onClick={handleNewSession}>
          <PlusIcon size={14} />
          {getString('chat-sidebar-new-session')}
        </button>
      </div>

      {/* Agent Selector */}
      {agents.length > 0 && (
        <div className="sidebar-soul-selector">
          <div
            className="soul-select-trigger"
            onClick={() => setSoulDropdownOpen(!soulDropdownOpen)}
          >
            <span className="soul-select-label">{getString('sidebar-agent-label')}</span>
            <span className="soul-select-value">{activeSoulName}</span>
            <ChevronDownIcon size={12} className={`soul-select-arrow ${soulDropdownOpen ? 'open' : ''}`} />
          </div>
          {soulDropdownOpen && (
            <div className="soul-select-dropdown">
              {agents.map((agent) => (
                <div
                  key={agent.id}
                  className={`soul-select-option ${agent.soulId === activeSoulId ? 'selected' : ''}`}
                  onClick={() => handleAgentSelect(agent.soulId)}
                >
                  <span className="soul-option-name">{agent.name}</span>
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
            <span style={{ fontSize: 'var(--text-xs)', color: 'var(--fill-secondary)', cursor: 'pointer' }}>
              {groupBy === 'date' ? getString('chat-sidebar-group-date') : groupBy === 'soul' ? getString('chat-sidebar-group-soul') : getString('chat-sidebar-group-all')}
            </span>
          </div>
          <div className="sidebar-action-btns">
            <button className="sidebar-icon-btn" onClick={handleExportAll} title={getString('sidebar-export-chat')}>
              <DownloadIcon size={13} />
            </button>
            <button className="sidebar-icon-btn" onClick={handleImportHistory} title={getString('sidebar-import-history')}>
              <DownloadIcon size={13} style={{ transform: 'rotate(180deg)' }} />
            </button>
          </div>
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

      {/* Jump to session ID */}
      <div className="sidebar-jump">
        <input
          ref={jumpInputRef}
          type="text"
          className="sidebar-jump-input"
          placeholder={getString('sidebar-jump-placeholder')}
          value={jumpValue}
          onChange={(e) => setJumpValue(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') handleJumpToSession(); }}
        />
      </div>
    </div>
  );
}

export function Sidebar({ location, isWindow, sessionId, soulId }: SidebarProps) {
  const sidebarChatSessionId = useAtomValue(sidebarChatSessionIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const setActiveSession = useSetAtom(activeSessionIdAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const readerAutoInitDone = useRef(false);

  // Set sidebar location atom on mount
  useEffect(() => {
    getStore().set(sidebarLocationAtom, location);
  }, [location]);

  // Track current PDF item ID when in reader mode
  useEffect(() => {
    if (location !== 'reader') return;
    const store = getStore();

    function detectReaderItem() {
      try {
        const Reader = (window as any).Zotero?.Reader;
        const tabID = (window as any).Zotero_Tabs?.selectedID;
        if (Reader && tabID && Reader.getByTabID) {
          const reader = Reader.getByTabID(tabID);
          const itemId = reader?.itemID;
          if (itemId) {
            store.set(readerItemAtom, itemId);
            return;
          }
        }
      } catch {}
      store.set(readerItemAtom, null);
    }

    detectReaderItem();
    // Poll on tab changes (Zotero doesn't fire a reliable public event)
    const interval = setInterval(detectReaderItem, 2000);
    return () => clearInterval(interval);
  }, [location]);

  // Reader mode: auto-create a session and open chat view directly
  useEffect(() => {
    if (location !== 'reader') return;
    if (sidebarChatSessionId) return; // already in chat view
    if (readerAutoInitDone.current) return;
    readerAutoInitDone.current = true;

    const store = getStore();

    async function initReaderSession() {
      try {
        const api = (window as any).leaderoAPI;
        const readerItemId = store.get(readerItemAtom);

        // Try to find an existing session for this PDF
        if (api?.chat?.findLatestSessionByItemId && readerItemId) {
          const session = await api.chat.findLatestSessionByItemId(readerItemId);
          if (session) {
            store.set(activeSessionIdAtom, session.id);
            store.set(sidebarChatSessionIdAtom, session.id);
            sendToBackend('loadSession', { sessionId: session.id, soulId: session.soulId || 'default' });
            return;
          }
        }

        // No existing session — create a new one with PDF context
        const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
        const now = Date.now();
        const session = {
          id,
          soulId: activeSoulId || 'default',
          title: `${getString('chat-session-title-prefix')} ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
          createdAt: now,
          updatedAt: now,
          messageCount: 0,
          pinned: false,
          context: readerItemId ? { itemId: readerItemId } : undefined,
        };
        store.set(sessionsAtom, [session, ...(store.get(sessionsAtom) || [])]);
        store.set(activeSessionIdAtom, id);
        store.set(sidebarChatSessionIdAtom, id);
        sendToBackend('loadSession', { sessionId: id, soulId: activeSoulId || 'default' });
      } catch (e) {
        try { (window as any).Zotero?.debug("[Leadero] initReaderSession failed: " + e); } catch {}
      }
    }

    // Small delay to let readerItemAtom be populated by detectReaderItem
    const timer = setTimeout(initReaderSession, 300);
    return () => clearTimeout(timer);
  }, [location, sidebarChatSessionId, activeSoulId]);

  // Listen for reader action events (only in reader sidebar)
  useEffect(() => {
    if (location !== 'reader') return;

    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail) return;

      const store = getStore();
      const itemId = detail.itemId || store.get(readerItemAtom);

      // Create a new session for this action
      const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const now = Date.now();
      const session = {
        id,
        soulId: activeSoulId || 'default',
        title: `${getString('chat-session-title-prefix')} ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        createdAt: now,
        updatedAt: now,
        messageCount: 0,
        pinned: false,
        context: itemId ? { itemId } : undefined,
      };

      // Prepend session to list
      const current = store.get(sessionsAtom);
      store.set(sessionsAtom, [session, ...current]);
      // Set active session → triggers ChatPane mount
      store.set(activeSessionIdAtom, id);
      store.set(sidebarChatSessionIdAtom, id);
      // Store pending action for ChatPane to process
      store.set(readerPendingActionAtom, {
        action: detail.action,
        text: detail.text,
        itemId,
      });
      // Sync bridge sessionId so progress events route correctly
      sendToBackend('loadSession', { sessionId: id, soulId: activeSoulId || 'default' });
    };

    window.addEventListener('leadero:readerAction', handler);
    return () => window.removeEventListener('leadero:readerAction', handler);
  }, [location, activeSoulId, setSessions]);

  // Reader mode: push selected text into chat input immediately as a quote
  useEffect(() => {
    if (location !== 'reader') return;

    let timer: ReturnType<typeof setTimeout> | null = null;

    const injectQuote = (text: string) => {
      if (!text) return;
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        const store = getStore();
        const current = store.get(inputTextAtom) || '';
        const quote = `> ${text}\n\n`;
        if (current.startsWith(quote)) return;
        if (current.trim()) {
          store.set(inputTextAtom, quote + current);
        } else {
          store.set(inputTextAtom, quote);
        }
      }, 150);
    };

    // Primary: listen via BridgeTransport (same channel as other sidebar comms)
    const unsubBridge = onBackendEvent('textSelected', (payload: any) => {
      injectQuote(payload?.text);
    });

    // Fallback: listen via direct CustomEvent
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      injectQuote(detail?.text);
    };
    window.addEventListener('leadero:textSelected', handler);

    return () => {
      unsubBridge();
      window.removeEventListener('leadero:textSelected', handler);
      if (timer) clearTimeout(timer);
    };
  }, [location, sidebarChatSessionId]);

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
          location={location}
        />
      ) : (
        <SessionPane location={location} />
      )}
      <DialogContainer />
      <ToastContainer />
    </>
  );
}
