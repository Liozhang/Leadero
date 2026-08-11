/**
 * ScrollToBottomButton — Floating button to scroll messages to bottom.
 * Atom-based visibility, positioned inside content area,
 * shows unread count badge, smooth scroll on click.
 */

import { ArrowDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";

export interface ScrollToBottomButtonProps {
  visible: boolean;
  onClick: () => void;
  /** Number of unread messages (for badge) */
  unreadCount?: number;
}

export function ScrollToBottomButton({
  visible,
  onClick,
  unreadCount,
}: ScrollToBottomButtonProps) {
  if (!visible) return null;

  return (
    <Button
      variant="ghost"
      size="icon"
      className="leadero-scroll-down"
      onClick={onClick}
      tooltip={getString("btn-scroll-to-bottom")}
      ariaLabel={getString("btn-scroll-to-bottom")}
    >
      <ArrowDownIcon size={ICON.base} />
      {unreadCount !== undefined && unreadCount > 0 && (
        <span className="absolute -top-1 -right-1 min-w-[15px] h-[15px] py-0 px-[var(--space-1)] rounded-[var(--radius-lg)] bg-primary text-primary-foreground text-[length:var(--text-2xs)] font-bold flex items-center justify-center">
          {unreadCount}
        </span>
      )}
    </Button>
  );
}
