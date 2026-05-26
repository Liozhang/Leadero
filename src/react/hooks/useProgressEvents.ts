/**
 * Hook to subscribe to progress events from the backend.
 * In iframe mode: events arrive via PostMessageBridge ('progress' channel).
 * In legacy mode: events arrive via BridgeTransport ('progress' channel).
 */

import { useEffect, useCallback, useRef } from 'react';
import { runningInIframe } from '../utils/bridge';
import { getStore } from '../store';
import {
  messagesAtom,
  isExecutingAtom,
  progressStepsAtom,
  zoteroSelectionAtom,
  zoteroCollectionAtom,
  addToastAtom,
  activeSessionIdAtom,
  streamingContentAtom,
  isStreamingAtom,
} from '../atoms/chat';
import { executionStateAtom, approvalStateAtom, continuationStateAtom, reviewCardStateAtom, DEFAULT_APPROVAL_STATE, DEFAULT_CONTINUATION_STATE, toolProgressAtom } from '../atoms/agent';
import type { ToolBadge } from '../atoms/agent';
import { researchStateAtom, researchProgressAtom } from '../atoms/research';
import { sessionsAtom, sidebarVisibleAtom } from '../atoms/sidebar';
import type { ResearchProgressSummary } from '../atoms/research';
import type { ChatMessage } from '../../types/chat';
import { ProgressStep } from '../atoms/chat';

export function useProgressEvents(sessionId: string) {
  const store = getStore();

  // Use a ref for sessionId so the subscription never re-subscribes on
  // session changes.  This eliminates the gap window where events are lost
  // during un-subscribe / re-subscribe (Issue #2).
  const sessionIdRef = useRef(sessionId);
  sessionIdRef.current = sessionId;

  const handleProgress = useCallback((event: any) => {
    // BridgeTransport delivers { type, info, sessionId, error, ... } directly
    // CustomEvent delivers { type, info } in event.detail
    const detail = event?.detail ?? event;
    const { type, info } = detail || {};

    // Filter by sessionId (ignore events from other sessions).
    // All events from ChatWindowBridge carry sessionId; events without
    // sessionId are let through for backward compatibility only.
    // Issue #1: Always allow execution_end and error events through so
    // the UI never gets permanently stuck in executing state.
    const eventSessionId = detail?.sessionId;
    const currentSessionId = sessionIdRef.current;
    const isCritical = type === 'execution_end' || type === 'error';
    if (!isCritical && eventSessionId != null && eventSessionId !== '' && eventSessionId !== currentSessionId) return;

    switch (type) {
      case 'execution_start':
        store.set(isExecutingAtom, true);
        store.set(executionStateAtom, 'thinking');
        store.set(progressStepsAtom, []);
        store.set(streamingContentAtom, '');
        store.set(isStreamingAtom, false);
        // Transition from paused/confirming to executing for research
        const currentResearch = store.get(researchStateAtom);
        if (currentResearch?.phase === 'paused' || currentResearch?.phase === 'confirming') {
          store.set(researchStateAtom, { ...currentResearch, phase: 'executing' as const });
        }
        break;

      case 'iteration': {
        // Set execution state based on iteration info status
        if (info?.status === 'executing') {
          store.set(executionStateAtom, 'executing');
        } else if (info?.status === 'thinking') {
          store.set(executionStateAtom, 'thinking');
        } else if (info?.status === 'responding') {
          store.set(executionStateAtom, 'thinking');
        }

        // Build steps for this iteration event.
        // Always push a thinking step when status is 'thinking' to serve as
        // an anchor for the 'executing' replace logic.  Without this anchor,
        // consecutive 'executing' events append instead of replacing, causing
        // duplicate tool cards.
        const newSteps: ProgressStep[] = [];
        const toolBadges = new Map<string, ToolBadge>();
        if (info.thinking) {
          newSteps.push({ type: 'thinking', content: info.thinking });
        } else if (info?.status === 'thinking') {
          // No thinking text, but still add an anchor step so the 'executing'
          // replace logic can find it.  Use a short placeholder that the
          // LiveProgress component will render as a minimal spinner row.
          newSteps.push({ type: 'thinking', content: '…' });
        }
        if (info.tools && Array.isArray(info.tools)) {
          for (const tool of info.tools) {
            newSteps.push({
              type: 'tool',
              content: tool.name || 'tool',
              name: tool.name,
              success: tool.success,
              args: tool.arguments,
              result: tool.result,
            });
            // Populate tool progress badges for AgentStatusBar
            const toolName = tool.name || 'tool';
            const badgeStatus: ToolBadge['status'] =
              tool.success === true ? 'complete'
                : tool.success === false ? 'failed'
                  : 'running';
            const badgeDetail = tool.result
              ? (typeof tool.result === 'string' ? tool.result : JSON.stringify(tool.result).slice(0, 80))
              : '';
            toolBadges.set(toolName, { status: badgeStatus, detail: badgeDetail });
            // Populate ReviewCard when literature search returns articles
            if (tool.name === 'search-online-papers' && tool.success && tool.result?.articles) {
              store.set(reviewCardStateAtom, {
                visible: true,
                articles: tool.result.articles.map((a: any) => ({
                  title: a.title,
                  authors: a.authors,
                  year: a.year,
                  source: a.source,
                  doi: a.doi,
                  citedBy: a.citationCount,
                  abstract: a.abstract,
                  url: a.url,
                })),
                selectedIndices: new Set<number>(),
              });
            }
          }
        }
        if (info.compaction) {
          newSteps.push({ type: 'system', content: info.compaction });
        }

        // Accumulate steps across iterations:
        // - 'thinking' status starts a new iteration block → append to existing
        // - 'executing' status updates the current iteration block → replace from last thinking step
        // - 'responding' status is the final step → no steps to add
        store.set(progressStepsAtom, (prev: ProgressStep[]) => {
          if (info?.status === 'thinking') {
            // New iteration: append the thinking step
            const updated = [...prev, ...newSteps];
            // Cap at 20 entries to prevent unbounded growth
            return updated.length > 20 ? updated.slice(-20) : updated;
          }

          if (info?.status === 'executing') {
            // Update current iteration: find where the last thinking step started
            // and replace from there with the latest snapshot.
            let replaceIdx = prev.length;
            for (let i = prev.length - 1; i >= 0; i--) {
              if (prev[i].type === 'thinking') {
                replaceIdx = i;
                break;
              }
            }
            if (replaceIdx === prev.length) {
              // No thinking anchor found (edge case: first event was executing).
              // Replace the entire array to prevent accumulation / duplication.
              return newSteps.length > 20 ? newSteps.slice(-20) : newSteps;
            }
            const updated = [...prev.slice(0, replaceIdx), ...newSteps];
            return updated.length > 20 ? updated.slice(-20) : updated;
          }

          // For 'responding' or other statuses, don't add steps
          return prev;
        });

        store.set(toolProgressAtom, toolBadges);
        break;
      }

      case 'execution_end': {
        // Load final messages FIRST so TimelineView tool cards appear in the
        // same render cycle that removes LiveProgress cards.  This prevents
        // the "disappear → reappear" flash users perceive as duplicate tools.
        reloadMessages(store, sessionIdRef.current).then(() => {
          store.set(isExecutingAtom, false);
          store.set(executionStateAtom, 'idle');
          store.set(progressStepsAtom, []);
          store.set(toolProgressAtom, new Map());
          store.set(reviewCardStateAtom, null);
          store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
          store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
          store.set(streamingContentAtom, '');
          store.set(isStreamingAtom, false);
          // execution_end fires after every agent step, so only clear when
          // research was actually in 'executing' phase (not during mid-step ends).
          const endResearch = store.get(researchStateAtom);
          if (endResearch?.phase === 'executing') {
            store.set(researchStateAtom, null);
            store.set(researchProgressAtom, { version: 0, phaseEvents: [], latestDetail: '', stage: '', dimensions: [], sections: [] });
          } else if (!endResearch) {
            store.set(researchProgressAtom, { version: 0, phaseEvents: [], latestDetail: '', stage: '', dimensions: [], sections: [] });
          }
        });
        break;
      }

      case 'error':
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, 'error');
        store.set(progressStepsAtom, []);
        store.set(toolProgressAtom, new Map());
        store.set(reviewCardStateAtom, null);
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        store.set(streamingContentAtom, '');
        store.set(isStreamingAtom, false);
        // For research mode: preserve progress, transition to paused for resume
        const errorResearch = store.get(researchStateAtom);
        if (errorResearch?.phase === 'executing') {
          store.set(researchStateAtom, { ...errorResearch, phase: 'paused' as const });
        } else {
          store.set(researchProgressAtom, { version: 0, phaseEvents: [], latestDetail: '', stage: '', dimensions: [], sections: [] });
        }
        reloadMessages(store, sessionIdRef.current);
        break;

      case 'user_message_added':
        reloadMessages(store, sessionIdRef.current);
        break;

      case 'messages_updated':
        reloadMessages(store, sessionIdRef.current);
        break;

      case 'clear_messages':
        store.set(messagesAtom, []);
        break;

      case 'approval_request': {
        const { approvalId, skillId, argsSummary } = detail;
        store.set(approvalStateAtom, {
          ...DEFAULT_APPROVAL_STATE,
          active: true,
          skillId: skillId || '',
          argsSummary: argsSummary || '',
          approvalId: approvalId || '',
        });
        store.set(executionStateAtom, 'approving');
        break;
      }

      case 'approval_resolved':
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        // Restore executing state after approval (tools are still running)
        const currentExecState = store.get(executionStateAtom);
        if (currentExecState === 'approving') {
          store.set(executionStateAtom, 'executing');
        }
        break;

      case 'continuation_request': {
        const { continuationId, iterations } = detail;
        store.set(continuationStateAtom, {
          ...DEFAULT_CONTINUATION_STATE,
          active: true,
          iterations: iterations || 0,
          continuationId: continuationId || '',
        });
        break;
      }

      case 'continuation_resolved':
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        break;

      case 'research_progress': {
        store.set(researchProgressAtom, (prev: ResearchProgressSummary) => {
          const next: ResearchProgressSummary = {
            version: prev.version + 1,
            phaseEvents: [...prev.phaseEvents],
            latestDetail: prev.latestDetail,
            dimensions: [...prev.dimensions],
            sections: [...prev.sections],
            stage: info?.stage || prev.stage,
          };

          if (info?.type === 'phase' && info.phase) {
            // Deduplicate: replace existing entry with same phase name
            const existIdx = next.phaseEvents.findIndex(
              (e) => e.phase.name === info.phase!.name
            );
            if (existIdx >= 0) {
              next.phaseEvents[existIdx] = { phase: info.phase, detail: info.detail };
            } else {
              next.phaseEvents.push({ phase: info.phase, detail: info.detail });
            }
            // Clear latestDetail to prevent duplicate display — the phase info
            // already carries the structured label; stale report() detail text
            // (e.g. "阶段 1/5: 初步调研") would be appended by buildDetailText.
            next.latestDetail = '';
          }

          // Extract structured metadata (dimensions/sections) when available
          if (info?.dimensions && info.dimensions.length > 0) {
            next.dimensions = info.dimensions;
          }
          if (info?.sections && info.sections.length > 0) {
            next.sections = info.sections;
          }

          if (info?.detail && info?.type !== 'phase') {
            next.latestDetail = info.detail;
          }

          return next;
        });

        // Don't clear researchState on 'done' — let execution_end handle final cleanup.
        // Clearing here causes the progress card to vanish prematurely because
        // handleResearchStart still needs to save messages before sending execution_end.
        if (info?.stage === 'error') {
          // Keep state for potential resume
        } else if (info?.type === 'phase') {
          const rpCurrent = store.get(researchStateAtom);
          if (rpCurrent?.phase === 'confirming' || rpCurrent?.phase === 'paused') {
            store.set(researchStateAtom, { ...rpCurrent, phase: 'executing' as const });
          }
        }
        break;
      }

      case 'research_paused': {
        // Cancel triggered — orchestrator saves state, mark as paused
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, 'idle');
        store.set(progressStepsAtom, []);
        store.set(researchStateAtom, (prev: any) => ({
          phase: 'paused' as const,
          question: prev?.question || '',
          sessionId: info?.sessionId,
        }));
        break;
      }

      case 'research_action': {
        const { action } = info || {};
        if (action === 'edit') {
          store.set(researchStateAtom, (prev: any) => prev ? { ...prev, phase: 'idle' as const } : null);
        } else if (action === 'answer' || action === 'skip') {
          store.set(researchStateAtom, (prev: any) => prev ? { ...prev, phase: 'executing' as const } : null);
        }
        break;
      }

      case 'cancel_review':
        store.set(reviewCardStateAtom, null);
        break;

      case 'zotero_selection_changed': {
        const selectionItems = info?.items;
        if (!Array.isArray(selectionItems) || selectionItems.length === 0) {
          store.set(zoteroSelectionAtom, []);
        } else {
          store.set(zoteroSelectionAtom, (prev) => {
            const existingIds = new Set(prev.map((i: any) => i.id));
            const newItems = selectionItems.filter((i: any) => !existingIds.has(i.id));
            return newItems.length > 0 ? [...prev, ...newItems] : prev;
          });
        }
        break;
      }

      case 'zotero_collection_changed': {
        const collectionData = detail?.collection ?? info?.collection;
        if (collectionData) {
          store.set(zoteroCollectionAtom, collectionData);
        }
        break;
      }

      case 'undo_success': {
        store.set(addToastAtom, { message: info?.description || '撤销成功', severity: 'success' });
        reloadMessages(store, sessionIdRef.current);
        break;
      }

      case 'undo_failed': {
        store.set(addToastAtom, { message: info?.message || '撤销失败', severity: 'error' });
        break;
      }

      case 'undo_empty': {
        store.set(addToastAtom, { message: '没有可撤销的操作', severity: 'info' });
        break;
      }

      case 'session_changed': {
        // Defensive cleanup: clear all execution/card states when backend switches sessions.
        // Primary session switching is handled by activeSessionIdAtom in React.
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, 'idle');
        store.set(progressStepsAtom, []);
        store.set(toolProgressAtom, new Map());
        store.set(reviewCardStateAtom, null);
        store.set(approvalStateAtom, DEFAULT_APPROVAL_STATE);
        store.set(continuationStateAtom, DEFAULT_CONTINUATION_STATE);
        store.set(streamingContentAtom, '');
        store.set(isStreamingAtom, false);
        break;
      }

      case 'session_title_updated': {
        const updatedSid = detail?.sessionId;
        const updatedTitle = detail?.title;
        if (updatedSid && updatedTitle) {
          store.set(sessionsAtom, (prev: any[]) =>
            prev.map((s: any) => s.id === updatedSid ? { ...s, title: updatedTitle } : s)
          );
        }
        break;
      }

      case 'toggle_sidebar': {
        store.set(sidebarVisibleAtom, (prev: boolean) => !prev);
        break;
      }
    }
  }, [store]);

  // Token buffer: accumulate tokens in a closure variable and flush to atom
  // at ~150ms intervals. This prevents 30-50 full markdown parses/sec that
  // occur when every token triggers a React re-render of StreamingMessage.
  const tokenBufferRef = useRef('');
  const flushTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const flushTokens = useCallback(() => {
    if (tokenBufferRef.current) {
      const buffered = tokenBufferRef.current;
      tokenBufferRef.current = '';
      store.set(streamingContentAtom, (prev: string) => prev + buffered);
    }
  }, [store]);

  const handleStream = useCallback((event: any) => {
    const detail = event?.detail ?? event;
    const { type } = detail || {};

    switch (type) {
      case 'content_delta':
        if (detail.token) {
          // Buffer the token instead of writing to atom immediately
          tokenBufferRef.current += detail.token;
          // Start flush timer on first token if not already running
          if (!flushTimerRef.current) {
            flushTimerRef.current = setInterval(flushTokens, 150);
          }
          store.set(isStreamingAtom, true);
        }
        break;
      case 'stream_end':
        // Flush remaining tokens immediately, then stop timer
        flushTokens();
        if (flushTimerRef.current) {
          clearInterval(flushTimerRef.current);
          flushTimerRef.current = null;
        }
        store.set(isStreamingAtom, false);
        break;
      case 'tool_call_delta':
        // Tool call progress — future: show inline tool execution
        break;
    }
  }, [store, flushTokens]);

  useEffect(() => {
    // In iframe mode: events arrive via postMessage (routed through __bridge.on())
    // In legacy mode: events arrive via BridgeTransport
    const pmBridge = (window as any).__bridge as any;
    const transport = (window as any).__bridgeTransport as any;
    let unsubBridge: (() => void) | undefined;
    let unsubStream: (() => void) | undefined;

    const bridge = pmBridge || transport;
    if (bridge && typeof bridge.on === 'function') {
      unsubBridge = bridge.on('progress', handleProgress);
      unsubStream = bridge.on('stream', handleStream);
    }

    return () => {
      unsubBridge?.();
      unsubStream?.();
      // Flush any remaining buffered tokens and clean up timer
      flushTokens();
      if (flushTimerRef.current) {
        clearInterval(flushTimerRef.current);
        flushTimerRef.current = null;
      }
    };
  }, [handleProgress, handleStream, flushTokens]);
}

async function reloadMessages(
  store: ReturnType<typeof getStore>,
  sessionId: string,
) {
  try {
    let msgs: ChatMessage[];
    if (runningInIframe()) {
      const bridge = (window as any).__bridge;
      if (!bridge) return;
      const res = await bridge.request('chat.getMessages', { sessionId });
      msgs = res?.data || [];
    } else {
      const api = (window as any).leaderoAPI;
      if (!api?.chat?.getMessages) return;
      msgs = await api.chat.getMessages(sessionId);
    }
    if (store.get(activeSessionIdAtom) !== sessionId) return;
    store.set(messagesAtom, msgs);
  } catch (err: any) {
    // Surface reload errors via toast so they're visible
    try {
      const { getStore: gs } = await import('../store');
      const s = gs();
      const { toastsAtom } = await import('../atoms/chat');
      const id = `reload-err-${Date.now()}`;
      s.set(toastsAtom, [...(s.get(toastsAtom) || []), {
        id,
        message: `Failed to reload messages: ${(err.message || String(err)).slice(0, 80)}`,
        severity: 'error' as const,
        duration: 5000,
      }]);
    } catch {}
  }
}
