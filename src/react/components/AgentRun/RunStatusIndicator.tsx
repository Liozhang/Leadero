/**
 * RunStatusIndicator — Shows spinner + "Generating..." during agent execution.
 * When streaming content is available, renders StreamingMessage instead.
 */

import React from 'react';
import { useAtomValue } from 'jotai';
import Spinner from '../ui/Spinner';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';
import { streamingContentAtom, isStreamingAtom } from '../../atoms/chat';
import { StreamingMessage } from './StreamingMessage';

export const RunStatusIndicator: React.FC = () => {
  const streamingContent = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);

  // When streaming has content, show it instead of the spinner
  if ((isStreaming || streamingContent) && streamingContent.length > 0) {
    return <StreamingMessage />;
  }

  return (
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
  );
};
