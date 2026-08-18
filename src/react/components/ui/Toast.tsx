/**
 * Toast.tsx — Base UI Toast（保留 leadero useToast API）。
 *
 * 基于 @base-ui/react/toast，对外保持 leadero 原 useToast() API 不变
 * （show/success/error/info/warning），消费端零改动。内部用 Base UI
 * Toast.Provider + useToastManager + Viewport（portal 到 .leadero-root 内）。
 *
 * 由原 baseui/Toast.tsx 迁移而来：usePortalScope → useReuiPortal，
 * 视觉用 Tailwind 工具类（rounded-lg（token 10px），cn-toast 已退役）。
 *
 * 行为增强（Base UI 自带）：
 *   - aria-live region（priority=low → polite，high → assertive）
 *   - 自动堆叠 + 限制（limit=5，超出最旧的淡出）
 *   - 滑动手势关闭（移动端）
 *
 * 用法：
 *   // index.tsx 已挂 <ToastProvider>，消费端：
 *   const toast = useToast();
 *   toast.success('已复制');
 *   toast.error('失败', 5000, { label: '重试', onClick: retry });
 *
 * @module react/components/ui/Toast
 */

import React, { createContext, useContext, useMemo } from "react";
import { Toast as BaseToast } from "@base-ui/react/toast";
import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";

// useToastManager 在顶层是 type-only 导出，值导出在 Toast namespace 内。
const useToastManager = BaseToast.useToastManager;

export type ToastTone = "success" | "error" | "info" | "warning";

export interface ToastOptions {
  tone?: ToastTone;
  message: string;
  /** Auto-dismiss ms. Default: success/info/warning=3000, error=5000. 0=no auto-dismiss. */
  duration?: number;
  /** Optional action button (e.g. Retry). */
  action?: {
    label: string;
    onClick: () => void;
  };
}

interface ToastApi {
  show: (opts: ToastOptions) => void;
  success: (message: string, duration?: number) => void;
  error: (
    message: string,
    duration?: number,
    action?: ToastOptions["action"],
  ) => void;
  info: (message: string, duration?: number) => void;
  warning: (message: string, duration?: number) => void;
}

const ToastContext = createContext<ToastApi | null>(null);

/** Get the toast API. Must be used within <ToastProvider>. */
export function useToast(): ToastApi {
  const api = useContext(ToastContext);
  if (!api) throw new Error("useToast must be used within <ToastProvider>");
  return api;
}

const DEFAULT_DURATION: Record<ToastTone, number> = {
  success: 3000,
  info: 3000,
  warning: 3000,
  error: 5000,
};

/**
 * ToastProvider —— 挂 React 树顶，渲染 Base UI Toast Provider + Viewport，
 * 暴露 leadero 风格的 useToast() API。
 *
 * Viewport portal 到 .leadero-root 内的 portal-layer（与其他浮层一致），
 * 复用现有 .leadero-toast-container / .leadero-toast* CSS。
 */
export function ToastProvider({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const portalContainer = useReuiPortal();
  // useToastManager 必须在 Toast.Provider 子树内调用，故拆出内部组件。
  return (
    <BaseToast.Provider timeout={3000} limit={5}>
      <ToastViewport portalContainer={portalContainer} />
      <ToastApiBridge>{children}</ToastApiBridge>
    </BaseToast.Provider>
  );
}

/**
 * ToastApiBridge —— 在 Toast.Provider 内部调用 useToastManager，把 Base UI 的
 * add/close 适配为 leadero 的 show/success/error/info/warning API，注入 Context。
 */
function ToastApiBridge({
  children,
}: {
  children: React.ReactNode;
}): React.ReactElement {
  const { add } = useToastManager();

  const api = useMemo<ToastApi>(() => {
    const show = (opts: ToastOptions) => {
      const tone = opts.tone ?? "info";
      const timeout = opts.duration ?? DEFAULT_DURATION[tone];
      add({
        title: opts.message,
        type: tone,
        timeout,
        // error 用高优先级（读屏紧急播报）
        priority: tone === "error" ? "high" : "low",
        actionProps: opts.action
          ? {
              onClick: opts.action.onClick,
              children: opts.action.label,
            }
          : undefined,
      });
    };
    return {
      show,
      success: (message, duration) =>
        show({ tone: "success", message, duration }),
      error: (message, duration, action) =>
        show({ tone: "error", message, duration, action }),
      info: (message, duration) => show({ tone: "info", message, duration }),
      warning: (message, duration) =>
        show({ tone: "warning", message, duration }),
    };
  }, [add]);

  return <ToastContext.Provider value={api}>{children}</ToastContext.Provider>;
}

/**
 * ToastViewport —— 渲染 Toast 容器（portal 到 portal-layer）。
 * 遍历 toasts，每个用 Base UI Toast.Root/Content 渲染，复用 leadero 视觉 CSS。
 *
 * portalContainer 可能为 null（useReuiPortal 无 Provider 时回退），此时 Base UI
 * Portal 回退到 document.body。
 */
function ToastViewport({
  portalContainer,
}: {
  portalContainer: React.RefObject<HTMLElement | null> | null;
}): React.ReactElement {
  const { toasts } = useToastManager();
  return (
    <BaseToast.Portal container={portalContainer?.current ?? undefined}>
      <BaseToast.Viewport
        className="fixed bottom-0 right-0 z-topmost flex max-h-screen w-full flex-col-reverse gap-2 p-4 sm:max-w-[340px]"
        role="region"
        aria-label="Notifications"
      >
        {toasts.map((t) => (
          <BaseToast.Root
            key={t.id}
            toast={t}
            className={cn(
              "pointer-events-auto rounded-lg flex w-full items-center justify-between gap-3 border border-border bg-background p-4 text-foreground shadow-lg",
              t.type === "success" && "border-l-4 border-l-success",
              t.type === "error" && "border-l-4 border-l-destructive",
              t.type === "warning" && "border-l-4 border-l-warning",
              t.type === "info" && "border-l-4 border-l-info",
            )}
          >
            <BaseToast.Title className="text-sm" />
            {t.actionProps && (
              <BaseToast.Action
                {...t.actionProps}
                className="inline-flex h-8 shrink-0 items-center justify-center rounded-md bg-transparent px-3 text-sm font-medium hover:bg-accent hover:text-accent-foreground"
              />
            )}
            <BaseToast.Close
              className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded text-foreground/60 transition-colors hover:text-foreground"
              aria-label="Dismiss"
            >
              ✕
            </BaseToast.Close>
          </BaseToast.Root>
        ))}
      </BaseToast.Viewport>
    </BaseToast.Portal>
  );
}

export default ToastProvider;
