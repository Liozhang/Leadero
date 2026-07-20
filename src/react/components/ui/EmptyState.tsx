/**
 * EmptyState — Centered empty/loading state.
 *
 * Thin wrapper around leadero-empty-* CSS classes from leadero-shared.css.
 * Use `icon` for SVGs or spinners, `children` for arbitrary extra content
 * (tips, action buttons, etc.) rendered after `desc`.
 *
 * 语义区分（WAI-ARIA）：默认 = "无数据"（role=status，无 aria-busy）；
 * 传 `busy` = "加载中"（aria-busy=true，让 AT 正确读作忙碌而非空）。
 * 此前 loading 用法未标 busy，与"空"语义混淆。
 *
 * @module react/components/ui/EmptyState
 */

import React from 'react';

interface EmptyStateProps {
  /** Icon node (SVG, spinner, etc.) — rendered inside .leadero-empty-icon */
  icon?: React.ReactNode;
  /** Title text — rendered inside .leadero-empty-title */
  title?: React.ReactNode;
  /** Description text — rendered inside .leadero-empty-desc */
  desc?: React.ReactNode;
  /** Additional className for the wrapper .leadero-empty div */
  className?: string;
  /** Arbitrary extra content rendered after desc (tips, buttons, etc.) */
  children?: React.ReactNode;
  /** 标记为加载中状态（aria-busy=true），用于 spinner 占位场景，区分于"无数据" */
  busy?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  desc,
  className,
  children,
  busy = false,
}) => (
  <div
    className={`leadero-empty${className ? ` ${className}` : ''}`}
    role="status"
    aria-busy={busy || undefined}
  >
    {icon && <div className="leadero-empty-icon">{icon}</div>}
    {title && <div className="leadero-empty-title">{title}</div>}
    {desc && <div className="leadero-empty-desc">{desc}</div>}
    {children}
  </div>
);

export default EmptyState;
