/**
 * checkbox.tsx — shadcn Base UI Checkbox（保留 leadero 受控 API）。
 *
 * 基于 @base-ui/react/checkbox，用 cn-checkbox 类（shadcn-style.css 已含）。
 * 对外提供受控 API（checked / onChange(boolean)），与旧 baseui/Checkbox 完全
 * 一致——消费点迁移仅需改 import 路径，无需重构调用代码。
 *
 * 旧 baseui/Checkbox 用法：
 *   <Checkbox checked={v} onChange={setV} />
 * 本组件用法（相同）：
 *   <Checkbox checked={v} onChange={setV} />
 *
 * Base UI 自带：WAI-ARIA checkbox 模式（Space/Enter 切换、表单提交、
 * indeterminate 支持）。视觉由 cn-checkbox / cn-checkbox-indicator 提供。
 *
 * @module react/components/ui/checkbox
 */

import * as React from "react";
import { Checkbox as CheckboxPrimitive } from "@base-ui/react/checkbox";
import { CheckIcon } from "lucide-react";

import { cn } from "@/lib/utils";

export interface CheckboxProps {
  /** 当前是否选中（受控）。 */
  checked: boolean;
  /** 选中状态变化回调，直接收新的 boolean 值。 */
  onChange: (checked: boolean) => void;
  /** 禁用（不可交互）。 */
  disabled?: boolean;
  /** className 透传到 Root，与 cn-checkbox 合并。 */
  className?: string;
  /** 关联 label 的 id（设置隐藏 input 的 id）。 */
  id?: string;
  /** 点击事件透传（用于表格行内复选框阻止事件冒泡等场景）。 */
  onClick?: (event: React.MouseEvent<HTMLElement>) => void;
  /** aria-label（无可见文本时用于可访问名）。 */
  "aria-label"?: string;
}

function Checkbox({
  checked,
  onChange,
  disabled = false,
  className,
  id,
  onClick,
  "aria-label": ariaLabel,
}: CheckboxProps): React.ReactElement {
  return (
    <CheckboxPrimitive.Root
      data-slot="checkbox"
      checked={checked}
      onCheckedChange={(next) => onChange(next)}
      disabled={disabled}
      id={id}
      onClick={onClick}
      aria-label={ariaLabel}
      className={cn("cn-checkbox peer shrink-0 cursor-pointer", className)}
    >
      <CheckboxPrimitive.Indicator
        data-slot="checkbox-indicator"
        className="cn-checkbox-indicator text-current flex items-center justify-center"
      >
        <CheckIcon className="size-3.5" strokeWidth={3} />
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

export { Checkbox };
