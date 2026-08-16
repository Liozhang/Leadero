/**
 * Donut — SVG 环形分布图（展示组件）。
 *
 * 用于占比可视化（如 token 按模型分布）。纯展示，数据由调用方传入。
 * 无障碍：role="img" + aria-label（调用方传概括描述）；每段 title 提供悬停详情。
 *
 * @module react/components/ui/Donut
 */

import React from "react";
import { cn } from "@/lib/utils";

export interface DonutSegment {
  /** 段数值（正数；占比按总和计算） */
  value: number;
  /** 段颜色（CSS 颜色字符串，建议 token 或 var()） */
  color: string;
  /** 段标签（用于 title 悬停 + aria-label） */
  label: string;
}

export interface DonutProps {
  /** 环形分段数据 */
  segments: DonutSegment[];
  /** SVG viewBox 尺寸（正方形），默认 120 */
  size?: number;
  /** 环宽（stroke-width），默认 16 */
  strokeWidth?: number;
  /** 中央内容（如总计数字），可选 */
  children?: React.ReactNode;
  /** 无障碍描述 */
  ariaLabel?: string;
  /** 额外 className */
  className?: string;
}

export function Donut({
  segments,
  size = 120,
  strokeWidth = 16,
  children,
  ariaLabel,
  className = "",
}: DonutProps): React.ReactElement {
  // 无兜底原则：不做 Math.max(0,·) 清洗——负值是调用方 bug，
  // 应以可见的断裂图形暴露，而不是静默当作 0 画一张"正常"的图。
  const total = segments.reduce((sum, s) => sum + s.value, 0);
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  // viewBox 中心
  const center = size / 2;

  // 累积偏移：每段用 stroke-dasharray 渲染
  let accumulated = 0;

  return (
    <div className={cn("leadero-donut", className)}>
      <svg
        className="leadero-donut-svg"
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label={ariaLabel}
      >
        {/* 背景环（未填充轨道） */}
        <circle
          cx={center}
          cy={center}
          r={radius}
          fill="none"
          stroke="var(--fill-quinary)"
          strokeWidth={strokeWidth}
        />
        {total > 0 &&
          segments.map((seg, i) => {
            const frac = seg.value / total;
            const dashLen = frac * circumference;
            const offset = accumulated;
            accumulated += dashLen;
            // 跳过过小段（避免视觉噪点）
            if (dashLen < 0.5) return null;
            return (
              <circle
                key={i}
                cx={center}
                cy={center}
                r={radius}
                fill="none"
                stroke={seg.color}
                strokeWidth={strokeWidth}
                strokeDasharray={`${dashLen} ${circumference - dashLen}`}
                strokeDashoffset={-offset}
                // 从顶部开始（默认 3 点钟，旋转 -90）
                transform={`rotate(-90 ${center} ${center})`}
              >
                <title>{`${seg.label}: ${(frac * 100).toFixed(1)}%`}</title>
              </circle>
            );
          })}
      </svg>
      {children && <div className="leadero-donut-center">{children}</div>}
    </div>
  );
}

export default Donut;
