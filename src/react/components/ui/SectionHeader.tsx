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
  /** 标题右侧分节计数（v1.43b overline+count 制式；渲染 .hub-section-count） */
  count?: React.ReactNode;
  /** 可选描述行 */
  desc?: React.ReactNode;
  /** 描述行额外 class（如错误态换 destructive 色） */
  descClassName?: string;
  /** 右侧动作区（按钮/徽章等），与标题基线对齐 */
  action?: React.ReactNode;
  /** 额外 class（作用于整行容器） */
  className?: string;
  /** 标题字阶（§22.2 两制式 + §23.6 token）：
   *  - overline：12px/600 大写宽字距（密集控制页节标签，默认）
   *  - heading：16px/600（内容区块标题）
   *  - display：20px/600（稀疏展示页分节大标题） */
  level?: "overline" | "heading" | "display";
}

function SectionHeader({
  title,
  count,
  desc,
  descClassName,
  action,
  className,
  level = "overline",
}: SectionHeaderProps): React.ReactElement {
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
            level === "overline" &&
              "[font:var(--ui-font-overline)] text-[color:var(--fill-tertiary)] uppercase tracking-[var(--tracking-wide)]",
          )}
          >
            {title}
            {count != null && (
              <span className="hub-section-count">{count}</span>
            )}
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
