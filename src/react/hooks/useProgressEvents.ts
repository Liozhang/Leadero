/**
 * Hook to subscribe to leadero:progress CustomEvents AND BridgeTransport stream events.
 * Updates relevant Jotai atoms based on event type.
 */

import { useEffect } from 'react';
import { useStore } from 'jotai';
import { getStore } from '../store';
import {
  messagesAtom,
  activeSessionIdAtom,
  isExecutingAtom,
  progressStepsAtom,
} from '../atoms/chat';
import { executionStateAtom } from '../atoms/agent';
import type { ChatMessage } from '../../types/chat';
import { ProgressStep } from '../atoms/chat';

export function useProgressEvents(sessionId: string) {
  const store = getStore();

  useEffect(() => {
    function handleProgress(event: CustomEvent) {
      const { type, info } = event.detail || {};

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
          // Handled by parent component
          break;

        case 'clear_messages':
          store.set(messagesAtom, []);
          break;
      }
    }

    window.addEventListener('leadero:progress', handleProgress as EventListener);
    return () => {
      window.removeEventListener('leadero:progress', handleProgress as EventListener);
    };
  }, [store, sessionId]);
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
  } catch {
    // Silently fail — messages will be reloaded on next interaction
  }
}
