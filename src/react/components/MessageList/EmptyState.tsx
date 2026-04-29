/**
 * EmptyState — Quick skill cards shown when no messages.
 */

import React from 'react';
import { BoltIcon, SearchIcon, NoteIcon, TerminalIcon } from '../../utils/icons';
import { getString } from '../../utils/locale';

export interface EmptyStateProps {
  onQuickAction: (prompt: string) => void;
}

const QUICK_SKILLS = [
  { key: 'chat-quick-summarize', icon: 'summarize', prompt: 'Summarize the selected items' },
  { key: 'chat-quick-related', icon: 'related', prompt: 'Find related literature' },
  { key: 'chat-quick-notes', icon: 'notes', prompt: 'Generate reading notes' },
  { key: 'chat-quick-explain', icon: 'explain', prompt: 'Explain the selected text' },
];

export function EmptyState({ onQuickAction }: EmptyStateProps) {
  return (
    <div className="chat-empty-state">
      <div className="empty-state-icon">
        <BoltIcon size={32} />
      </div>
      <div className="empty-state-title">{getString('chat-empty-title')}</div>
      <div className="empty-state-text">{getString('chat-empty-text')}</div>
      <div className="quick-skills">
        {QUICK_SKILLS.map((skill) => (
          <div
            key={skill.key}
            className="quick-skill-card"
            onClick={() => onQuickAction(skill.prompt)}
          >
            <span className="quick-skill-label">{getString(skill.key)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
