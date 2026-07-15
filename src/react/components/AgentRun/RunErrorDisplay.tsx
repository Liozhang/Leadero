/**
 * RunErrorDisplay — Collapsible error card with retry button.
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { errorExpandedAtom } from '../../atoms/messageUIState';
import { AlertIcon, ChevronDownIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';
import { getString, friendlyErrorMessage } from '../../utils/locale';
import Button from '../ui/Button';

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
      <Button
        variant="ghost-secondary"
        className="run-error-header"
        onClick={toggle}
      >
        <span className="run-error-icon">
          <AlertIcon size={ICON.base} />
        </span>
        <span className="font-color-red">{getString('chat-msg-role-error')}</span>
        <span className={`run-error-chevron${isExpanded ? ' expanded' : ''}`}>
          <ChevronDownIcon size={ICON.sm} />
        </span>
      </Button>

      {isExpanded && (
        <div className="run-error-content">
          <p className="run-error-message">{friendlyErrorMessage(message)}</p>
          {isLastRun && onRetry && (
            <div className="run-error-actions">
              <Button
                variant="surface"
                size="md"
                onClick={onRetry}
              >
                {getString('btn-retry')}
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
