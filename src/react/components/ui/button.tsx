/**
 * button.tsx — shadcn/ui Button（Base UI 变体）+ leadero 扩展 props。
 *
 * 全部消费点已迁移完成（54 处），文件名正式定为 button.tsx（shadcn 惯例）。
 * tooltip prop 现用 split API（Tooltip > TooltipTrigger + TooltipContent）。
 *
 * 设计原则：
 *   - 底层用 @base-ui/react/button（与 leadero 现有原语同源）
 *   - 变体用 cva + Tailwind 工具类（shadcn 标准）
 *   - 保留 leadero 高频扩展 props（icon/loading/loadingText/tooltip/ariaLabel），
 *     使消费点的迁移仅需改 import 路径 + variant/size 名，无需重构 icon/loading 逻辑
 *
 * 旧 → 新 API 映射（消费点迁移参考）：
 *   variant=solid                    → variant="default"
 *   variant=solid tone="danger"      → variant="destructive"
 *   variant=solid tone="success"     → variant="default" className="bg-success..."
 *   variant=outline                  → variant="outline"
 *   variant=subtle                   → variant="secondary"
 *   variant=ghost                    → variant="ghost"
 *   size=compact                     → size="sm"
 *   size=md                          → size="default"
 *   size=base                        → size="lg"
 *   size=icon                        → size="icon"
 *   icon / loading / loadingText     → 保留，直接传
 *   tooltip                          → 保留，外层包 Base UI Tooltip（split API）
 *   ariaLabel                        → 保留（映射到 aria-label）
 *   rightIcon / iconClassName / focusableWhenDisabled / role → 已废弃（0 使用）
 *
 * @module react/components/ui/button
 */

import * as React from "react";
import { Button as BaseButton } from "@base-ui/react/button";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";
import { Spinner } from "./Spinner";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./tooltip";
import { ICON } from "../../utils/iconSizes";

const buttonVariants = cva(
  // 基线类：inline-flex 居中、圆角、字体、焦点环、过渡、禁用态
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-50",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-primary/90",
        destructive:
          "bg-destructive text-destructive-foreground hover:bg-destructive/90",
        outline:
          "border border-input bg-background hover:bg-accent hover:text-accent-foreground",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-accent",
        ghost: "hover:bg-accent hover:text-accent-foreground",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-9 px-4 py-2",
        sm: "h-8 px-3 text-xs",
        lg: "h-10 px-8",
        icon: "h-9 w-9",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  },
);

export interface ButtonProps
  extends Omit<React.ComponentPropsWithoutRef<typeof BaseButton>, "render">,
    VariantProps<typeof buttonVariants> {
  /** 渲染为子元素（Base UI 的 render prop 模式，类似 Radix asChild）。 */
  render?: React.ReactElement;
  /** 自定义 className，与变体类合并（后者可被前者覆盖）。 */
  className?: string;
  /** 左侧图标（消费点统一传 JSX 元素，如 <CopyIcon size={ICON.sm} />）。 */
  icon?: React.ReactElement;
  /** 加载态：显示 Spinner 替代 icon，禁用交互。 */
  loading?: boolean;
  /** 加载态文案（替换 children）。 */
  loadingText?: string;
  /** 悬浮提示（Base UI Tooltip，进 a11y 树）。仅 2 个消费点使用。 */
  tooltip?: string;
  /** 显式无障碍名（icon-only 按钮必需）。 */
  ariaLabel?: string;
}

const Button = React.memo(React.forwardRef<HTMLButtonElement, ButtonProps>(
  (
    { className, variant, size, render, icon, loading, loadingText, tooltip, ariaLabel, children, disabled, ...props },
    ref,
  ) => {
    const button = React.useMemo(() => (
      <BaseButton
        ref={ref}
        render={render}
        // data-slot 必须设置：leadero-layout.css 的 XUL reset 以
        // button:not([data-slot]) 剥掉 padding/border/background，且无层
        // 规则恒胜 @layer utilities 中的变体类。
        data-slot="button"
        className={cn(buttonVariants({ variant, size, className }))}
        disabled={disabled || loading}
        aria-label={ariaLabel}
        {...props}
      >
        {loading ? (
          <Spinner size={ICON.base} className="shrink-0" />
        ) : (
          icon
        )}
        {loading && loadingText ? <span>{loadingText}</span> : children}
      </BaseButton>
    ), [
      render,
      variant,
      size,
      className,
      disabled,
      loading,
      ariaLabel,
      icon,
      loadingText,
      children,
      ref,
      // Explicitize the commonly-changing props inside ...props (e.g. onClick, type)
      // instead of spreading the whole `props` object here, which changes identity
      // every render and would invalidate this memo on every parent update.
      ...(Object.keys(props) as Array<keyof typeof props>).map((k) => (props as Record<string, unknown>)[k]),
    ]);

    if (!tooltip) return button;

    return (
      <Tooltip>
        <TooltipTrigger render={button} />
        <TooltipContent>{tooltip}</TooltipContent>
      </Tooltip>
    );
  },
));
Button.displayName = "Button.memo";
export { Button, buttonVariants };
export default Button;
