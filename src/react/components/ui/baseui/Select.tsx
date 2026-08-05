/**
 * Select — Base UI Select 的 leadero 封装，替代原生 <select>。
 *
 * 用于小型/静态枚举列表（不可搜索）。原 leadero 在 14 处用原生 <select>，
 * 本封装提供受控 API（value/onChange/options），className 透传到 Trigger，
 * 保持现有视觉（.leadero-form-select / .hub-settings-form-select 等）。
 *
 * 与原生 <select> 的差异：
 *   - 值类型保持 string（与原生一致），onChange 仍是 (value: string) => void
 *   - portal 到 .leadero-root 内的 portal-layer（避免脱离 scope）
 *   - 完整 WAI-ARIA listbox 模式 + 键盘导航（Base UI 内置）
 *
 * @module react/components/ui/baseui/Select
 */

import React from 'react';
import { Select as BaseSelect } from '@base-ui/react/select';
import { usePortalScope } from './PortalScope';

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

/**
 * Select —— 原生 <select> 的替代品（Base UI Select 封装）。
 *
 * 用法（替换原生 select）：
 *   // 原：
 *   <select value={v} onChange={e=>set(e.target.value)} className="leadero-form-select">
 *     <option value="a">A</option>
 *   </select>
 *   // 迁移后：
 *   <Select options={[{value:"a",label:"A"}]} value={v} onChange={set}
 *     className="leadero-form-select" />
 */
export function Select({
  options,
  value,
  onChange,
  className,
  ariaLabel,
  disabled,
  placeholder,
}: SelectProps): React.ReactElement {
  const portalRef = usePortalScope();

  return (
    <BaseSelect.Root
      items={options}
      value={value || null}
      onValueChange={(next) => {
        // null=未选（清空）；转回空字符串与原生 select 行为一致。
        onChange((next as string) ?? '');
      }}
      disabled={disabled}
    >
      <BaseSelect.Trigger className={className} aria-label={ariaLabel}>
        <BaseSelect.Value>
          {/* 显示当前选中项的 label；Base UI 会从 items 自动解析。
              null/未选时返回占位符（避免 Trigger 空白）。 */}
          {(val: string | null) => {
            if (val == null || val === '') return placeholder || '';
            const opt = options.find((o) => o.value === val);
            return opt?.label ?? val;
          }}
        </BaseSelect.Value>
      </BaseSelect.Trigger>
      <BaseSelect.Portal container={portalRef}>
        <BaseSelect.Positioner sideOffset={4} className="leadero-select-positioner">
          <BaseSelect.Popup className="leadero-select-popup">
            <BaseSelect.List className="leadero-select-list">
              {options.map((opt) => (
                <BaseSelect.Item
                  key={opt.value}
                  value={opt.value}
                  className="leadero-select-option"
                >
                  <BaseSelect.ItemText>{opt.label}</BaseSelect.ItemText>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  );
}

export default Select;
