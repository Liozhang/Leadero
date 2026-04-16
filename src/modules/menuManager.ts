/**
 * Zotero 8 MenuManager Integration
 *
 * Uses Z8's new MenuManager API for menu structure (icons, submenus, grouping).
 * MenuManager sets data-l10n-id on elements, but plugin FTL bundles are NOT
 * registered with Zotero's global Fluent system, so l10nID resolution always
 * returns blank text. We work around this by patching label attributes via
 * getString() after MenuManager creates the DOM elements on popupshowing.
 */

import { getLocaleID, getString } from "../utils/locale";
import type { FluentMessageId } from "../../typings/i10n";

import { config } from "../../package.json";

const L10N_PREFIX = `${config.addonRef}-`;

// ==================== Label Patching ====================

/**
 * Recursively set label attribute on all elements with data-l10n-id
 * starting with the plugin prefix. MenuManager sets data-l10n-id but
 * Zotero's Fluent can't resolve plugin FTL keys, so we patch labels
 * manually using getString().
 */
function patchLabelsInPopup(popup: Element): void {
  const elements = popup.querySelectorAll(`[data-l10n-id^="${L10N_PREFIX}"]`);
  for (const elem of elements) {
    const l10nId = elem.getAttribute("data-l10n-id");
    if (!l10nId) continue;
    // Strip "leadero-" prefix to get the original FTL key
    const originalKey = l10nId.substring(L10N_PREFIX.length) as FluentMessageId;
    const label = getString(originalKey);
    if (label) {
      elem.setAttribute("label", label);
    }
  }
}

/**
 * Set up a popupshowing listener that patches menu labels after
 * MenuManager.updateMenuPopup() has created the DOM elements.
 * Must be called once per window.
 */
export function initMenuLabelPatcher(win: Window): void {
  win.document.addEventListener("popupshowing", (event: Event) => {
    const target = event.target as Element;
    if (!(target instanceof win.XULElement)) return;
    // Run after MenuManager's updateMenuPopup has populated the popup
    win.setTimeout(() => {
      patchLabelsInPopup(target);
    }, 0);
  });
}

function handleMenuAction(action: string): void {

  if (addon && addon.hooks && addon.hooks.onShortcuts) {
    addon.hooks.onShortcuts(action);
  }
}

export function registerMenus(): void {
  try {
    const MenuManager = (Zotero as any).MenuManager;
    if (!MenuManager) {
      throw new Error("MenuManager not available");
    }

    // Patch labels on popupshowing since MenuManager's l10nID can't
    // resolve plugin FTL keys (not registered with global Fluent)
    const win = Zotero.getMainWindow();
    if (win) {
      initMenuLabelPatcher(win);
    }

    // Register item tree context menu
    MenuManager.registerMenu({
      menuID: "item-context-menu",
      pluginID: addon.data.config.addonID,
      target: "main/library/item",
      menus: [
        {
          menuType: "submenu",
          l10nID: getLocaleID("menuitem-leadero-label"),
          icon: "chrome://zotero/skin/16/universal/chat.svg",
          menus: [
            {
              menuType: "separator",
            },
            {
              menuType: "submenu",
              l10nID: getLocaleID("menuitem-batch-operations"),
              menus: [
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-batch-normalize"),
                  onCommand: () => handleMenuAction("batchNormalize"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-batch-format-creators"),
                  onCommand: () => handleMenuAction("batchFormatCreators"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-batch-rename-attachments"),
                  onCommand: () => handleMenuAction("batchRenameAttachments"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-batch-check-attachments"),
                  onCommand: () => handleMenuAction("batchCheckAttachments"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-merge-duplicates"),
                  onCommand: () => handleMenuAction("mergeDuplicates"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-batch-replace-field"),
                  onCommand: () => handleMenuAction("batchReplaceField"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-batch-move-attachments"),
                  onCommand: () => handleMenuAction("batchMoveAttachments"),
                },
              ],
            },
            {
              menuType: "separator",
            },
            {
              menuType: "submenu",
              l10nID: getLocaleID("menuitem-analysis-operations"),
              menus: [
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-suggest-tags"),
                  onCommand: () => handleMenuAction("suggestTags"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-find-backlinks"),
                  onCommand: () => handleMenuAction("findBacklinks"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-research-trends"),
                  onCommand: () => handleMenuAction("researchTrends"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-smart-recommend"),
                  onCommand: () => handleMenuAction("smartRecommend"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-smart-summary"),
                  onCommand: () => handleMenuAction("smartSummary"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-build-graph"),
                  onCommand: () => handleMenuAction("buildGraph"),
                },
              ],
            },
            {
              menuType: "separator",
            },
            {
              menuType: "submenu",
              l10nID: getLocaleID("menuitem-annotation-operations"),
              menus: [
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-sync-annotation-tags"),
                  onCommand: () => handleMenuAction("syncAnnotationTags"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-export-annotations-grouped"),
                  onCommand: () => handleMenuAction("exportAnnotationsGrouped"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-export-annotations-structured"),
                  onCommand: () => handleMenuAction("exportAnnotationsStructured"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-export-image-annotations"),
                  onCommand: () => handleMenuAction("exportImageAnnotations"),
                },
                {
                  menuType: "menuitem",
                  l10nID: getLocaleID("menuitem-detect-external-annotations"),
                  onCommand: () => handleMenuAction("detectExternalAnnotations"),
                },
              ],
            },
            {
              menuType: "menuitem",
              l10nID: getLocaleID("menuitem-check-retraction"),
              onCommand: () => handleMenuAction("checkRetraction"),
            },
            {
              menuType: "menuitem",
              l10nID: getLocaleID("menuitem-find-pdf"),
              onCommand: () => handleMenuAction("findPdf"),
            },
          ],
        },
      ],
    });

  } catch (e) {
  }
}

export function unregisterMenus(): void {
  const MenuManager = (Zotero as any).MenuManager;
  if (MenuManager) {
    try {
      MenuManager.unregisterMenu("item-context-menu");
    } catch (e) {
    }
  }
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
