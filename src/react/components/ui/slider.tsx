/**
 * slider.tsx — 原生 range 滑杆（leadero 受控单值 API）。
 *
 * v1.65 矩阵 ⑨（2026-08-25 裁决，原型 .slider）：换原生 <input range> +
 * accent-color 单色化（近黑），弃 Base UI 自定义轨道。原生 input 自带
 * 键盘方向键 / 拖拽 / 触屏语义，无障碍面反而优于自定义结构。
 * 对外受控单值 API（value/onChange(number)）冻结不变。
 *
 * @module react/components/ui/slider
 */

import * as React from "react";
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
  /** className 透传到 input。 */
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
    <input
      type="range"
      data-slot="slider"
      value={value}
      min={min}
      max={max}
      step={step ?? 1}
      disabled={disabled}
      onChange={(e) => onChange(Number(e.target.value))}
      aria-label={ariaLabel}
      className={cn(
        // accent-color 只着色轨道填充与拇指，其余形态交给 UA 默认
        "w-full cursor-pointer accent-[var(--primary)] disabled:pointer-events-none disabled:opacity-50",
        className,
      )}
    />
  );
}

export { Slider };
