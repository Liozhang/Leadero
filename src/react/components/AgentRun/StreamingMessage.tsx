/**
 * StreamingMessage — Renders partial AI response with a blinking cursor.
 * Shown in place of RunStatusIndicator when streaming content is available.
 */

import React from 'react';
import { useAtomValue } from 'jotai';
import { streamingContentAtom, isStreamingAtom } from '../../atoms/chat';
import { MarkdownRenderer } from '../Markdown/MarkdownRenderer';

export const StreamingMessage: React.FC = React.memo(() => {
  const content = useAtomValue(streamingContentAtom);
  const isStreaming = useAtomValue(isStreamingAtom);

  if (!content && !isStreaming) return null;

  return (
    <div className="leadero-assistant-row streaming-message">
      <div className="streaming-content">
        <MarkdownRenderer content={content || ''} streaming={true} />
        {isStreaming && <span className="streaming-cursor" />}
      </div>
    </div>
  );
});

StreamingMessage.displayName = 'StreamingMessage';
