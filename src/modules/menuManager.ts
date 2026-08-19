/**
 * Zotero Item Context Menu
 *
 * Uses direct XUL DOM manipulation (same approach as Tools menu).
 * MenuManager.registerMenu() was causing "Uncaught (in promise) undefined"
 * on every right-click after the first, so we bypass it entirely.
 */

import { getString } from "../utils/locale";

import { config } from "../../package.json";

const MENU_ID = "leadero-itemmenu";
const MENU_POPUP_ID = `${MENU_ID}-popup`;

interface MenuItemDef {
  id: string;
  l10n?: string;
  action?: string;
  type?: "separator";
  group?: string;
  /**
   * Whether the action needs at least one selected item (used to gray the
   * menuitem out via onpopupshowing when the selection is empty, UX-H9).
   * Defaults to true; only chat-style actions that work without a
   * selection (opening a chat) opt out.
   */
  requiresSelection?: boolean;
}

const MENU_ITEMS: MenuItemDef[] = [
  // ── Ask / Chat ──
  {
    id: "ask-leadero",
    l10n: "menuitem-leadero-ask",
    action: "askLeadero",
    group: "chat",
    requiresSelection: false,
  },
  {
    id: "summarize",
    l10n: "menuitem-summarize",
    action: "summarize",
    group: "chat",
  },
  {
    id: "import-article",
    l10n: "menuitem-import-article",
    action: "importArticle",
    group: "chat",
    requiresSelection: false,
  },
  {
    id: "fulltext-qa",
    l10n: "menuitem-fulltext-qa",
    action: "fulltextQA",
    group: "chat",
  },
  {
    id: "ask-paper",
    l10n: "menuitem-ask-paper",
    action: "askPaper",
    group: "chat",
  },
  {
    id: "score-paper",
    l10n: "menuitem-score-paper",
    action: "scorePaper",
    group: "chat",
  },
  { id: "sep-chat", type: "separator" },
  // ── Copy ──
  {
    id: "copy-items",
    l10n: "menuitem-copy-items",
    action: "copyItemFiles",
    group: "copy",
  },
  // ── Batch ──
  {
    id: "batch-normalize",
    l10n: "menuitem-batch-normalize",
    action: "batchNormalize",
    group: "batch",
  },
  {
    id: "batch-format-creators",
    l10n: "menuitem-batch-format-creators",
    action: "batchFormatCreators",
    group: "batch",
  },
  {
    id: "batch-rename-attachments",
    l10n: "menuitem-batch-rename-attachments",
    action: "batchRenameAttachments",
    group: "batch",
  },
  {
    id: "batch-check-attachments",
    l10n: "menuitem-batch-check-attachments",
    action: "batchCheckAttachments",
    group: "batch",
    requiresSelection: false,
  },
  {
    id: "merge-duplicates",
    l10n: "menuitem-merge-duplicates",
    action: "mergeDuplicates",
    group: "batch",
    requiresSelection: false,
  },
  {
    id: "deduplicate-pdfs",
    l10n: "menuitem-deduplicate-pdfs",
    action: "deduplicatePdfs",
    group: "batch",
  },
  { id: "sep-batch", type: "separator" },
  // ── Analysis & Actions ──
  {
    id: "suggest-tags",
    l10n: "menuitem-suggest-tags",
    action: "suggestTags",
    group: "analysis",
  },
  {
    id: "find-backlinks",
    l10n: "menuitem-find-backlinks",
    action: "findBacklinks",
    group: "analysis",
  },
  {
    id: "research-trends",
    l10n: "menuitem-research-trends",
    action: "researchTrends",
    group: "analysis",
    requiresSelection: false,
  },
  {
    id: "smart-recommend",
    l10n: "menuitem-smart-recommend",
    action: "smartRecommend",
    group: "analysis",
  },
  {
    id: "extract-references",
    l10n: "menuitem-extract-references",
    action: "extractReferences",
    group: "analysis",
  },
  {
    id: "reset-citation-tracking",
    l10n: "menuitem-reset-citation-tracking",
    action: "resetCitationTracking",
    group: "analysis",
  },
  {
    id: "format-citation",
    l10n: "menuitem-format-citation",
    action: "formatCitation",
    group: "analysis",
  },
  {
    id: "generate-bibliography",
    l10n: "menuitem-generate-bibliography",
    action: "generateBibliography",
    group: "analysis",
  },
  { id: "sep-analysis", type: "separator" },
  // ── Annotations ──
  {
    id: "sync-annotation-tags",
    l10n: "menuitem-sync-annotation-tags",
    action: "syncAnnotationTags",
    group: "annotations",
  },
  {
    id: "export-annotations-grouped",
    l10n: "menuitem-export-annotations-grouped",
    action: "exportAnnotationsGrouped",
    group: "annotations",
  },
  {
    id: "export-image-annotations",
    l10n: "menuitem-export-image-annotations",
    action: "exportImageAnnotations",
    group: "annotations",
  },
  { id: "sep-annotations", type: "separator" },
  // ── Export ──
  {
    id: "export-notes",
    l10n: "menuitem-export-notes",
    action: "exportNotes",
    group: "export",
  },
  {
    id: "export-bibtex",
    l10n: "menuitem-export-bibtex",
    action: "exportBibtex",
    group: "export",
  },
  {
    id: "export-note-as-docx",
    l10n: "menuitem-export-note-as-docx",
    action: "exportNoteAsDocx",
    group: "export",
  },
  { id: "sep-export", type: "separator" },
  // ── Item Tracker ──
  {
    // Unified tracking: paper citations + authors + journal via resolvers.
    id: "track-item-unified",
    l10n: "menuitem-track-item-unified",
    action: "trackItemUnified",
    group: "tracking",
  },
  {
    id: "track-item",
    l10n: "menuitem-track-item",
    action: "trackItem",
    group: "tracking",
  },
  {
    id: "untrack-item",
    l10n: "menuitem-untrack-item",
    action: "untrackItem",
    group: "tracking",
  },
  {
    id: "check-item-now",
    l10n: "menuitem-check-item-now",
    action: "checkItemNow",
    group: "tracking",
  },
];

/**
 * Register the Leadero submenu in the item context menu using XUL DOM.
 * Must be called per-window (from onMainWindowLoad).
 */
export function registerMenus(win: Window): void {
  const doc = win.document;
  const itemPopup = doc.getElementById("zotero-itemmenu");
  if (!itemPopup) return;

  // Prevent double-registration
  if (doc.getElementById(MENU_ID)) return;

  // Separator before our menu
  const separator = doc.createXULElement("menuseparator");
  separator.id = `${MENU_ID}-separator`;

  // Top-level menu (submenu)
  const menu = doc.createXULElement("menu");
  menu.id = MENU_ID;
  menu.setAttribute("label", getString("menuitem-leadero-label"));
  menu.classList.add("menu-iconic");
  // 品牌化（补 T）：顶层菜单用 leadero 自有图标，与进度窗/桌面通知同源
  const brandIcon = "url(chrome://leadero/content/icons/icon.svg)";
  (menu as HTMLElement).style.setProperty(
    "--custom-menu-icon-light",
    brandIcon,
  );
  (menu as HTMLElement).style.setProperty("--custom-menu-icon-dark", brandIcon);

  const menupopup = doc.createXULElement("menupopup");
  menupopup.id = MENU_POPUP_ID;

  // Gray out selection-dependent items when nothing is selected (UX-H9).
  // Low-cost XUL approach: toggle `disabled` on popupshowing.
  menupopup.addEventListener("popupshowing", () => {
    const hasSelection = getSelectedItemIds().length > 0;
    for (const item of MENU_ITEMS) {
      if (item.type === "separator" || item.requiresSelection === false)
        continue;
      const menuitem = doc.getElementById(`leadero-ctx-${item.id}`);
      if (!menuitem) continue;
      if (hasSelection) {
        menuitem.removeAttribute("disabled");
      } else {
        menuitem.setAttribute("disabled", "true");
      }
    }
  });

  for (const item of MENU_ITEMS) {
    if (item.type === "separator") {
      const sep = doc.createXULElement("menuseparator");
      menupopup.appendChild(sep);
      continue;
    }
    const menuitem = doc.createXULElement("menuitem");
    menuitem.id = `leadero-ctx-${item.id}`;
    menuitem.setAttribute("label", getString(item.l10n as any) || item.id);
    menuitem.setAttribute(
      "oncommand",
      `Zotero.${config.addonInstance}.hooks.onShortcuts("${item.action}")`,
    );
    menupopup.appendChild(menuitem);
  }

  menu.appendChild(menupopup);
  itemPopup.appendChild(separator);
  itemPopup.appendChild(menu);
}

/**
 * Unregister the Leadero submenu from the item context menu.
 */
export function unregisterMenus(win: Window): void {
  const doc = win.document;
  const separator = doc.getElementById(`${MENU_ID}-separator`);
  const menu = doc.getElementById(MENU_ID);
  separator?.remove();
  menu?.remove();
}

// ==================== Tools Menu ====================

const TOOLS_MENU_ID = "leadero-tools-menu";

interface ToolsMenuItemDef {
  id: string;
  l10n?: string;
  action?: string;
  type?: "separator";
}

export function registerToolsMenu(win: Window): void {
  const doc = win.document;
  const toolsPopup = doc.getElementById("menu_ToolsPopup");
  if (!toolsPopup) {
    return;
  }

  if (doc.getElementById(TOOLS_MENU_ID)) return;

  const menu = doc.createXULElement("menu");
  menu.id = TOOLS_MENU_ID;
  menu.setAttribute("label", getString("menuitem-leadero-label"));

  const menupopup = doc.createXULElement("menupopup");
  menupopup.id = `${TOOLS_MENU_ID}-popup`;

  const items: ToolsMenuItemDef[] = [
    // ── System ──
    // Chat 和 Cron 入口已移入 Hub（Chat func + Settings 定时任务面板）。
    // 独立 Chat/Cron 窗口代码保留但不从菜单直达。
    { id: "open-hub", l10n: "tools-open-hub", action: "openHub" },
  ];

  for (const item of items) {
    if (item.type === "separator") {
      const sep = doc.createXULElement("menuseparator");
      menupopup.appendChild(sep);
      continue;
    }
    const menuitem = doc.createXULElement("menuitem");
    menuitem.id = `leadero-tools-${item.id}`;
    menuitem.setAttribute("label", getString(item.l10n as any) || item.id);
    menuitem.setAttribute(
      "oncommand",
      `Zotero.${config.addonInstance}.hooks.onShortcuts("${item.action}")`,
    );
    menupopup.appendChild(menuitem);
  }

  menu.appendChild(menupopup);

  // Insert before menu_Tools_ris (Manage citations) if available
  const insertBefore =
    doc.getElementById("menu_Tools_ris") || toolsPopup.lastChild;
  toolsPopup.insertBefore(menu, insertBefore);
}

export function unregisterToolsMenu(win: Window): void {
  const doc = win.document;
  const menu = doc.getElementById(TOOLS_MENU_ID);
  menu?.remove();
}

export function getSelectedItemIds(): number[] {
  const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
  if (!zoteroPane) return [];

  const selectedItems = zoteroPane.getSelectedItems();
  if (!selectedItems) return [];

  return selectedItems.map((item: Zotero.Item) => item.id);
}
