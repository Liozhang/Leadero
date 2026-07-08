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
  // ── Copy ──
  { id: "copy-items", l10n: "menuitem-copy-items", action: "copyItemFiles", group: "copy" },
  // ── Batch ──
  { id: "batch-normalize", l10n: "menuitem-batch-normalize", action: "batchNormalize", group: "batch" },
  { id: "batch-format-creators", l10n: "menuitem-batch-format-creators", action: "batchFormatCreators", group: "batch" },
  { id: "deduplicate-pdfs", l10n: "menuitem-deduplicate-pdfs", action: "deduplicatePdfs", group: "batch" },
  { id: "sep-batch", type: "separator" },
  // ── Analysis & Actions ──
  { id: "extract-references", l10n: "menuitem-extract-references", action: "extractReferences", group: "analysis" },
  { id: "build-graph", l10n: "menuitem-build-graph", action: "openPaperGraph", group: "analysis" },
  { id: "reset-citation-tracking", l10n: "menuitem-reset-citation-tracking", action: "resetCitationTracking", group: "analysis" },
  { id: "sep-analysis", type: "separator" },
  // ── Annotations ──
  { id: "sync-annotation-tags", l10n: "menuitem-sync-annotation-tags", action: "syncAnnotationTags", group: "annotations" },
  { id: "sep-annotations", type: "separator" },
  // ── Item Tracker ──
  { id: "track-item", l10n: "menuitem-track-item", action: "trackItem", group: "tracking" },
  { id: "untrack-item", l10n: "menuitem-untrack-item", action: "untrackItem", group: "tracking" },
  { id: "check-item-now", l10n: "menuitem-check-item-now", action: "checkItemNow", group: "tracking" },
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

  const menu = doc.createXULElement("menu");
  menu.id = TOOLS_MENU_ID;
  menu.setAttribute("label", getString("menuitem-leadero-label"));

  const menupopup = doc.createXULElement("menupopup");
  menupopup.id = `${TOOLS_MENU_ID}-popup`;

  const items: ToolsMenuItemDef[] = [
    // ── Chat ──
    { id: "open-chat", l10n: "tools-open-chat", action: "openChat" },
    { id: "sep-1", type: "separator" },
    // ── Knowledge ──
    { id: "open-brain", l10n: "tools-open-brain", action: "openBrainDashboard" },
    { id: "open-paper-graph", l10n: "tools-open-paper-graph", action: "openPaperGraph" },
    { id: "open-cross-domain", l10n: "tools-open-cross-domain", action: "openCrossDomainDiscovery" },
    { id: "sep-2", type: "separator" },
    // ── Research & Search ──
    { id: "open-research", l10n: "tools-open-research", action: "openResearchDashboard" },
    { id: "open-discovery", l10n: "tools-open-discovery", action: "openDiscoveryDashboard" },
    { id: "open-tracking", l10n: "tools-open-tracking", action: "openTrackingDashboard" },
    { id: "open-semantic-search", l10n: "tools-open-semantic-search", action: "semanticSearch" },
    { id: "open-search-literature", l10n: "tools-open-search-literature", action: "openSearchLiterature" },
    { id: "sep-3", type: "separator" },
    // ── Usage ──
    { id: "open-usage", l10n: "tools-open-usage", action: "openTokenUsage" },
    { id: "sep-4", type: "separator" },
    // ── System ──
    { id: "open-cron", l10n: "tools-open-cron-manager", action: "openCronManager" },
    { id: "open-pipeline-manager", l10n: "tools-open-pipeline-manager", action: "openPipelineManager" },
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
