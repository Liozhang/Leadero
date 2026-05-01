/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * Matches beaver-zotero's useSlashMenu pattern:
 * - Filters commands as user types
 * - Keyboard navigation (up/down/enter/esc)
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';

interface SlashMenuItem {
  label: string;
  description?: string;
  prompt: string;
  icon?: string;
}

interface SlashMenuProps {
  isOpen: boolean;
  position: { top: number; left: number };
  query: string;
  onSelect: (prompt: string) => void;
  onDismiss: () => void;
}

const COMMANDS: SlashMenuItem[] = [
  { label: 'Summarize', description: 'Summarize selected items', prompt: 'Summarize the selected items' },
  { label: 'Take Notes', description: 'Create reading notes', prompt: 'Take reading notes for the selected paper' },
  { label: 'Explain', description: 'Explain key concepts', prompt: 'Explain the key concepts in this paper' },
  { label: 'Find Related', description: 'Find related literature', prompt: 'Find related literature for this topic' },
  { label: 'Translate', description: 'Translate text', prompt: 'Translate the following text: ' },
  { label: 'Cite', description: 'Generate citations', prompt: 'Generate citations for the selected items' },
  { label: 'Compare', description: 'Compare papers', prompt: 'Compare the selected papers' },
  { label: 'Outline', description: 'Create an outline', prompt: 'Create an outline for a literature review on ' },
  { label: 'Research', description: 'Start deep research', prompt: '/research ' },
  { label: 'Export', description: 'Export conversation', prompt: '/export' },
  { label: 'Help', description: 'Show available commands', prompt: '/help' },
  { label: 'Clear', description: 'Clear conversation', prompt: '/clear' },
  { label: 'New Thread', description: 'Start a new session', prompt: '/new' },
];

export const SlashMenu: React.FC<SlashMenuProps> = ({
  isOpen,
  position,
  query,
  onSelect,
  onDismiss,
}) => {
  const [focusedIndex, setFocusedIndex] = useState(0);
  const menuRef = useRef<HTMLDivElement>(null);

  const filtered = query
    ? COMMANDS.filter((cmd) =>
        cmd.label.toLowerCase().includes(query.toLowerCase()),
      )
    : COMMANDS;

  // Reset focused index when filtered list changes
  useEffect(() => {
    setFocusedIndex(0);
  }, [query]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen) return;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setFocusedIndex((i) => Math.min(i + 1, filtered.length - 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setFocusedIndex((i) => Math.max(i - 1, 0));
          break;
        case 'Enter':
          e.preventDefault();
          if (filtered[focusedIndex]) {
            onSelect(filtered[focusedIndex].prompt);
          }
          break;
        case 'Escape':
          e.preventDefault();
          onDismiss();
          break;
      }
    },
    [isOpen, filtered, focusedIndex, onSelect, onDismiss],
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [handleKeyDown]);

  // Scroll focused item into view
  useEffect(() => {
    const el = menuRef.current?.querySelector('[data-focused="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [focusedIndex]);

  if (!isOpen || filtered.length === 0) return null;

  return (
    <div
      className="slash-menu"
      ref={menuRef}
      style={{ top: position.top, left: position.left }}
    >
      {filtered.map((cmd, i) => (
        <div
          key={cmd.label}
          className={`slash-menu-item${i === focusedIndex ? ' focused' : ''}`}
          data-focused={i === focusedIndex}
          onClick={() => onSelect(cmd.prompt)}
          onMouseEnter={() => setFocusedIndex(i)}
        >
          <span className="slash-menu-item-label">{cmd.label}</span>
          {cmd.description && (
            <span className="slash-menu-item-desc">{cmd.description}</span>
          )}
        </div>
      ))}
    </div>
  );
};
