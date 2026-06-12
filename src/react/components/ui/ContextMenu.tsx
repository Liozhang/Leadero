/**
 * ContextMenu — Lightweight dropdown menu that closes on outside click.
 *
 * Renders a fixed overlay + absolutely positioned menu panel.
 * Supports danger highlighting and disabled state per item.
 *
 * @module react/components/ui/ContextMenu
 */

import React, { useEffect, useRef } from 'react';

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

  // Use provided position or fall back to a sensible default
  const menuStyle: React.CSSProperties = position
    ? { position: 'fixed', top: position.top, left: position.left, zIndex: 'var(--z-modal)' }
    : { position: 'absolute', right: 0, top: '100%', zIndex: 'var(--z-modal)' };

  return (
    <>
      <div className="discovery-context-overlay" onClick={onClose} />
      <div
        ref={menuRef}
        className="discovery-context-menu"
        style={menuStyle}
        role="menu"
      >
        {items.map((item, index) => {
          const itemClasses = [
            'discovery-context-item',
            item.danger ? 'danger' : '',
          ].filter(Boolean).join(' ');

          return (
            <button
              key={index}
              className={itemClasses}
              role="menuitem"
              disabled={item.disabled}
              style={item.disabled ? { pointerEvents: 'none' as const, opacity: 0.5 } : undefined}
              onClick={() => {
                if (!item.disabled) {
                  item.onClick();
                  onClose();
                }
              }}
            >
              {item.label}
            </button>
          );
        })}
      </div>
    </>
  );
};
