/**
 * ContextMenu — Lightweight dropdown menu that closes on outside click.
 *
 * Renders a fixed overlay + absolutely positioned menu panel.
 * Supports danger highlighting and disabled state per item.
 * Full keyboard navigation: ArrowUp/Down to move highlight,
 * Escape to close, Enter/Space to trigger current item.
 *
 * @module react/components/ui/ContextMenu
 */

import React, { useEffect, useRef, useState } from 'react';

export interface ContextMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

interface ContextMenuProps {
  items: ContextMenuItem[];
  onClose: () => void;
  position?: { top: number; left: number };
}

export const ContextMenu: React.FC<ContextMenuProps> = ({
  items,
  onClose,
  position,
}) => {
  const menuRef = useRef<HTMLDivElement>(null);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        onClose();
      }
    };

    // Use capture phase so we catch clicks before they reach other handlers
    document.addEventListener('mousedown', handleClickOutside, true);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside, true);
    };
  }, [onClose]);

  // Auto-focus menu container on mount so keyboard events are captured.
  // Initial highlight goes to the first enabled item (if any).
  // Save the trigger element to restore focus on unmount.
  const triggerRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    triggerRef.current = document.activeElement as HTMLElement;
    menuRef.current?.focus();
    const firstEnabled = items.findIndex(it => !it.disabled);
    setHighlightedIndex(firstEnabled);
  }, [items]);

  // Restore focus to the trigger element when menu closes.
  useEffect(() => {
    return () => {
      triggerRef.current?.focus();
    };
  }, []);

  const moveHighlight = (delta: number) => {
    if (items.length === 0) return;
    const len = items.length;
    // Start search from current index (or -1) and walk in `delta` direction
    // skipping disabled items, looping at most `len` times.
    let next = highlightedIndex;
    for (let i = 0; i < len; i++) {
      next = (next + delta + len) % len;
      if (!items[next].disabled) {
        setHighlightedIndex(next);
        return;
      }
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    switch (e.key) {
      case 'ArrowDown':
        e.preventDefault();
        moveHighlight(1);
        break;
      case 'ArrowUp':
        e.preventDefault();
        moveHighlight(-1);
        break;
      case 'Escape':
        e.preventDefault();
        onClose();
        break;
      case 'Enter':
      case ' ':
        e.preventDefault();
        if (highlightedIndex >= 0 && !items[highlightedIndex].disabled) {
          items[highlightedIndex].onClick();
          onClose();
        }
        break;
      default:
        break;
    }
  };

  // Use provided position or fall back to a sensible default
  const menuStyle: React.CSSProperties = position
    ? { position: 'fixed', top: position.top, left: position.left }
    : { position: 'absolute', right: 0, top: '100%' };

  return (
    <>
      <div className="leadero-context-overlay" onClick={onClose} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); e.currentTarget.click(); } }} />
      <div
        ref={menuRef}
        className="leadero-context-menu"
        style={menuStyle}
        role="menu"
        tabIndex={-1}
        onKeyDown={handleKeyDown}
      >
        {items.map((item, index) => {
          const itemClasses = [
            'leadero-context-item',
            item.danger ? 'danger' : '',
            index === highlightedIndex ? 'highlighted' : '',
          ].filter(Boolean).join(' ');

          return (
            <button
              key={index}
              className={itemClasses}
              role="menuitem"
              tabIndex={-1}
              disabled={item.disabled}
              style={item.disabled ? { pointerEvents: 'none' as const, opacity: 0.5 } : undefined}
              onClick={() => {
                if (!item.disabled) {
                  item.onClick();
                  onClose();
                }
              }}
              onMouseEnter={() => setHighlightedIndex(index)}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </>
  );
};
