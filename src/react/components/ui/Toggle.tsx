/**
 * Toggle — 开关式切换原子组件（基于 Base UI Switch）。
 *
 * 对外保持原 leadero API 不变（checked/onChange/loading/disabled/ariaLabel），
 * 18 个消费端零改动。内部用 Base UI Switch，获得完整 WAI-ARIA switch 模式
 * （role=switch + aria-checked + 键盘 Space 切换 + 表单提交支持）。
 *
 * 视觉与原实现一致：pill 滑块，开启绿色、关闭灰色。复用 .leadero-toggle*
 * CSS（用 [data-checked] 属性选择器，Base UI 默认渲染方式）。
 *
 * @module react/components/ui/Toggle
 */

import React from 'react';
import { Switch as BaseSwitch } from '@base-ui/react/switch';

export interface ToggleProps {
  /** 当前开关状态 */
  checked: boolean;
  /** 切换回调（点击或键盘 Space 时触发，传新状态） */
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
  const classes = [
    'leadero-toggle',
    checked ? 'is-on' : 'is-off',
    loading ? 'is-loading' : '',
    disabled ? 'is-disabled' : '',
  ].filter(Boolean).join(' ');

  return (
    <BaseSwitch.Root
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled || loading}
      className={classes}
      aria-label={ariaLabel}
    >
      <BaseSwitch.Thumb className="leadero-toggle-thumb" />
    </BaseSwitch.Root>
  );
};

export default Toggle;
