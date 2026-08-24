/**
 * combobox.tsx — Base UI Combobox（保留 leadero SearchableSelect API，
 * 表面类串对齐官方 v4 Select 形态）。
 *
 * 基于 @base-ui/react/combobox，对外保持 SearchableSelect 的 API
 * （options/value/onChange/placeholder/className），消费端零改动。
 * 视觉：官方 trigger/content/item 类串（bg-popover / shadow-md /
 * data-[highlighted] 高亮），无 cn-* 依赖。
 *
 * Base UI Combobox 自带：过滤（contains）、键盘导航（Arrow/Enter/Escape）、
 * aria-activedescendant、失焦收起。无需手写。
 *
 * 用法：
 *   <SearchableSelect
 *     options={[{id:1,label:"A"},{id:2,label:"B"}]}
 *     value={v} onChange={set} placeholder="选择..."
 *   />
 *
 * @module react/components/ui/combobox
 */

import * as React from "react";
import { Combobox as ComboboxPrimitive } from "@base-ui/react/combobox";
import { CheckIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";
import { getString } from "@/utils/locale";

export interface SearchableSelectProps {
  options: Array<{ id: number | string; label: string }>;
  value?: number | string;
  onChange: (value: number | string | undefined) => void;
  placeholder?: string;
  className?: string;
}

/**
 * SearchableSelect —— 可搜索下拉（基于 Base UI Combobox）。
 *
 * 值类型为 id（number|string）；Base UI 内部用 {value,label} 结构，
 * 封装层做 id↔value 映射，对外仍用 id。清除时 onChange(undefined)。
 */
function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  className,
}: SearchableSelectProps): React.ReactElement {
  const portalContainer = useReuiPortal();

  // Base UI 用 {value,label}；映射 id→value。value 类型保留原 id 类型。
  const items = options.map((o) => ({ value: o.id, label: o.label }));

  return (
    <ComboboxPrimitive.Root<string | number>
      items={items}
      // 受控 value：Base UI value 是 item.value（即原 id）；null=未选。
      value={value ?? null}
      onValueChange={(next) => {
        // next 是 item.value（number|string）或 null。null→undefined。
        onChange(next ?? undefined);
      }}
    >
      <div className={cn("relative", className)}>
        <div className="relative">
          <ComboboxPrimitive.Input
            data-slot="combobox-input"
            className="flex h-9 w-full items-center justify-between gap-2 rounded-[var(--radius-btn)] border border-input bg-transparent px-3 py-2 text-sm transition-[color,box-shadow] outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50 dark:bg-input/30"
            placeholder={placeholder || ""}
          />
          {value != null && (
            <button
              type="button"
              data-slot="combobox-clear"
              className="absolute right-2 top-1/2 -translate-y-1/2 inline-flex h-4 w-4 items-center justify-center text-muted-foreground hover:text-foreground"
              // 阻止 input blur（与原实现一致），防止点击 × 时下拉先收起
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(undefined);
              }}
              tabIndex={-1}
              title={String.fromCharCode(215)}
            >
              &times;
            </button>
          )}
        </div>
        <ComboboxPrimitive.Portal
          container={portalContainer?.current ?? undefined}
        >
          <ComboboxPrimitive.Positioner
            data-slot="combobox-positioner"
            className="relative z-dropdown"
          >
            <ComboboxPrimitive.Popup
              data-slot="combobox-content"
              className="relative z-dropdown max-h-96 min-w-[8rem] overflow-x-hidden overflow-y-auto rounded-[var(--radius-lg)] border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-md)] outline-none"
            >
              <ComboboxPrimitive.List>
                {(item: { value: number | string; label: string }) => (
                  <ComboboxPrimitive.Item
                    key={String(item.value)}
                    value={item.value}
                    data-slot="combobox-item"
                    className="relative flex w-full cursor-default select-none items-center gap-2 rounded-sm py-1.5 pl-8 pr-2 text-sm outline-hidden hover:bg-accent hover:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[selected]:font-medium"
                  >
                    <span>{item.label}</span>
                    {/* pl-8 一直为指示器留位；补上选中态 ✓（对齐 select.tsx） */}
                    <ComboboxPrimitive.ItemIndicator
                      data-slot="combobox-item-indicator"
                      className="absolute left-2 flex size-4 items-center justify-center"
                    >
                      <CheckIcon className="size-4" />
                    </ComboboxPrimitive.ItemIndicator>
                  </ComboboxPrimitive.Item>
                )}
              </ComboboxPrimitive.List>
              <ComboboxPrimitive.Empty
                data-slot="combobox-empty"
                className="relative flex w-full select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm text-muted-foreground"
              >
                <span>{getString("ui-combobox-no-match")}</span>
              </ComboboxPrimitive.Empty>
            </ComboboxPrimitive.Popup>
          </ComboboxPrimitive.Positioner>
        </ComboboxPrimitive.Portal>
      </div>
    </ComboboxPrimitive.Root>
  );
}

export { SearchableSelect };
export default SearchableSelect;
