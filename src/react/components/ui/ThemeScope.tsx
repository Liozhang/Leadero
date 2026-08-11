/**
 * ThemeScope — 在子树根覆盖 shadcn 语义 token。
 *
 * 背景:shadcn 组件统一消费 --color-* 语义变量(由 tw-source.css 的 @theme inline
 * 映射到 leadero token)。需要给某个子树换一套表面(例如 Hub 暖色体系 vs 全局灰色)
 * 时,只需在子树根重写这些变量——子树内所有 bg-background / bg-card / bg-popover
 * 组件会就地解析到新值,不必逐个改组件,也不破坏 shadcn token 契约。
 *
 * 设计:tokens 以 Record 形式传入(键为 CSS 变量名,值为 CSS 颜色/var()),沿用
 * CSS 自定义属性沿 DOM 树继承的原生能力,零运行时开销。
 *
 * 用法:
 *   <ThemeScope className="leadero-root bg-background" tokens={{
 *     '--color-background': 'var(--hub-bg-page)',
 *     '--color-card': 'var(--hub-bg-elev)',
 *     '--color-popover': 'var(--hub-bg-elev)',
 *   }}>
 *     {children}
 *   </ThemeScope>
 *
 * @module react/components/ui/ThemeScope
 */

import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ThemeScopeProps {
  /**
   * shadcn 语义 token 覆盖:键为 CSS 变量名(如 '--color-background'),
   * 值为 CSS 颜色字符串(建议 leadero token 或 var() 表达式)。
   */
  tokens?: Record<string, string>;
  /** 根 div 的 className(经 cn() 合并)。 */
  className?: string;
  children?: ReactNode;
}

export function ThemeScope({
  tokens,
  className,
  children,
}: ThemeScopeProps): React.ReactElement {
  // CSS 自定义属性通过 style 内联注入,React 支持且会原样输出到 DOM。
  const style = (tokens ?? {}) as CSSProperties;
  return (
    <div className={cn(className)} style={style}>
      {children}
    </div>
  );
}

export default ThemeScope;
