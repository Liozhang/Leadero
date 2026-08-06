/**
 * Checkbox — 复选框原子组件（基于 Base UI Checkbox）。
 *
 * 对外提供受控 API（checked / onChange），消费端从原生
 * `<input type="checkbox" onChange={e => setX(e.target.checked)} />` 迁移到
 * `<Checkbox checked={x} onChange={setX} />` 即可，onChange 直接收 boolean，
 * 无需再读 `e.target.checked`。
 *
 * 内部用 Base UI Checkbox：渲染 `<span role="checkbox">` + 隐藏 `<input>`，
 * 自带 WAI-ARIA checkbox 模式（Space/Enter 切换、表单提交、indeterminate 支持）。
 *
 * 视觉：复选框原生外观由 Base UI 的 `data-*` 属性 + leadero-baseui.css 中的
 * `.leadero-checkbox` / `.leadero-checkbox-indicator` 样式定义。消费端如已有
 * className（如 `.lit-result-checkbox`）可直接透传——但注意 Base UI 渲染的是
 * span 而非 input，原生 input 选择器（`input[type="checkbox"]`）不再命中，
 * 视觉细节由 leadero-baseui.css 统一接管。
 *
 * @module react/components/ui/baseui/Checkbox
 */

import React from 'react';
import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox';
import { Check } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface CheckboxProps {
  /** 当前是否选中（受控）。 */
  checked: boolean;
  /** 选中状态变化回调，直接收新的 boolean 值。 */
  onChange: (checked: boolean) => void;
  /** 禁用（不可交互）。 */
  disabled?: boolean;
  /** className 透传到 Root，与 Tailwind 基线类合并。 */
  className?: string;
  /** 关联 label 的 id（设置隐藏 input 的 id）。多数消费端用包裹式 <label>，无需传。 */
  id?: string;
  /** 点击事件透传（用于表格行内复选框阻止事件冒泡等场景）。 */
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /** aria-label（无可见文本时用于可访问名）。 */
  'aria-label'?: string;
}

/**
 * Checkbox —— 原生 `<input type="checkbox">` 的替代品（Base UI Checkbox 封装）。
 *
 * 用法（替换原生 checkbox）：
 *   // 原：
 *   <input type="checkbox" checked={v} onChange={e => setV(e.target.checked)} />
 *   // 迁移后：
 *   <Checkbox checked={v} onChange={setV} />
 */
export function Checkbox({
  checked,
  onChange,
  disabled = false,
  className,
  id,
  onClick,
  'aria-label': ariaLabel,
}: CheckboxProps): React.ReactElement {
  return (
    <BaseCheckbox.Root
      checked={checked}
      onCheckedChange={(next) => onChange(next)}
      disabled={disabled}
      className={cn(
        'peer h-4 w-4 shrink-0 cursor-pointer rounded-sm border border-primary shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[checked]:bg-primary data-[checked]:text-primary-foreground',
        className,
      )}
      id={id}
      onClick={onClick}
      aria-label={ariaLabel}
    >
      <BaseCheckbox.Indicator>
        <Check className="h-3.5 w-3.5" strokeWidth={3} />
      </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
  );
}

export default Checkbox;
