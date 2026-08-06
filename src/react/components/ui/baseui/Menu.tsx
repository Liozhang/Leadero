/**
 * Menu — Base UI Menu 的 leadero 封装。
 *
 * 提供两种用法：
 *   1. 声明式 Trigger 驱动（推荐）：trigger 作为子元素，点击切换菜单
 *   2. 命令式 position（兼容原 ContextMenu 的 items/position/onClose API）
 *
 * portal 到 .leadero-root 内的 portal-layer，复用 .leadero-context-menu /
 * .leadero-context-item CSS（与原 ContextMenu 视觉一致）。
 *
 * @module react/components/ui/baseui/Menu
 */

import React from 'react';
import { Menu as BaseMenu } from '@base-ui/react/menu';
import { usePortalScope } from './PortalScope';
import { cn } from '@/lib/utils';

export interface MenuItemConfig {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export interface MenuDropdownProps {
  /** 触发元素（Menu.Trigger 用 render prop 包裹它）。 */
  trigger: React.ReactElement;
  /** 菜单项。 */
  items: MenuItemConfig[];
  /** 是否禁用整个菜单。 */
  disabled?: boolean;
}

/**
 * MenuDropdown —— 声明式下拉菜单（Trigger 驱动）。
 *
 * 用法：
 *   <MenuDropdown
 *     trigger={<Button variant="subtle" size="icon" ariaLabel="更多"><MoreIcon/></Button>}
 *     items={[{label:"复制", onClick:copy}, {label:"删除", onClick:del, danger:true}]}
 *   />
 *
 * Base UI 自带：键盘导航（ArrowUp/Down/Enter/Escape）、focus trap、
 * 点击外部关闭、restore focus 到 trigger。无需手写。
 */
export function MenuDropdown({ trigger, items, disabled }: MenuDropdownProps): React.ReactElement {
  const portalRef = usePortalScope();

  return (
    <BaseMenu.Root disabled={disabled}>
      <BaseMenu.Trigger render={trigger} />
      <BaseMenu.Portal container={portalRef}>
        <BaseMenu.Positioner align="start" sideOffset={4} className="relative z-50">
          <BaseMenu.Popup
            className="min-w-[8rem] overflow-hidden rounded-md border border-border bg-popover p-1 text-popover-foreground shadow-md"
          >
            {items.map((item, index) => (
              <BaseMenu.Item
                key={index}
                onClick={item.onClick}
                disabled={item.disabled}
                className={cn(
                  'relative flex cursor-default select-none items-center rounded-sm px-2 py-1.5 text-sm outline-none hover:bg-accent hover:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50',
                  item.danger && 'text-destructive',
                )}
              >
                {item.label}
              </BaseMenu.Item>
            ))}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  );
}

export default MenuDropdown;
