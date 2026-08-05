/**
 * Button — Multi-variant button（基于 Base UI Button）。
 *
 * 内部用 Base UI Button 作为底层（获得 focusableWhenDisabled 等 a11y 增强），
 * 完整保留原有 className 逻辑与 API，消费端零改动。tooltip prop 接入
 * baseui/Tooltip（替代原 data-tooltip 的视觉-only 实现，现进入 a11y 树）。
 *
 * Variants (4): solid / outline / subtle / ghost — an orthogonal intensity scale.
 * Tone (3): default / danger / success — color modifier (works on all variants).
 * Size (4): icon / compact / md / base.
 *
 * Accessibility props (use the most specific one):
 *   - ariaLabel: explicit accessible name (highest priority). Use for icon-only buttons.
 *   - title:    native tooltip + fallback accessible name (if ariaLabel absent).
 *   - tooltip:  accessible tooltip via Base UI Tooltip（hover/focus 触发，进 a11y 树）。
 *
 * Legacy variants were consolidated: surface to subtle, ghost-secondary/
 * ghost-tertiary/error to ghost, solid-red/green to solid+tone, error to
 * outline+tone=danger.
 */

import React from 'react';
import { Button as BaseButton } from '@base-ui/react/button';
import { Spinner } from './Spinner';
import { Tooltip } from './baseui/Tooltip';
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
  /** Accessible tooltip (hover/focus triggered, via Base UI Tooltip). */
  tooltip?: string;
  /** disabled 时仍可聚焦（a11y：让键盘用户能聚焦到禁用按钮并获知状态）。默认 false。 */
  focusableWhenDisabled?: boolean;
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
  focusableWhenDisabled = false,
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
      const el = IconComp as React.ReactElement<React.SVGProps<SVGSVGElement>>;
      const existing = el.props?.className as string | undefined;
      return React.cloneElement(el, { className: iconClassName || existing });
    }
    const Comp = IconComp as React.ComponentType<React.SVGProps<SVGSVGElement>>;
    return <Comp className={iconClassName} />;
  };

  // 用 Base UI Button 作为底层（render prop 透传所有原有 props + className）。
  // focusableWhenDisabled 让禁用按钮仍可被键盘聚焦（aria-disabled），改善 a11y。
  const button = (
    <BaseButton
      render={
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
        />
      }
      focusableWhenDisabled={focusableWhenDisabled}
    >
      {icon && !loading && renderIcon(icon)}
      {loading && <Spinner size={ICON.base} className="spinner" />}
      {loading && loadingText ? <span>{loadingText}</span> : children}
      {rightIcon && !loading && renderIcon(rightIcon)}
    </BaseButton>
  );

  // tooltip 接入 Base UI Tooltip（hover/focus 触发，进 a11y 树），
  // 替代原 data-tooltip（仅视觉，不在 a11y 树）。无 tooltip 时直接返回。
  if (tooltip) {
    return <Tooltip content={tooltip}>{button}</Tooltip>;
  }
  return button;
};

export default Button;
