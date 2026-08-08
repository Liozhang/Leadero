/**
 * SearchableSelect — re-export 自 ui/combobox（Base UI Combobox inline 模式）。
 *
 * 由原 baseui/Combobox 迁移到 ui/combobox.tsx，对外 API（options/value/
 * onChange/placeholder/className）完全不变，消费端无需改动。
 *
 * @module react/components/ui/SearchableSelect
 */

export { SearchableSelect } from './combobox';
export { SearchableSelect as default } from './combobox';
