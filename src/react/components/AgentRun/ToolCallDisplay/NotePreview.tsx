/**
 * NotePreview — Renders note creation/update results.
 */

import React from 'react';
import { getString } from '../../../utils/locale';
import { truncate } from '../../../../utils/truncate';

interface NotePreviewProps {
  result: any;
}

export const NotePreview: React.FC<NotePreviewProps> = ({ result }) => {
  const title = result?.title || result?.noteTitle || getString('tool-result-note');
  const body = result?.body || result?.content || result?.noteBody || '';
  const itemId = result?.itemId || result?.parentItemID;

  // Truncate body for display
  const display = truncate(body, 300);

  return (
    <div className="tool-result-note">
      <div className="tool-result-note-title">
        {title}
        {itemId && <span className="tool-result-note-id">{getString('tool-result-item-id', { id: itemId })}</span>}
      </div>
      {display && (
        <div className="tool-result-note-body">{display}</div>
      )}
    </div>
  );
};
