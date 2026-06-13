/**
 * ExecutionPanel — Unified execution display during agent run.
 * Integrates LiveProgress (tool progress), StreamingMessage (token output),
 * and a "Generating..." shimmer into a single visual container that sits
 * directly below the user message inside AgentRunView.
 */

import React from 'react';
import { useAtomValue } from 'jotai';
import Spinner from '../ui/Spinner';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';
import { progressStepsAtom, streamingContentAtom, isStreamingAtom } from '../../atoms/chat';
import { StreamingMessage } from './StreamingMessage';
import { LiveProgress } from '../Agent/LiveProgress';

export const RunStatusIndicator: React.FC = () => {
  const progressSteps = useAtomValue(progressStepsAtom);
  const streamingContent = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);
  const hasProgress = progressSteps.length > 0;
  const hasStream = (isStreaming || streamingContent) && streamingContent.length > 0;

  return (
    <div className="leadero-assistant-row execution-panel">
      {/* Tool progress (if any) */}
      {hasProgress && <LiveProgress steps={progressSteps} />}

      {/* Streaming text (if any) */}
      {hasStream && <StreamingMessage />}

      {/* Shimmer when nothing else to show yet */}
      {!hasProgress && !hasStream && (
        <div className="run-status-indicator">
          <button
            className="variant-ghost-secondary disabled-but-styled"
            disabled
            aria-busy="true"
            aria-live="polite"
          >
            <Spinner size={ICON.lg} />
            <span className="shimmer-text">{getString('chat-status-generating')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
