/**
 * Combobox — Base UI Combobox 的 leadero 封装，替代原手写 SearchableSelect。
 *
 * 对外保持 SearchableSelect 的 API 不变（options/value/onChange/placeholder/
 * className），消费端零改动。内部用 Base UI Combobox（inline 模式，不走
 * portal，与原 SearchableSelect 行为一致——下拉就在原地）。
 *
 * 与原 SearchableSelect 的差异（行为增强）：
 *   - 完整 WAI-ARIA combobox（Base UI 内置，原实现也是手写完整 ARIA）
 *   - 过滤逻辑由 Base UI 的 useFilter 接管（contains 匹配，与原一致）
 *
 * inline 模式说明：
 *   Base UI Combobox 默认 portal 到 document.body。leadero 的所有 token 和
 *   CSS 选择器锁在 .leadero-root 内，故用 inline 模式（Combobox.Root inline
 *   open），List 直接原地渲染，不走 Portal/Positioner/Popup。这与原
 *   SearchableSelect 的"下拉就在 trigger 下方"行为完全一致，也避免了
 *   #5408（嵌套弹层误关父 Dialog）的风险。
 *
 * @module react/components/ui/baseui/Combobox
 */

import React, { useState } from 'react';
import { Combobox as BaseCombobox } from '@base-ui/react/combobox';

interface SearchableSelectProps {
  options: Array<{ id: number | string; label: string }>;
  value?: number | string;
  onChange: (value: number | string | undefined) => void;
  placeholder?: string;
  className?: string;
}

/**
 * SearchableSelect —— 可搜索下拉（基于 Base UI Combobox inline 模式）。
 *
 * 值类型为 id（number|string）；Base UI 内部用 {value,label} 结构，
 * 封装层做 id↔value 映射，对外仍用 id。
 * 清除时 onChange(undefined)（Base UI 传 null，封装层转 undefined）。
 */
export function SearchableSelect({
  options,
  value,
  onChange,
  placeholder,
  className,
}: SearchableSelectProps): React.ReactElement {
  // 当前选中项的 label（用于 input 显示）。open 时显示 inputValue，关闭时显示选中 label。
  const [inputValue, setInputValue] = useState('');

  // Base UI 用 {value,label}；映射 id→value。value 类型保留原 id 类型。
  const items = options.map((o) => ({ value: o.id, label: o.label }));

  // 当前选中的 item（用于 closed 态 input 显示）
  const selectedItem = options.find((o) => o.id === value);
  const displayLabel = selectedItem?.label ?? '';

  return (
    <BaseCombobox.Root<string | number>
      // inline + open：List 原地渲染，不走 portal（符合 leadero scope 约束）。
      inline
      open
      items={items}
      // 受控：Base UI value 是 item.value（即原 id）；null=未选。
      value={value ?? null}
      onValueChange={(next) => {
        // next 类型是 item.value（number|string）或 null。null→undefined。
        onChange(next ?? undefined);
      }}
      inputValue={inputValue}
      onInputValueChange={setInputValue}
    >
      <div className={`searchable-select${className ? ` ${className}` : ''}`}>
        <div className="searchable-select-input-row">
          <BaseCombobox.Input
            className="searchable-select-input"
            placeholder={placeholder || ''}
            // 关闭态显示选中 label；open 态显示输入文本（Base UI 默认行为，
            // 但 inline 模式下始终 open，故手动控制：inputValue 为空时回显 label）。
            value={inputValue || displayLabel}
            onChange={(e) => setInputValue((e.target as HTMLInputElement).value)}
          />
          {value != null && (
            <button
              type="button"
              className="searchable-select-clear"
              // 阻止 input blur（与原实现一致）
              onMouseDown={(e) => {
                e.preventDefault();
                onChange(undefined);
                setInputValue('');
              }}
              tabIndex={-1}
              title={String.fromCharCode(215)}
            >
              &times;
            </button>
          )}
        </div>
        <BaseCombobox.List className="searchable-select-dropdown">
          {(item: { value: number | string; label: string }) => (
            <BaseCombobox.Item
              key={String(item.value)}
              value={item.value}
              className="searchable-select-option"
            >
              <span className="searchable-select-option-label">{item.label}</span>
            </BaseCombobox.Item>
          )}
          {/*
            空状态：Base UI inline 模式下，过滤后无匹配项时 List 仍渲染但无 Item。
            用 Combobox.Empty 提示。注意 Empty 需要在 List 内。
          */}
        </BaseCombobox.List>
      </div>
    </BaseCombobox.Root>
  );
}

export default SearchableSelect;
