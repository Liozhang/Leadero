/**
 * ScrollToBottomButton — Floating button to scroll messages to bottom.
 * Atom-based visibility, positioned inside content area,
 * smooth scroll on click.
 */

import { ArrowDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";
import Button from "@/components/ui/button";

export interface ScrollToBottomButtonProps {
  visible: boolean;
  onClick: () => void;
}

export function ScrollToBottomButton({
  visible,
  onClick,
}: ScrollToBottomButtonProps) {
  return (
    <Button
      variant="ghost"
      size="icon"
      className={`leadero-scroll-down${visible ? "" : " leadero-scroll-down-hidden"}`}
      onClick={onClick}
      tooltip={getString("btn-scroll-to-bottom")}
      ariaLabel={getString("btn-scroll-to-bottom")}
    >
      <ArrowDownIcon size={ICON.base} />
    </Button>
  );
}
