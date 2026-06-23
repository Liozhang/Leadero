/**
 * ConfirmButton — Inline confirmation pattern.
 * Replaces window.confirm with a two-click inline UI:
 * first click shows confirmation text + cancel, second click fires onConfirm.
 */

import React, { useState } from 'react';
import Button from './Button';

interface ConfirmButtonProps {
  /** Text shown in the initial state */
  children: React.ReactNode;
  /** Message shown when confirming */
  confirmMessage: string;
  /** Label for the confirm button (danger action) */
  confirmLabel: string;
  /** Label for the cancel button */
  cancelLabel?: string;
  /** Callback when user confirms */
  onConfirm: () => void;
  /** Stop propagation from parent click handlers */
  stopPropagation?: boolean;
  /** Additional class for the trigger button */
  className?: string;
  /** Variant for the trigger button */
  variant?: 'outline' | 'ghost' | 'subtle' | 'solid';
  /** Size for the trigger button */
  size?: 'compact' | 'md' | 'base';
  /** Title attribute */
  title?: string;
  /** Icon for trigger button */
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>> | React.ReactElement;
}

export function ConfirmButton({
  children,
  confirmMessage,
  confirmLabel,
  cancelLabel,
  onConfirm,
  stopPropagation = true,
  className = '',
  variant = 'outline',
  size = 'md',
  title,
  icon,
}: ConfirmButtonProps): React.ReactElement {
  const [confirming, setConfirming] = useState(false);

  const handleClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation();
    if (confirming) {
      setConfirming(false);
      onConfirm();
    } else {
      setConfirming(true);
    }
  };

  const handleCancel = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (stopPropagation) e.stopPropagation();
    setConfirming(false);
  };

  if (confirming) {
    return (
      <span className="leadero-confirm-inline">
        <span className="leadero-confirm-inline-text">{confirmMessage}</span>
        <Button
          variant="outline"
          size={size}
          className="danger"
          onClick={handleClick}
        >
          {confirmLabel}
        </Button>
        {cancelLabel && (
          <Button
            variant="outline"
            size={size}
            className="leadero-confirm-inline-cancel"
            onClick={handleCancel}
          >
            {cancelLabel}
          </Button>
        )}
      </span>
    );
  }

  return (
    <Button
      variant={variant}
      size={size}
      className={className}
      title={title}
      icon={icon}
      onClick={handleClick}
    >
      {children}
    </Button>
  );
}

export default ConfirmButton;
