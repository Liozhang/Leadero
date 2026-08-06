/**
 * PendingAssistantView — Placeholder that bridges the gap between execution_end
 * clearing streaming/progress state and reloadMessages fetching the real message.
 * Renders the same LiveProgress stream as ModelResponseView for seamless transition.
 */

import { useAtomValue } from 'jotai';
import { LiveProgress } from '../Agent/LiveProgress';
import { pendingAssistantAtom, activeSessionIdAtom } from '../../atoms/chat';

export function PendingAssistantView() {
  const pending = useAtomValue(pendingAssistantAtom);
  const activeSessionId = useAtomValue(activeSessionIdAtom);
  if (!pending || pending.sessionId !== activeSessionId) return null;

  const hasTimeline = pending.timeline.length > 0;
  const hasContent = pending.content.trim().length > 0;

  if (!hasTimeline && !hasContent) return null;

  return (
    <div className="pending-assistant-view leadero-assistant-row flex flex-col gap-0 mb-[var(--space-2)] min-w-0">
      <div className="leadero-model-response max-w-full border-none rounded-none bg-transparent px-0 py-[var(--space-2)] overflow-hidden min-w-0">
        <LiveProgress
          steps={pending.timeline}
          streamingText={hasContent ? pending.content : ''}
          isStreaming={false}
        />
      </div>
    </div>
  );
}
