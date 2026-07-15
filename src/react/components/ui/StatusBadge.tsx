/**
 * StatusBadge — Domain-status badge (thin wrapper over Badge).
 *
 * Maps domain lifecycle statuses (draft/mining/active/paused/archived) to Badge
 * tones. Uses i18n for default labels. Preserves the existing StatusBadgeProps
 * API so Discovery callers (DomainDetail, DomainList) need no changes.
 *
 * For non-Discovery usage, pass `i18nPrefix` to use a different locale namespace
 * (e.g. i18nPrefix="research-status" → research-status-active).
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
  /** i18n key prefix for auto-labels. Default: "discovery-status" (→ discovery-status-active). */
  i18nPrefix?: string;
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
  i18nPrefix = 'discovery-status',
}) => {
  const validStatuses = ['draft', 'mining', 'active', 'paused', 'archived'];
  const isValid = validStatuses.includes(status);
  const normalizedStatus = isValid ? status : 'draft';
  const displayLabel = label ?? (isValid
    ? getString(`${i18nPrefix}-${status}`)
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
