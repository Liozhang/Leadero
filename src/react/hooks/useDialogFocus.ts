/**
 * useDialogFocus — 对话框焦点管理（WAI-ARIA modal 模式）。
 *
 * 职责：
 * 1. 打开时记录当前焦点元素（触发按钮），焦点移入 dialog
 * 2. Tab/Shift+Tab 在 dialog 内可聚焦元素间循环（不逃出到被遮盖的内容）
 * 3. 关闭时焦点还原到触发元素
 *
 * 用法：
 *   const dialogRef = useDialogFocus(isOpen);
 *   return (
 *     <div ref={dialogRef} role="dialog" aria-modal="true" aria-label={...}>
 *       ...
 *     </div>
 *   );
 *
 * Gecko 兼容：标准 el.focus() + keydown 拦截，无 FocusManager 依赖。
 * 不处理 Esc/click-outside（调用方各自处理，语义不同）。
 *
 * @module react/hooks/useDialogFocus
 */
import { useEffect, useRef } from 'react';

/** 可聚焦元素选择器（与 WAI-ARIA 作者实践一致） */
const FOCUSABLE_SELECTOR = [
  'a[href]', 'button:not([disabled])', 'input:not([disabled])',
  'textarea:not([disabled])', 'select:not([disabled])',
  '[tabindex]:not([tabindex="-1"])', '[contenteditable="true"]',
].join(',');

export function useDialogFocus<T extends HTMLElement = HTMLElement>(isOpen: boolean) {
  const dialogRef = useRef<T>(null);
  // 记录打开前的焦点元素，关闭时还原。
  const triggerRef = useRef<Element | null>(null);

  useEffect(() => {
    if (!isOpen) return;

    // 记录触发元素（当前 activeElement），焦点移入 dialog
    triggerRef.current = document.activeElement;
    const dialog = dialogRef.current;
    if (!dialog) return;

    // 聚焦 dialog 内第一个可聚焦元素；若无则聚焦 dialog 容器本身（需 tabindex=-1 承接焦点）
    const focusables = dialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
    const first = focusables[0];
    if (first) {
      first.focus();
    } else {
      // 无可聚焦子元素时，dialog 自身承接焦点（调用方应加 tabIndex={-1}）
      dialog.setAttribute('tabindex', '-1');
      dialog.focus();
    }

    // Tab 陷阱：首/末可聚焦元素处循环
    const handleKeydown = (e: KeyboardEvent) => {
      if (e.key !== 'Tab') return;
      const currentDialog = dialogRef.current;
      if (!currentDialog) return;
      const focusableEls = currentDialog.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
      if (focusableEls.length === 0) {
        // 无可聚焦元素时拦截所有 Tab，焦点钉在 dialog
        e.preventDefault();
        return;
      }
      const firstEl = focusableEls[0];
      const lastEl = focusableEls[focusableEls.length - 1];
      if (e.shiftKey) {
        // Shift+Tab：在首元素处跳到末元素
        if (document.activeElement === firstEl || !currentDialog.contains(document.activeElement)) {
          e.preventDefault();
          lastEl.focus();
        }
      } else {
        // Tab：在末元素处跳回首元素
        if (document.activeElement === lastEl || !currentDialog.contains(document.activeElement)) {
          e.preventDefault();
          firstEl.focus();
        }
      }
    };

    document.addEventListener('keydown', handleKeydown);
    return () => {
      document.removeEventListener('keydown', handleKeydown);
      // 还原焦点到触发元素
      const trigger = triggerRef.current;
      if (trigger instanceof HTMLElement) {
        trigger.focus();
      }
      triggerRef.current = null;
    };
  }, [isOpen]);

  return dialogRef;
}
