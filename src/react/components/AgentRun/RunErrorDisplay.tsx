/**
 * RunErrorDisplay — Collapsible error card with retry button.
 */

import React from "react";
import { useAtomValue, useSetAtom } from "jotai";
import { errorExpandedAtom } from "../../atoms/messageUIState";
import { AlertIcon, ChevronDownIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString, friendlyErrorMessage } from "../../utils/locale";
import Button from "@/components/ui/button";

interface RunErrorDisplayProps {
  messageId: string;
  message: string;
  isLastRun: boolean;
  onRetry?: () => void;
}

export const RunErrorDisplay: React.FC<RunErrorDisplayProps> = ({
  messageId,
  message,
  isLastRun,
  onRetry,
}) => {
  const expandedMap = useAtomValue(errorExpandedAtom);
  const setErrorExpanded = useSetAtom(errorExpandedAtom);
  const key = `error-${messageId}`;
  const isExpanded = expandedMap[key] ?? isLastRun;

  function toggle() {
    setErrorExpanded((prev) => ({ ...prev, [key]: !isExpanded }));
  }

  return (
    <div className="run-error-display rounded-[var(--radius-md)] border border-[var(--accent-red-ring)] overflow-hidden mt-[var(--space-1)]">
      <Button
        variant="ghost"
        className="run-error-header flex items-center gap-[var(--space-1-5)] w-full px-[var(--space-3)] py-[var(--space-1-5)] bg-transparent border-none text-[length:var(--text-xs)] cursor-pointer text-[color:var(--fill-primary)] hover:bg-[var(--fill-senary)]"
        onClick={toggle}
      >
        <span className="run-error-icon flex items-center text-[color:var(--accent-red)] flex-shrink-0">
          <AlertIcon size={ICON.base} />
        </span>
        <span className="font-color-red">
          {getString("chat-msg-role-error")}
        </span>
        <span
          className={`run-error-chevron${isExpanded ? " expanded" : ""} ml-auto flex items-center text-[color:var(--fill-tertiary)]`}
        >
          <ChevronDownIcon size={ICON.sm} />
        </span>
      </Button>

      {isExpanded && (
        <div className="run-error-content px-[var(--space-3)] py-[var(--space-2)] border-t border-t-[var(--fill-senary)]">
          <p className="run-error-message m-0 text-[length:var(--text-xs)] leading-[var(--leading-normal)] text-[color:var(--fill-secondary)] break-words">
            {friendlyErrorMessage(message)}
          </p>
          {/* UX-L20: retry is available on any historical error run, not just
              the last one — onAction(regenerate) accepts arbitrary message ids. */}
          {onRetry && (
            <div className="run-error-actions mt-[var(--space-2)] flex justify-end">
              <Button variant="secondary" size="default" onClick={onRetry}>
                {getString("btn-retry")}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
