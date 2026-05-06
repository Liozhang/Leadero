/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * Matches beaver-zotero's useSlashMenu pattern:
 * - Filters commands as user types
 * - Keyboard navigation (up/down/enter/esc)
 * - Grouped display with emoji icons
 */

import React, { useState, useEffect, useRef, useCallback } from 'react';
import { getString } from '../../utils/locale';
import { Icon } from '../../utils/icons';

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

function getCommands(): SlashMenuItem[] {
  return [
    // ── Actions ──
    { label: getString('slash-summarize'), description: getString('slash-summarize-desc'), prompt: 'Summarize the selected items', icon: 'fileText', group: getString('slash-group-actions') },
    { label: getString('slash-notes'), description: getString('slash-notes-desc'), prompt: 'Take reading notes for the selected paper', icon: 'note', group: getString('slash-group-actions') },
    { label: getString('slash-explain'), description: getString('slash-explain-desc'), prompt: 'Explain the key concepts in this paper', icon: 'bolt', group: getString('slash-group-actions') },
    { label: getString('slash-translate'), description: getString('slash-translate-desc'), prompt: 'Translate the following text: ', icon: 'globe', group: getString('slash-group-actions') },
    { label: getString('slash-cite'), description: getString('slash-cite-desc'), prompt: 'Generate citations for the selected items', icon: 'book', group: getString('slash-group-actions') },
    { label: getString('slash-compare'), description: getString('slash-compare-desc'), prompt: 'Compare the selected papers', icon: 'code', group: getString('slash-group-actions') },
    { label: getString('slash-outline'), description: getString('slash-outline-desc'), prompt: 'Create an outline for a literature review on ', icon: 'quote', group: getString('slash-group-actions') },
    // ── Analysis ──
    { label: getString('slash-qa'), description: getString('slash-qa-desc'), prompt: 'I have a question about the selected paper: ', icon: 'alertCircle', group: getString('slash-group-analysis') },
    { label: getString('slash-score'), description: getString('slash-score-desc'), prompt: 'Score the selected paper on quality, impact, and novelty', icon: 'brain', group: getString('slash-group-analysis') },
    { label: getString('slash-trends'), description: getString('slash-trends-desc'), prompt: 'Analyze research trends in my library', icon: 'search', group: getString('slash-group-analysis') },
    { label: getString('slash-graph'), description: getString('slash-graph-desc'), prompt: 'Build a relationship graph for the selected items', icon: 'tag', group: getString('slash-group-analysis') },
    { label: getString('slash-review'), description: getString('slash-review-desc'), prompt: 'Draft a literature review for the selected collection', icon: 'fileText', group: getString('slash-group-analysis') },
    { label: getString('slash-gaps'), description: getString('slash-gaps-desc'), prompt: 'Find research gaps in the selected collection', icon: 'sparkles', group: getString('slash-group-analysis') },
    // ── Search & Import ──
    { label: getString('slash-search'), description: getString('slash-search-desc'), prompt: 'Search my library for: ', icon: 'search', group: getString('slash-group-search') },
    { label: getString('slash-find'), description: getString('slash-find-desc'), prompt: 'Search academic literature for: ', icon: 'microscope', group: getString('slash-group-search') },
    { label: getString('slash-import'), description: getString('slash-import-desc'), prompt: 'Import article: ', icon: 'import', group: getString('slash-group-search') },
    { label: getString('slash-find-pdf'), description: getString('slash-find-pdf-desc'), prompt: 'Find and attach PDFs for the selected items', icon: 'fileDown', group: getString('slash-group-search') },
    // ── Export ──
    { label: getString('slash-bibtex'), description: getString('slash-bibtex-desc'), prompt: 'Export BibTeX for the selected items', icon: 'fileUp', group: getString('slash-group-export') },
    { label: getString('slash-bibliography'), description: getString('slash-bibliography-desc'), prompt: 'Generate a bibliography for the selected items', icon: 'book', group: getString('slash-group-export') },
    { label: getString('slash-citation'), description: getString('slash-citation-desc'), prompt: 'Generate citations for the selected items', icon: 'note', group: getString('slash-group-export') },
    { label: getString('slash-docx'), description: getString('slash-docx-desc'), prompt: 'Export the selected note as DOCX', icon: 'fileText', group: getString('slash-group-export') },
    // ── Management ──
    { label: getString('slash-tags'), description: getString('slash-tags-desc'), prompt: 'Suggest tags for the selected items', icon: 'tag', group: getString('slash-group-management') },
    { label: getString('slash-tasks'), description: getString('slash-tasks-desc'), prompt: 'Show my task list', icon: 'checkCircle', group: getString('slash-group-management') },
    { label: getString('slash-note'), description: getString('slash-note-desc'), prompt: 'Create a note from template for the selected item', icon: 'note', group: getString('slash-group-management') },
    { label: getString('slash-memory'), description: getString('slash-memory-desc'), prompt: 'Show me what you remember about me and my research', icon: 'brain', group: getString('slash-group-management') },
    { label: getString('slash-feeds'), description: getString('slash-feeds-desc'), prompt: 'Show my RSS feed subscriptions and recent items', icon: 'rss', group: getString('slash-group-management') },
    { label: getString('slash-rules'), description: getString('slash-rules-desc'), prompt: 'Show my current AI rules and preferences', icon: 'settings', group: getString('slash-group-management') },
    // ── Research ──
    { label: getString('slash-research'), description: getString('slash-research-desc'), prompt: '/research ', icon: 'flask', group: getString('slash-group-research') },
    // ── Commands ──
    { label: getString('slash-help'), description: getString('slash-help-desc'), prompt: '/help', icon: 'alertCircle', group: getString('slash-group-commands') },
    { label: getString('slash-clear'), description: getString('slash-clear-desc'), prompt: '/clear', icon: 'broom', group: getString('slash-group-commands') },
    { label: getString('slash-undo'), description: getString('slash-undo-desc'), prompt: '/undo', icon: 'undo', group: getString('slash-group-commands') },
    { label: getString('slash-new-thread'), description: getString('slash-new-thread-desc'), prompt: '/new', icon: 'plus', group: getString('slash-group-commands') },
    { label: getString('slash-export'), description: getString('slash-export-desc'), prompt: '/export', icon: 'fileUp', group: getString('slash-group-commands') },
  ];
}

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
        const q = query.toLowerCase();
        const f = getCommands().filter(cmd =>
          cmd.label.toLowerCase().includes(q) || cmd.prompt.toLowerCase().includes(q)
        );
        const map = new Map<string, SlashMenuItem[]>();
        for (const cmd of f) {
          const g = cmd.group || getString('slash-group-other');
          if (!map.has(g)) map.set(g, []);
          map.get(g)!.push(cmd);
        }
        return map;
      })()
    : (() => {
        const map = new Map<string, SlashMenuItem[]>();
        for (const cmd of getCommands()) {
          const g = cmd.group || getString('slash-group-other');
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
                <span className="slash-menu-item-icon"><Icon name={cmd.icon} size={14} /></span>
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
