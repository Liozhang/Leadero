"use client";

/**
 * tooltip.tsx — shadcn/ui Tooltip（官方 v4 形态，Base UI 底座）。
 *
 * 官方视觉类串（bg-foreground / px-3 py-1.5 / text-xs / text-balance / 箭头
 * rotate-45 圆角块）逐字对齐；动画用 Base UI 的 data-starting/ending-style
 * 过渡（官方的 tw-animate-css 类不在依赖内，等价实现）。
 *
 * Portal 不传 container——让 Base UI 回退到 document.body。传 RefObject 在
 * 首次渲染时 ref.current 为 null，floating-ui 的 tabbable 扫描会
 * getComputedStyle(null) 崩溃。Tooltip 只是文字提示，portal 到 body 不影响
 * 功能（bg-foreground/text-background 是通用色）。
 *
 * @module react/components/ui/tooltip
 */

import { Tooltip as TooltipPrimitive } from "@base-ui/react/tooltip";

import { cn } from "@/lib/utils";

function TooltipProvider({
  delay = 0,
  ...props
}: TooltipPrimitive.Provider.Props) {
  return (
    <TooltipPrimitive.Provider
      data-slot="tooltip-provider"
      delay={delay}
      {...props}
    />
  );
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
  return <TooltipPrimitive.Root data-slot="tooltip" {...props} />;
}

function TooltipTrigger({ ...props }: TooltipPrimitive.Trigger.Props) {
  return <TooltipPrimitive.Trigger data-slot="tooltip-trigger" {...props} />;
}

function TooltipContent({
  className,
  side = "top",
  sideOffset = 4,
  align = "center",
  alignOffset = 0,
  children,
  ...props
}: TooltipPrimitive.Popup.Props &
  Pick<
    TooltipPrimitive.Positioner.Props,
    "align" | "alignOffset" | "side" | "sideOffset"
  >) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Positioner
        align={align}
        alignOffset={alignOffset}
        side={side}
        sideOffset={sideOffset}
        className="isolate z-tooltip"
      >
        <TooltipPrimitive.Popup
          data-slot="tooltip-content"
          className={cn(
            "z-tooltip w-fit max-w-xs rounded-md bg-foreground px-3 py-1.5 text-xs text-balance text-background",
            "origin-(--transform-origin) transition-[transform,opacity] duration-150 motion-reduce:transition-none",
            "data-[ending-style]:scale-95 data-[ending-style]:opacity-0 data-[starting-style]:scale-95 data-[starting-style]:opacity-0",
            className,
          )}
          {...props}
        >
          {children}
          <TooltipPrimitive.Arrow className="z-tooltip size-2.5 rotate-45 rounded-[2px] bg-foreground fill-foreground data-[side=bottom]:top-1 data-[side=left]:top-1/2! data-[side=left]:-right-1 data-[side=left]:-translate-y-1/2 data-[side=right]:top-1/2! data-[side=right]:-left-1 data-[side=right]:-translate-y-1/2 data-[side=top]:-bottom-2.5" />
        </TooltipPrimitive.Popup>
      </TooltipPrimitive.Positioner>
    </TooltipPrimitive.Portal>
  );
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider };
