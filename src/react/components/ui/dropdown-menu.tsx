/**
 * dropdown-menu.tsx — shadcn Base UI Menu（保留 leadero 声明式 MenuDropdown API）。
 *
 * 基于 @base-ui/react/menu，对外提供与旧 baseui/Menu 的 MenuDropdown 完全一致的
 * 声明式 API（trigger + items[]）——消费点迁移仅需改 import 路径。内部用
 * Base UI Menu 复合结构 + cn-menubar-* 类（Base UI Menu 与 Menubar 共享样式）。
 *
 * 旧 baseui/Menu MenuDropdown 用法：
 *   <MenuDropdown trigger={<Button>更多</Button>} items={[
 *     { label: "复制", onClick: copy },
 *     { label: "删除", onClick: del, danger: true },
 *   ]} />
 * 本组件用法（相同）：
 *   <MenuDropdown trigger={<Button>更多</Button>} items={[...]} />
 *
 * Base UI 自带：键盘导航（ArrowUp/Down/Enter/Escape）、focus trap、
 * 点击外部关闭、restore focus 到 trigger。无需手写。
 *
 * @module react/components/ui/dropdown-menu
 */

import * as React from "react";
import { Menu as MenuPrimitive } from "@base-ui/react/menu";

import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";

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

function MenuDropdown({
  trigger,
  items,
  disabled,
}: MenuDropdownProps): React.ReactElement {
  const portalContainer = useReuiPortal();

  return (
    <MenuPrimitive.Root disabled={disabled}>
      <MenuPrimitive.Trigger render={trigger} />
      <MenuPrimitive.Portal container={portalContainer?.current ?? undefined}>
        <MenuPrimitive.Positioner
          data-slot="dropdown-menu-positioner"
          align="start"
          sideOffset={4}
          className="relative z-dropdown"
        >
          <MenuPrimitive.Popup
            data-slot="dropdown-menu-content"
            className="cn-menubar-content cn-menubar-content-logical min-w-[8rem] overflow-hidden border border-border p-1"
          >
            {items.map((item, index) => (
              <MenuPrimitive.Item
                key={index}
                onClick={item.onClick}
                disabled={item.disabled}
                data-slot="dropdown-menu-item"
                className={cn(
                  "cn-menubar-item cn-menubar-item-aria relative flex cursor-default select-none items-center rounded-md px-2 py-1.5 text-sm outline-none data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                  item.danger && "text-destructive",
                )}
              >
                {item.label}
              </MenuPrimitive.Item>
            ))}
          </MenuPrimitive.Popup>
        </MenuPrimitive.Positioner>
      </MenuPrimitive.Portal>
    </MenuPrimitive.Root>
  );
}

export { MenuDropdown };
