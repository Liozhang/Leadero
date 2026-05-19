/**
 * RunErrorDisplay — Collapsible error card with retry button.
 * Matches beaver-zotero's RunErrorDisplay pattern (simplified for Leadero's data model).
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { errorExpandedAtom } from '../../atoms/messageUIState';
import { AlertIcon, ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/tokens';
import { getString } from '../../utils/locale';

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
    <div className="run-error-display">
      <button
        className="run-error-header variant-ghost-secondary"
        onClick={toggle}
      >
        <span className="run-error-icon">
          <AlertIcon size={ICON.base} />
        </span>
        <span className="font-color-red">{getString('chat-msg-role-error')}</span>
        <span className={`run-error-chevron${isExpanded ? ' expanded' : ''}`}>
          <ChevronDownIcon size={ICON.sm} />
        </span>
      </button>

      {isExpanded && (
        <div className="run-error-content">
          <p className="run-error-message">{message}</p>
          {isLastRun && onRetry && (
            <div className="run-error-actions">
              <button
                className="variant-surface has-text"
                onClick={onRetry}
              >
                {getString('btn-retry')}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
