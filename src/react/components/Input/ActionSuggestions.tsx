/**
 * ActionSuggestions — Context-aware action suggestions based on Zotero context.
 *
 * Priority chain (inspired by beaver-zotero's getActiveTarget):
 *   reader context → item actions → general fallback
 * Only one context type wins — actions are tailored to that context.
 */

import React from 'react';
import { SearchIcon, NoteIcon, CodeIcon, BookIcon, TagIcon, SparklesIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';

interface SuggestedAction {
  label: string;
  prompt: string;
  icon: React.ReactNode;
}

interface ActionSuggestionsProps {
  selectedItemCount?: number;
  hasReaderOpen?: boolean;
  hasNoteSelected?: boolean;
  onAction: (prompt: string) => void;
  style?: React.CSSProperties;
}

// Reader context: active PDF reading workflows
const READER_ACTIONS: SuggestedAction[] = [
  { label: getString('action-summarize'), prompt: getString('slash-summarize-desc'), icon: <BookIcon size={ICON.sm} /> },
  { label: getString('action-explain'), prompt: getString('slash-explain-desc'), icon: <CodeIcon size={ICON.sm} /> },
  { label: getString('action-take-notes'), prompt: getString('slash-notes-desc'), icon: <NoteIcon size={ICON.sm} /> },
  { label: getString('action-explain-selection'), prompt: getString('slash-explain-desc'), icon: <SearchIcon size={ICON.sm} /> },
];

// Item context: selected Zotero items
const ITEM_ACTIONS: SuggestedAction[] = [
  { label: getString('action-summarize'), prompt: getString('slash-summarize-desc'), icon: <SearchIcon size={ICON.sm} /> },
  { label: getString('action-take-notes'), prompt: getString('slash-notes-desc'), icon: <NoteIcon size={ICON.sm} /> },
  { label: getString('action-explain'), prompt: getString('slash-explain-desc'), icon: <CodeIcon size={ICON.sm} /> },
];

// General fallback: no specific context
const GENERAL_ACTIONS: SuggestedAction[] = [
  { label: getString('action-summarize'), prompt: getString('slash-summarize-desc'), icon: <SparklesIcon size={ICON.sm} /> },
  { label: getString('action-explain'), prompt: getString('slash-explain-desc'), icon: <CodeIcon size={ICON.sm} /> },
  { label: getString('action-take-notes'), prompt: getString('slash-notes-desc'), icon: <NoteIcon size={ICON.sm} /> },
];

export const ActionSuggestions: React.FC<ActionSuggestionsProps> = ({
  selectedItemCount = 0,
  hasReaderOpen = false,
  hasNoteSelected = false,
  onAction,
  style,
}) => {
  // Priority chain: reader > items > general
  // Only show actions for the winning context type
  const actions = hasReaderOpen
    ? READER_ACTIONS
    : selectedItemCount > 0
      ? ITEM_ACTIONS
      : GENERAL_ACTIONS;

  // Always show actions — even without specific context, suggest general workflows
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
