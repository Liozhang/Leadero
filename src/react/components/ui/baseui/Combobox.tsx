/**
 * Combobox — Base UI Combobox 的 leadero 封装，替代原手写 SearchableSelect。
 *
 * 对外保持 SearchableSelect 的 API（options/value/onChange/placeholder/
 * className），消费端零改动。用标准 portal 模式（click input 展开、选择后
 * 收起），行为与原 SearchableSelect 一致。portal 到 portal-layer 保证 scope。
 *
 * Base UI Combobox 自带：过滤（contains）、键盘导航（Arrow/Enter/Escape）、
 * aria-activedescendant、失焦收起。无需手写。
 *
 * @module react/components/ui/baseui/Combobox
 */

import React from 'react';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';
import { usePortalScope } from './PortalScope';
import { cn } from '@/lib/utils';

interface SearchableSelectProps {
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
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  className,
}: SearchableSelectProps): React.ReactElement {
  const portalRef = usePortalScope();

  // Base UI 用 {value,label}；映射 id→value。value 类型保留原 id 类型。
  const items = options.map((o) => ({ value: o.id, label: o.label }));

  return (
    <BaseCombobox.Root<string | number>
      items={items}
      // 受控 value：Base UI value 是 item.value（即原 id）；null=未选。
      value={value ?? null}
      onValueChange={(next) => {
        // next 是 item.value（number|string）或 null。null→undefined。
        onChange(next ?? undefined);
      }}
    >
      <div className={cn('relative', className)}>
        <div className="relative">
          <BaseCombobox.Input
            className="flex h-9 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            placeholder={placeholder || ''}
          />
          {value != null && (
            <button
              type="button"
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
        <BaseCombobox.Portal container={portalRef}>
          <BaseCombobox.Positioner className="relative z-50">
            <BaseCombobox.Popup
              className="max-h-96 min-w-[8rem] overflow-hidden rounded-md border border-border bg-popover text-popover-foreground shadow-md"
            >
              <BaseCombobox.List>
                {(item: { value: number | string; label: string }) => (
                  <BaseCombobox.Item
                    key={String(item.value)}
                    value={item.value}
                    className="relative flex w-full cursor-default select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm outline-none hover:bg-accent hover:text-accent-foreground data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground"
                  >
                    <span>{item.label}</span>
                  </BaseCombobox.Item>
                )}
              </BaseCombobox.List>
              <BaseCombobox.Empty className="relative flex w-full select-none items-center rounded-sm py-1.5 pl-8 pr-2 text-sm text-muted-foreground">
                <span>无匹配项</span>
              </BaseCombobox.Empty>
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      </div>
    </BaseCombobox.Root>
  );
}

export default SearchableSelect;
