/**
 * RecommendItem — Single paper entry in the recommendation list.
 *
 * Styling: in-library papers render in primary text color (clickable, opens
 * the PDF reader); external papers are dimmed (`.is-external`).
 * UX-M35: external papers with a DOI/URL are clickable — open the DOI
 * resolver / publisher URL in a new window (window.open 失败时降级复制到
 * 剪贴板并 toast，参考 Markdown/components.tsx 的 openExternalLink 模式)。
 * UX-M36: DOI 行显示真实 DOI（mono 字体 + ellipsis 截断）；数据里有
 * confidence（0-1）时显示匹配度徽标；右上 dismiss 由父级（RecommendCategory）
 * 提供，配合"已隐藏 N 条"可撤销。
 * Right-click opens a context menu:
 *   - in-library → "Jump to Item" (select in the main items list)
 *   - external with DOI → "Add to Collection" (import by DOI, filed under
 *     the source item's collections)
 */

import React, { useState } from "react";
import { useSetAtom } from "jotai";
import type { RecommendedPaper } from "../../../core/crosslink/PaperRecommendService";
import { addToastAtom } from "../../atoms/chat";
import { sendToBackend } from "../../utils/bridge";
import { getString } from "../../utils/locale";
import { Badge } from "@/components/ui/Badge";
import { ContextMenu, type ContextMenuItem } from "@/components/ui/ContextMenu";

interface RecommendItemProps {
  paper: RecommendedPaper;
  /** Item whose recommendations are shown (files new imports into its collections) */
  sourceItemId?: number | null;
  /** UX-M36: dismiss 回调（本次会话隐藏该条，父级提供"已隐藏 N 条"撤销） */
  onDismiss?: () => void;
}

/** 解析外部条目的可打开链接：优先 url，其次 DOI resolver */
export function resolveExternalLink(paper: RecommendedPaper): string | null {
  if (paper.url) return paper.url;
  if (paper.doi) {
    const doi = paper.doi.trim().replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    if (doi) return `https://doi.org/${doi}`;
  }
  return null;
}

/** window.open 失败（iframe 宿主可能拦截）→ 复制链接 + 警告 toast */
function openExternalLink(
  href: string,
  addToast: (t: {
    message: string;
    severity: "info" | "success" | "warning" | "error";
  }) => void,
): void {
  const win = window.open(href, "_blank", "noopener");
  if (win) return;
  try {
    navigator.clipboard?.writeText(href).catch(() => {
      /* clipboard unavailable — the toast still shows the raw address */
    });
  } catch {
    /* clipboard API unavailable */
  }
  addToast({
    message: getString("ux3-rec-open-link-failed", { url: href }),
    severity: "warning",
  });
}

export function RecommendItem({
  paper,
  sourceItemId,
  onDismiss,
}: RecommendItemProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const addToast = useSetAtom(addToastAtom);
  // Menu items are captured at right-click time in a ref, so the rendered
  // ContextMenu receives the latest items without extra render state.
  const menuItemsRef = React.useRef<ContextMenuItem[]>([]);

  const externalLink = resolveExternalLink(paper);
  // UX-M35: 库内条目 → 打开 reader；外部条目 → 打开 DOI/URL；
  // 两者皆无 → 不再假装可点（无 role=button/tabIndex/onClick，cursor 默认）。
  const isClickable = (paper.inLibrary && !!paper.itemId) || !!externalLink;

  function handleClick() {
    if (paper.inLibrary && paper.itemId) {
      sendToBackend("navigateToPdf", { itemId: paper.itemId });
      return;
    }
    if (externalLink) openExternalLink(externalLink, addToast);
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

  // UX-M36: 匹配度（confidence 0-1，来自引用数/相似度）→ 百分比徽标
  const confidencePercent =
    typeof paper.confidence === "number" && paper.confidence > 0
      ? Math.round(paper.confidence * 100)
      : null;

  return (
    <div
      className={`recommend-item ${isClickable ? "clickable" : "is-external"}`}
      onClick={isClickable ? handleClick : undefined}
      onContextMenu={handleContextMenu}
      role={isClickable ? "button" : undefined}
      tabIndex={isClickable ? 0 : undefined}
      onKeyDown={
        isClickable
          ? (e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.currentTarget.click();
              }
            }
          : undefined
      }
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
        {confidencePercent !== null && (
          <Badge tone="info" title={getString("ux3-rec-match")}>
            {confidencePercent}%
          </Badge>
        )}
        {paper.inLibrary && paper.itemId && (
          <Badge tone="success">{getString("recommend-item-in-library")}</Badge>
        )}
        {paper.doi && (
          <span
            className="recommend-item-doi"
            title={paper.doi}
            style={{
              fontFamily: "var(--font-mono)",
              maxWidth: 180,
              overflow: "hidden",
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
            }}
          >
            {paper.doi}
          </span>
        )}
        {onDismiss && (
          <span
            role="button"
            tabIndex={0}
            aria-label={getString("ux3-rec-dismiss")}
            className="ml-auto flex-shrink-0 cursor-pointer px-[var(--space-0-5)] text-[length:var(--text-2xs)] text-[color:var(--fill-tertiary)] hover:text-[color:var(--fill-primary)]"
            title={getString("ux3-rec-dismiss")}
            onClick={(e) => {
              e.stopPropagation();
              onDismiss();
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                e.stopPropagation();
                onDismiss();
              }
            }}
          >
            {"\u00D7"}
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
