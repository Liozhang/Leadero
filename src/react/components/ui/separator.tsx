"use client";

/**
 * separator.tsx — shadcn/ui Separator（官方 v4 形态，Base UI 底座）。
 *
 * Base UI Separator 渲染 data-orientation 属性，官方 v4 的
 * data-[orientation=*] 选择器语法直接生效。
 *
 * @module react/components/ui/separator
 */

import { Separator as SeparatorPrimitive } from "@base-ui/react/separator";

import { cn } from "@/lib/utils";

function Separator({
  className,
  orientation = "horizontal",
  ...props
}: SeparatorPrimitive.Props) {
  return (
    <SeparatorPrimitive
      data-slot="separator"
      orientation={orientation}
      className={cn(
        "shrink-0 bg-border data-[orientation=horizontal]:h-px data-[orientation=horizontal]:w-full data-[orientation=vertical]:h-full data-[orientation=vertical]:w-px",
        className,
      )}
      {...props}
    />
  );
}

export { Separator };
