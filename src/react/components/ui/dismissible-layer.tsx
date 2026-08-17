"use client";

/**
 * dismissible-layer.tsx — Base UI DismissibleLayer 封装。
 *
 * 提供"点击外部关闭 / Escape 关闭"的非模态浮层语义，不强制 focus trap。
 * 用于 SessionPane 等可切换面板的轻量关闭行为。
 *
 * @module react/components/ui/dismissible-layer
 */

import { DismissibleLayer as BaseDismissibleLayer } from "@base-ui/react/dismissible-layer";

function DismissibleLayer(props: BaseDismissibleLayer.Root.Props) {
  return <BaseDismissibleLayer.Root data-slot="dismissible-layer" {...props} />;
}

export { DismissibleLayer };
