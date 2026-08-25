/**
 * dropdown-menu.tsx — shadcn/ui Dropdown Menu 官方形态（Base UI Menu 底座，
 * 保留 leadero 声明式 MenuDropdown API）。
 *
 * 表面类串对齐 v4.shadcn.com 注册表（bg-popover / rounded-md / p-1 / shadow-md；
 * 官方 focus: 状态翻译为 Base UI 的 data-[highlighted]）。Portal 经 useReuiPortal
 * 注入 `.leadero-root` 作用域。
 *
 * leadero 声明式 API（消费点冻结）：
 *   <MenuDropdown trigger={<Button>更多</Button>} items={[
 *     { label: "复制", onClick: copy },
 *     { label: "删除", onClick: del, danger: true },
 *   ]} />
 *
 * Base UI 自带：键盘导航（ArrowUp/Down/Enter/Escape）、focus trap、
 * 点击外部关闭、restore focus 到 trigger。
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
            className="z-dropdown min-w-[180px] overflow-x-hidden overflow-y-auto rounded-[var(--radius-btn)] border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-md)] outline-none"
          >
            {items.map((item, index) => (
              <MenuPrimitive.Item
                key={index}
                onClick={item.onClick}
                disabled={item.disabled}
                data-slot="dropdown-menu-item"
                className={cn(
                  "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-[length:var(--text-control)] outline-hidden data-[highlighted]:bg-accent data-[highlighted]:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
                  item.danger &&
                    "text-destructive data-[highlighted]:bg-destructive/10 data-[highlighted]:text-destructive",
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
