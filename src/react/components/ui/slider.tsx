/**
 * slider.tsx — shadcn Base UI Slider（保留 leadero 受控单值 API）。
 *
 * 基于 @base-ui/react/slider，对外提供受控单值 API
 * （value: number / onChange: (v: number) => void），与旧 baseui/Slider
 * 完全一致——消费点迁移仅需改 import 路径。
 *
 * 旧 baseui/Slider 用法：
 *   <Slider min={0} max={100} step={5} value={v} onChange={setV} />
 * 本组件用法（相同）：
 *   <Slider min={0} max={100} step={5} value={v} onChange={setV} />
 *
 * 视觉：直接用 Tailwind 工具类（与旧 baseui/Slider 一致，未用 cn-slider-*，
 * 因 Base UI Slider 的 Track>Indicator+Thumb 结构与 shadcn Range 语义不同）。
 *
 * @module react/components/ui/slider
 */

import * as React from "react";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { cn } from "@/lib/utils";

export interface SliderProps {
  /** 当前值（单值）。 */
  value: number;
  /** 值变化回调，直接收 number。 */
  onChange: (value: number) => void;
  /** 最小值。 */
  min: number;
  /** 最大值。 */
  max: number;
  /** 步进（默认 1）。 */
  step?: number;
  /** 禁用。 */
  disabled?: boolean;
  /** className 透传到 Root，与 Tailwind 基线类合并。 */
  className?: string;
  /** aria-label（滑块的可访问名，强烈建议提供）。 */
  ariaLabel?: string;
}

function Slider({
  value,
  onChange,
  min,
  max,
  step,
  disabled = false,
  className,
  ariaLabel,
}: SliderProps): React.ReactElement {
  return (
    <SliderPrimitive.Root
      data-slot="slider"
      value={value}
      onValueChange={(next) => onChange(next)}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      className={cn(
        "relative flex w-full touch-none select-none items-center",
        className,
      )}
      aria-label={ariaLabel}
    >
      <SliderPrimitive.Control className="relative flex w-full touch-none select-none items-center">
        <SliderPrimitive.Track className="absolute h-1.5 w-full rounded-full bg-muted">
          <SliderPrimitive.Indicator className="absolute h-1.5 rounded-full bg-primary" />
          <SliderPrimitive.Thumb data-slot="slider-thumb" className="block h-4 w-4 rounded-full border border-primary bg-background shadow transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50" />
        </SliderPrimitive.Track>
      </SliderPrimitive.Control>
    </SliderPrimitive.Root>
  );
}

export { Slider };
