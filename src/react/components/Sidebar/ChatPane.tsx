/**
 * ChatPane — Full chat UI extracted from ChatWindow.
 *
 * This is the main chat interface used in:
 * - Standalone chat window (isWindow=true)
 * - Sidebar expanded view (future)
 *
 * Layout:
 *   ChatPane
 *   ├── Header (close, history, new session | mode, settings)
 *   ├── Content area (flex-1, min-h-0)
 *   │   ├── ThreadView (if has messages) OR HomePage (if empty)
 *   │   └── ThreadListView overlay (backdrop + panel)
 *   └── AgentStatusBar (optional footer)
 */

import React, { useEffect, useState, useMemo, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import {
  messagesAtom,
  activeSessionIdAtom,
  activeSoulIdAtom,
  isExecutingAtom,
  inputTextAtom,
  progressStepsAtom,
} from '../../atoms/chat';
import { chatModeAtom, executionStateAtom, statusBarAtom } from '../../atoms/agent';
import { researchStateAtom, researchProgressAtom } from '../../atoms/research';
import { searchResultsAtom, searchMatchIndexAtom } from '../../atoms/search';
import {
  sessionsAtom,
  sidebarVisibleAtom,
  soulsAtom,
  agentsAtom,
} from '../../atoms/sidebar';
import { resetMessageUIStateAtom } from '../../atoms/messageUIState';
import { useProgressEvents } from '../../hooks/useProgressEvents';
import { useLeaderoAPI } from '../../hooks/useLeaderoAPI';
import { useClipboard } from '../../hooks/useClipboard';
import { sendToBackend, onBackendEvent } from '../../utils/bridge';
import { getStore } from '../../store';

import Header from '../Header';
import HomePage from '../HomePage';
import { ThreadListView } from '../ThreadListView';
import { SearchBar } from '../Search/SearchBar';
import { SearchResults } from '../Search/SearchResults';
import { MessageList } from '../MessageList/MessageList';
import { ChatInput } from '../Input/ChatInput';
import { Toolbar } from '../Input/Toolbar';
import { AgentStatusBar } from '../Agent/AgentStatusBar';
import { ApprovalCard } from '../Cards/ApprovalCard';
import { SetupWizard } from '../Cards/SetupWizard';
import { ResearchResumeCard } from '../Cards/ResearchResumeCard';

import { getString } from '../../utils/locale';
import { readerPendingActionAtom, readerItemAtom } from '../../atoms/reader';
import type { SendOptions } from '../../../types/chat';

export interface ChatPaneProps {
  sessionId: string;
  soulId: string;
  isWindow?: boolean;
  /** Sidebar location context (library or reader) */
  location?: 'library' | 'reader';
  /** Callback when user clicks back/close button. If not provided, button is hidden in sidebar mode. */
  onClose?: () => void;
}

export function ChatPane({ sessionId, soulId, isWindow = false, location, onClose }: ChatPaneProps) {
  const api = useLeaderoAPI();
  const { copy } = useClipboard();

  // Don't render until API is ready
  if (!api) return null;

  // Read atoms
  const messages = useAtomValue(messagesAtom);
  const isExecuting = useAtomValue(isExecutingAtom);
  const activeSession = useAtomValue(activeSessionIdAtom);
  const activeSoul = useAtomValue(activeSoulIdAtom);
  const chatMode = useAtomValue(chatModeAtom);
  const sidebarVisible = useAtomValue(sidebarVisibleAtom);
  const sessions = useAtomValue(sessionsAtom);
  const researchState = useAtomValue(researchStateAtom);
  const souls = useAtomValue(soulsAtom);

  // Write atoms
  const setMessages = useSetAtom(messagesAtom);
  const setActiveSession = useSetAtom(activeSessionIdAtom);
  const setActiveSoul = useSetAtom(activeSoulIdAtom);
  const setSessions = useSetAtom(sessionsAtom);
  const setChatMode = useSetAtom(chatModeAtom);
  const setExecutionState = useSetAtom(executionStateAtom);
  const setStatusBar = useSetAtom(statusBarAtom);
  const setSidebarVisible = useSetAtom(sidebarVisibleAtom);
  // Local state
  const [showSetupWizard, setShowSetupWizard] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showSearch, setShowSearch] = useState(false);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [pausedSessions, setPausedSessions] = useState<any[]>([]);
  const pendingActionRef = useRef(false);

  const setSearchResults = useSetAtom(searchResultsAtom);
  const setMatchIndex = useSetAtom(searchMatchIndexAtom);

  // Set session/soul on mount
  useEffect(() => {
    setActiveSession(sessionId);
    setActiveSoul(soulId);
  }, [sessionId, soulId, setActiveSession, setActiveSoul]);

  const resetMessageUIState = useSetAtom(resetMessageUIStateAtom);

  // Reset UI state on session change (clear expansion states)
  useEffect(() => {
    resetMessageUIState();
  }, [activeSession, resetMessageUIState]);

  // Reader mode: auto-navigate to the PDF's most recent session
  useEffect(() => {
    if (location !== 'reader') return;
    if (pendingActionRef.current) return; // pending action will create its own session

    const readerItemId = getStore().get(readerItemAtom);
    if (!readerItemId) return; // no PDF detected yet

    let cancelled = false;
    (async () => {
      try {
        const api = (window as any).leaderoAPI;
        if (!api?.chat?.findLatestSessionByItemId) return;

        const session = await api.chat.findLatestSessionByItemId(readerItemId);
        if (cancelled || !session) return;

        // Don't navigate if we're already on this session
        if (session.id === activeSession) return;

        // Load the session
        const store = getStore();
        store.set(activeSessionIdAtom, session.id);
        store.set(sidebarChatSessionIdAtom, session.id);
        sendToBackend('loadSession', { sessionId: session.id, soulId: session.soulId || 'default' });
      } catch {}
    })();

    return () => { cancelled = true; };
  }, [location, activeSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle pending reader action (auto-send when ChatPane mounts with reader context)
  useEffect(() => {
    if (location !== 'reader') return;

    const store = getStore();
    const pendingAction = store.get(readerPendingActionAtom);
    if (!pendingAction) return;

    pendingActionRef.current = true; // Block auto-navigation

    // Build prompt based on action type
    const prompts: Record<string, string> = {
      explain: getString('action-explain-selection') || 'Explain the following text:',
      summarize: getString('action-summarize') || 'Summarize the following text:',
      ask: '', // Ask uses the text directly as the question
    };
    const prefix = prompts[pendingAction.action] || '';
    const content = prefix ? `${prefix}\n\n${pendingAction.text}` : pendingAction.text;

    // Build attachments if itemId is present
    const attachments = pendingAction.itemId
      ? [{ type: 'zotero-item' as const, content: String(pendingAction.itemId) }]
      : undefined;

    // Clear pending action first to prevent re-processing
    store.set(readerPendingActionAtom, null);

    // Send after a short delay to ensure messages are loaded
    const timer = setTimeout(() => {
      handleSend(content, { attachments });
    }, 100);

    return () => clearTimeout(timer);
  }, [location]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load messages when active session changes
  useEffect(() => {
    let cancelled = false;
    setLoadingMessages(true);
    async function load() {
      try {
        const msgs = await api.chat.getMessages(activeSession);
        if (!cancelled) setMessages(msgs);
      } catch {} finally {
        if (!cancelled) setLoadingMessages(false);
      }
    }
    load();
    return () => { cancelled = true; };
  }, [activeSession, api, setMessages]);

  // Load sessions for sidebar/ThreadListView (initial mount)
  useEffect(() => {
    async function load() {
      try {
        const list = await api.chat.listSessions();
        setSessions(list);
      } catch {}
    }
    load();
  }, [api, setSessions]);

  // Refresh sessions when sidebar opens to avoid stale data
  useEffect(() => {
    if (!sidebarVisible) return;
    let cancelled = false;
    (async () => {
      try {
        const list = await api.chat.listSessions();
        if (!cancelled) setSessions(list);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [sidebarVisible, api, setSessions]);

  // Load souls and agents
  useEffect(() => {
    async function load() {
      try {
        const [soulList, agentList] = await Promise.all([
          api.soul.list(),
          api.agent.listAgents(),
        ]);
        getStore().set(soulsAtom, soulList);
        getStore().set(agentsAtom, agentList);
      } catch {}
    }
    load();
  }, [api]);

  // Check if setup wizard should show
  useEffect(() => {
    async function check() {
      try {
        const modelForChat = await api.config.getModelForFeature('chat');
        if (!modelForChat) setShowSetupWizard(true);
      } catch {}
    }
    check();
  }, [api]);

  // Update status bar on session/messages change
  useEffect(() => {
    async function update() {
      try {
        const [costData, costNum, modelList] = await Promise.all([
          api.cost.getTotal(activeSession),
          api.cost.estimateCost(activeSession),
          api.model.list(),
        ]);
        const lastAssistant = [...messages].reverse().find((m) => m.role === 'assistant');
        const modelId = lastAssistant?.metadata?.model || '';
        // Try modelId first (React AITab), then id (legacy XUL prefs)
        const model = modelList?.find?.((m: any) => m.modelId === modelId)
          || modelList?.find?.((m: any) => m.id === modelId);

        setStatusBar({
          modelName: model?.name || modelId,
          totalTokens: costData?.total || 0,
          costStr: costNum > 0 ? `$${costNum.toFixed(4)}` : '',
        });
      } catch {}
    }
    update();
  }, [activeSession, messages.length, api, setStatusBar]);

  // Subscribe to progress events
  useProgressEvents(activeSession);

  // Status bar error from progress events
  useEffect(() => {
    const unsub = onBackendEvent('progress', (detail: any) => {
      if (detail.type === 'error' && detail.info?.message) {
        setErrorMessage(detail.info.message);
      } else {
        setErrorMessage('');
      }
    });
    return () => { unsub(); };
  }, []);

  // Auto-load paused sessions when research enters paused state (e.g. after cancel)
  useEffect(() => {
    if (researchState?.phase === 'paused' && api?.research?.listPausedSessions) {
      api.research.listPausedSessions().then((paused) => {
        const mapped = (paused as any[]).map((s: any) => ({
          sessionId: s.sessionId,
          question: s.question,
          timestamp: s.createdAt,
        }));
        setPausedSessions(mapped);
      }).catch(() => {});
    }
  }, [researchState?.phase, api]);

  // ==================== Handlers ====================

  function closeSearch() {
    setShowSearch(false);
    setSearchResults([]);
    setMatchIndex(-1);
  }

  async function handleSend(content: string, options?: SendOptions) {
    const trimmed = content.trim();
    if (!trimmed) return;

    if (trimmed.startsWith('/')) {
      const cmd = trimmed.split(' ')[0].toLowerCase();
      switch (cmd) {
        case '/help':
        case '/?':
          handleSystemMessage(getString('chat-help-text'));
          return;
        case '/clear':
          handleClearMessages();
          return;
        case '/new':
          handleNewSession();
          return;
        case '/export':
          sendToBackend('exportChat', { sessionId: activeSession, format: 'markdown' });
          return;
        case '/undo':
          sendToBackend('executeUndo', { sessionId: activeSession });
          return;
        case '/compact':
          handleSystemMessage(getString('chat-compact-auto'));
          return;
        case '/context':
          handleContextInfo();
          return;
        case '/research': {
          const question = trimmed.replace(/^\/research\s*/, '').trim();
          if (question) {
            getStore().set(researchStateAtom, { phase: 'executing', question });
            sendToBackend('researchStart', { config: { question }, sessionId: activeSession });
          } else {
            showPausedResearch();
          }
          return;
        }
        default:
          break;
      }
    }

    sendToBackend('sendMessage', {
      content: trimmed,
      sessionId: activeSession,
      attachments: options?.attachments,
      options,
      mode: chatMode,
    });
  }

  function handleCancel() {
    sendToBackend('cancelExecution');
  }

  function handleSteer(content: string) {
    sendToBackend('steeringMessage', { content, sessionId: activeSession });
  }

  function handleSystemMessage(content: string) {
    api.chat.addMessage(activeSession, activeSoul, 'system', content).then((msg) => {
      setMessages((prev) => [...prev, msg]);
    });
  }

  async function handleContextInfo() {
    try {
      const info = await (api as any).context.getInfo(activeSession);
      if (!info) return;
      const pct = info.usagePercent;
      const bar = pct > 80 ? '🔴' : pct > 50 ? '🟡' : '🟢';
      const lines = [
        `**${getString('context-report-title')}**`,
        `**${getString('context-model')}**: ${info.model || '?'}`,
        `**${getString('context-window')}**: ${formatNumber(info.contextWindow)}`,
        ``,
        `**${getString('context-composition')}** (${getString('context-estimated')}):`,
        ...info.sections.map((s: any) =>
          `  - ${s.label}: ~${formatNumber(s.tokens)} tok (${formatNumber(s.chars)} chars)`
        ),
        ``,
        `${bar} **${getString('context-usage')}**: ${pct}%`,
        `  - ${getString('context-actual-input')}: ${formatNumber(info.actualInputTokens)}`,
        `  - ${getString('context-actual-output')}: ${formatNumber(info.actualOutputTokens)}`,
        `  - ${getString('context-remaining')}: ~${formatNumber(info.remaining)}`,
      ];
      handleSystemMessage(lines.join('\n'));
    } catch {
      handleSystemMessage(getString('context-error'));
    }
  }

  function formatNumber(n: number): string {
    if (n >= 1000000) return (n / 1000000).toFixed(1) + 'M';
    if (n >= 1000) return (n / 1000).toFixed(1) + 'K';
    return String(n);
  }

  async function handleClearMessages() {
    try {
      await api.chat.clearSessionMessages(activeSession);
      setMessages([]);
      handleSystemMessage(getString('chat-cleared'));
    } catch (e) { setErrorMessage(getString('chat-error-clear-messages') + ': ' + (e as Error).message); }
  }

  async function handleNewSession() {
    try {
      const store = getStore();
      const readerItemId = location === 'reader' ? store.get(readerItemAtom) : undefined;

      // Create session in memory only — persisted to DB on first message
      const id = `session_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
      const now = Date.now();
      const session = {
        id,
        soulId: activeSoul,
        title: `${getString('chat-session-title-prefix')} ${new Date().toLocaleDateString()} ${new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`,
        createdAt: now,
        updatedAt: now,
        messageCount: 0,
        pinned: false,
        context: readerItemId ? { itemId: readerItemId } : undefined,
      };
      setActiveSession(id);
      setMessages([]);
      setSessions([session, ...sessions]);
      store.set(sidebarChatSessionIdAtom, id);
      // Sync bridge sessionId so progress events route correctly
      sendToBackend('loadSession', { sessionId: id });
    } catch (e) { setErrorMessage(getString('chat-error-create-session') + ': ' + (e as Error).message); }
  }

  function handleAttachItems() {
    sendToBackend('attachItems');
  }

  async function handleCopyMessage(messageId: string) {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    await copy(msg.content);
  }

  function handleQuoteMessage(messageId: string) {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    const content = msg.content.length > 300 ? msg.content.substring(0, 300) + '...' : msg.content;
    getStore().set(inputTextAtom, `> ${content}\n\n`);
  }

  async function handleEditMessage(messageId: string, newContent: string) {
    try {
      if (api.chat.updateMessage) {
        await api.chat.updateMessage(messageId, newContent);
        setMessages((prev) => prev.map((m) => (m.id === messageId ? { ...m, content: newContent } : m)));
      }
    } catch (e) { setErrorMessage(getString('chat-error-edit-message') + ': ' + (e as Error).message); }
  }

  function handleRegenerateMessage(messageId: string) {
    sendToBackend('regenerateMessage', { messageId, sessionId: activeSession });
  }

  async function handleSaveAsNote(messageId: string) {
    const msg = messages.find((m) => m.id === messageId);
    if (!msg) return;
    try {
      if (api.zotero.saveNote) {
        await api.zotero.saveNote(msg.content);
      }
    } catch (e) { setErrorMessage(getString('chat-error-save-note') + ': ' + (e as Error).message); }
  }

  function handleModeToggle() {
    setChatMode(chatMode === 'chat' ? 'agent' : 'chat');
  }

  async function handleSelectSession(id: string) {
    // Cancel any in-flight execution before switching session
    if (isExecuting) {
      sendToBackend('cancelExecution');
      // Also cancel research if active — orchestrator.cancelRequested must be set
      // so it treats the cancellation as intentional (paused) rather than an error
      sendToBackend('researchCancel');
    }
    // Reset execution state to prevent stale "generating" UI
    const store = getStore();
    store.set(isExecutingAtom, false);
    store.set(executionStateAtom, 'idle');
    store.set(progressStepsAtom, []);
    store.set(researchStateAtom, null);
    store.set(researchProgressAtom, { version: 0, phaseEvents: [], latestDetail: '', stage: '', dimensions: [], sections: [] });

    setActiveSession(id);
    sendToBackend('loadSession', { sessionId: id });
    try {
      const msgs = await api.chat.getMessages(id);
      if (getStore().get(activeSessionIdAtom) === id) {
        setMessages(msgs);
      }
    } catch {}
  }

  async function handleDeleteSession(id: string) {
    try {
      await api.chat.deleteSession(id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
    } catch (e) { setErrorMessage(getString('chat-error-delete-session') + ': ' + (e as Error).message); }
  }

  async function handleRenameSession(id: string, title: string) {
    try {
      await api.chat.updateSessionTitle(id, title);
      setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, title } : s)));
    } catch {}
  }

  async function handleTogglePin(id: string) {
    try {
      const pinned = await api.session.toggleSessionPin(id);
      if (pinned !== undefined) {
        setSessions((prev) => prev.map((s) => (s.id === id ? { ...s, pinned } : s)));
      }
    } catch {}
  }

  async function handleSearch(query: string) {
    try {
      const results = await api.chat.searchMessages(activeSession, query) || [];
      setSearchResults(Array.isArray(results) ? results : []);
      setMatchIndex(results.length > 0 ? 0 : -1);
    } catch {
      setSearchResults([]);
    }
  }

  async function showPausedResearch() {
    try {
      if (!api?.research?.listPausedSessions) {
        handleSystemMessage(getString('research-usage'));
        return;
      }
      const paused = await api.research.listPausedSessions();
      if (paused.length > 0) {
        const mapped = paused.map((s: any) => ({
          sessionId: s.sessionId,
          question: s.question,
          timestamp: s.updatedAt || s.createdAt,
        }));
        setPausedSessions(mapped);
        getStore().set(researchStateAtom, { phase: 'paused' });
      } else {
        handleSystemMessage(getString('research-usage'));
      }
    } catch {
      handleSystemMessage(getString('research-usage'));
    }
  }

  function handleSearchNavigate(messageId: string) {
    const el = document.querySelector(`[data-message-id="${messageId}"]`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('search-highlight');
      setTimeout(() => el.classList.remove('search-highlight'), 2000);
    }
  }

  function handleClose() {
    if (onClose) {
      onClose();
    } else {
      window.close();
    }
  }

  const hasMessages = messages.length > 0;
  const showLoading = loadingMessages && !hasMessages;
  const isEmpty = !hasMessages && !isExecuting && !loadingMessages;

  const soulMap = useMemo(() => {
    const map = new Map<string, string>();
    for (const s of souls) map.set(s.id, s.name);
    return map;
  }, [souls]);

  return (
    <div className="leadero-chat-root bg-sidepane h-full w-full min-w-0 display-flex flex-col" {...(isWindow ? { 'data-window': '' } : {})}>
      {/* Header */}
      <Header
        onClose={!isWindow && onClose ? handleClose : undefined}
        backButton={!isWindow && !!onClose}
        onNewSession={handleNewSession}
        onToggleMode={handleModeToggle}
        onToggleSearch={() => { setSidebarVisible(false); setShowSearch((v) => !v); }}
        onToggleHistory={() => { setShowSearch(false); setSidebarVisible(true); }}
      />

      {/* Content area */}
      <div className="display-flex flex-col flex-1 min-h-0 relative overflow-hidden" data-state={isEmpty ? 'empty' : showLoading ? 'loading' : 'chat'}>
        {showLoading ? (
          <div className="leadero-homepage">
            <div className="leadero-homepage-scroll scrollbar">
              <div className="leadero-homepage-spacer" />
              <div className="leadero-greeting" style={{ color: 'var(--fill-tertiary, #999)' }}>{getString('chat-loading')}</div>
              <div className="leadero-agent-run-shimmer">
                <div className="leadero-shimmer-line" style={{ width: '80%' }} />
                <div className="leadero-shimmer-line" style={{ width: '60%' }} />
                <div className="leadero-shimmer-line" style={{ width: '70%' }} />
              </div>
            </div>
          </div>
        ) : isEmpty ? (
          <HomePage
            onSendMessage={handleSend}
            onCancel={handleCancel}
            onAttachItems={handleAttachItems}
            location={location}
          />
        ) : (
          <>
            <MessageList
              sessionId={activeSession}
              onSendMessage={handleSend}
              onMessageAction={(messageId, action) => {
                switch (action) {
                  case 'copy': handleCopyMessage(messageId); break;
                  case 'quote': handleQuoteMessage(messageId); break;
                  case 'edit': break;
                  case 'regenerate': handleRegenerateMessage(messageId); break;
                  case 'saveAsNote': handleSaveAsNote(messageId); break;
                  case 'toggleSource': break;
                }
              }}
              onEditMessage={handleEditMessage}
            />

            {/* Unified input area (toolbar + input) */}
            <div className="leadero-input-area">
              <Toolbar onSendMessage={handleSend} />
              <ChatInput
                onSend={handleSend}
                onCancel={handleCancel}
                onSteer={handleSteer}
                onAttachItems={handleAttachItems}
                location={location}
              />
            </div>
          </>
        )}
      </div>

      {/* ThreadListView overlay */}
      {sidebarVisible && (
        <ThreadListView
          onSelectSession={handleSelectSession}
          onDeleteSession={handleDeleteSession}
          onRenameSession={handleRenameSession}
          onTogglePin={handleTogglePin}
          soulMap={soulMap}
        />
      )}

      {/* Settings overlay */}
      {/* Search overlay */}
      {showSearch && (
        <div className="leadero-search-overlay">
          <SearchBar onSearch={handleSearch} onNavigate={(i) => setMatchIndex(i)} onClose={closeSearch} />
          <SearchResults
            onNavigate={handleSearchNavigate}
            onClose={closeSearch}
          />
        </div>
      )}

      {/* Setup wizard */}
      {showSetupWizard && (
        <SetupWizard
          onComplete={() => setShowSetupWizard(false)}
          onSkip={() => setShowSetupWizard(false)}
        />
      )}

      {/* Research workflow cards */}
      {researchState?.phase === 'paused' && pausedSessions.length > 0 && (
        <ResearchResumeCard
          sessions={pausedSessions}
          onResume={(sid) => sendToBackend('resumeResearch', { sessionId: sid, chatSessionId: activeSession })}
          onDiscard={(sid) => {
            sendToBackend('deleteResearchSession', { sessionId: sid });
            setPausedSessions((prev) => prev.filter((s) => s.sessionId !== sid));
          }}
          onNewResearch={() => {
            setPausedSessions([]);
            getStore().set(researchStateAtom, null);
          }}
        />
      )}

      {/* Status bar */}
      <AgentStatusBar errorMessage={errorMessage} compact={location === 'reader'} />
    </div>
  );
}
