/**
 * RecommendItem — Single paper entry in the recommendation list.
 *
 * Styling: in-library papers render in primary text color (clickable, opens
 * the PDF reader); external papers are dimmed (`.is-external`).
 * Right-click opens a context menu:
 *   - in-library → "Jump to Item" (select in the main items list)
 *   - external with DOI → "Add to Collection" (import by DOI, filed under
 *     the source item's collections)
 */

import React, { useState } from "react";
import type { RecommendedPaper } from "../../../core/crosslink/PaperRecommendService";
import { sendToBackend } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { Badge } from "@/components/ui/Badge";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";

interface RecommendItemProps {
  paper: RecommendedPaper;
  /** Item whose recommendations are shown (files new imports into its collections) */
  sourceItemId?: number | null;
}

export function RecommendItem({ paper, sourceItemId }: RecommendItemProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  // Menu items are captured at right-click time in a ref, so the rendered
  // ContextMenu receives the latest items without extra render state.
  const menuItemsRef = React.useRef<ContextMenuItem[]>([]);

  function handleClick() {
    if (paper.inLibrary && paper.itemId) {
      sendToBackend("navigateToPdf", { itemId: paper.itemId });
    }
    // External papers: no-op for now (can add openExternalUrl bridge handler later)
  }

  function handleContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();

    const items: ContextMenuItem[] = [];
    if (paper.inLibrary && paper.itemId) {
      items.push({
        label: getString("recommend-item-jump-to-item"),
        onClick: () => sendToBackend("selectItem", { itemId: paper.itemId }),
      });
    } else if (paper.doi) {
      items.push({
        label: getString("recommend-item-add-to-collection"),
        onClick: () =>
          sendToBackend("addPaperToLibrary", {
            doi: paper.doi,
            title: paper.title,
            sourceItemId,
          }),
      });
    }
    // External without DOI: nothing to offer — don't open a menu
    if (items.length === 0) return;

    menuItemsRef.current = items;
    setMenu({ x: e.clientX, y: e.clientY });
  }

  const isClickable = paper.inLibrary && !!paper.itemId;

  return (
    <div
      className={`recommend-item ${isClickable ? "clickable" : "is-external"}`}
      onClick={isClickable ? handleClick : undefined}
      onContextMenu={handleContextMenu}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          e.currentTarget.click();
        }
      }}
      title={paper.doi ? `DOI: ${paper.doi}` : undefined}
    >
      <div className="recommend-item-title">{paper.title}</div>
      <div className="recommend-item-meta">
        {paper.authors && (
          <span className="recommend-item-authors">{paper.authors}</span>
        )}
        {paper.year && (
          <span className="recommend-item-year">{paper.year}</span>
        )}
        {paper.inLibrary && paper.itemId && (
          <Badge tone="success">{getString("recommend-item-in-library")}</Badge>
        )}
        {paper.doi && (
          <span className="recommend-item-doi" title={paper.doi}>
            {getString("common-doi")}
          </span>
        )}
      </div>
      {menu && (
        <ContextMenu
          x={menu.x}
          y={menu.y}
          items={menuItemsRef.current}
          onClose={() => setMenu(null)}
        />
      )}
    </div>
  );
}
