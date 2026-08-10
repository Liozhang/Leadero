/**
 * SidebarPane — Left sidebar container for object-type panes (organism).
 *
 * Provides the standard "object selection" left rail: title header (with
 * optional subtitle + actions slot) + scrollable list body. Uses the
 * leadero-sidebar-pane CSS classes from leadero-shared.css (self-contained,
 * works in any window — not dependent on leadero-hub.css).
 *
 * Responsive: hidden on narrow screens (≤768px) — the DetailPanel takes over
 * via its floating-drawer mode.
 *
 * Usage:
 *   <SidebarPane title="任务列表" actions={<Button>+</Button>}>
 *     {tasks.map(t => <TaskCard ... />)}
 *   </SidebarPane>
 *
 * @module react/components/ui/SidebarPane
 */

import React from 'react';

interface SidebarPaneProps {
  /** Header title. */
  title: React.ReactNode;
  /** Optional subtitle below the title. */
  subtitle?: React.ReactNode;
  /** Optional actions slot (top-right of header, e.g. +new button). */
  actions?: React.ReactNode;
  /** List body content (scrollable). Caller manages empty states. */
  children: React.ReactNode;
  /** Extra className on the root aside. */
  className?: string;
}

export function SidebarPane({
  title,
  subtitle,
  actions,
  children,
  className = '',
}: SidebarPaneProps): React.ReactElement {
  return (
    <aside className={`hub-sidebar leadero-sidebar-pane${className ? ' ' + className : ''}`}>
      <div className="sb-head">
        <div className="sb-head-title">
          <h3>{title}</h3>
          {subtitle && <span className="sb-head-subtitle">{subtitle}</span>}
        </div>
        {actions}
      </div>
      <div className="sb-list">
        {children}
      </div>
    </aside>
  );
}

export default SidebarPane;
