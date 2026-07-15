/**
 * Button — Multi-variant button.
 *
 * Variants (4): solid / outline / subtle / ghost — an orthogonal intensity scale.
 * Tone (3): default / danger / success — color modifier for solid/outline.
 * Size (4): icon / compact / md / base.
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

  const classes = [
    `variant-${variant}`,
    tone !== 'default' ? `tone-${tone}` : '',
    size !== 'compact' ? `btn-size-${size}` : '',
    isIconOnly ? 'icon-only' : '',
    hasText ? 'has-text' : '',
    loading ? 'loading' : '',
    className,
  ].filter(Boolean).join(' ');

  const renderIcon = (IconComp: React.ComponentType<React.SVGProps<SVGSVGElement>> | React.ReactElement) => {
    if (React.isValidElement(IconComp)) return IconComp;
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
      {icon && renderIcon(icon)}
      {children}
      {rightIcon && renderIcon(rightIcon)}
      {loading && <Spinner size={ICON.base} />}
      {loading && loadingText && <span>{loadingText}</span>}
    </button>
  );
};

export default Button;
