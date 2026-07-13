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
 */

import React, { useRef, useState, useEffect } from 'react';
import { researchStateAtom } from '../../atoms/research';
import { searchMatchIndexAtom } from '../../atoms/search';
import { messagesAtom } from '../../atoms/chat';
import { useSetAtom, useAtomValue } from 'jotai';
import { useProgressEvents } from '../../hooks/useProgressEvents';
import { useSessionManager } from '../../hooks/useSessionManager';
import { useResearchWorkflow } from '../../hooks/useResearchWorkflow';
import { sendToBackend } from '../../utils/bridge';
import { prefsGetDynamic } from '../../utils/prefsHelpers';
import { getStore } from '../../store';
import { getString } from '../../utils/locale';

import Header from '../Header';
import HomePage from '../HomePage';
import { SessionPane } from './SessionPane';
import { SearchBar } from '../Search/SearchBar';
import { SearchResults } from '../Search/SearchResults';
import { MessageList } from '../MessageList/MessageList';
import { ChatInput } from '../Input/ChatInput';
import { Toolbar } from '../Input/Toolbar';
import { ModelQuickSwitch } from '../Input/ModelQuickSwitch';
import { ResearchResumeCard } from '../Cards/ResearchResumeCard';
import { TaskListPanel } from '../Agent/TaskListPanel';
import { AgentStatusBar } from '../Agent/AgentStatusBar';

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
  // Stable ref to wire research hook's showPausedResearch into session manager
  const showPausedResearchRef = useRef<() => void>(() => {});

  // Read globe animation pref (default true until loaded)
  const [globeAnimated, setGlobeAnimated] = useState(true);
  useEffect(() => {
    // Non-critical visual pref — bridge failure keeps default (animated)
    prefsGetDynamic('ui.globeAnimated').then((val) => {
      if (typeof val === 'boolean') setGlobeAnimated(val);
    }).catch(() => {});
  }, []);

  // Research workflow hook — self-contained, no dependency on session manager
  const research = useResearchWorkflow(location);

  // Wire showPausedResearch into the ref so session manager can call it
  showPausedResearchRef.current = research.showPausedResearch;

  // Session manager hook
  const sm = useSessionManager({
    sessionId,
    soulId,
    location,
    onClose,
    showPausedResearchRef,
  });

  // Wire session manager's handleSend into research hook's ref
  research.setHandleSend(sm?.handleSend ?? (() => {}));

  // Subscribe to progress events
  useProgressEvents(sm?.activeSession ?? '');

  const messages = useAtomValue(messagesAtom);
  const setMatchIndex = useSetAtom(searchMatchIndexAtom);

  // Don't render until API is ready
  if (!sm) return null;

  return (
    <div className="leadero-chat-root bg-sidepane h-full w-full min-w-0 display-flex flex-col" {...(isWindow ? { 'data-window': '' } : {})}>
      {/* Header */}
      <Header
        onNewSession={sm.handleNewSession}
        onToggleSearch={() => { sm.setSidebarVisible(false); sm.setShowSearch((v) => !v); }}
        onToggleHistory={() => { sm.setShowSearch(false); sm.setSidebarVisible(true); }}
      />

      {/* Content area */}
      <div className="display-flex flex-col flex-1 min-h-0 relative overflow-hidden" data-state={sm.isEmpty ? 'empty' : sm.showLoading ? 'loading' : 'chat'}>
        {sm.showLoading ? (
          <div className="leadero-homepage">
            <div className="leadero-homepage-scroll scrollbar">
              <div className="leadero-homepage-spacer" />
              <div className="leadero-greeting" style={{ color: 'var(--fill-tertiary)' }}>{getString('common-loading')}</div>
              <div className="leadero-agent-run-shimmer">
                <div className="leadero-shimmer-line" style={{ width: '80%' }} />
                <div className="leadero-shimmer-line" style={{ width: '60%' }} />
                <div className="leadero-shimmer-line" style={{ width: '70%' }} />
              </div>
            </div>
          </div>
        ) : sm.isEmpty ? (
          <HomePage
            onSendMessage={sm.handleSend}
            onCancel={sm.handleCancel}
            location={location}
            globeAnimated={globeAnimated}
            noChatModel={sm.noChatModel}
          />
        ) : (
          <>
            <MessageList
              sessionId={sm.activeSession}
              onSendMessage={sm.handleSend}
              onMessageAction={(messageId, action) => {
                switch (action) {
                  case 'copy': sm.handleCopyMessage(messageId); break;
                  case 'quote': sm.handleQuoteMessage(messageId); break;
                  case 'regenerate': sm.handleRegenerateMessage(messageId); break;
                  case 'saveAsNote': sm.handleSaveAsNote(messageId); break;
                  case 'toggleSource': break;
                }
              }}
            />
            {/* NOTE: onEditMessage removed — MessageList renders no inline edit UI;
                edit lives in session-manager handleEditMessage for other entry points. */}

            {/* Sub-agent task list — auto-hides when empty (hideWhenEmpty) */}
            <TaskListPanel hideWhenEmpty maxTasks={10} />

            {/* Status bar — model/token/cost info + execution state */}
            <AgentStatusBar errorMessage={sm.errorMessage} compact={!isWindow} />

            {/* Unified input area (toolbar + input) */}
            <div className="leadero-input-area">
              <div className="leadero-toolbar-row">
                <Toolbar onSendMessage={sm.handleSend} />
                <ModelQuickSwitch />
              </div>
              <ChatInput
                onSend={sm.handleSend}
                onCancel={sm.handleCancel}
                onSteer={sm.handleSteer}
                location={location}
                conversationLength={messages.length}
              />
            </div>
          </>
        )}
      </div>

      {/* Session list overlay — SessionPane with search, grouping, agent selector */}
      {sm.sidebarVisible ? (
        <SessionPane
          onSelectSession={(id) => {
            sm.handleSelectSession(id);
            sm.setSidebarVisible(false);
          }}
        />
      ) : null}

      {/* Search overlay */}
      {sm.showSearch && (
        <div className="leadero-search-overlay">
          <SearchBar onSearch={sm.handleSearch} onNavigate={(i) => setMatchIndex(i)} onClose={sm.closeSearch} />
          <SearchResults
            onNavigate={sm.handleSearchNavigate}
            onClose={sm.closeSearch}
          />
        </div>
      )}

      {/* Research workflow cards */}
      {research.researchState?.phase === 'paused' && research.pausedSessions.length > 0 && (
        <ResearchResumeCard
          sessions={research.pausedSessions}
          onResume={(sid) => sendToBackend('resumeResearch', { sessionId: sid, chatSessionId: sm.activeSession })}
          onDiscard={(sid) => {
            sendToBackend('deleteResearchSession', { sessionId: sid });
            research.setPausedSessions((prev) => prev.filter((s) => s.sessionId !== sid));
          }}
          onNewResearch={() => {
            research.setPausedSessions([]);
            getStore().set(researchStateAtom, null);
          }}
        />
      )}
    </div>
  );
}
