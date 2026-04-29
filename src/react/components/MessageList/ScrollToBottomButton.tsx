/**
 * ScrollToBottomButton — Floating button to scroll messages to bottom.
 * Matches beaver-zotero's ScrollDownButton pattern:
 * Atom-based visibility, positioned inside content area,
 * shows unread count badge, smooth scroll on click.
 */

import React from 'react';
import { ArrowDownIcon } from '../../utils/icons';

export interface ScrollToBottomButtonProps {
  visible: boolean;
  onClick: () => void;
  /** Number of unread messages (for badge) */
  unreadCount?: number;
}

export function ScrollToBottomButton({ visible, onClick, unreadCount }: ScrollToBottomButtonProps) {
  if (!visible) return null;

  return (
    <div
      className="leadero-scroll-down"
      onClick={onClick}
      role="button"
      tabIndex={0}
      title="Scroll to bottom"
    >
      <ArrowDownIcon size={14} />
      {unreadCount !== undefined && unreadCount > 0 && (
        <span className="leadero-scroll-down-badge">{unreadCount}</span>
      )}
    </div>
  );
}
