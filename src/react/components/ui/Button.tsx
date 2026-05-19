/**
 * Button — Multi-variant button (beaver-zotero pattern).
 * Variants: solid, surface, outline, subtle, ghost, surface-light, ghost-secondary, ghost-tertiary, error
 */

import React from 'react';
import { Spinner } from './Spinner';
import { ICON } from '../../utils/tokens';

export type ButtonVariant = 'solid' | 'surface' | 'outline' | 'subtle' | 'ghost' | 'surface-light' | 'ghost-secondary' | 'ghost-tertiary' | 'error';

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
}) => {
  const hasText = !!children;
  const isIconOnly = !!icon && !children;

  const classes = [
    `variant-${variant}`,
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
      aria-label={ariaLabel}
      disabled={disabled || loading}
      title={title}
      type={type}
      style={style}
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
