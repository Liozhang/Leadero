/**
 * StatCard — Display stat card with large number + label + optional change trend (molecule).
 *
 * Unifies Brain/Usage/Stats stat card patterns. Uses --font-display for the
 * large value (28px = --text-2xl) and an optional change indicator (↑/↓).
 *
 * Usage:
 *   <StatCard value="1,284" label="已提取概念" tone="brand"
 *     change={{ value: '+128 本周', direction: 'up' }} />
 *
 * @module react/components/ui/StatCard
 */

import React from 'react';

export type StatTone = 'default' | 'brand' | 'blue' | 'green' | 'purple';

interface StatCardProps {
  /** Large display value (string to allow formatting like "1,284" or "89%"). */
  value: string | number;
  /** Label below the value. */
  label: string;
  /** Value color tone. default=fill-primary, brand=leadero-brand, etc. */
  tone?: StatTone;
  /** Optional change trend indicator (renders below label).
   *  By default up=green, down=red. Override with tone for cases where
   *  down is positive (e.g. "errors reduced" → direction='down' tone='positive'). */
  change?: {
    value: string;
    direction: 'up' | 'down';
    /** Override the default color: 'positive'=green, 'negative'=red, 'neutral'=gray. */
    tone?: 'positive' | 'negative' | 'neutral';
  };
  /** If set, the card becomes clickable (cursor pointer + hover). */
  onClick?: () => void;
  className?: string;
}

const TONE_CLASS: Record<StatTone, string> = {
  default: 'leadero-stat-default',
  brand: 'leadero-stat-brand',
  blue: 'leadero-stat-blue',
  green: 'leadero-stat-green',
  purple: 'leadero-stat-purple',
};

export const StatCard: React.FC<StatCardProps> = ({
  value,
  label,
  tone = 'default',
  change,
  onClick,
  className = '',
}) => {
  const Tag = onClick ? 'button' : 'div';
  const classes = [
    'leadero-stat-card',
    TONE_CLASS[tone],
    onClick ? 'clickable' : '',
    className,
  ].filter(Boolean).join(' ');

  return (
    <Tag
      type={onClick ? 'button' : undefined}
      className={classes}
      onClick={onClick}
    >
      <span className="leadero-stat-value">{value}</span>
      <span className="leadero-stat-label">{label}</span>
      {change && (
        <span className={`leadero-stat-change ${change.tone ?? change.direction}`}>
          {change.direction === 'up' ? '↑' : '↓'} {change.value}
        </span>
      )}
    </Tag>
  );
};

export default StatCard;
