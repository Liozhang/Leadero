/**
 * useCrossDomain — Business logic hook for the cross-domain discovery pane.
 *
 * Manages session lifecycle, analysis flow, discussion, and entity persistence.
 * Subscribes to backend progress events for real-time updates.
 */

import { useCallback, useEffect, useState } from 'react';
import { useAtom, useSetAtom } from 'jotai';
import { onBackendEvent, bridgeRequest, sendToBackend } from '../utils/bridge';
import {
  cdSessionsAtom, cdCurrentSessionIdAtom, cdMessagesAtom,
  cdReportAtom, cdAnalysisPhaseAtom, cdProgressAtom, cdIsAnalyzingAtom, cdErrorAtom,
} from '../atoms/crossDomain';
import {
  CrossDomainReport, PipelineProgress, AnalysisError,
} from '../../../types/crossdomain';
import { generateId } from '../../core/utils/id';

export function useCrossDomain() {
  const [sessions, setSessions] = useAtom(cdSessionsAtom);
  const [currentSessionId, setCurrentSessionId] = useAtom(cdCurrentSessionIdAtom);
  const [messages, setMessages] = useAtom(cdMessagesAtom);
  const [report, setReport] = useAtom(cdReportAtom);
  const [phase, setPhase] = useAtom(cdAnalysisPhaseAtom);
  const [progress, setProgress] = useAtom(cdProgressAtom);
  const [isAnalyzing, setIsAnalyzing] = useAtom(cdIsAnalyzingAtom);
  const [error, setError] = useAtom(cdErrorAtom);

  // Subscribe to backend progress events
  useEffect(() => {
    const unsubProgress = onBackendEvent('cross-domain-progress', (event: PipelineProgress) => {
      setProgress({ phase: event.phase, message: '' });
      const data = event.data as Record<string, unknown>;

      if (data?.status === 'error') {
        const err = data.error as AnalysisError;
        setError({ phase: err.phase, message: err.message });
        setIsAnalyzing(false);
        return;
      }

      if (event.phase === 'abstraction') {
        setPhase('analyzing');
        if (data?.abstraction) {
          setMessages(prev => [...prev, {
            id: generateId('msg'),
            sessionId: event.sessionId,
            role: 'assistant',
            content: `概念标签: ${JSON.stringify((data.abstraction as { conceptTags: string[] }).conceptTags)}`,
            messageType: 'concept_abstraction',
            metadata: { abstraction: data.abstraction },
            createdAt: Date.now(),
          }]);
        }
      } else if (event.phase === 'report' && data?.status === 'complete') {
        setReport(data.report as CrossDomainReport);
        setPhase('report');
        setIsAnalyzing(false);
      }
    });

    const unsubComplete = onBackendEvent('cross-domain-complete', () => {
      setIsAnalyzing(false);
    });

    const unsubError = onBackendEvent('cross-domain-error', (err: { error: string }) => {
      setError({ phase: 'unknown', message: err.error });
      setIsAnalyzing(false);
    });

    const unsubEntity = onBackendEvent('cross-domain-entity-saved', (data: { entityId: string; candidateId: string }) => {
      setReport(prev => {
        if (!prev || !prev.candidates) return prev;
        return {
          ...prev,
          candidates: prev.candidates.map((c: any) =>
            c.id === data.candidateId ? { ...c, savedAsEntity: true } : c
          ),
        };
      });
    });

    const unsubSessions = onBackendEvent('cross-domain-sessions', (sessions: any[]) => {
      setSessions(sessions);
    });

    const unsubDeleted = onBackendEvent('cross-domain-deleted', (data: { sessionId: string }) => {
      setSessions(prev => prev.filter(s => s.id !== data.sessionId));
      if (currentSessionId === data.sessionId) {
        setCurrentSessionId(null);
        setMessages([]);
        setReport(null);
        setPhase('input');
      }
    });

    const unsubHistory = onBackendEvent('cross-domain-history', (data: { sessionId: string; messages: any[] }) => {
      if (data.sessionId === currentSessionId) {
        setMessages(data.messages);
      }
    });

    return () => {
      unsubProgress();
      unsubComplete();
      unsubError();
      unsubEntity();
      unsubSessions();
      unsubDeleted();
      unsubHistory();
    };
  }, [setProgress, setPhase, setMessages, setReport, setIsAnalyzing, setError, setSessions, currentSessionId, setCurrentSessionId]);

  const loadSessions = useCallback(async () => {
    try {
      const result = await bridgeRequest('crossDomain.getSessions');
      setSessions(result);
    } catch (e) {
      // Error surfaced via progress events
    }
  }, [setSessions]);

  const loadSessionHistory = useCallback(async (sessionId: string) => {
    setCurrentSessionId(sessionId);
    setReport(null);
    setPhase('input');
    setError(null);
    // Request history — iframe mode returns data directly; legacy mode fires event
    const result = await bridgeRequest('crossDomain.getSessionHistory', { sessionId });
    if (result) {
      setMessages(result);
    } else {
      // Legacy mode: data arrives via cross-domain-history event
      sendToBackend('crossDomain:getSessionHistory', [sessionId]);
    }
  }, [setCurrentSessionId, setReport, setPhase, setError, setMessages]);

  const createSession = useCallback(async (problem: string, hints?: Record<string, unknown>) => {
    setError(null);
    try {
      const session = await bridgeRequest('crossDomain.createSession', { problem, hints });
      setSessions(prev => [session, ...prev]);
      setCurrentSessionId(session.id);
      setMessages([]);
      setReport(null);
      setPhase('input');
      return session;
    } catch (e) {
      setError({ phase: 'create', message: e instanceof Error ? e.message : String(e) });
      throw e;
    }
  }, [setSessions, setCurrentSessionId, setMessages, setReport, setPhase, setError]);

  const startAnalysis = useCallback(async (sessionId: string) => {
    setError(null);
    setIsAnalyzing(true);
    setPhase('analyzing');
    await bridgeRequest('crossDomain.startAnalysis', { sessionId });
  }, [setIsAnalyzing, setPhase, setError]);

  const sendMessage = useCallback(async (content: string) => {
    if (!currentSessionId) return;
    setMessages(prev => [
      ...prev,
      { id: generateId('msg'), sessionId: currentSessionId, role: 'user', content, messageType: 'discussion', createdAt: Date.now() },
    ]);
    try {
      const response = await bridgeRequest('crossDomain.sendMessage', { sessionId: currentSessionId, content });
      setMessages(prev => [
        ...prev,
        { id: generateId('msg'), sessionId: currentSessionId, role: 'assistant', content: response.content, messageType: 'discussion', createdAt: Date.now() },
      ]);
    } catch (e) {
      setError({ phase: 'discussion', message: e instanceof Error ? e.message : String(e) });
    }
  }, [currentSessionId, setMessages, setError]);

  const deleteSession = useCallback(async (sessionId: string) => {
    try {
      await bridgeRequest('crossDomain.deleteSession', { sessionId });
      // The actual removal is handled by the cross-domain-deleted event
    } catch (e) {
      setError({ phase: 'delete', message: e instanceof Error ? e.message : String(e) });
    }
  }, [setError]);

  const saveEntity = useCallback(async (candidateId: string) => {
    if (!currentSessionId) return null;
    try {
      const result = await bridgeRequest('crossDomain.saveEntity', { sessionId: currentSessionId, candidateId });
      return result.entityId;
    } catch (e) {
      setError({ phase: 'save', message: e instanceof Error ? e.message : String(e) });
      return null;
    }
  }, [currentSessionId, setError]);

  const clearError = useCallback(() => setError(null), [setError]);

  return {
    sessions, currentSessionId, messages, report, phase, progress, isAnalyzing, error,
    loadSessions, loadSessionHistory, createSession, startAnalysis,
    sendMessage, deleteSession, saveEntity, clearError,
  };
}
