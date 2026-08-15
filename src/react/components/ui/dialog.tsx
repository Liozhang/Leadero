/**
 * dialog.tsx — shadcn Base UI Dialog（flat 子组件导出）。
 *
 * 基于 @base-ui/react/dialog，遵循 shadcn 模式：cn-* 类 + useReuiPortal 注入。
 * 与旧 baseui/Dialog 的 namespace API（Dialog.Content / Dialog.Close）不同，
 * 本组件采用 flat 导出（DialogContent / DialogClose），与 shadcn 标准命名一致。
 *
 * 旧 baseui/Dialog 的 namespace 写法：
 *   <Dialog open onOpenChange>
 *     <Dialog.Content className overlayClassName ariaLabel>...</Dialog.Content>
 *   </Dialog>
 *
 * 本组件等价写法（flat）：
 *   <Dialog open onOpenChange>
 *     <DialogContent className overlayClassName ariaLabel>...</DialogContent>
 *   </Dialog>
 *
 * 视觉：cn-dialog-content 提供背景/圆角/动画；居中定位由本组件补充
 * （cn-dialog-content 不含 fixed 居中，shadcn 原版 Dialog 也需手动补）。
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
      className={cn("cn-dialog-overlay fixed inset-0 z-modal", className)}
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
        // cn-dialog-content 提供背景/圆角/动画；补 fixed 居中 + 尺寸/边框/阴影/层级。
        // max-w-lg 与旧 baseui/Dialog.Content 保持一致（GraphFilterDialog 等依赖）。
        // 注意 ! 后缀：cn-dialog-content（无层规则）的 sm:max-w-sm(384px) 会压掉
        // 普通的 max-w-lg 工具类（@layer utilities 恒输无层规则）。
        className={cn(
          "cn-dialog-content fixed left-1/2 top-1/2 z-modal grid w-full max-w-lg! -translate-x-1/2 -translate-y-1/2 gap-4 border border-border p-6 shadow-lg",
          className,
        )}
        aria-label={ariaLabel}
        {...props}
      >
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            className={cn(
              "cn-dialog-close rounded-xs opacity-70 ring-offset-background transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none",
              "absolute top-4 right-4",
            )}
          >
            <XIcon className="size-4" />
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
      className={cn("cn-dialog-header flex flex-col", className)}
      {...props}
    />
  );
}

function DialogFooter({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "cn-dialog-footer mt-auto flex flex-col gap-2 sm:flex-row sm:justify-end",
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
      className={cn("cn-dialog-title", className)}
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
      className={cn("cn-dialog-description text-muted-foreground text-sm", className)}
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
