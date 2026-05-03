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
  position: { bottom: number; left: number };
  query: string;
  onSelect: (prompt: string) => void;
  onDismiss: () => void;
}

const COMMANDS: SlashMenuItem[] = [
  // ── Actions ──
  { label: 'Summarize', description: 'Summarize selected items', prompt: 'Summarize the selected items', icon: '📋', group: 'Actions' },
  { label: 'Take Notes', description: 'Create reading notes', prompt: 'Take reading notes for the selected paper', icon: '📝', group: 'Actions' },
  { label: 'Explain', description: 'Explain key concepts', prompt: 'Explain the key concepts in this paper', icon: '💡', group: 'Actions' },
  { label: 'Translate', description: 'Translate text', prompt: 'Translate the following text: ', icon: '🌐', group: 'Actions' },
  { label: 'Cite', description: 'Generate citations', prompt: 'Generate citations for the selected items', icon: '📖', group: 'Actions' },
  { label: 'Compare', description: 'Compare papers', prompt: 'Compare the selected papers', icon: '⚖️', group: 'Actions' },
  { label: 'Outline', description: 'Create an outline', prompt: 'Create an outline for a literature review on ', icon: '📑', group: 'Actions' },
  // ── Analysis ──
  { label: 'Q&A', description: 'Ask about a paper', prompt: 'I have a question about the selected paper: ', icon: '❓', group: 'Analysis' },
  { label: 'Score', description: 'Score paper quality', prompt: 'Score the selected paper on quality, impact, and novelty', icon: '📊', group: 'Analysis' },
  { label: 'Trends', description: 'Research trends analysis', prompt: 'Analyze research trends in my library', icon: '📈', group: 'Analysis' },
  { label: 'Graph', description: 'Build relationship graph', prompt: 'Build a relationship graph for the selected items', icon: '🔗', group: 'Analysis' },
  { label: 'Review', description: 'Draft literature review', prompt: 'Draft a literature review for the selected collection', icon: '📄', group: 'Analysis' },
  { label: 'Gaps', description: 'Find research gaps', prompt: 'Find research gaps in the selected collection', icon: '🎯', group: 'Analysis' },
  // ── Search & Import ──
  { label: 'Search', description: 'Search library', prompt: 'Search my library for: ', icon: '🔍', group: 'Search' },
  { label: 'Find', description: 'Search academic literature', prompt: 'Search academic literature for: ', icon: '🎓', group: 'Search' },
  { label: 'Import', description: 'Import article by DOI/URL', prompt: 'Import article: ', icon: '📥', group: 'Search' },
  { label: 'Find PDF', description: 'Find and attach PDF', prompt: 'Find and attach PDFs for the selected items', icon: '📄', group: 'Search' },
  // ── Export ──
  { label: 'BibTeX', description: 'Export BibTeX', prompt: 'Export BibTeX for the selected items', icon: '🗃️', group: 'Export' },
  { label: 'Bibliography', description: 'Generate bibliography', prompt: 'Generate a bibliography for the selected items', icon: '📚', group: 'Export' },
  { label: 'Citation', description: 'Format citation for selected items', prompt: 'Generate citations for the selected items', icon: '📝', group: 'Export' },
  { label: 'DOCX', description: 'Export note as Word document', prompt: 'Export the selected note as DOCX', icon: '📄', group: 'Export' },
  // ── Management ──
  { label: 'Tags', description: 'Suggest tags', prompt: 'Suggest tags for the selected items', icon: '🏷️', group: 'Management' },
  { label: 'Tasks', description: 'View task list', prompt: 'Show my task list', icon: '✅', group: 'Management' },
  { label: 'Note', description: 'Create note from template', prompt: 'Create a note from template for the selected item', icon: '📝', group: 'Management' },
  { label: 'Memory', description: 'View and manage AI memory', prompt: 'Show me what you remember about me and my research', icon: '🧠', group: 'Management' },
  { label: 'Feeds', description: 'Manage RSS subscriptions', prompt: 'Show my RSS feed subscriptions and recent items', icon: '📡', group: 'Management' },
  { label: 'Rules', description: 'Manage AI behavior rules', prompt: 'Show my current AI rules and preferences', icon: '⚙️', group: 'Management' },
  // ── Research ──
  { label: 'Research', description: 'Start deep research', prompt: '/research ', icon: '🔬', group: 'Research' },
  // ── Commands ──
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
      style={{ bottom: position.bottom, left: position.left }}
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
