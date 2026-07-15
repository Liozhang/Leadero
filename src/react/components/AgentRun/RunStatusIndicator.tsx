/**
 * ExecutionPanel — Unified execution display during agent run.
 * Single LiveProgress container renders thinking + tool steps + streaming text
 * as one narrative stream. Falls back to shimmer only when nothing to show.
 */

import React from 'react';
import { useAtomValue } from 'jotai';
import Spinner from '../ui/Spinner';
import Button from '../ui/Button';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';
import { progressStepsAtom, streamingContentAtom, isStreamingAtom } from '../../atoms/chat';
import { LiveProgress } from '../Agent/LiveProgress';

export const RunStatusIndicator: React.FC = () => {
  const progressSteps = useAtomValue(progressStepsAtom);
  const streamingContent = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);
  const hasProgress = progressSteps.length > 0;
  const hasStream = (isStreaming || streamingContent) && streamingContent.length > 0;

  // Single LiveProgress stream: steps + streaming text rendered together.
  if (hasProgress || hasStream) {
    return (
      <div className="leadero-assistant-row execution-panel">
        <LiveProgress
          steps={progressSteps}
          streamingText={streamingContent}
          isStreaming={isStreaming}
        />
      </div>
    );
  }

  // Shimmer when nothing else to show yet.
  return (
    <div className="leadero-assistant-row execution-panel">
      <div className="run-status-indicator">
        <Button
          variant="ghost-secondary"
          className="disabled-but-styled"
          disabled
          aria-busy="true"
          aria-live="polite"
        >
          <Spinner size={ICON.lg} />
          <span className="shimmer-text">{getString('chat-status-generating')}</span>
        </Button>
      </div>
    </div>
  );
};
