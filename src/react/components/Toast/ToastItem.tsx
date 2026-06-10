/**
 * ToastItem — Individual toast notification.
 */

import React, { useEffect, useState } from 'react';
import { CloseIcon } from '../../utils/icons';
import { ICON } from '../../utils/iconSizes';

export interface ToastItemProps {
  id: string;
  message: string;
  severity: 'info' | 'success' | 'warning' | 'error';
  duration?: number;
  action?: { label: string; onClick: () => void };
  onDismiss: (id: string) => void;
}

export function ToastItem({ id, message, severity, duration = 4000, action, onDismiss }: ToastItemProps) {
  const [visible, setVisible] = useState(false);

  // Fade in
  useEffect(() => {
    requestAnimationFrame(() => setVisible(true));
  }, []);

  // Auto-dismiss
  useEffect(() => {
    const timer = setTimeout(() => {
      setVisible(false);
      setTimeout(() => onDismiss(id), 300); // fade out duration
    }, duration);
    return () => clearTimeout(timer);
  }, [id, duration, onDismiss]);

  return (
    <div className={`toast toast-${severity}${visible ? ' toast-visible' : ''}`}>
      <span className="toast-message">{message}</span>
      {action && (
        <span className="toast-action" onClick={action.onClick}>
          {action.label}
        </span>
      )}
      <span className="toast-close" onClick={() => onDismiss(id)}>
        <CloseIcon size={ICON.sm} />
      </span>
    </div>
  );
}
