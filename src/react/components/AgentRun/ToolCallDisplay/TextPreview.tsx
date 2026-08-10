/**
 * TextPreview — Renders plain text tool results.
 */

import React from 'react';

interface TextPreviewProps {
  content: string;
  maxLines?: number;
}

export const TextPreview: React.FC<TextPreviewProps> = ({ content, maxLines = 8 }) => {
  const lines = content.split('\n');
  const isLong = lines.length > maxLines;
  const visible = isLong ? lines.slice(0, maxLines).join('\n') : content;

  return (
    <div className="tool-result-text">
      <pre className="tool-result-code-output">{visible}</pre>
      {isLong && (
        <div className="tool-result-truncated">
          {lines.length - maxLines} more lines
        </div>
      )}
    </div>
  );
};
