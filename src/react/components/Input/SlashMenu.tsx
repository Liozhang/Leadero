/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * Matches beaver-zotero's useSlashMenu pattern:
 * - Filters commands as user types
 * - Keyboard navigation (up/down/enter/esc)
 * - Grouped display with emoji icons
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';

interface SlashMenuItem {
  label: string;
  description?: string;
  prompt: string;
  icon?: string;
  group?: string;
}

interface SlashMenuProps {
  isOpen: boolean;
  position: { top: number; left: number };
  query: string;
  onSelect: (prompt: string) => void;
  onDismiss: () => void;
}

const COMMANDS: SlashMenuItem[] = [
  { label: 'Summarize', description: 'Summarize selected items', prompt: 'Summarize the selected items', icon: '📋', group: 'Actions' },
  { label: 'Take Notes', description: 'Create reading notes', prompt: 'Take reading notes for the selected paper', icon: '📝', group: 'Actions' },
  { label: 'Explain', description: 'Explain key concepts', prompt: 'Explain the key concepts in this paper', icon: '💡', group: 'Actions' },
  { label: 'Translate', description: 'Translate text', prompt: 'Translate the following text: ', icon: '🌐', group: 'Actions' },
  { label: 'Cite', description: 'Generate citations', prompt: 'Generate citations for the selected items', icon: '📖', group: 'Actions' },
  { label: 'Compare', description: 'Compare papers', prompt: 'Compare the selected papers', icon: '⚖️', group: 'Actions' },
  { label: 'Outline', description: 'Create an outline', prompt: 'Create an outline for a literature review on ', icon: '📑', group: 'Actions' },
  { label: 'Research', description: 'Start deep research', prompt: '/research ', icon: '🔬', group: 'Research' },
  { label: 'Help', description: 'Show available commands', prompt: '/help', icon: '❓', group: 'Commands' },
  { label: 'Clear', description: 'Clear conversation', prompt: '/clear', icon: '🧹', group: 'Commands' },
  { label: 'New Thread', description: 'Start a new session', prompt: '/new', icon: '➕', group: 'Commands' },
  { label: 'Export', description: 'Export conversation', prompt: '/export', icon: '📤', group: 'Commands' },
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

  // Group filtered items
  const grouped = query
    ? (() => {
        const f = COMMANDS.filter(cmd => cmd.label.toLowerCase().includes(query.toLowerCase()));
        const map = new Map<string, SlashMenuItem[]>();
        for (const cmd of f) {
          const g = cmd.group || 'Other';
          if (!map.has(g)) map.set(g, []);
          map.get(g)!.push(cmd);
        }
        return map;
      })()
    : (() => {
        const map = new Map<string, SlashMenuItem[]>();
        for (const cmd of COMMANDS) {
          const g = cmd.group || 'Other';
          if (!map.has(g)) map.set(g, []);
          map.get(g)!.push(cmd);
        }
        return map;
      })();

  // Flatten for keyboard navigation
  const flatItems = Array.from(grouped.values()).flat();

  // Reset focused index when filtered list changes
  useEffect(() => { setFocusedIndex(0); }, [query]);

  const handleKeyDown = useCallback(
    (e: KeyboardEvent) => {
      if (!isOpen) return;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          setFocusedIndex((i) => Math.min(i + 1, flatItems.length - 1));
          break;
        case 'ArrowUp':
          e.preventDefault();
          setFocusedIndex((i) => Math.max(i - 1, 0));
          break;
        case 'Enter':
          e.preventDefault();
          if (flatItems[focusedIndex]) {
            onSelect(flatItems[focusedIndex].prompt);
          }
          break;
        case 'Escape':
          e.preventDefault();
          onDismiss();
          break;
      }
    },
    [isOpen, flatItems, focusedIndex, onSelect, onDismiss],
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

  if (!isOpen || flatItems.length === 0) return null;

  return (
    <div
      className="slash-menu"
      ref={menuRef}
      style={{ top: position.top, left: position.left }}
    >
      {Array.from(grouped.entries()).map(([group, items]) => (
        <React.Fragment key={group}>
          {grouped.size > 1 && (
            <div className="slash-menu-group-label">{group}</div>
          )}
          {items.map((cmd) => {
            const flatIndex = flatItems.indexOf(cmd);
            return (
              <div
                key={cmd.label}
                className={`slash-menu-item${flatIndex === focusedIndex ? ' focused' : ''}`}
                data-focused={flatIndex === focusedIndex}
                onClick={() => onSelect(cmd.prompt)}
                onMouseEnter={() => setFocusedIndex(flatIndex)}
              >
                <span className="slash-menu-item-icon">{cmd.icon}</span>
                <span className="slash-menu-item-label">{cmd.label}</span>
                {cmd.description && (
                  <span className="slash-menu-item-desc">{cmd.description}</span>
                )}
              </div>
            );
          })}
        </React.Fragment>
      ))}
    </div>
  );
};
