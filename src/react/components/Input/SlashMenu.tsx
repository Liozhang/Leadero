/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * - Collapsible group headers (click to expand/collapse)
 * - i18n-aware fuzzy search (matches label + description + prompt)
 * - Keyboard navigation (up/down/enter/esc)
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { getString } from '../../utils/locale';
import { Icon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';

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

/** i18n-aware fuzzy match: searches label, description, prompt, and group name */
function commandMatches(cmd: SlashMenuItem, q: string): boolean {
  const ql = q.toLowerCase();
  return (
    cmd.label.toLowerCase().includes(ql) ||
    (cmd.description?.toLowerCase().includes(ql) ?? false) ||
    cmd.prompt.toLowerCase().includes(ql) ||
    (cmd.group?.toLowerCase().includes(ql) ?? false)
  );
}

export const SlashMenu: React.FC<SlashMenuProps> = ({
  isOpen,
  position,
  query,
  onSelect,
  onDismiss,
}) => {
  const [focusedIndex, setFocusedIndex] = useState(0);
  const focusedRef = useRef(0);
  const menuRef = useRef<HTMLDivElement>(null);
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

  // Stable refs for callbacks
  const flatItemsRef = useRef<SlashMenuItem[]>([]);
  const onSelectRef = useRef(onSelect);
  const onDismissRef = useRef(onDismiss);
  onSelectRef.current = onSelect;
  onDismissRef.current = onDismiss;

  // Memoize grouped computation with i18n search
  const { grouped, flatItems, indexByLabel, matchedGroups } = useMemo(() => {
    const all = getCommands();
    const filtered = query
      ? all.filter(cmd => commandMatches(cmd, query))
      : all;

    const map = new Map<string, SlashMenuItem[]>();
    for (const cmd of filtered) {
      const g = cmd.group || getString('slash-group-other');
      if (!map.has(g)) map.set(g, []);
      map.get(g)!.push(cmd);
    }

    const flat = Array.from(map.values()).flat();
    const idxMap = new Map<string, number>();
    flat.forEach((cmd, i) => idxMap.set(cmd.label, i));

    return { grouped: map, flatItems: flat, indexByLabel: idxMap, matchedGroups: new Set(map.keys()) };
  }, [query]);

  flatItemsRef.current = flatItems;

  // Auto-expand groups with matches when searching; collapse all when query clears
  useEffect(() => {
    if (query) {
      setExpandedGroups(matchedGroups);
    } else {
      setExpandedGroups(new Set());
    }
  }, [query, matchedGroups]);

  // Reset focused index when filtered list changes
  useEffect(() => {
    focusedRef.current = 0;
    setFocusedIndex(0);
  }, [query]);

  // Single stable window keydown handler
  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      if (!isOpen) return;
      const items = flatItemsRef.current;
      switch (e.key) {
        case 'ArrowDown':
          e.preventDefault();
          e.stopPropagation();
          focusedRef.current = Math.min(focusedRef.current + 1, items.length - 1);
          setFocusedIndex(focusedRef.current);
          break;
        case 'ArrowUp':
          e.preventDefault();
          e.stopPropagation();
          focusedRef.current = Math.max(focusedRef.current - 1, 0);
          setFocusedIndex(focusedRef.current);
          break;
        case 'Enter':
          e.preventDefault();
          e.stopPropagation();
          if (items[focusedRef.current]) {
            onSelectRef.current(items[focusedRef.current].prompt);
          }
          break;
        case 'Escape':
          e.preventDefault();
          e.stopPropagation();
          onDismissRef.current();
          break;
      }
    }
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [isOpen]);

  // Scroll focused item into view
  useEffect(() => {
    const el = menuRef.current?.querySelector('[data-focused="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [focusedIndex]);

  const toggleGroup = (group: string) => {
    setExpandedGroups(prev => {
      const next = new Set(prev);
      if (next.has(group)) next.delete(group);
      else next.add(group);
      return next;
    });
  };

  if (!isOpen || grouped.size === 0) return null;

  return (
    <div
      className="slash-menu"
      ref={menuRef}
      style={{ bottom: position.bottom, left: position.left }}
    >
      {Array.from(grouped.entries()).map(([group, items]) => {
        const isExpanded = expandedGroups.has(group);
        return (
          <div key={group} className="slash-menu-group">
            <div
              className={`slash-menu-group-header${isExpanded ? ' expanded' : ''}`}
              onClick={() => toggleGroup(group)}
            >
              <span className="slash-menu-group-arrow">{isExpanded ? '▾' : '▸'}</span>
              <span className="slash-menu-group-name">{group}</span>
              <span className="slash-menu-group-count">{items.length}</span>
            </div>
            {isExpanded && items.map((cmd) => {
              const flatIndex = indexByLabel.get(cmd.label) ?? 0;
              return (
                <div
                  key={cmd.label}
                  className={`slash-menu-item${flatIndex === focusedIndex ? ' focused' : ''}`}
                  data-focused={flatIndex === focusedIndex}
                  onClick={() => onSelect(cmd.prompt)}
                  onMouseEnter={() => {
                    focusedRef.current = flatIndex;
                    setFocusedIndex(flatIndex);
                  }}
                >
                  <span className="slash-menu-item-icon"><Icon name={cmd.icon} size={ICON.base} /></span>
                  <span className="slash-menu-item-label">{cmd.label}</span>
                  {cmd.description && (
                    <span className="slash-menu-item-desc">{cmd.description}</span>
                  )}
                </div>
              );
            })}
          </div>
        );
      })}
    </div>
  );
};
