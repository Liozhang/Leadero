/**
 * toggle-group.tsx — shadcn/ui ToggleGroup（官方 v4 形态，Base UI 底座）。
 *
 * ToggleGroup 来自 @base-ui/react/toggle-group。受控 API：value 为 string[]
 * （multiple=false 时长度为 0 或 1），onValueChange 接收数组。
 *
 * ToggleGroupItem 是无状态样式组件：由消费者通过 `value === currentValue`
 * 决定选中态，不依赖 Base UI context（useToggleGroupContext 未导出）。
 *
 * @module react/components/ui/toggle-group
 */

import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { cn } from "@/lib/utils";

const ToggleGroup = React.forwardRef<
  HTMLDivElement,
  React.ComponentProps<typeof ToggleGroupPrimitive>
>(({ className, ...props }, ref) => (
  <ToggleGroupPrimitive
    ref={ref}
    data-slot="toggle-group"
    className={cn(
      "group inline-flex h-9 items-center justify-center rounded-md border bg-muted p-1 text-muted-foreground",
      className,
    )}
    {...props}
  />
));
ToggleGroup.displayName = "ToggleGroup";

interface ToggleGroupItemProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  value: string;
  isSelected?: boolean;
}

const ToggleGroupItem = React.forwardRef<HTMLButtonElement, ToggleGroupItemProps>(
  ({ value, children, className, disabled, isSelected, ...props }, ref) => {
    return (
      <button
        ref={ref}
        type="button"
        data-slot="toggle-group-item"
        aria-pressed={isSelected}
        disabled={disabled}
        className={cn(
          "inline-flex items-center justify-center whitespace-nowrap rounded-sm px-3 py-1 text-sm font-medium transition-all",
          "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
          "disabled:pointer-events-none disabled:opacity-50",
          isSelected
            ? "bg-background text-foreground shadow-sm"
            : "hover:bg-muted hover:text-foreground",
          className,
        )}
        onClick={(e) => {
          props.onClick?.(e);
        }}
        {...props}
      >
        {children}
      </button>
    );
  },
);
ToggleGroupItem.displayName = "ToggleGroupItem";

export { ToggleGroup, ToggleGroupItem };
export default ToggleGroup;
