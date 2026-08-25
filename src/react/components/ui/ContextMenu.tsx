/**
 * ContextMenu — 轻量右键菜单。
 *
 * 项目里唯一现成的浮层菜单 MenuDropdown 是点击触发的 Base UI Menu，
 * 没有 contextmenu 变体；这里自包含实现：position: fixed 定位在光标处
 * （推荐面板祖先无 transform，fixed 可直接逃逸 overflow 裁剪，无需 portal），
 * 表面类串对齐官方 v4 dropdown 形态（与 dropdown-menu.tsx 一致）。
 *
 * 点击外部 / Escape / 选中项后关闭（不做键盘上下导航，菜单通常只有 1-2 项）。
 *
 * @module react/components/ui/ContextMenu
 */

import * as React from "react";

import { cn } from "@/lib/utils";

export interface ContextMenuItem {
  label: string;
  onClick: () => void;
  danger?: boolean;
  disabled?: boolean;
}

export interface ContextMenuProps {
  /** 屏幕坐标（clientX / clientY） */
  x: number;
  y: number;
  items: ContextMenuItem[];
  onClose: () => void;
}

export function ContextMenu({
  x,
  y,
  items,
  onClose,
}: ContextMenuProps): React.ReactElement | null {
  const menuRef = React.useRef<HTMLDivElement>(null);

  // Clamp so the menu stays inside the viewport
  const [pos, setPos] = React.useState({ left: x, top: y });
  React.useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    setPos({
      left: Math.min(x, window.innerWidth - rect.width - 8),
      top: Math.min(y, window.innerHeight - rect.height - 8),
    });
  }, [x, y]);

  // Close on outside click / Escape
  React.useEffect(() => {
    function onPointerDown(e: MouseEvent) {
      if (!menuRef.current?.contains(e.target as Node)) onClose();
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  return (
    <div
      ref={menuRef}
      data-slot="context-menu"
      className="fixed z-dropdown"
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={(e) => e.preventDefault()}
    >
      <div
        data-slot="context-menu-content"
        className="z-dropdown min-w-[180px] overflow-x-hidden overflow-y-auto rounded-[var(--radius-btn)] border bg-popover p-1 text-popover-foreground shadow-[var(--shadow-md)] outline-none"
      >
        {items.map((item, index) => (
          <div
            key={index}
            data-slot="context-menu-item"
            role="menuitem"
            tabIndex={item.disabled ? -1 : 0}
            onClick={() => {
              if (item.disabled) return;
              item.onClick();
              onClose();
            }}
            className={cn(
              "relative flex cursor-default select-none items-center gap-2 rounded-sm px-2 py-1.5 text-[length:var(--text-control)] outline-hidden focus-visible:bg-accent focus-visible:text-accent-foreground data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
              item.danger &&
                "text-destructive focus-visible:bg-destructive/10 focus-visible:text-destructive",
            )}
            data-disabled={item.disabled ? "" : undefined}
            aria-disabled={item.disabled || undefined}
          >
            {item.label}
          </div>
        ))}
      </div>
    </div>
  );
}
