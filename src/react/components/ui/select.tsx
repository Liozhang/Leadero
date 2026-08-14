/**
 * select.tsx — shadcn Base UI Select（保留 leadero options/value/onChange API）。
 *
 * 基于 @base-ui/react/select，对外提供与旧 baseui/Select 完全一致的受控 API
 * （options/value/onChange(string)）——消费点迁移仅需改 import 路径，
 * 无需重构 JSX 结构。内部用 Base UI 复合结构（Root>Trigger+Value+Portal>
 * Positioner>Popup>List>Item）+ cn-select-* 类。
 *
 * 旧 baseui/Select 用法：
 *   <Select options={[{value:"a",label:"A"}]} value={v} onChange={set}
 *     className="leadero-form-select" />
 * 本组件用法（相同）：
 *   <Select options={[{value:"a",label:"A"}]} value={v} onChange={set}
 *     className="leadero-form-select" />
 *
 * 与原生 <select> 的差异：
 *   - 值类型保持 string（与原生一致），onChange 仍是 (value: string) => void
 *   - portal 到 .leadero-root 内的 portal-layer（避免脱离 scope）
 *   - 完整 WAI-ARIA listbox 模式 + 键盘导航（Base UI 内置）
 *
 * @module react/components/ui/select
 */

import * as React from "react";
import { Select as SelectPrimitive } from "@base-ui/react/select";
import { CheckIcon, ChevronDownIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";

export interface SelectOption {
  value: string;
  label: string;
}

export interface SelectProps {
  options: SelectOption[];
  /** 当前选中值（string，与原生 select 一致）。 */
  value: string;
  /** 值变化回调。 */
  onChange: (value: string) => void;
  /** className 透传到 Trigger（保持现有视觉类名）。 */
  className?: string;
  /** aria-label（无可见 label 时必需）。 */
  ariaLabel?: string;
  /** 禁用。 */
  disabled?: boolean;
  /** 占位符（未选中时显示）。 */
  placeholder?: string;
}

function Select({
  options,
  value,
  onChange,
  className,
  ariaLabel,
  disabled,
  placeholder,
}: SelectProps): React.ReactElement {
  const portalContainer = useReuiPortal();

  return (
    <SelectPrimitive.Root
      value={value || null}
      onValueChange={(next) => {
        // null=未选（清空）；转回空字符串与原生 select 行为一致。
        onChange((next as string) ?? "");
      }}
      items={options}
      disabled={disabled}
    >
      <SelectPrimitive.Trigger
        data-slot="select-trigger"
        className={cn(
          "cn-select-trigger cn-select-trigger-icon flex w-full items-center justify-between border border-input bg-background text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50 data-[size=default]:h-8 data-[size=sm]:h-7",
          className,
        )}
        aria-label={ariaLabel}
      >
        <SelectPrimitive.Value
          data-slot="select-value"
          className="cn-select-value cn-select-value-aria"
        >
          {(val: string | null) => {
            if (val == null || val === "") return placeholder || "";
            const opt = options.find((o) => o.value === val);
            return opt?.label ?? val;
          }}
        </SelectPrimitive.Value>
        <SelectPrimitive.Icon className="cn-select-trigger-icon text-muted-foreground">
          <ChevronDownIcon className="size-4 opacity-50" />
        </SelectPrimitive.Icon>
      </SelectPrimitive.Trigger>
      <SelectPrimitive.Portal container={portalContainer?.current ?? undefined}>
        <SelectPrimitive.Positioner
          data-slot="select-positioner"
          sideOffset={4}
          className="relative z-dropdown"
        >
          <SelectPrimitive.Popup
            data-slot="select-content"
            className="cn-select-content cn-select-content-logical max-h-96 min-w-[8rem] overflow-hidden border border-border p-1"
          >
            <SelectPrimitive.List className="cn-select-group">
              {options.map((opt) => (
                <SelectPrimitive.Item
                  key={opt.value}
                  value={opt.value}
                  data-slot="select-item"
                  className="cn-select-item cn-select-item-aria relative flex w-full cursor-default select-none items-center rounded-md py-1.5 pr-8 pl-2 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
                >
                  <SelectPrimitive.ItemText
                    data-slot="select-item-text"
                    className="cn-select-item-text"
                  >
                    {opt.label}
                  </SelectPrimitive.ItemText>
                  <SelectPrimitive.ItemIndicator
                    data-slot="select-item-indicator"
                    className="cn-select-item-indicator"
                  >
                    <CheckIcon className="size-4" />
                  </SelectPrimitive.ItemIndicator>
                </SelectPrimitive.Item>
              ))}
            </SelectPrimitive.List>
          </SelectPrimitive.Popup>
        </SelectPrimitive.Positioner>
      </SelectPrimitive.Portal>
    </SelectPrimitive.Root>
  );
}

export { Select };
