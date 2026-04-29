/**
 * RunErrorDisplay — Collapsible error card with retry button.
 * Matches beaver-zotero's RunErrorDisplay pattern (simplified for Leadero's data model).
 */

import React from 'react';
import { useAtomValue, useSetAtom } from 'jotai';
import { errorExpandedAtom } from '../../atoms/messageUIState';
import { AlertIcon } from '../../utils/icons';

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
          <AlertIcon size={14} />
        </span>
        <span className="font-color-red">Error</span>
        <span className={`run-error-chevron chevron-toggle${isExpanded ? ' expanded' : ''}`}>
          <span
            style={{ display: 'inline-flex', alignItems: 'center', lineHeight: 0 }}
            dangerouslySetInnerHTML={{ __html: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"/></svg>' }}
          />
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
                Retry
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
