/**
 * toggle-group.tsx — shadcn/ui ToggleGroup（官方 v4 形态，Base UI 底座）。
 *
 * ToggleGroup 来自 @base-ui/react/toggle-group。受控 API：value 为 string[]
 * （multiple=false 时长度为 0 或 1），onValueChange 接收数组。
 *
 * ToggleGroupItem 以 @base-ui/react/toggle 的 Toggle 为根：点击经
 * ToggleGroupContext.setGroupValue 上报，onValueChange 由此触发；aria-pressed
 * 与 group disabled 由 context 自动下发（context 从
 * @base-ui/react/toggle-group/ToggleGroupContext 子路径导出）。
 *
 * @module react/components/ui/toggle-group
 */

import * as React from "react";
import { ToggleGroup as ToggleGroupPrimitive } from "@base-ui/react/toggle-group";
import { Toggle } from "@base-ui/react/toggle";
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

interface ToggleGroupItemProps
  extends Omit<
    React.ComponentProps<typeof Toggle>,
    "value" | "onPressedChange" | "onClick"
  > {
  value: string;
  /** 仅用于选中态样式的提示；真正的选中状态来自 group value 经 context 下发。 */
  isSelected?: boolean;
}

const ToggleGroupItem = React.forwardRef<HTMLButtonElement, ToggleGroupItemProps>(
  ({ value, children, className, disabled, isSelected, ...props }, ref) => {
    return (
      <Toggle
        ref={ref}
        value={value}
        data-slot="toggle-group-item"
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
        {...props}
      >
        {children}
      </Toggle>
    );
  },
);
ToggleGroupItem.displayName = "ToggleGroupItem";

export { ToggleGroup, ToggleGroupItem };
export default ToggleGroup;
