/**
 * Button — Multi-variant button.
 * Variants: solid, surface, outline, subtle, ghost, surface-light, ghost-secondary, ghost-tertiary, error
 */

import React from 'react';
import { Spinner } from './Spinner';
import { ICON } from '../../utils/iconSizes';

export type ButtonVariant = 'solid' | 'solid-red' | 'solid-green' | 'surface' | 'outline' | 'subtle' | 'ghost' | 'surface-light' | 'ghost-secondary' | 'ghost-tertiary' | 'error';

export type ButtonSize = 'compact' | 'md' | 'base';

interface ButtonProps {
  variant: ButtonVariant;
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
      {...('aria-selected' in ariaProps ? { 'aria-selected': ariaProps['aria-selected'] } : {})}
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
