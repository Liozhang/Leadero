/**
 * Button — Multi-variant button.
 *
 * Variants (4): solid / outline / subtle / ghost — an orthogonal intensity scale.
 * Tone (3): default / danger / success — color modifier (works on all variants).
 * Size (4): icon / compact / md / base.
 *
 * Accessibility props (use the most specific one):
 *   - ariaLabel: explicit accessible name (highest priority). Use for icon-only buttons.
 *   - title:    native tooltip + fallback accessible name (if ariaLabel absent).
 *   - tooltip:  custom tooltip via data-tooltip attribute (visual only, not in a11y tree).
 *
 * Legacy variants were consolidated: surface to subtle, ghost-secondary/
 * ghost-tertiary/error to ghost, solid-red/green to solid+tone, error to
 * outline+tone=danger.
 */

import React from 'react';
import { Spinner } from './Spinner';
import { ICON } from '../../utils/iconSizes';

export type ButtonVariant = 'solid' | 'outline' | 'subtle' | 'ghost';

export type ButtonTone = 'default' | 'danger' | 'success';

export type ButtonSize = 'icon' | 'compact' | 'md' | 'base';

interface ButtonProps {
  variant: ButtonVariant;
  /** Color modifier for solid/outline. default=caramel/blue, danger=red, success=green. */
  tone?: ButtonTone;
  children?: React.ReactNode;
  icon?: React.ComponentType<React.SVGProps<SVGSVGElement>> | React.ReactElement;
  rightIcon?: React.ComponentType<React.SVGProps<SVGSVGElement>> | React.ReactElement;
  onClick?: (e: React.MouseEvent<HTMLButtonElement>) => void;
  className?: string;
  iconClassName?: string;
  style?: React.CSSProperties;
  ariaLabel?: string;
  disabled?: boolean;
  loading?: boolean;
  loadingText?: string;
  title?: string;
  type?: 'button' | 'submit' | 'reset';
  size?: ButtonSize;
  tooltip?: string;
  /** ARIA role — forwarded to the underlying <button> (e.g. 'tab'). */
  role?: React.AriaRole;
  /** ARIA selected state — forwarded (used when Button acts as a tab). */
  'aria-selected'?: boolean;
}

const Button: React.FC<ButtonProps> = ({
  variant,
  tone = 'default',
  children,
  icon,
  rightIcon,
  onClick,
  className = '',
  iconClassName = '',
  style,
  ariaLabel,
  disabled = false,
  loading = false,
  loadingText,
  title,
  type = 'button',
  size = 'compact',
  tooltip,
  role,
  ...ariaProps
}) => {
  const hasText = !!children;
  const isIconOnly = !!icon && !children;
  // Dev guard: size="icon" is for icon-only buttons; text will overflow the fixed 32×32 box.
  if (process.env.NODE_ENV !== 'production' && size === 'icon' && hasText) {
    console.warn('[Button] size="icon" with text children will overflow. Use size="compact" for buttons with text.');
  }

  const classes = [
    `variant-${variant}`,
    tone !== 'default' ? `tone-${tone}` : '',
    size !== 'compact' ? `btn-size-${size}` : '',
    isIconOnly ? 'icon-only' : '',
    hasText ? 'has-text' : '',
    loading ? 'loading' : '',
    loading && loadingText ? 'has-loading-text' : '',
    className,
  ].filter(Boolean).join(' ');

  const renderIcon = (IconComp: React.ComponentType<React.SVGProps<SVGSVGElement>> | React.ReactElement) => {
    if (React.isValidElement(IconComp)) {
      // Apply iconClassName to the element via cloneElement (previously ignored).
      const el = IconComp as React.ReactElement<React.SVGProps<SVGSVGElement>>;
      const existing = el.props?.className as string | undefined;
      return React.cloneElement(el, { className: iconClassName || existing });
    }
    const Comp = IconComp as React.ComponentType<React.SVGProps<SVGSVGElement>>;
    return <Comp className={iconClassName} />;
  };

  return (
    <button
      className={classes}
      onClick={onClick}
      aria-label={ariaLabel || title}
      disabled={disabled || loading}
      title={title}
      type={type}
      style={style}
      role={role}
      {...ariaProps}
      {...(tooltip ? { 'data-tooltip': tooltip } : {})}
    >
      {icon && !loading && renderIcon(icon)}
      {loading && <Spinner size={ICON.base} className="spinner" />}
      {loading && loadingText ? <span>{loadingText}</span> : children}
      {rightIcon && !loading && renderIcon(rightIcon)}
    </button>
  );
};

export default Button;
