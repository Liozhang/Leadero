/**
 * number-field.tsx — shadcn Base UI NumberField（保留 leadero 受控 API）。
 *
 * 基于 @base-ui/react/number-field，对外提供受控 API
 * （value: number | null / onChange: (v: number | undefined) => void），
 * 与旧 baseui/NumberField 完全一致——消费点迁移仅需改 import 路径。
 *
 * 旧 baseui/NumberField 用法：
 *   <NumberField min={0} max={2} step={0.1} value={v} onChange={setV} onBlur={commit} />
 * 本组件用法（相同）：
 *   <NumberField min={0} max={2} step={0.1} value={v} onChange={setV} onBlur={commit} />
 *
 * 视觉：直接用 Tailwind 工具类（shadcn-style.css 未含 cn-number-field-*，
 * number-field 视觉简单，工具类足够，与 input.tsx 模式一致）。
 * 消费端既有 className（如 .leadero-form-input / .hub-settings-form-input）
 * 直接透传到 Input，命中既有 CSS 选择器，视觉零变化。
 *
 * @module react/components/ui/number-field
 */

import * as React from "react";
import { NumberField as NumberFieldPrimitive } from "@base-ui/react/number-field";
import { cn } from "@/lib/utils";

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
  "aria-label"?: string;
}

function NumberField({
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
  "aria-label": ariaLabel,
}: NumberFieldProps): React.ReactElement {
  return (
    <NumberFieldPrimitive.Root
      data-slot="number-field"
      value={value}
      onValueChange={(next) => onChange(next ?? undefined)}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
    >
      <NumberFieldPrimitive.Input
        data-slot="number-field-input"
        className={cn(
          "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50",
          className,
        )}
        placeholder={placeholder}
        id={id}
        onBlur={onBlur}
        onKeyDown={onKeyDown}
        aria-label={ariaLabel}
      />
    </NumberFieldPrimitive.Root>
  );
}

export { NumberField };
