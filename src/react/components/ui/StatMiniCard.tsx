/**
 * StatMiniCard — Small statistics card for Discovery Overview page.
 *
 * Displays a large value and a small label. Supports click interaction,
 * accent highlighting, and keyboard accessibility.
 *
 * @module react/components/ui/StatMiniCard
 */

import React, { useCallback } from 'react';

interface StatMiniCardProps {
  value: number | string;
  label: string;
  onClick?: () => void;
  accent?: boolean;
  className?: string;
}

export function StatMiniCard({
  value,
  label,
  onClick,
  accent = false,
  className,
}: StatMiniCardProps): React.ReactElement {
  const handleClick = useCallback(() => {
    onClick?.();
  }, [onClick]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        onClick?.();
      }
    },
    [onClick],
  );

  const classes = [
    'discovery-stat-mini',
    accent ? 'accent' : '',
    onClick ? 'clickable' : '',
    className || '',
  ].filter(Boolean).join(' ');

  return (
    <div
      className={classes}
      onClick={onClick ? handleClick : undefined}
      onKeyDown={onClick ? handleKeyDown : undefined}
      tabIndex={onClick ? 0 : undefined}
      role={onClick ? 'button' : undefined}
    >
      <div className="stat-value">{value}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}
