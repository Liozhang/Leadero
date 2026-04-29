/**
 * IconButton — Icon-only button with variant support (beaver-zotero pattern).
 */

import React, { forwardRef } from 'react';
import { Spinner } from './Spinner';
import type { ButtonVariant } from './Button';

interface IconButtonProps {
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  variant?: ButtonVariant;
  onClick: (e: React.MouseEvent) => void;
  className?: string;
  iconClassName?: string;
  ariaLabel?: string;
  disabled?: boolean;
  style?: React.CSSProperties;
  loading?: boolean;
  title?: string;
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
}

const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(({
  icon,
  variant = 'ghost',
  onClick,
  className = '',
  iconClassName = '',
  ariaLabel,
  disabled = false,
  style,
  loading = false,
  title,
  onMouseEnter,
  onMouseLeave,
}, ref) => {
  const buttonClass = `variant-${variant} icon-only ${className} ${loading ? 'loading' : ''}`;
  const IconComp = loading ? Spinner : icon;

  return (
    <button
      ref={ref}
      className={buttonClass}
      onClick={onClick}
      aria-label={ariaLabel}
      disabled={disabled || loading}
      title={title}
      type="button"
      style={style}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <IconComp className={iconClassName} />
    </button>
  );
});

IconButton.displayName = 'IconButton';

export default IconButton;
