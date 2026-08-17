/**
 * slider.tsx — shadcn/ui Slider（官方 v4 形态，Base UI 底座，leadero 受控单值 API）。
 *
 * 类串对齐 v4.shadcn.com 注册表（track bg-muted / range bg-primary / thumb
 * hover:ring-4）。Base UI 的 Root>Control>Track(Indicator+Thumb) 结构保留。
 * 对外受控单值 API（value/onChange(number)）冻结不变。
 *
 * @module react/components/ui/slider
 */

import * as React from "react";
import { Slider as SliderPrimitive } from "@base-ui/react/slider";
import { Field } from "@base-ui/react/field";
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
  /** className 透传到 Root，与官方基线类合并。 */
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
    <Field.Root>
      <Field.Control>
        <SliderPrimitive.Root
          data-slot="slider"
          value={value}
          onValueChange={(next) => onChange(next)}
          min={min}
          max={max}
          step={step}
          disabled={disabled}
          className={cn(
            "relative flex w-full touch-none items-center select-none data-[disabled]:opacity-50",
            className,
          )}
          aria-label={ariaLabel}
        >
          <SliderPrimitive.Control className="relative flex w-full touch-none select-none items-center">
            <SliderPrimitive.Track
              data-slot="slider-track"
              className="relative h-1.5 w-full grow overflow-hidden rounded-full bg-muted"
            >
              <SliderPrimitive.Indicator
                data-slot="slider-range"
                className="absolute h-full rounded-full bg-primary"
              />
              <SliderPrimitive.Thumb
                data-slot="slider-thumb"
                className="block size-4 shrink-0 rounded-full border border-primary bg-white shadow-sm ring-ring/50 transition-[color,box-shadow] hover:ring-4 focus-visible:ring-4 focus-visible:outline-hidden disabled:pointer-events-none disabled:opacity-50"
              />
            </SliderPrimitive.Track>
          </SliderPrimitive.Control>
        </SliderPrimitive.Root>
      </Field.Control>
    </Field.Root>
  );
}

export { Slider };
