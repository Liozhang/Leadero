/**
 * SearchableSelect — re-export 自 baseui 封装（Base UI Combobox inline 模式）。
 *
 * 原手写实现已迁移到 Base UI，对外 API（options/value/onChange/placeholder/
 * className）完全不变，2 个消费端无需改动。
 *
 * @module react/components/ui/SearchableSelect
 */

import { SearchableSelect } from './baseui/Combobox';

export { SearchableSelect };
export default SearchableSelect;
