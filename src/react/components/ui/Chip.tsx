/**
 * Chip — Dot+label toggle chip (molecule).
 *
 * Unifies the graph layer-chip and filter-chip patterns into one component.
 * Supports: optional colored dot, selected state, disabled state.
 *
 * Tailwind 实现，替代旧 leadero-chip* CSS 类（已删除）。
 *
 * Usage:
 *   <Chip dotColor="var(--type-theory)" selected={active} onClick={toggle}>
 *     {label}
 *   </Chip>
 *
 * @module react/components/ui/Chip
 */

import React from "react";
import { cn } from "@/lib/utils";

interface ChipProps {
  /** Optional dot color (CSS var string or hex). Renders a leading dot. */
  dotColor?: string;
  /** Selected/active state. */
  selected?: boolean;
  /** Disabled state (e.g. "can't turn off the last active layer"). */
  disabled?: boolean;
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
  selected = false,
  disabled = false,
  onClick,
  title,
  className = "",
  children,
}) => {
  // Dev guard: dotColor should be a valid CSS color or var() expression.
  if (
    process.env.NODE_ENV !== "production" &&
    dotColor !== undefined &&
    dotColor !== ""
  ) {
    const trimmed = dotColor.trim();
    const looksValid =
      trimmed.startsWith("var(") ||
      trimmed.startsWith("#") ||
      trimmed.startsWith("rgb") ||
      trimmed.startsWith("hsl") ||
      /^[a-z]+$/i.test(trimmed); // named colors like "red"
    if (!looksValid) {
      console.warn(
        `[Chip] dotColor "${dotColor}" may not be a valid CSS color.`,
      );
    }
  }
  // If onClick is provided, render a <button> (even when disabled — button's
  // native disabled gives correct a11y semantics). Only render <span> when
  // there's no onClick at all (purely decorative chip).
  const hasClick = !!onClick;
  const Tag = hasClick ? "button" : "span";

  const classes = cn(
    "inline-flex items-center gap-1 px-2 py-1 rounded-[var(--radius-sm)] text-sm transition-colors",
    "text-[var(--fill-secondary)] cursor-pointer",
    selected &&
      "bg-[var(--material-sidepane)] text-[var(--fill-primary)] font-semibold shadow-sm",
    disabled && "opacity-[var(--opacity-disabled)] cursor-not-allowed",
    !selected &&
      !disabled &&
      "hover:bg-[var(--fill-quinary)] hover:text-[var(--fill-primary)]",
    className,
  );

  const dotStyle = dotColor
    ? ({ "--chip-dot": dotColor } as React.CSSProperties)
    : undefined;

  return (
    <Tag
      type={hasClick ? "button" : undefined}
      className={classes}
      disabled={hasClick ? disabled : undefined}
      aria-pressed={hasClick ? selected : undefined}
      onClick={hasClick && !disabled ? onClick : undefined}
      title={title}
      style={dotStyle}
    >
      {dotColor && (
        <span className="w-2 h-2 rounded-full bg-[var(--chip-dot)] shrink-0" />
      )}
      <span className="min-w-0 truncate">{children}</span>
    </Tag>
  );
};

export default Chip;
