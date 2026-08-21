/**
 * DetailPanel — Right-side detail panel for object-type panes (organism).
 *
 * Collapsible right panel: width:0 when closed (collapsed, no space),
 * expands to --pg-right-width when open. Reuses the width-transition pattern
 * from hub-graph-detail. Responsive: becomes a floating drawer on ≤1024px.
 *
 * Usage:
 *   <DetailPanel open={!!selected} onClose={() => setSelected(null)}
 *     actions={<Button variant="subtle">...</Button>}>
 *     {selected ? <DetailContent /> : null}
 *   </DetailPanel>
 *
 * @module react/components/ui/DetailPanel
 */

import React from "react";
import { cn } from "@/lib/utils";
import { getString } from "../../utils/locale";

interface DetailPanelProps {
  /** true = expanded (width: --pg-right-width), false = collapsed (width: 0). */
  open: boolean;
  /** Detail body content. When open but null/empty, the `empty` slot is shown. */
  children?: React.ReactNode;
  /** Actions slot (e.g. flow buttons). Rendered at the bottom in a grid. */
  actions?: React.ReactNode;
  /** Shown when open is true but no content (e.g. "select a node to see details"). */
  empty?: React.ReactNode;
  /** Close callback. When provided, renders a × close button (narrow-screen drawer mode). */
  onClose?: () => void;
  /** Panel width when open. Defaults to --pg-right-width. */
  width?: string;
  className?: string;
}

export function DetailPanel({
  open,
  children,
  actions,
  empty,
  onClose,
  width,
  className = "",
}: DetailPanelProps): React.ReactElement {
  const style = width ? { width: open ? width : undefined } : undefined;
  // Detect "real" content: React.Children.toArray filters out null/undefined/false/true.
  // This avoids treating empty Fragment or conditional-false children as content.
  const hasContent =
    React.Children.count(children) > 0 &&
    React.Children.toArray(children).length > 0;

  return (
    <aside
      className={cn("leadero-detail-panel", open && "open", className)}
      style={style}
      onKeyDown={
        open && onClose
          ? (e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                onClose();
              }
            }
          : undefined
      }
    >
      {open && (
        <>
          {onClose && (
            <button
              type="button"
              data-slot="detail-panel-close"
              className="leadero-detail-panel-close"
              onClick={onClose}
              aria-label={getString("common-close-panel")}
            >
              ✕
            </button>
          )}
          {hasContent ? children : empty}
          {actions && hasContent && (
            <div className="leadero-detail-panel-actions">{actions}</div>
          )}
        </>
      )}
    </aside>
  );
}

export default DetailPanel;
