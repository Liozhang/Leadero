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
import { cn } from '@/lib/utils';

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
  return (
    <BaseSwitch.Root
      checked={checked}
      onCheckedChange={onChange}
      disabled={disabled || loading}
      className={cn(
        'inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full p-0.5 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
        checked ? 'bg-primary' : 'bg-muted',
        loading && 'animate-pulse',
      )}
      aria-label={ariaLabel}
    >
      <BaseSwitch.Thumb
        className={cn(
          'pointer-events-none block h-4 w-4 rounded-full bg-background shadow-lg ring-0 transition-transform',
          checked ? 'translate-x-4' : 'translate-x-0',
        )}
      />
    </BaseSwitch.Root>
  );
};

export default Toggle;
