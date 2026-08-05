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
      <div className={`searchable-select${className ? ` ${className}` : ''}`}>
        <div className="searchable-select-input-row">
          <BaseCombobox.Input
            className="searchable-select-input"
            placeholder={placeholder || ''}
          />
          {value != null && (
            <button
              type="button"
              className="searchable-select-clear"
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
          <BaseCombobox.Positioner className="leadero-select-positioner">
            <BaseCombobox.Popup className="leadero-select-popup">
              <BaseCombobox.List className="leadero-select-list">
                {(item: { value: number | string; label: string }) => (
                  <BaseCombobox.Item
                    key={String(item.value)}
                    value={item.value}
                    className="searchable-select-option"
                  >
                    <span className="searchable-select-option-label">{item.label}</span>
                  </BaseCombobox.Item>
                )}
              </BaseCombobox.List>
              <BaseCombobox.Empty className="searchable-select-empty">
                <div className="searchable-select-option">
                  <span className="searchable-select-option-label">无匹配项</span>
                </div>
              </BaseCombobox.Empty>
            </BaseCombobox.Popup>
          </BaseCombobox.Positioner>
        </BaseCombobox.Portal>
      </div>
    </BaseCombobox.Root>
  );
}

export default SearchableSelect;
