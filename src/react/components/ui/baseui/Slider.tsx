/**
 * Slider — 单值滑块原子组件（基于 Base UI Slider）。
 *
 * 对外提供受控单值 API（value: number / onChange: (v: number) => void），
 * 消费端从原生 `<input type="range" onChange={e => setX(Number(e.target.value))} />`
 * 迁移到 `<Slider value={x} onChange={setX} min max step />`，onChange 直接收
 * number，无需 Number() 转换。
 *
 * Base UI Slider 是泛型组件（value 可为 number 或 readonly number[]）。本封装
 * 固定为单值 number 语义，简化消费端类型。底层通过 `value={number}` 让 TS 推断
 * `Value = number`，从而 `onValueChange` 回调参数也是 number。
 *
 * 视觉：Base UI Slider 渲染结构为 Root(div) > Track(div) > Indicator(填充) +
 * Thumb(div + 隐藏 input[type=range])。样式由
 * leadero-baseui.css 中的 `.leadero-slider` 系列选择器定义（基于 Base UI 的
 * `data-*` 属性与 [data-orientation] 等）。原 `input[type="range"]` 的 webkit
 * thumb 样式不再适用（thumb 改为 div），改用 `.leadero-slider-thumb`。
 *
 * 注意：本封装仅覆盖单值 slider。GraphFilterDialog 的双向年份范围（双 thumb、
 * 自定义穿透轨道）暂保留原生实现，待后续优化。
 *
 * @module react/components/ui/baseui/Slider
 */

import React from 'react';
import { Slider as BaseSlider } from '@base-ui/react/slider';
import { cn } from '@/lib/utils';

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

/**
 * Slider —— 原生 `<input type="range">` 单值滑块的替代品（Base UI Slider 封装）。
 *
 * 用法（替换原生 range）：
 *   // 原：
 *   <input type="range" min={0} max={100} step={5} value={v}
 *     onChange={e => setV(Number(e.target.value))} />
 *   // 迁移后：
 *   <Slider min={0} max={100} step={5} value={v} onChange={setV} />
 */
export function Slider({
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
    <BaseSlider.Root
      value={value}
      onValueChange={(next) => onChange(next)}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      className={cn('relative flex w-full touch-none select-none items-center', className)}
      aria-label={ariaLabel}
    >
      <BaseSlider.Control className="relative flex w-full touch-none select-none items-center">
        <BaseSlider.Track className="absolute h-1.5 w-full rounded-full bg-muted">
          <BaseSlider.Indicator className="absolute h-1.5 rounded-full bg-primary" />
          <BaseSlider.Thumb className="block h-4 w-4 rounded-full border border-primary bg-background shadow transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50" />
        </BaseSlider.Track>
      </BaseSlider.Control>
    </BaseSlider.Root>
  );
}

export default Slider;
