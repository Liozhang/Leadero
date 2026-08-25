/**
 * toggle-group.tsx — shadcn/ui ToggleGroup（官方 v4 形态，Base UI 底座）+ filter variant.
 *
 * ToggleGroup 来自 @base-ui/react/toggle-group。受控 API：value 为 string[]
 * （multiple=false 时长度为 0 或 1），onValueChange 接收数组。
 *
 * ToggleGroupItem 以 @base-ui/react/toggle 的 Toggle 为根：点击经
 * ToggleGroupContext.setGroupValue 上报，onValueChange 由此触发；aria-pressed
 * 与 group disabled 由 context 自动下发（context 从
 * @base-ui/react/toggle-group/ToggleGroupContext 子路径导出）。
 *
 * filter variant：用于 GraphFilterDialog 等筛选场景，紧凑圆角 + 边框容器，
 * 选中态 brand 填充。CSS 规则在 leadero-hub.css [data-variant="filter"]。
 *
 * @module react/components/ui/toggle-group
 */

import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { Toggle } from "@base-ui/react/toggle";
import { cn } from "@/lib/utils";

const ToggleGroup = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<typeof ToggleGroupPrimitive> & {
    /** 视觉变体：filter = 紧凑筛选按钮组（分段控件风格） */
    variant?: "default" | "filter";
  }
>(({ className, variant = "default", ...props }, ref) => {
  const variantAttrs =
    variant === "filter" ? { "data-variant": "filter" as const } : {};
  return (
    <ToggleGroupPrimitive
      ref={ref}
      data-slot="toggle-group"
      {...variantAttrs}
      className={cn(
        "group inline-flex h-9 items-center justify-center rounded-md border bg-muted p-1 text-muted-foreground",
        className,
      )}
      {...props}
    />
  );
});
ToggleGroup.displayName = "ToggleGroup";

interface ToggleGroupItemProps extends Omit<
  React.ComponentProps<typeof Toggle>,
  "value" | "onPressedChange" | "onClick"
> {
  value: string;
  /** @deprecated 选中视觉已由 Base UI 的 data-pressed 属性单源驱动
   *  （v1.53 2026-08-24 审计：isSelected 冗余——受控组的 value 经 context
   *  下发即决定 pressed，再手传一份是双轨状态）。仅为未迁移调用点保留，
   *  新代码勿传。 */
  isSelected?: boolean;
  /** 可选圆点指示器颜色（CSS var 或 hex），用于知识类型/层级等带色彩语义的筛选。 */
  dotColor?: string;
}

const ToggleGroupItem = React.forwardRef<
  HTMLButtonElement,
  ToggleGroupItemProps
>(
  (
    { value, children, className, disabled, isSelected, dotColor, ...props },
    ref,
  ) => {
    // v1.53 2026-08-24：长标签防御——文本裹 truncate span（配合 filter 变体的
    // max-width 走 ellipsis），字符串子节点自动补 hover title 揭示全文。
    const autoTitle =
      typeof children === "string" && props.title === undefined
        ? children
        : undefined;
    return (
      <Toggle
        ref={ref}
        value={value}
        data-slot="toggle-group-item"
        disabled={disabled}
        className={cn(
          "inline-flex items-center justify-center gap-[var(--space-1-5)] whitespace-nowrap rounded-[var(--radius-btn)] px-3 py-1 text-sm font-medium transition-all",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "disabled:pointer-events-none disabled:opacity-50",
          "data-pressed:bg-background data-pressed:text-foreground hover:data-pressed:bg-background",
          isSelected ? "bg-background text-foreground" : "hover:bg-muted hover:text-foreground",
          className,
        )}
        {...props}
        title={autoTitle}
      >
        {dotColor && (
          <span
            className="size-[var(--hub-dot-size)] rounded-full shrink-0"
            style={{ backgroundColor: dotColor }}
          />
        )}
        <span className="truncate">{children}</span>
      </Toggle>
    );
  },
);
ToggleGroupItem.displayName = "ToggleGroupItem";

export { ToggleGroup, ToggleGroupItem };
export default ToggleGroup;
