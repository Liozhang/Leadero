/**
 * Sidebar — Unified entry point for all Leadero UI contexts.
 *
 * - library: Session list in Zotero's main sidebar
 * - reader: Session list in Zotero's reader sidebar
 * - isWindow: Full chat UI in standalone window
 */

import React, { useEffect, useRef } from 'react';
import { useAtomValue, useSetAtom, useAtom } from 'jotai';
import { useReaderTextSelection } from '../../hooks/useReaderTextSelection';
import {
  sessionsAtom,
  sidebarChatSessionIdAtom,
} from '../../atoms/sidebar';
import { activeSessionIdAtom, activeSoulIdAtom } from '../../atoms/chat';
import { readerPendingActionAtom, sidebarLocationAtom, readerItemAtom, readerViewModeAtom, pendingTranslateAtom } from '../../atoms/reader';
import { getStore } from '../../store';
import { sendToBackend } from '../../utils/bridge';
import { createSession } from '../../utils/sessionHelpers';
import { ChatPane } from './ChatPane';
import { SessionPane } from './SessionPane';
import { TranslatePanel } from './TranslatePanel';
import { DialogContainer } from '../ui/DialogContainer';
import { ToastContainer } from '../Toast/ToastContainer';

export interface SidebarProps {
  location: 'library' | 'reader';
  isWindow?: boolean;
  sessionId?: string;
  soulId?: string;
}

export function Sidebar({ location, isWindow, sessionId, soulId }: SidebarProps) {
  const sidebarChatSessionId = useAtomValue(sidebarChatSessionIdAtom);
  const setSidebarChatSession = useSetAtom(sidebarChatSessionIdAtom);
  const setActiveSession = useSetAtom(activeSessionIdAtom);
  const activeSoulId = useAtomValue(activeSoulIdAtom);
  const readerAutoInitDone = useRef(false);
  const [readerViewMode, setReaderViewMode] = useAtom(readerViewModeAtom);

  // Listen for PDF text selections (reader mode only)
  useReaderTextSelection(location === 'reader');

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
        const { id, session } = createSession(activeSoulId || 'default', readerItemId ? { itemId: readerItemId } : undefined);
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
      const { id, session } = createSession(activeSoulId || 'default', itemId ? { itemId } : undefined);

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
  }, [location, activeSoulId]);

  // Listen for translate selection events (reader mode only)
  useEffect(() => {
    if (location !== 'reader') return;

    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail;
      if (!detail?.text) return;
      const store = getStore();
      store.set(pendingTranslateAtom, { text: detail.text, itemId: detail.itemId });
      store.set(readerViewModeAtom, 'translate');
    };

    window.addEventListener('leadero:translateSelection', handler);
    return () => window.removeEventListener('leadero:translateSelection', handler);
  }, [location]);

  function handleBackToList() {
    setSidebarChatSession(null);
  }

  function handleTranslateClose() {
    setReaderViewMode('chat');
  }

  return (
    <>
      {isWindow ? (
        <ChatPane sessionId={sessionId!} soulId={soulId!} isWindow />
      ) : location === 'reader' && readerViewMode === 'translate' ? (
        <TranslatePanel onClose={handleTranslateClose} />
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
