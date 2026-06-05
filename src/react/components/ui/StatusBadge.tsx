/**
 * StatusBadge — Lightweight status indicator for domain/entity states.
 *
 * Renders a colored span with optional pulsing animation for 'mining' status.
 * Uses discovery CSS classes and i18n for default labels.
 *
 * @module react/components/ui/StatusBadge
 */

import React from 'react';
import { getString } from '../../utils/locale';

interface StatusBadgeProps {
  status: string;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = 'sm',
  className,
}) => {
  const displayLabel = label ?? getString(`discovery-status-${status}`);
  const classes = [
    'discovery-status-badge',
    status,
    size,
    status === 'mining' ? 'discovery-status-pulse' : '',
    className,
  ].filter(Boolean).join(' ');

  return <span className={classes}>{displayLabel}</span>;
};
