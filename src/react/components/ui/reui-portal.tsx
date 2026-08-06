/**
 * reui-portal — ReUI/shadcn 浮层组件的 PortalScope 适配器。
 *
 * 背景：
 *   leadero 的所有 design token 挂在 `.leadero-root` 节点，且构建强制
 *   要求类选择器以 `.leadero-root` 起始（check-css-scope.cjs）。Base UI
 *   的浮层（Dialog/Popover/Tooltip/Select/Combobox/Menu）默认 Portal 到
 *   document.body，会脱离 `.leadero-root` 子树 → token 解析失败、Tailwind
 *   工具类选择器无法命中。
 *
 *   leadero 已有成熟的 PortalScope 基础设施（baseui/PortalScope），在每个
 *   React 根挂一个 `.leadero-root.leadero-portal-layer` 容器。本模块把它
 *   暴露给新落地的 shadcn/ReUI 组件使用。
 *
 * 用法（在 shadcn 浮层组件内）：
 *   import { useReuiPortal } from '@/components/ui/reui-portal';
 *   const portalRef = useReuiPortal();
 *   <Dialog.Portal container={portalRef}>...</Dialog.Portal>
 *
 * 注意：本模块复用 baseui/PortalScope，不复制其实现。整个迁移期间
 *       PortalScope 是承重墙，不可删除。
 *
 * @module react/components/ui/reui-portal
 */

import { usePortalScope, type PortalContainerRef } from "./baseui/PortalScope";

/**
 * 获取当前作用域的 Portal 容器 ref，供 shadcn/ReUI 浮层组件使用。
 *
 * 返回值直接传给 Base UI 的 `*.Portal` 的 `container` prop。
 * 若无 Provider（理论上不应发生，因 PortalScopeRoot 挂在每个 React 根），
 * 返回 null —— Base UI 会回退到默认的 document.body。
 */
export function useReuiPortal(): PortalContainerRef | null {
  return usePortalScope();
}

export type { PortalContainerRef };
