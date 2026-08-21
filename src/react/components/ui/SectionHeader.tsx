/**
 * SectionHeader — §1.3.1 heading 级区块标题（title + desc + action 槽）。
 *
 * `--ui-font-heading` 单来源消费（v1.33 G1）；替代 HomePane 等 5 处
 * 内联 h2 + 负 margin 收紧 hack 的复制粘贴。
 *
 * level="display" 升级为 Swiss display 级（§20.2），用于页面主标题场景。
 *
 * @module react/components/ui/SectionHeader
 */

import * as React from "react";
import { cn } from "@/lib/utils";

interface SectionHeaderProps {
  /** 区块标题 */
  title: React.ReactNode;
  /** 可选描述行 */
  desc?: React.ReactNode;
  /** 描述行额外 class（如错误态换 destructive 色） */
  descClassName?: string;
  /** 右侧动作区（按钮/徽章等），与标题基线对齐 */
  action?: React.ReactNode;
  /** 额外 class（作用于整行容器） */
  className?: string;
  /** 标题字阶：heading（默认 16px/600）或 display（20px/600，§20.2） */
  level?: "heading" | "display";
}

function SectionHeader({
  title,
  desc,
  descClassName,
  action,
  className,
  level = "heading",
}: SectionHeaderProps): React.ReactElement {
  const titleFont = level === "display"
    ? "var(--ui-font-display)"
    : "var(--ui-font-heading)";
  return (
    <div
      data-slot="section-header"
      className={cn(
        "flex items-start justify-between gap-[var(--space-3)]",
        className,
      )}
    >
      <div className="flex min-w-0 flex-col gap-[var(--space-0-5)]">
        <h2
          data-slot="section-title"
          className={cn(
            "[font:var(--ui-font-heading)] text-[color:var(--fill-primary)] m-0",
            level === "display" && "[font:var(--ui-font-display)]",
          )}
        >
          {title}
        </h2>
        {desc && (
          <p
            data-slot="section-desc"
            className={cn(
              "text-[length:var(--text-xs)] text-[color:var(--fill-tertiary)] m-0",
              descClassName,
            )}
          >
            {desc}
          </p>
        )}
      </div>
      {action && <div className="shrink-0">{action}</div>}
    </div>
  );
}

export { SectionHeader };
export default SectionHeader;
