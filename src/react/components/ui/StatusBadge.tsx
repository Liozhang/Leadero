/**
 * StatusBadge — Domain-status badge (thin wrapper over Badge).
 *
 * Maps domain lifecycle statuses (draft/mining/active/paused/archived) to Badge
 * tones. Uses i18n for default labels. Preserves the existing StatusBadgeProps
 * API so Discovery callers (DomainDetail, DomainList) need no changes.
 *
 * @module react/components/ui/StatusBadge
 */

import React from 'react';
import { getString } from '../../utils/locale';
import { Badge, type BadgeTone } from './Badge';

interface StatusBadgeProps {
  status: string;
  label?: string;
  size?: 'sm' | 'md';
  className?: string;
}

/** Domain status → Badge tone mapping. */
const STATUS_TONE: Record<string, BadgeTone> = {
  draft: 'neutral',
  mining: 'warning',
  active: 'success',
  paused: 'neutral',
  archived: 'neutral',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({
  status,
  label,
  size = 'sm',
  className,
}) => {
  const validStatuses = ['draft', 'mining', 'active', 'paused', 'archived'];
  const isValid = validStatuses.includes(status);
  const normalizedStatus = isValid ? status : 'draft';
  const displayLabel = label ?? (isValid
    ? getString(`discovery-status-${status}`)
    : status || 'Unknown');

  return (
    <Badge
      tone={STATUS_TONE[normalizedStatus] ?? 'neutral'}
      size={size}
      pulse={status === 'mining'}
      className={className}
    >
      {displayLabel}
    </Badge>
  );
};
