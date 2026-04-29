/**
 * NotePreview — Renders note creation/update results.
 */

import React from 'react';

interface NotePreviewProps {
  result: any;
}

export const NotePreview: React.FC<NotePreviewProps> = ({ result }) => {
  const title = result?.title || result?.noteTitle || 'Note';
  const body = result?.body || result?.content || result?.noteBody || '';
  const itemId = result?.itemId || result?.parentItemID;

  // Truncate body for display
  const display = body.length > 300 ? body.slice(0, 300) + '...' : body;

  return (
    <div className="tool-result-note">
      <div className="tool-result-note-title">
        {title}
        {itemId && <span className="tool-result-note-id">Item #{itemId}</span>}
      </div>
      {display && (
        <div className="tool-result-note-body">{display}</div>
      )}
    </div>
  );
};
