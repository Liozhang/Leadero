/**
 * ActionSuggestions — Context-aware action suggestions based on Zotero context.
 * Matches beaver-zotero's ActionSuggestions pattern:
 * - Detects selected items, reader context
 * - Shows relevant action buttons
 */

import React from 'react';
import { SearchIcon, NoteIcon, CodeIcon, BookIcon, TagIcon } from '../../utils/icons';

interface SuggestedAction {
  label: string;
  prompt: string;
  icon: React.ReactNode;
  contextType?: 'item' | 'collection' | 'reader' | 'note';
}

interface ActionSuggestionsProps {
  selectedItemCount?: number;
  hasReaderOpen?: boolean;
  hasNoteSelected?: boolean;
  onAction: (prompt: string) => void;
  style?: React.CSSProperties;
}

export const ActionSuggestions: React.FC<ActionSuggestionsProps> = ({
  selectedItemCount = 0,
  hasReaderOpen = false,
  hasNoteSelected = false,
  onAction,
  style,
}) => {
  const actions: SuggestedAction[] = [];

  // Context-specific actions
  if (selectedItemCount > 0) {
    actions.push(
      { label: 'Summarize', prompt: 'Summarize the selected items', icon: <SearchIcon size={12} />, contextType: 'item' },
      { label: 'Take Notes', prompt: 'Take reading notes for the selected paper', icon: <NoteIcon size={12} />, contextType: 'item' },
      { label: 'Explain', prompt: 'Explain the key concepts in the selected items', icon: <CodeIcon size={12} />, contextType: 'item' },
    );
  }

  if (hasReaderOpen) {
    actions.push(
      { label: 'Explain Selection', prompt: 'Explain the selected text', icon: <BookIcon size={12} />, contextType: 'reader' },
    );
  }

  if (hasNoteSelected) {
    actions.push(
      { label: 'Improve Note', prompt: 'Improve and expand this note', icon: <NoteIcon size={12} />, contextType: 'note' },
    );
  }

  // Global actions (always shown if no context actions)
  if (actions.length === 0) {
    actions.push(
      { label: 'Find Related', prompt: 'Find related literature for this topic', icon: <BookIcon size={12} /> },
      { label: 'Manage Tags', prompt: 'Suggest tags for the selected items', icon: <TagIcon size={12} /> },
    );
  }

  if (actions.length === 0) return null;

  return (
    <div className="action-suggestions" style={style}>
      {actions.map((action) => (
        <button
          key={action.label}
          className="action-suggestion-btn"
          onClick={() => onAction(action.prompt)}
        >
          {action.icon}
          <span>{action.label}</span>
        </button>
      ))}
    </div>
  );
};
