/**
 * NumberField — 数字输入原子组件（基于 Base UI NumberField）。
 *
 * 对外提供受控 API（value: number / onChange: (v: number | undefined) => void），
 * 消费端从原生 `<input type="number" onChange={e => setX(Number(e.target.value))} />`
 * 迁移到 `<NumberField value={x} onChange={setX} min max step />`。onChange 直接
 * 收 `number | undefined`（空值时为 undefined），无需 Number() 转换，也不再把空串
 * 当 0 处理。
 *
 * Base UI NumberField 的 `onValueChange` 原始签名是 `(value: number | null) => void`
 * （清空时为 null）。本封装把 null 归一为 undefined，与 leadero 既有"数字字段允许
 * 空"的语义（如 maxOutputTokens 可空）对齐。
 *
 * 视觉：Base UI NumberField 的 Root 渲染 div，Input 渲染原生 `<input type="number">`。
 * 消费端既有 className（如 `.leadero-form-input` / `.hub-settings-form-input`）直接
 * 透传到 Input，命中既有 CSS 选择器，视觉零变化。
 *
 * 提交时机：沿用既有消费端"onChange 即时更新 draft + onBlur 提交 pref"的模式，
 * 本封装透传 onBlur / onKeyDown，由消费端自行决定何时 commit。
 *
 * @module react/components/ui/baseui/NumberField
 */

import React from 'react';
import { NumberField as BaseNumberField } from '@base-ui/react/number-field';
import { cn } from '@/lib/utils';

export interface NumberFieldProps {
  /** 当前数值。null/undefined 表示空。 */
  value: number | null;
  /** 值变化回调；清空时为 undefined（归一自 Base UI 的 null）。 */
  onChange: (value: number | undefined) => void;
  /** 最小值。 */
  min?: number;
  /** 最大值。 */
  max?: number;
  /** 步进（默认 1）。 */
  step?: number;
  /** 禁用。 */
  disabled?: boolean;
  /** className 透传到 Input（非 Root），与 Tailwind 基线类合并。 */
  className?: string;
  /** placeholder。 */
  placeholder?: string;
  /** input 元素 id（关联 label）。 */
  id?: string;
  /** 失焦回调（消费端常用于提交 draft 到 pref）。 */
  onBlur?: React.FocusEventHandler<HTMLInputElement>;
  /** 键盘回调（消费端常用于 Enter 触发 blur 以提交）。 */
  onKeyDown?: React.KeyboardEventHandler<HTMLInputElement>;
  /** aria-label。 */
  'aria-label'?: string;
}

/**
 * NumberField —— 原生 `<input type="number">` 的替代品（Base UI NumberField 封装）。
 *
 * 用法（替换原生 number input）：
 *   // 原：
 *   <input type="number" min={0} max={2} step={0.1} value={v}
 *     onChange={e => setV(Number(e.target.value))} onBlur={commit} />
 *   // 迁移后：
 *   <NumberField min={0} max={2} step={0.1} value={v} onChange={setV} onBlur={commit} />
 */
export function NumberField({
  value,
  onChange,
  min,
  max,
  step,
  disabled = false,
  className,
  placeholder,
  id,
  onBlur,
  onKeyDown,
  'aria-label': ariaLabel,
}: NumberFieldProps): React.ReactElement {
  return (
    <BaseNumberField.Root
      value={value}
      onValueChange={(next) => onChange(next ?? undefined)}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
    >
      <BaseNumberField.Input
        className={cn(
          'flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50',
          className,
        )}
        placeholder={placeholder}
        id={id}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel}
      />
    </BaseNumberField.Root>
  );
}

export default NumberField;
