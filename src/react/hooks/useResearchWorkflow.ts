/**
 * useResearchWorkflow — Research state, reader pending actions, auto-navigation,
 * and research pause/resume handlers.
 *
 * Extracted from ChatPane.tsx to isolate research-related logic.
 * This hook is self-contained and does not depend on session manager handlers.
 */

import { useEffect, useState, useRef } from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { researchStateAtom } from '../atoms/research';
import { activeSessionIdAtom, activeSoulIdAtom, messagesAtom } from '../atoms/chat';
import { readerPendingActionAtom, readerItemAtom } from '../atoms/reader';
import { sidebarChatSessionIdAtom } from '../atoms/sidebar';
import { useLeaderoAPI } from './useLeaderoAPI';
import { sendToBackend } from '../utils/bridge';
import { getStore } from '../store';
import { getString } from '../utils/locale';
import { zoteroNotify } from '../utils/zoteroNotification';
import type { PausedSession } from '../components/Cards/ResearchResumeCard';
import { safeDebug } from "../../utils/logger";

// M-30: reader items whose "navigate to latest session" has already run once.
const AUTO_NAV_DONE = new Set<number>();

export interface UseResearchWorkflowReturn {
  researchState: ReturnType<typeof useAtomValue<typeof researchStateAtom>>;
  pausedSessions: PausedSession[];
  setPausedSessions: React.Dispatch<React.SetStateAction<PausedSession[]>>;
  showPausedResearch: () => void;
  /** Wire up handleSend from useSessionManager (ref-based to avoid circular deps) */
  setHandleSend: (fn: (content: string, options?: any) => void) => void;
}

export function useResearchWorkflow(location?: 'library' | 'reader'): UseResearchWorkflowReturn {
  const api = useLeaderoAPI();
  const researchState = useAtomValue(researchStateAtom);
  const activeSession = useAtomValue(activeSessionIdAtom);
  const activeSoul = useAtomValue(activeSoulIdAtom);
  const setMessages = useSetAtom(messagesAtom);

  const [pausedSessions, setPausedSessions] = useState<PausedSession[]>([]);
  const pendingActionRef = useRef(false);

  // Ref to hold the latest handleSend callback — avoids circular dependency
  const handleSendRef = useRef<(content: string, options?: any) => void>(() => {});

  // Expose setter so ChatPane can wire it up after useSessionManager initializes
  function setHandleSend(fn: (content: string, options?: any) => void) {
    handleSendRef.current = fn;
  }

  // Reader mode: auto-navigate to the PDF's most recent session
  useEffect(() => {
    if (location !== 'reader') return;
    if (pendingActionRef.current) return; // pending action will create its own session

    const readerItemId = getStore().get(readerItemAtom);
    if (!readerItemId) return; // no PDF detected yet

    // M-30: one-shot latch — auto-navigate only until the first navigation for
    // this reader item. Without it, the effect re-ran on every activeSession
    // change and yanked the user BACK to findLatestSessionByItemId's result
    // after they deliberately switched to (or created) another session.
    if (AUTO_NAV_DONE.has(readerItemId)) return;
    AUTO_NAV_DONE.add(readerItemId);

    let cancelled = false;
    (async () => {
      if (!api) return;
      try {
        const session = await api.chat.findLatestSessionByItemId(readerItemId);
        if (cancelled || !session) return;

        // Don't navigate if we're already on this session
        if (session.id === activeSession) return;

        // Load the session
        const store = getStore();
        store.set(activeSessionIdAtom, session.id);
        store.set(sidebarChatSessionIdAtom, session.id);
        sendToBackend('loadSession', { sessionId: session.id, soulId: session.soulId || 'default' });
      } catch (e) {
        safeDebug('[Leadero] useResearchWorkflow: auto-navigate to latest session failed: ' + e);
      }
    })();

    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, activeSession]);

  // Handle pending reader action (auto-send when ChatPane mounts with reader context)
  useEffect(() => {
    if (location !== 'reader') return;

    const store = getStore();
    const pendingAction = store.get(readerPendingActionAtom);
    if (!pendingAction) return;

    pendingActionRef.current = true; // Block auto-navigation

    // Build prompt based on action type
    const prompts: Record<string, string> = {
      explain: getString('action-explain-selection'),
      summarize: getString('action-summarize'),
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
      handleSendRef.current(content, { attachments });
    }, 100);

    return () => clearTimeout(timer);
  }, [location]);

  /** Map a backend ResearchSession to the UI PausedSession shape */
  function mapToPausedSession(s: any): PausedSession {
    return {
      sessionId: s.sessionId,
      question: s.question,
      timestamp: s.updatedAt || s.createdAt,
      currentPhaseIndex: s.currentPhaseIndex,
      error: s.error,
    };
  }

  // Auto-load paused sessions when research enters paused state (e.g. after cancel)
  useEffect(() => {
    if (researchState?.phase === 'paused' && api?.research?.listPausedSessions) {
      api.research.listPausedSessions().then((paused) => {
        setPausedSessions((paused as unknown[]).map(mapToPausedSession));
      }).catch(() => {});
    }
  }, [researchState?.phase, api]);

  // Helper: add a system message directly (replaces handleSystemMessage dependency)
  async function addSystemMessage(content: string) {
    if (!api) return;
    try {
      const msg = await api.chat.addMessage(activeSession, activeSoul, 'system', content);
      setMessages((prev) => [...prev, msg]);
    } catch (e) {
      safeDebug("[Leadero] useResearchWorkflow: " + e);
      // DB write failed — show via zoteroNotify so user still sees the message
      zoteroNotify(content);
    }
  }

  // ==================== Handlers ====================

  async function showPausedResearch() {
    try {
      if (!api?.research?.listPausedSessions) {
        addSystemMessage(getString('research-usage'));
        return;
      }
      const paused = await api.research.listPausedSessions();
      if (paused.length > 0) {
        setPausedSessions((paused as unknown[]).map(mapToPausedSession));
        getStore().set(researchStateAtom, { phase: 'paused' });
      } else {
        addSystemMessage(getString('research-usage'));
      }
    } catch (e) {
      safeDebug("[Leadero] useResearchWorkflow: " + e);
      addSystemMessage(getString('research-usage'));
    }
  }

  return {
    researchState,
    pausedSessions,
    setPausedSessions,
    showPausedResearch,
    setHandleSend,
  };
}
