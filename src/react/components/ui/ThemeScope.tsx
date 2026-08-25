/**
 * ThemeScope — 在子树根覆盖设计 token。
 *
 * 背景:shadcn 组件消费的语义变量由 tw-source.css 的 @theme inline 映射到
 * leadero 底层 token。⚠️ 重要:@theme inline 会让编译出的工具类直接内联
 * 底层变量(如 .bg-background → var(--card-bg)),因此在子树根
 * 覆盖 --color-* 语义名是 **无效的** ——必须覆盖底层变量:
 *
 *   ✅ <ThemeScope tokens={{ '--card-bg': 'var(--hub-bg-page)' }} />
 *   ❌ <ThemeScope tokens={{ '--color-xxx 语义名': 'var(--hub-bg-page)' }} />
 *      （@theme inline 已把语义名编译进工具类，运行时覆盖语义名无效）
 *
 * 另一个限制:Base UI 浮层(Dialog/Select/DropdownMenu)portal 到
 * .leadero-portal-layer,是本组件子树的 **兄弟节点**,子树内联覆盖到不了
 * 它们。若覆盖需要波及浮层,参考 HubShellV2 的 hub-surface-scope 方案
 * (挂类到所有 .leadero-root,由 CSS 重定义底层变量)。
 *
 * 设计:tokens 以 Record 形式传入(键为 CSS 变量名,值为颜色/var()),
 * 沿用 CSS 自定义属性沿 DOM 树继承的原生能力,零运行时开销。
 *
 * @module react/components/ui/ThemeScope
 */

import type { CSSProperties, ReactNode } from "react";
import { cn } from "@/lib/utils";

export interface ThemeScopeProps {
  /**
   * shadcn 语义 token 覆盖:键为 CSS 变量名(如 '--color-x'),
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
