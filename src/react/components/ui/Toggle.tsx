/**
 * Toggle — 开关式切换原子组件（pill 形状）。
 *
 * 用于二态开关场景（如领域关注开/关）。视觉为胶囊滑块，开启绿色、关闭灰色。
 * 与 Button 的区别：Toggle 表达"状态"，无主动作语义；点击触发 onChange。
 *
 * 可达性：role=switch + aria-checked，键盘 Space/Enter 切换，:focus-visible 焦点环。
 * 支持 loading 态（切换中显示禁用 + 不可点击，避免重复请求）。
 *
 * @module react/components/ui/Toggle
 */

import React from 'react';

export interface ToggleProps {
  /** 当前开关状态 */
  checked: boolean;
  /** 切换回调（点击或键盘 Space/Enter 时触发，传新状态） */
  onChange: (next: boolean) => void;
  /** 切换中（禁用点击 + 视觉反馈，避免重复请求） */
  loading?: boolean;
  /** 禁用（灰色不可交互） */
  disabled?: boolean;
  /** 可访问名称（aria-label），必填——开关本身无可见文本 */
  ariaLabel: string;
}

export const Toggle: React.FC<ToggleProps> = ({
  checked,
  onChange,
  loading = false,
  disabled = false,
  ariaLabel,
}) => {
  const isInteractive = !loading && !disabled;

  const handleClick = () => {
    if (!isInteractive) return;
    onChange(!checked);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (!isInteractive) return;
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      onChange(!checked);
    }
  };

  const classes = [
    'leadero-toggle',
    checked ? 'is-on' : 'is-off',
    loading ? 'is-loading' : '',
    disabled ? 'is-disabled' : '',
  ].filter(Boolean).join(' ');

  return (
    <button
      type="button"
      role="switch"
      className={classes}
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
    >
      <span className="leadero-toggle-thumb" aria-hidden="true" />
    </button>
  );
};

export default Toggle;
