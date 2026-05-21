/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * - i18n-aware fuzzy search (matches label + description + prompt)
 * - Keyboard navigation (up/down/enter/esc)
 * - Only ceremonial & disambiguation commands; everything else via natural language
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
    // ── Shortcuts (ceremonial / disambiguation) ──
    { label: getString('slash-research'), description: getString('slash-research-desc'), prompt: '/research ', icon: 'flask', group: getString('slash-group-shortcuts') },
    { label: getString('slash-find'), description: getString('slash-find-desc'), prompt: 'Search academic literature for: ', icon: 'microscope', group: getString('slash-group-shortcuts') },
    { label: getString('slash-import'), description: getString('slash-import-desc'), prompt: 'Import article: ', icon: 'import', group: getString('slash-group-shortcuts') },
    { label: getString('slash-find-pdf'), description: getString('slash-find-pdf-desc'), prompt: 'Find and attach PDFs for the selected items', icon: 'fileDown', group: getString('slash-group-shortcuts') },
    { label: getString('slash-bibtex'), description: getString('slash-bibtex-desc'), prompt: 'Export BibTeX for the selected items', icon: 'fileUp', group: getString('slash-group-shortcuts') },
    { label: getString('slash-translate'), description: getString('slash-translate-desc'), prompt: 'Translate the following text: ', icon: 'globe', group: getString('slash-group-shortcuts') },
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

  const flatItemsRef = useRef<SlashMenuItem[]>([]);
  const onSelectRef = useRef(onSelect);
  const onDismissRef = useRef(onDismiss);
  onSelectRef.current = onSelect;
  onDismissRef.current = onDismiss;

  const { grouped, flatItems, indexByLabel } = useMemo(() => {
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

    return { grouped: map, flatItems: flat, indexByLabel: idxMap };
  }, [query]);

  flatItemsRef.current = flatItems;

  useEffect(() => {
    focusedRef.current = 0;
    setFocusedIndex(0);
  }, [query]);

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

  useEffect(() => {
    const el = menuRef.current?.querySelector('[data-focused="true"]');
    el?.scrollIntoView({ block: 'nearest' });
  }, [focusedIndex]);

  if (!isOpen || grouped.size === 0) return null;

  return (
    <div
      className="slash-menu"
      ref={menuRef}
      style={{ bottom: position.bottom, left: position.left }}
    >
      {Array.from(grouped.entries()).map(([group, items]) => (
        <React.Fragment key={group}>
          <div className="slash-menu-group-label">{group}</div>
          {items.map((cmd) => {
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
        </React.Fragment>
      ))}
    </div>
  );
};
