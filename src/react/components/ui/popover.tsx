/**
 * popover.tsx — shadcn Popover（Base UI Popover）。
 *
 * 基于 @base-ui/react/popover，用 cn-popover-* 类 + useReuiPortal。
 * 复合组件结构（Popover + PopoverTrigger + PopoverContent）。
 *
 * @module react/components/ui/popover
 */

import * as React from "react";
import { Popover as PopoverPrimitive } from "@base-ui/react/popover";
import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";

function Popover({ ...props }: React.ComponentProps<typeof PopoverPrimitive.Root>) {
  return <PopoverPrimitive.Root data-slot="popover" {...props} />;
}

function PopoverTrigger({
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Trigger>) {
  return <PopoverPrimitive.Trigger data-slot="popover-trigger" {...props} />;
}

function PopoverContent({
  className,
  children,
  ...props
}: React.ComponentProps<typeof PopoverPrimitive.Popup>) {
  const portalContainer = useReuiPortal();
  return (
    <PopoverPrimitive.Portal container={portalContainer?.current ?? undefined}>
      <PopoverPrimitive.Positioner
        data-slot="popover-positioner"
        sideOffset={4}
        className="relative z-dropdown"
      >
        <PopoverPrimitive.Popup
          data-slot="popover-content"
          className={cn(
            "cn-popover-content cn-popover-content-logical max-w-sm rounded-lg border border-border p-3 text-sm shadow-md outline-none",
            className,
          )}
          {...props}
        >
          {children}
        </PopoverPrimitive.Popup>
      </PopoverPrimitive.Positioner>
    </PopoverPrimitive.Portal>
  );
}

export { Popover, PopoverTrigger, PopoverContent };
export default Popover;
