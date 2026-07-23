/**
 * Badge — Lightweight tonal status badge (atom).
 *
 * Tone-based, domain-agnostic: 6 tones map to semantic accent colors.
 *
 * Tones: neutral | info(success-blue) | success | warning | danger | brand
 * Size: sm (default) | md
 *
 * @module react/components/ui/Badge
 */

import React from 'react';
import { Spinner } from './Spinner';

export type BadgeTone = 'neutral' | 'info' | 'success' | 'warning' | 'danger' | 'brand';
export type BadgeSize = 'sm' | 'md';

interface BadgeProps {
  /** Semantic color. neutral=gray, info=blue, success=green, warning=yellow, danger=red, brand=red-brand. */
  tone?: BadgeTone;
  /** Badge size. sm (default) uses --text-2xs, md uses --text-xs. */
  size?: BadgeSize;
  /** Optional leading spinner (e.g. for 'running'/'mining' states). */
  spinner?: boolean;
  /** Optional pulse animation class hook (for active/mining states). */
  pulse?: boolean;
  /** Optional tooltip title attribute. */
  title?: string;
  className?: string;
  children: React.ReactNode;
}

const TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'leadero-badge--neutral',
  info: 'leadero-badge--info',
  success: 'leadero-badge--success',
  warning: 'leadero-badge--warning',
  danger: 'leadero-badge--danger',
  brand: 'leadero-badge--brand',
};

export const Badge: React.FC<BadgeProps> = ({
  tone = 'neutral',
  size = 'sm',
  spinner = false,
  pulse = false,
  title,
  className = '',
  children,
}) => {
  const classes = [
    'leadero-badge',
    TONE_CLASS[tone],
    size === 'sm' ? 'leadero-badge-compact' : '',
    size === 'md' ? 'leadero-badge-md' : '',
    pulse ? 'leadero-badge-pulse' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <span className={classes} title={title}>
      {spinner && <Spinner size={size === 'md' ? 12 : 10} />}
      {children}
    </span>
  );
};

export default Badge;
