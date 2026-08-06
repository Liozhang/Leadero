/**
 * Tooltip — Base UI Tooltip 的 leadero 封装。
 *
 * 替代散落各处的原生 title= 属性和 Button 的 data-tooltip（仅视觉、不在
 * a11y 树）。Base UI Tooltip 提供完整的 hover/focus 触发 + WAI-ARIA
 * tooltip 模式（role="tooltip" + aria-describedby + 键盘焦点触发）。
 *
 * Portal 到 .leadero-root 内的 portal-layer（与其他浮层一致），复用
 * .leadero-tooltip CSS（视觉与原 Button data-tooltip 一致）。
 *
 * 用法：
 *   <Tooltip content="删除此项">
 *     <Button variant="ghost" size="icon" ariaLabel="删除"><TrashIcon /></Button>
 *   </Tooltip>
 *
 *   // 任意元素作为 trigger（Tooltip.Trigger 用 render prop 透传）
 *   <Tooltip content="提示文字">
 *     <span className="my-trigger">悬停我</span>
 *   </Tooltip>
 *
 * @module react/components/ui/baseui/Tooltip
 */

import React from 'react';
import { Tooltip as BaseTooltip } from '@base-ui/react/tooltip';
import { usePortalScope } from './PortalScope';
import { cn } from '@/lib/utils';

export interface TooltipProps {
  /** 提示文字（或 ReactNode，支持图标+文字组合）。 */
  content: React.ReactNode;
  /** 触发元素（Tooltip.Trigger 用 render prop 包裹它）。 */
  children: React.ReactElement;
  /** 是否禁用（不渲染 Tooltip，直接返回 children）。 */
  disabled?: boolean;
}

/**
 * Tooltip —— hover/focus 触发的提示浮层。
 *
 * Trigger 用 Base UI 的 render prop：把 children 作为底层元素，Tooltip
 * 透传 ref 和事件处理器到它。这样 children 可以是 Button、span、icon 等
 * 任意元素，无需改其 API。
 *
 * 延迟由 Base UI 默认值控制（约 600ms 打开、300ms 关闭）；如需全局调整，
 * 在树顶包 <Tooltip.Provider delay={...}>。
 */
export function Tooltip({ content, children, disabled }: TooltipProps): React.ReactElement {
  const portalRef = usePortalScope();

  if (disabled) return children;

  return (
    <BaseTooltip.Root>
      <BaseTooltip.Trigger render={children} />
      <BaseTooltip.Portal container={portalRef}>
        <BaseTooltip.Positioner sideOffset={6} className="relative z-50">
          <BaseTooltip.Popup
            className={cn(
              'z-50 overflow-hidden rounded-md bg-primary px-3 py-1.5 text-xs text-primary-foreground shadow-md',
            )}
          >
            {content}
          </BaseTooltip.Popup>
        </BaseTooltip.Positioner>
      </BaseTooltip.Portal>
    </BaseTooltip.Root>
  );
}

export default Tooltip;
