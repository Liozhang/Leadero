/**
 * EmptyState — Centered empty/loading state.
 *
 * Thin wrapper around leadero-empty-* CSS classes from leadero-shared.css.
 * Use `icon` for SVGs or spinners, `children` for arbitrary extra content
 * (tips, action buttons, etc.) rendered after `desc`.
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
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  desc,
  className,
  children,
}) => (
  <div className={`leadero-empty${className ? ` ${className}` : ''}`}>
    {icon && <div className="leadero-empty-icon">{icon}</div>}
    {title && <div className="leadero-empty-title">{title}</div>}
    {desc && <div className="leadero-empty-desc">{desc}</div>}
    {children}
  </div>
);

export default EmptyState;
