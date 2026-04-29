/**
 * Hook to subscribe to progress events from the backend.
 * Listens on BOTH BridgeTransport ('progress' channel) and
 * legacy CustomEvent ('leadero:progress') for maximum compatibility.
 */

import { useEffect, useCallback } from 'react';
import { getStore } from '../store';
import {
  messagesAtom,
  isExecutingAtom,
  progressStepsAtom,
} from '../atoms/chat';
import { executionStateAtom, approvalStateAtom } from '../atoms/agent';
import type { ChatMessage } from '../../types/chat';
import { ProgressStep } from '../atoms/chat';

export function useProgressEvents(sessionId: string) {
  const store = getStore();

  const handleProgress = useCallback((event: any) => {
    // BridgeTransport delivers { type, info, sessionId, error, ... } directly
    // CustomEvent delivers { type, info } in event.detail
    const detail = event?.detail ?? event;
    const { type, info } = detail || {};

    // Filter by sessionId (ignore events from other sessions)
    const eventSessionId = detail?.sessionId;
    if (eventSessionId && eventSessionId !== sessionId) return;

    switch (type) {
      case 'execution_start':
        store.set(isExecutingAtom, true);
        store.set(executionStateAtom, 'thinking');
        store.set(progressStepsAtom, []);
        break;

      case 'iteration': {
        const steps: ProgressStep[] = [];
        if (info.thinking) {
          steps.push({ type: 'thinking', content: info.thinking });
        }
        if (info.tools && Array.isArray(info.tools)) {
          for (const tool of info.tools) {
            steps.push({
              type: 'tool',
              content: tool.name || 'tool',
              name: tool.name,
              success: tool.success,
              args: tool.arguments,
              result: tool.result,
            });
          }
        }
        if (info.compaction) {
          steps.push({ type: 'system', content: info.compaction });
        }
        store.set(progressStepsAtom, steps);
        break;
      }

      case 'execution_end':
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, 'idle');
        store.set(progressStepsAtom, []);
        reloadMessages(store, sessionId);
        break;

      case 'error':
        store.set(isExecutingAtom, false);
        store.set(executionStateAtom, 'error');
        store.set(progressStepsAtom, []);
        reloadMessages(store, sessionId);
        break;

      case 'user_message_added':
        reloadMessages(store, sessionId);
        break;

      case 'session_changed':
        break;

      case 'clear_messages':
        store.set(messagesAtom, []);
        break;

      case 'approval_request': {
        const { approvalId, skillId, argsSummary } = detail;
        store.set(approvalStateAtom, {
          active: true,
          skillId: skillId || '',
          argsSummary: argsSummary || '',
          resolver: null,
          approvalId: approvalId || '',
        });
        break;
      }

      case 'approval_resolved':
        store.set(approvalStateAtom, {
          active: false,
          skillId: '',
          argsSummary: '',
          resolver: null,
          approvalId: '',
        });
        break;
    }
  }, [store, sessionId]);

  useEffect(() => {
    // React runs in mainWindow's JS context, but events are dispatched
    // on the chat window. Use the transport's windowObj for direct listeners.
    const transport = (window as any).__bridgeTransport as any;
    const eventTarget = transport?.windowObj || window;
    let unsubTransport: (() => void) | undefined;

    // Channel 1: BridgeTransport 'progress' notifications
    if (transport && typeof transport.on === 'function') {
      unsubTransport = transport.on('progress', handleProgress);
    }

    // Channel 2: Legacy CustomEvent (leadero:progress) — listen on the correct window
    function handleCustomEvent(e: Event) {
      handleProgress(e);
    }
    eventTarget.addEventListener('leadero:progress', handleCustomEvent);

    return () => {
      unsubTransport?.();
      eventTarget.removeEventListener('leadero:progress', handleCustomEvent);
    };
  }, [handleProgress]);
}

async function reloadMessages(
  store: ReturnType<typeof getStore>,
  sessionId: string,
) {
  try {
    const api = (window as any).leaderoAPI;
    if (api?.chat?.getMessages) {
      const msgs: ChatMessage[] = await api.chat.getMessages(sessionId);
      store.set(messagesAtom, msgs);
    }
  } catch (err: any) {
    // Surface reload errors via toast so they're visible
    try {
      const { getStore: gs } = await import('../store');
      const s = gs();
      const { toastsAtom } = await import('../atoms/chat');
      const id = `reload-err-${Date.now()}`;
      s.set(toastsAtom, [...(s.get(toastsAtom) || []), {
        id,
        message: `Failed to reload messages: ${err.message}`,
        severity: 'error' as const,
        duration: 5000,
      }]);
    } catch {}
  }
}
