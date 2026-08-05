/**
 * Base UI 封装层 barrel export。
 *
 * 所有 Base UI 组件必须经过此目录的封装，消费端只从 `../baseui` 或
 * `../ui`（barrel 合并后）import，不直接 import `@base-ui/react/*`。
 *
 * 封装职责：
 *   - 注入 portal container（从 PortalScopeContext 读，指向 .leadero-root
 *     内的专用容器，避免浮层脱离 scope）
 *   - 映射 leadero className（保持现有视觉类名）
 *   - 暴露与现有组件一致的 API（最小化消费端改动）
 *
 * @module react/components/ui/baseui
 */

export { PortalScopeRoot, usePortalScope, type PortalContainerRef } from './PortalScope';
export { Dialog, type DialogProps } from './Dialog';
export { ToastProvider, useToast, type ToastTone, type ToastOptions } from './Toast';
export { Tooltip, type TooltipProps } from './Tooltip';
export { Select, type SelectProps, type SelectOption } from './Select';
export { SearchableSelect } from './Combobox';
export { Checkbox, type CheckboxProps } from './Checkbox';
export { Slider, type SliderProps } from './Slider';
export { NumberField, type NumberFieldProps } from './NumberField';
export { Collapsible, type CollapsibleProps } from './Collapsible';
