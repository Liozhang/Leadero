/**
 * dialog.tsx — shadcn/ui Dialog（官方 v4 形态，Base UI 底座）。
 *
 * 基于 @base-ui/react/dialog，flat 子组件导出（DialogContent / DialogClose）。
 * 类串对齐 v4.shadcn.com 注册表；官方 tw-animate-css 动画类翻译为 Base UI 的
 * data-starting/ending-style 过渡。Portal 经 useReuiPortal 注入 `.leadero-root`
 * 作用域（overlay 否则丢失令牌）。
 *
 * leadero 扩展（消费点 API 冻结）：
 *   - DialogContent: overlayClassName / showCloseButton / ariaLabel
 *   - DialogTitle 支持 Base UI render prop（ConfirmDialog 用 render={<h3/>}）
 *
 * Base UI 自带（modal=true）：focus trap + restore focus、scroll lock、
 * Escape 关闭、点击 Backdrop 关闭、完整 WAI-ARIA modal 模式。
 *
 * @module react/components/ui/dialog
 */

import * as React from "react";
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog";
import { XIcon } from "lucide-react";

import { cn } from "@/lib/utils";
import { useReuiPortal } from "@/components/ui/reui-portal";
import { getString } from "../../utils/locale";

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />;
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />;
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  const portalContainer = useReuiPortal();
  // 解 ref 值：当 ref.current 为 null（Provider 未挂载/div 未 commit）时，
  // 不传 container，让 Base UI 回退到 document.body。
  // 传 RefObject 本身会导致 floating-ui 的 tabbable 扫描 getComputedStyle(null) 崩溃。
  return (
    <DialogPrimitive.Portal
      data-slot="dialog-portal"
      container={portalContainer?.current ?? undefined}
      {...props}
    />
  );
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />;
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        "fixed inset-0 z-modal bg-black/50 transition-opacity duration-200 motion-reduce:transition-none data-[starting-style]:opacity-0 data-[ending-style]:opacity-0",
        className,
      )}
      {...props}
    />
  );
}

function DialogContent({
  className,
  children,
  overlayClassName,
  showCloseButton = true,
  ariaLabel,
  ...props
}: Omit<DialogPrimitive.Popup.Props, "title"> & {
  /** 覆盖层 className（透传到 Backdrop）。 */
  overlayClassName?: string;
  /** 是否显示右上角关闭按钮（默认 true）。 */
  showCloseButton?: boolean;
  /** aria-label（无可见标题时用于可访问名）。 */
  ariaLabel?: string;
}) {
  return (
    <DialogPortal>
      <DialogOverlay className={overlayClassName} />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
          className={cn(
            "fixed top-[50%] left-[50%] z-modal grid w-full max-w-[calc(100%-2rem)] translate-x-[-50%] translate-y-[-50%] gap-4 rounded-[var(--radius-lg)] border bg-background p-6 shadow-[var(--shadow-md)] duration-200 outline-none",
            "transition-[opacity,transform] motion-reduce:transition-none data-[starting-style]:scale-95 data-[starting-style]:opacity-0 data-[ending-style]:scale-95 data-[ending-style]:opacity-0",
            "sm:max-w-lg",
            className,
          )}
        aria-label={ariaLabel}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className="absolute top-4 right-4 rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus:ring-2 focus:ring-ring focus:ring-offset-2 focus:outline-hidden disabled:pointer-events-none [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4"
          >
            <XIcon />
            <span className="sr-only">{getString("ux3-misc-sr-close")}</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  );
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2 text-center sm:text-left", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "mt-auto flex flex-col-reverse gap-2 sm:flex-row sm:justify-end",
        className,
      )}
      {...props}
    />
  );
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn("text-lg leading-none font-semibold", className)}
      {...props}
    />
  );
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn("text-sm text-muted-foreground", className)}
      {...props}
    />
  );
}

export {
  Dialog,
  DialogTrigger,
  DialogPortal,
  DialogClose,
  DialogOverlay,
  DialogContent,
  DialogHeader,
  DialogFooter,
  DialogTitle,
  DialogDescription,
};
