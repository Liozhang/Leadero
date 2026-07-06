/**
 * ScrollToBottomButton — Floating button to scroll messages to bottom.
 * Atom-based visibility, positioned inside content area,
 * shows unread count badge, smooth scroll on click.
 */

import React from 'react';
import { ArrowDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { getString } from '../../utils/locale';

export interface ScrollToBottomButtonProps {
  visible: boolean;
  onClick: () => void;
  /** Number of unread messages (for badge) */
  unreadCount?: number;
}

export function ScrollToBottomButton({ visible, onClick, unreadCount }: ScrollToBottomButtonProps) {
  if (!visible) return null;

  return (
    <button
      className="leadero-scroll-down"
      onClick={onClick}
      type="button"
      title={getString('btn-scroll-to-bottom')}
      aria-label={getString('btn-scroll-to-bottom')}
    >
      <ArrowDownIcon size={ICON.base} />
      {unreadCount !== undefined && unreadCount > 0 && (
        <span className="leadero-scroll-down-badge">{unreadCount}</span>
      )}
    </button>
  );
}
