"use client";

/**
 * dismissible-layer.tsx — 非模态浮层关闭行为封装。
 *
 * Base UI v1.7.0 未提供 DismissibleLayer，此处手写 click-outside + Escape
 * 语义，保持与项目现有 Base UI 封装（dialog/sheet）一致的 data-slot 约定。
 *
 * @module react/components/ui/dismissible-layer
 */

import * as React from "react";

function DismissibleLayer({
  onDismiss,
  closeOnOutsideClick = true,
  closeOnEscapeKey = true,
  children,
}: {
  onDismiss: () => void;
  closeOnOutsideClick?: boolean;
  closeOnEscapeKey?: boolean;
  children: React.ReactNode;
}) {
  const rootRef = React.useRef<HTMLDivElement>(null);

  // Escape key
  React.useEffect(() => {
    if (!closeOnEscapeKey) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onDismiss();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [closeOnEscapeKey, onDismiss]);

  // Click outside (mousedown 先于 React onClick，响应更快)
  React.useEffect(() => {
    if (!closeOnOutsideClick) return;
    const onMouseDown = (e: MouseEvent) => {
      // Elements opted out via [data-dismiss-ignore] (e.g. the toggle button
      // that opens this layer) must not trigger outside-dismiss — otherwise
      // mousedown dismisses and the button's own click handler re-toggles the
      // layer open, making it impossible to close via that button.
      const target = e.target as HTMLElement | null;
      if (target?.closest?.("[data-dismiss-ignore]")) return;
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        onDismiss();
      }
    };
    document.addEventListener("mousedown", onMouseDown);
    return () => document.removeEventListener("mousedown", onMouseDown);
  }, [closeOnOutsideClick, onDismiss]);

  return (
    <div ref={rootRef} data-slot="dismissible-layer">
      {children}
    </div>
  );
}

export { DismissibleLayer };
