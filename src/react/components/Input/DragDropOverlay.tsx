/**
 * DragDropOverlay — Visual overlay shown when dragging items over the chat input.
 * Matches beaver-zotero's DragDropWrapper pattern:
 * - Semi-transparent backdrop with animated dashed border
 * - Icon + text based on drag type
 * - Pulse animation during drag
 */

import React from 'react';
import { FileTextIcon, BookIcon, PaperclipIcon } from '../../utils/icons';

interface DragDropOverlayProps {
  visible: boolean;
  dragType: 'none' | 'image' | 'pdf' | 'text' | 'zotero-item' | 'file';
  itemCount: number;
}

const DRAG_LABELS: Record<string, { icon: React.ReactNode; text: string }> = {
  image: { icon: <PaperclipIcon size={24} />, text: 'Drop images here' },
  pdf: { icon: <FileTextIcon size={24} />, text: 'Drop PDF files here' },
  text: { icon: <FileTextIcon size={24} />, text: 'Drop text files here' },
  'zotero-item': { icon: <BookIcon size={24} />, text: 'Drop Zotero items here' },
  file: { icon: <PaperclipIcon size={24} />, text: 'Drop files here' },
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
        <span className="drag-drop-text">{label.text}</span>
        {itemCount > 1 && (
          <span className="drag-drop-count">{itemCount} items</span>
        )}
      </div>
    </div>
  );
};
