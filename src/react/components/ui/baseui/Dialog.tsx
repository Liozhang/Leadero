/**
 * Dialog — Base UI Dialog 的 leadero 封装。
 *
 * 职责：
 *   1. 把 Base UI `Dialog.Portal` 的 `container` 指向 `.leadero-root` 内的
 *      专用容器（PortalScope），确保浮层 DOM 物理上在 scope 子树内，
 *      `.leadero-root` 前缀的 CSS 选择器与 design token 都能正常工作。
 *   2. 复用现有 `.leadero-dialog-overlay` / `.leadero-dialog` CSS 类名，
 *      与 ConfirmDialog / GraphFilterDialog 等保持视觉一致。
 *   3. 暴露受控 API（`open` / `onOpenChange`），兼容 leadero 现有声明式用法。
 *
 * Base UI Dialog 自带（无需手写）：
 *   - focus trap + restore focus（modal=true）
 *   - scroll lock（modal=true）
 *   - Escape 关闭、点击外部关闭（通过 onOpenChange 第二参 reason 暴露）
 *   - 完整 WAI-ARIA modal 模式（role/aria-modal/aria-labelledby）
 *
 * 用法（声明式，受控）：
 *   <Dialog open={isOpen} onOpenChange={setIsOpen} ariaLabel="标题">
 *     <Dialog.Content>
 *       <h3>标题</h3>
 *       <p>正文</p>
 *       <Dialog.Close>关闭</Dialog.Close>
 *     </Dialog.Content>
 *   </Dialog>
 *
 * 用法（带 Trigger，非受控）：
 *   <Dialog>
 *     <Dialog.Trigger>打开</Dialog.Trigger>
 *     <Dialog.Content>...</Dialog.Content>
 *   </Dialog>
 *
 * @module react/components/ui/baseui/Dialog
 */

import React from 'react';
import { Dialog as BaseDialog } from '@base-ui/react/dialog';
import { usePortalScope } from './PortalScope';
import { cn } from '@/lib/utils';

export interface DialogProps {
  /** 受控开关状态。不传则非受控（配合 Trigger）。 */
  open?: boolean;
  /** 默认开关（非受控初始值）。 */
  defaultOpen?: boolean;
  /** 开关变化回调。 */
  onOpenChange?: (open: boolean) => void;
  /** 子内容：通常是 Dialog.Trigger / Dialog.Content。 */
  children: React.ReactNode;
  /**
   * 是否启用 modal 模式（focus trap + scroll lock + 禁用外部交互）。
   * 默认 true。绝大多数场景应保持 true。
   */
  modal?: boolean | 'trap-focus';
}

/**
 * Dialog —— 对应 Base UI 的 Dialog.Root + 自动注入 portal container。
 *
 * 不直接渲染 DOM，只作为 Context Provider + portal 配置容器。
 * 实际内容由 Dialog.Trigger / Dialog.Content 等子组件渲染。
 *
 * 注意：所有子组件（Dialog.Content 等）必须作为 Dialog 的直接或间接子元素，
 * 它们通过 Base UI 内部的 Context 拿到 Root 状态。
 */
export function Dialog({
  open,
  defaultOpen,
  onOpenChange,
  children,
  modal = true,
}: DialogProps): React.ReactElement {
  const portalRef = usePortalScope();

  // 把 onOpenChange(open) 签名适配 Base UI 的 (open, details) 签名。
  const handleOpenChange = React.useCallback(
    (nextOpen: boolean) => {
      onOpenChange?.(nextOpen);
    },
    [onOpenChange],
  );

  return (
    <BaseDialog.Root
      open={open}
      defaultOpen={defaultOpen}
      onOpenChange={handleOpenChange}
      modal={modal}
    >
      {/*
        Portal：container 指向 .leadero-root 内的专用容器（PortalScope）。
        Base UI 的 Portal 默认 portal 到 document.body，会脱离 scope；
        指定 container 后浮层 DOM 物理上落在 .leadero-root 子树内。
        portalRef 初始为 null（首渲染时容器未挂载），Base UI 会延迟读取，
        实际打开时 ref 已就绪。
      */}
      <BaseDialog.Portal container={portalRef}>
        {children}
      </BaseDialog.Portal>
    </BaseDialog.Root>
  );
}

/**
 * Dialog namespace —— 把 Base UI 的子组件以 namespace 形式暴露，同时为
 * Portal 注入 leadero 配置。
 *
 * 用法见文件顶部文档。
 */
namespace DialogNS {
  /**
   * Trigger —— 触发按钮。点击切换 Dialog 开关。
   * 用 render prop 接入自定义按钮（如 leadero Button）：
   *   <Dialog.Trigger render={<Button variant="solid">打开</Button>} />
   */
  export const Trigger = BaseDialog.Trigger;

  /**
   * Content —— Dialog 内容容器（含 overlay + popup）。
   * 复用 leadero 现有 .leadero-dialog-overlay / .leadero-dialog CSS。
   */
  export function Content({
    children,
    className = '',
    overlayClassName = '',
    ariaLabel,
  }: {
    children: React.ReactNode;
    className?: string;
    overlayClassName?: string;
    ariaLabel?: string;
  }): React.ReactElement {
    return (
      <>
        {/*
          Backdrop：半透明遮罩。复用现有 .leadero-dialog-overlay 样式
          （fixed + inset:0 + backdrop-filter + 点击关闭）。
          Base UI Backdrop 自带点击关闭行为（modal=true 时）。
        */}
        <BaseDialog.Backdrop
          className={cn('fixed inset-0 z-50 bg-black/80', overlayClassName)}
        />
        {/*
          Popup：内容容器。Tailwind 居中卡片、圆角、阴影。
          Base UI 自带 focus trap / initialFocus / scroll lock（modal=true）。
        */}
        <BaseDialog.Popup
          className={cn(
            'fixed left-1/2 top-1/2 z-50 grid w-full max-w-lg -translate-x-1/2 -translate-y-1/2 gap-4 border border-border bg-background p-6 shadow-lg rounded-lg',
            className,
          )}
          // aria-label 由 Popup 转为 aria-labelledby 语义；若需显式标题关联，
          // 用 Dialog.Title 子组件（自动生成 id + aria-labelledby）。
          aria-label={ariaLabel}
        >
          {children}
        </BaseDialog.Popup>
      </>
    );
  }

  /** Title —— 标题（自动 aria-labelledby 关联到 Popup）。 */
  export const Title = BaseDialog.Title;

  /** Description —— 描述文本（aria-describedby 关联）。 */
  export const Description = BaseDialog.Description;

  /** Close —— 关闭按钮（点击触发 onOpenChange(false)）。 */
  export const Close = BaseDialog.Close;
}

// 合并 namespace：Dialog 既可作为函数组件使用，又带 Trigger/Content 等静态属性。
// TypeScript：用 Object.assign 合并函数与 namespace。
Dialog.Trigger = DialogNS.Trigger;
Dialog.Content = DialogNS.Content;
Dialog.Title = DialogNS.Title;
Dialog.Description = DialogNS.Description;
Dialog.Close = DialogNS.Close;
