/**
 * ActionSuggestions — Context-aware action suggestions based on Zotero context.
 * Matches beaver-zotero's ActionSuggestions pattern:
 * - Detects selected items, reader context
 * - Shows relevant action buttons
 */

import React from 'react';
import { SearchIcon, NoteIcon, CodeIcon, BookIcon, TagIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';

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
      { label: getString('action-summarize'), prompt: getString('slash-summarize-desc'), icon: <SearchIcon size={ICON.sm} />, contextType: 'item' },
      { label: getString('action-take-notes'), prompt: getString('slash-notes-desc'), icon: <NoteIcon size={ICON.sm} />, contextType: 'item' },
      { label: getString('action-explain'), prompt: getString('slash-explain-desc'), icon: <CodeIcon size={ICON.sm} />, contextType: 'item' },
    );
  }

  if (hasReaderOpen) {
    actions.push(
      { label: getString('action-explain-selection'), prompt: getString('slash-explain-desc'), icon: <BookIcon size={ICON.sm} />, contextType: 'reader' },
    );
  }

  if (hasNoteSelected) {
    actions.push(
      { label: getString('action-improve-note'), prompt: getString('action-improve-note-prompt'), icon: <NoteIcon size={ICON.sm} />, contextType: 'note' },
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
