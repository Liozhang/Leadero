/**
 * Chip — Dot+label toggle chip (molecule).
 *
 * Unifies the graph layer-chip and filter-chip patterns into one component.
 * Supports: optional colored dot, selected state, disabled state, optional delete.
 *
 * Usage:
 *   <Chip dotColor="var(--type-theory)" selected={active} onClick={toggle}>
 *     {label}
 *   </Chip>
 *
 * @module react/components/ui/Chip
 */

import React from 'react';

interface ChipProps {
  /** Optional dot color (CSS var string or hex). Renders a leading dot. */
  dotColor?: string;
  /** Optional leading icon component. */
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  /** Selected/active state. */
  selected?: boolean;
  /** Disabled state (e.g. "can't turn off the last active layer"). */
  disabled?: boolean;
  /** If provided, renders a trailing × button that calls this on click. */
  onDelete?: () => void;
  /** Click handler (the whole chip is clickable when this is set). */
  onClick?: () => void;
  /** Tooltip text (native title attribute) — useful for disabled state explanation. */
  title?: string;
  /** Extra className. */
  className?: string;
  children: React.ReactNode;
}

export const Chip: React.FC<ChipProps> = ({
  dotColor,
  icon,
  selected = false,
  disabled = false,
  onDelete,
  onClick,
  title,
  className = '',
  children,
}) => {
  const Icon = icon;
  // Dev guard: dotColor should be a valid CSS color or var() expression.
  if (process.env.NODE_ENV !== 'production' && dotColor !== undefined && dotColor !== '') {
    const trimmed = dotColor.trim();
    const looksValid = trimmed.startsWith('var(') || trimmed.startsWith('#') ||
      trimmed.startsWith('rgb') || trimmed.startsWith('hsl') ||
      /^[a-z]+$/i.test(trimmed); // named colors like "red"
    if (!looksValid) {
      console.warn(`[Chip] dotColor "${dotColor}" may not be a valid CSS color.`);
    }
  }
  // If onClick is provided, render a <button> (even when disabled — button's
  // native disabled gives correct a11y semantics). Only render <span> when
  // there's no onClick at all (purely decorative chip).
  const hasClick = !!onClick;
  const Tag = hasClick ? 'button' : 'span';

  const classes = [
    'leadero-chip',
    selected ? 'selected' : '',
    disabled ? 'disabled' : '',
    onDelete ? 'has-delete' : '',
    className,
  ].filter(Boolean).join(' ');

  const dotStyle = dotColor
    ? { '--chip-dot': dotColor } as React.CSSProperties
    : undefined;

  return (
    <Tag
      type={hasClick ? 'button' : undefined}
      className={classes}
      disabled={hasClick ? disabled : undefined}
      aria-pressed={hasClick ? selected : undefined}
      onClick={hasClick && !disabled ? onClick : undefined}
      title={title}
      style={dotStyle}
    >
      {dotColor && <span className="leadero-chip-dot" />}
      {Icon && <Icon className="leadero-chip-icon" />}
      <span className="leadero-chip-label">{children}</span>
      {onDelete && (
        <button
          type="button"
          className="leadero-chip-delete"
          onClick={(e) => { e.stopPropagation(); onDelete(); }}
          aria-label="Remove"
        >✕</button>
      )}
    </Tag>
  );
};

export default Chip;
