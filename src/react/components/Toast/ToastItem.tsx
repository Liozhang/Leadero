/**
 * ToastItem — Individual toast notification.
 */

import React, { useEffect, useState } from "react";
import { CloseIcon } from "../../utils/icons";
import { ICON } from "../../utils/iconSizes";
import { getString } from "../../utils/locale";

export interface ToastItemProps {
  id: string;
  message: string;
  severity: "info" | "success" | "warning" | "error";
  duration?: number;
  action?: { label: string; onClick: () => void };
  onDismiss: (id: string) => void;
}

export function ToastItem({
  id,
  message,
  severity,
  duration = 4000,
  action,
  onDismiss,
}: ToastItemProps) {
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
    <div
      className={`toast toast-${severity}${visible ? " toast-visible" : ""}`}
    >
      <span className="toast-message">{message}</span>
      {action && (
        <span
          className="toast-action"
          role="button"
          tabIndex={0}
          onClick={action.onClick}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              action.onClick();
            }
          }}
        >
          {action.label}
        </span>
      )}
      <span
        className="toast-close"
        role="button"
        tabIndex={0}
        aria-label={getString("btn-close")}
        onClick={() => onDismiss(id)}
        onKeyDown={(e) => {
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onDismiss(id);
          }
        }}
      >
        <CloseIcon size={ICON.sm} />
      </span>
    </div>
  );
}
