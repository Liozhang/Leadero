/**
 * DragDropOverlay — Visual overlay shown when dragging items over the chat input.
 * Matches beaver-zotero's DragDropWrapper pattern:
 * - Semi-transparent backdrop with animated dashed border
 * - Icon + text based on drag type
 * - Pulse animation during drag
 */

import React from 'react';
import { FileTextIcon, BookIcon, PaperclipIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';

interface DragDropOverlayProps {
  visible: boolean;
  dragType: 'none' | 'image' | 'pdf' | 'text' | 'zotero-item' | 'file';
  itemCount: number;
}

const DRAG_LABELS: Record<string, { icon: React.ReactNode; textKey: string }> = {
  image: { icon: <PaperclipIcon size={ICON.xl} />, textKey: 'drop-images' },
  pdf: { icon: <FileTextIcon size={ICON.xl} />, textKey: 'drop-pdf' },
  text: { icon: <FileTextIcon size={ICON.xl} />, textKey: 'drop-text' },
  'zotero-item': { icon: <BookIcon size={ICON.xl} />, textKey: 'drop-zotero-items' },
  file: { icon: <PaperclipIcon size={ICON.xl} />, textKey: 'drop-files' },
};

export const DragDropOverlay: React.FC<DragDropOverlayProps> = ({
  visible,
  dragType,
  itemCount,
}) => {
  if (!visible || dragType === 'none') return null;

  const label = DRAG_LABELS[dragType] || DRAG_LABELS.file;

  return (
    <div className="drag-drop-overlay">
      <div className="drag-drop-content">
        <span className="drag-drop-icon">{label.icon}</span>
        <span className="drag-drop-text">{getString(label.textKey)}</span>
        {itemCount > 1 && (
          <span className="drag-drop-count">{getString('drop-item-count', { count: itemCount })}</span>
        )}
      </div>
    </div>
  );
};
