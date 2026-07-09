/**
 * SlashMenu — Popup command menu triggered by "/" in textarea.
 * - i18n-aware fuzzy search (matches label + description)
 * - Keyboard navigation (up/down/enter/esc)
 */

import React, { useState, useEffect, useRef, useMemo } from 'react';
import { getString } from '../../utils/locale';
import { Icon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';

interface SlashMenuItem {
  label: string;
  description?: string;
  command: string;
  icon?: string;
}

interface SlashMenuProps {
  isOpen: boolean;
  position: { bottom: number; left: number };
  query: string;
  onSelect: (command: string) => void;
  onDismiss: () => void;
}

function getCommands(): SlashMenuItem[] {
  return [
    { label: getString('slash-clear'), description: getString('slash-clear-desc'), command: '/clear', icon: 'broom' },
    { label: getString('slash-compact'), description: getString('slash-compact-desc'), command: '/compact', icon: 'minus' },
    { label: getString('slash-undo'), description: getString('slash-undo-desc'), command: '/undo', icon: 'undo' },
    { label: getString('slash-new-thread'), description: getString('slash-new-thread-desc'), command: '/new', icon: 'plus' },
    { label: getString('slash-export'), description: getString('slash-export-desc'), command: '/export', icon: 'fileDown' },
  ];
}

/** i18n-aware fuzzy match: searches label, description, and command */
function commandMatches(cmd: SlashMenuItem, q: string): boolean {
  const ql = q.toLowerCase();
  return (
    cmd.label.toLowerCase().includes(ql) ||
    (cmd.description?.toLowerCase().includes(ql) ?? false) ||
    cmd.command.toLowerCase().includes(ql)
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

  const flatItems = useMemo(() => {
    const all = getCommands();
    return query
      ? all.filter(cmd => commandMatches(cmd, query))
      : all;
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
            onSelectRef.current(items[focusedRef.current].command);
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

  if (!isOpen || flatItems.length === 0) return null;

  return (
    <div
      className="slash-menu"
      ref={menuRef}
      style={{ bottom: position.bottom, left: position.left }}
    >
      {flatItems.map((cmd, i) => (
        <div
          key={cmd.command}
          className={`slash-menu-item${i === focusedIndex ? ' focused' : ''}`}
          data-focused={i === focusedIndex}
          onClick={() => onSelect(cmd.command)}
          onMouseEnter={() => {
            focusedRef.current = i;
            setFocusedIndex(i);
          }}
        >
          <span className="slash-menu-item-icon"><Icon name={cmd.icon ?? 'message'} size={ICON.base} /></span>
          <span className="slash-menu-item-label">{cmd.label}</span>
          {cmd.description && (
            <span className="slash-menu-item-desc">{cmd.description}</span>
          )}
        </div>
      ))}
    </div>
  );
};
