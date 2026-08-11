import React from "react";
import { cn } from "@/lib/utils";

interface TintedIconProps {
  /**
   * 颜色修饰后缀,拼成 `leadero-tinted-icon-${variant}` class。
   * 各页 CSS 定义该 class 的 background + color(如 discovery-entity.css 的实体色、
   * research-dash.css 的状态色、tracking.css 的 item 色)。
   * 例:'researcher' / 'completed' / 'item'
   */
  variant: string;
  /** 方块边长 px,默认 32 */
  size?: number;
  /** icon 内容(SVG 元素或 emoji 字符串) */
  children: React.ReactNode;
  className?: string;
  title?: string;
}

/**
 * TintedIcon — 32×32 圆角方块容器 + tinted 背景 + 居中 icon。
 * 用于统一 Research 状态 / Tracking 类型 / Discovery 实体 等处的图标视觉。
 * 配色由 variant 对应的 CSS class 控制(各页 CSS 用既有 token 定义)。
 */
export const TintedIcon: React.FC<TintedIconProps> = ({
  variant,
  size = 32,
  children,
  className,
  title,
}) => (
  <span
    className={cn(
      `leadero-tinted-icon leadero-tinted-icon-${variant}`,
      className,
    )}
    style={{ width: size, height: size }}
    title={title}
  >
    {children}
  </span>
);
