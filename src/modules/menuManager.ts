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
}

const MENU_ITEMS: MenuItemDef[] = [
  // ── Batch ──
  { id: "batch-normalize", l10n: "menuitem-batch-normalize", action: "batchNormalize", group: "batch" },
  { id: "batch-format-creators", l10n: "menuitem-batch-format-creators", action: "batchFormatCreators", group: "batch" },
  { id: "batch-rename-attachments", l10n: "menuitem-batch-rename-attachments", action: "batchRenameAttachments", group: "batch" },
  { id: "batch-check-attachments", l10n: "menuitem-batch-check-attachments", action: "batchCheckAttachments", group: "batch" },
  { id: "merge-duplicates", l10n: "menuitem-merge-duplicates", action: "mergeDuplicates", group: "batch" },
  { id: "batch-replace-field", l10n: "menuitem-batch-replace-field", action: "batchReplaceField", group: "batch" },
  { id: "batch-move-attachments", l10n: "menuitem-batch-move-attachments", action: "batchMoveAttachments", group: "batch" },
  { id: "sep-batch", type: "separator" },
  // ── Analysis ──
  { id: "suggest-tags", l10n: "menuitem-suggest-tags", action: "suggestTags", group: "analysis" },
  { id: "find-backlinks", l10n: "menuitem-find-backlinks", action: "findBacklinks", group: "analysis" },
  { id: "research-trends", l10n: "menuitem-research-trends", action: "researchTrends", group: "analysis" },
  { id: "smart-recommend", l10n: "menuitem-smart-recommend", action: "smartRecommend", group: "analysis" },
  { id: "smart-summary", l10n: "menuitem-smart-summary", action: "smartSummary", group: "analysis" },
  { id: "build-graph", l10n: "menuitem-build-graph", action: "buildGraph", group: "analysis" },
  { id: "sep-analysis", type: "separator" },
  // ── Annotations ──
  { id: "sync-annotation-tags", l10n: "menuitem-sync-annotation-tags", action: "syncAnnotationTags", group: "annotations" },
  { id: "export-annotations-grouped", l10n: "menuitem-export-annotations-grouped", action: "exportAnnotationsGrouped", group: "annotations" },
  { id: "export-annotations-structured", l10n: "menuitem-export-annotations-structured", action: "exportAnnotationsStructured", group: "annotations" },
  { id: "export-image-annotations", l10n: "menuitem-export-image-annotations", action: "exportImageAnnotations", group: "annotations" },
  { id: "detect-external-annotations", l10n: "menuitem-detect-external-annotations", action: "detectExternalAnnotations", group: "annotations" },
  { id: "sep-misc", type: "separator" },
  // ── Misc ──
  { id: "check-retraction", l10n: "menuitem-check-retraction", action: "checkRetraction" },
  { id: "find-pdf", l10n: "menuitem-find-pdf", action: "findPdf" },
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
  menu.setAttribute("label", getString("menuitem-leadero-label") || "Leadero");
  menu.classList.add("menu-iconic");
  (menu as HTMLElement).style.setProperty("--custom-menu-icon-light", "url(chrome://zotero/skin/16/universal/chat.svg)");
  (menu as HTMLElement).style.setProperty("--custom-menu-icon-dark", "url(chrome://zotero/skin/16/universal/chat.svg)");

  const menupopup = doc.createXULElement("menupopup");
  menupopup.id = MENU_POPUP_ID;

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

  const separator = doc.createXULElement("menuseparator");
  separator.id = `${TOOLS_MENU_ID}-separator`;

  const menu = doc.createXULElement("menu");
  menu.id = TOOLS_MENU_ID;
  menu.setAttribute("label", getString("menuitem-leadero-label") || "Leadero");

  const menupopup = doc.createXULElement("menupopup");
  menupopup.id = `${TOOLS_MENU_ID}-popup`;

  const items: ToolsMenuItemDef[] = [
    { id: "open-chat", l10n: "tools-open-chat", action: "openChat" },
    { id: "sep-1", type: "separator" },
    { id: "open-brain", l10n: "tools-open-brain", action: "openBrainDashboard" },
    { id: "open-research", l10n: "tools-open-research", action: "openResearchDashboard" },
    { id: "open-usage", l10n: "tools-open-usage", action: "openTokenUsage" },
    { id: "open-graph", l10n: "tools-open-graph", action: "openGraphDashboard" },
    { id: "open-extract", l10n: "tools-extract-references", action: "extractReferences" },
    { id: "open-discovery", l10n: "tools-open-discovery", action: "openDiscoveryDashboard" },
    { id: "sep-2", type: "separator" },
    { id: "open-cron", l10n: "tools-open-cron-manager", action: "openCronManager" },
    { id: "user-profile", l10n: "tools-open-profile", action: "openProfile" },
    { id: "library-health-check", l10n: "tools-library-health-check", action: "libraryHealthCheck" },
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
  toolsPopup.insertBefore(separator, insertBefore);
  toolsPopup.insertBefore(menu, insertBefore);
}

export function unregisterToolsMenu(win: Window): void {
  const doc = win.document;
  const separator = doc.getElementById(`${TOOLS_MENU_ID}-separator`);
  const menu = doc.getElementById(TOOLS_MENU_ID);
  separator?.remove();
  menu?.remove();
}

export function getSelectedItemIds(): number[] {
  const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
  if (!zoteroPane) return [];

  const selectedItems = zoteroPane.getSelectedItems();
  if (!selectedItems) return [];

  return selectedItems.map((item: Zotero.Item) => item.id);
}
