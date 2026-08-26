/**
 * EmptyState.tsx — Tailwind 化的空/加载状态组件。
 *
 * 由原 leadero-empty-* CSS 类迁移为 Tailwind 工具类（hub-redesign 形态：虚线框卡）。
 * 对外 API 完全不变
 * （icon/title/desc/className/children/busy），30 个消费端零改动。
 *
 * 语义区分（WAI-ARIA）：默认 = "无数据"（role=status，无 aria-busy）；
 * 传 `busy` = "加载中"（aria-busy=true，让 AT 正确读作忙碌而非空）。
 *
 * @module react/components/ui/EmptyState
 */

import * as React from "react";
import { cn } from "@/lib/utils";

interface EmptyStateProps {
  /** Icon node (SVG, spinner, etc.) */
  icon?: React.ReactNode;
  /** Title text */
  title?: React.ReactNode;
  /** Description text */
  desc?: React.ReactNode;
  /** Additional className for the wrapper */
  className?: string;
  /** Arbitrary extra content rendered after desc (tips, buttons, etc.) */
  children?: React.ReactNode;
  /** 标记为加载中状态（aria-busy=true），用于 spinner 占位场景，区分于"无数据" */
  busy?: boolean;
}

function EmptyState({
  icon,
  title,
  desc,
  className,
  children,
  busy = false,
}: EmptyStateProps): React.ReactElement {
  return (
    <div
      data-slot="empty-state"
      className={cn(
        // v1.44 原子批：空态去盒（§23 融合——容器不存在，聚焦留白承担引导）
        "flex flex-col items-center justify-center gap-1.5 py-[26px] text-center",
        className,
      )}
      role="status"
      aria-busy={busy || undefined}
    >
      {icon && (
        <div className="text-muted-foreground flex shrink-0 items-center justify-center [&>svg]:size-7">
          {icon}
        </div>
      )}
      {title && (
        <div className="text-foreground text-[13px] font-medium">{title}</div>
      )}
      {desc && (
        <div className="text-muted-foreground max-w-[36ch] text-xs">{desc}</div>
      )}
      {children}
    </div>
  );
}

export { EmptyState };
export default EmptyState;
