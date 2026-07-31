/**
 * ConfirmDialog — 公用确认弹窗（modal overlay），命令式 API。
 *
 * 替代 window.confirm / Services.prompt（在 chat iframe 内焦点割裂、风格不一致）。
 * 基于现有 .leadero-dialog-overlay / .leadero-dialog CSS（与 Brain 详情 modal、
 * MiningConfigModal 等复用同一套样式）。
 *
 * 用法：
 *   // 1. 树顶挂 Provider（index.tsx，包住所有 dashboard）
 *   <ConfirmProvider><App /></ConfirmProvider>
 *
 *   // 2. 任意组件调用
 *   const confirm = useConfirm();
 *   const ok = await confirm({ title: '删除任务', message: '确定删除？', danger: true });
 *   if (ok) doDelete();
 */

import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import Button from './Button';
import { useDialogFocus } from '../../hooks/useDialogFocus';
import { getString } from '../../utils/locale';

export interface ConfirmOptions {
  /** 弹窗标题（可选，无则不渲染 h3） */
  title?: string;
  /** 正文消息 */
  message: string;
  /** 确认按钮文字 */
  confirmLabel?: string;
  /** 取消按钮文字 */
  cancelLabel?: string;
  /** danger=true 时确认按钮用红色实心（删除/破坏性操作） */
  danger?: boolean;
}

type ConfirmFn = (opts: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<ConfirmFn | null>(null);

/**
 * 获取 confirm 函数。必须在 <ConfirmProvider> 内使用。
 * @returns confirm(opts) => Promise<boolean>，true=用户确认，false=取消
 */
export function useConfirm(): ConfirmFn {
  const fn = useContext(ConfirmContext);
  if (!fn) throw new Error('useConfirm must be used within <ConfirmProvider>');
  return fn;
}

interface PendingConfirm {
  opts: ConfirmOptions;
  resolve: (ok: boolean) => void;
}

/**
 * Provider：挂 React 树顶，提供 confirm 函数 + 渲染 modal 容器。
 * 同一时间只显示一个确认弹窗（后调用的等前一个 resolve）。
 */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [pending, setPending] = useState<PendingConfirm | null>(null);

  const confirm = useCallback<ConfirmFn>((opts) => {
    return new Promise<boolean>((resolve) => {
      setPending({ opts, resolve });
    });
  }, []);

  const close = useCallback((ok: boolean) => {
    setPending((p) => {
      if (p) p.resolve(ok);
      return null;
    });
  }, []);

  const value = useMemo(() => confirm, [confirm]);

  return (
    <ConfirmContext.Provider value={value}>
      {children}
      {pending && (
        <ConfirmDialog
          open
          title={pending.opts.title}
          message={pending.opts.message}
          confirmLabel={pending.opts.confirmLabel}
          cancelLabel={pending.opts.cancelLabel}
          danger={pending.opts.danger}
          onConfirm={() => close(true)}
          onCancel={() => close(false)}
        />
      )}
    </ConfirmContext.Provider>
  );
}

interface ConfirmDialogProps extends ConfirmOptions {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * 声明式 modal 组件（可直接用，也可通过 useConfirm 命令式调用）。
 * 复用 .leadero-dialog-overlay / .leadero-dialog CSS。
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger,
  onConfirm,
  onCancel,
}: ConfirmDialogProps): React.ReactElement | null {
  const dialogRef = useDialogFocus<HTMLDivElement>(open);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Enter') { e.preventDefault(); onConfirm(); }
      else if (e.key === 'Escape') { e.preventDefault(); onCancel(); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onConfirm, onCancel]);
  if (!open) return null;
  return (
    <div
      className="leadero-dialog-overlay"
      onMouseDown={(e) => { if (e.target === e.currentTarget) onCancel(); }}
    >
      <div
        ref={dialogRef}
        className="leadero-dialog leadero-confirm-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title || message}
      >
        {title && <h3>{title}</h3>}
        <p>{message}</p>
        <div className="leadero-dialog-actions">
          <Button variant="ghost" size="md" onClick={onCancel}>
            {cancelLabel || getString('common-cancel')}
          </Button>
          <Button variant="solid" tone={danger ? 'danger' : 'default'} size="md" onClick={onConfirm}>
            {confirmLabel || getString('common-confirm')}
          </Button>
        </div>
      </div>
    </div>
  );
}

export default ConfirmDialog;
