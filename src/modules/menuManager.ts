/**
 * Zotero 8 MenuManager Integration
 *
 * Uses Z8's new MenuManager API for cleaner menu registration.
 * NOTE: l10nID doesn't resolve correctly with plugin Fluent bundles,
 * so we use label + getString() for reliable i18n.
 */

import { getString } from "../utils/locale";

import { config } from "../../package.json";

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

    // Register item tree context menu
    MenuManager.registerMenu({
      menuID: "item-context-menu",
      pluginID: addon.data.config.addonID,
      target: "main/library/item",
      menus: [
        {
          menuType: "submenu",
          label: getString("menuitem-leadero-label"),
          icon: "chrome://zotero/skin/16/universal/chat.svg",
          menus: [
            {
              menuType: "menuitem",
              label: getString("menuitem-leadero-ask"),
              icon: "chrome://zotero/skin/16/universal/chat.svg",
              onCommand: () => handleMenuAction("askLeadero"),
            },
            {
              menuType: "menuitem",
              label: getString("menuitem-summarize"),
              icon: "chrome://zotero/skin/16/universal/document.svg",
              onCommand: () => handleMenuAction("summarize"),
            },
            {
              menuType: "menuitem",
              label: getString("menuitem-generate-notes"),
              icon: "chrome://zotero/skin/16/universal/note.svg",
              onCommand: () => handleMenuAction("generateNotes"),
            },
            {
              menuType: "menuitem",
              label: getString("menuitem-find-related"),
              icon: "chrome://zotero/skin/16/universal/search.svg",
              onCommand: () => handleMenuAction("findRelated"),
            },
            {
              menuType: "separator",
            },
            {
              menuType: "submenu",
              label: getString("menuitem-batch-operations"),
              menus: [
                {
                  menuType: "menuitem",
                  label: getString("menuitem-batch-normalize"),
                  onCommand: () => handleMenuAction("batchNormalize"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-batch-format-creators"),
                  onCommand: () => handleMenuAction("batchFormatCreators"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-batch-rename-attachments"),
                  onCommand: () => handleMenuAction("batchRenameAttachments"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-batch-check-attachments"),
                  onCommand: () => handleMenuAction("batchCheckAttachments"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-merge-duplicates"),
                  onCommand: () => handleMenuAction("mergeDuplicates"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-batch-replace-field"),
                  onCommand: () => handleMenuAction("batchReplaceField"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-batch-move-attachments"),
                  onCommand: () => handleMenuAction("batchMoveAttachments"),
                },
              ],
            },
            {
              menuType: "separator",
            },
            {
              menuType: "submenu",
              label: getString("menuitem-analysis-operations"),
              menus: [
                {
                  menuType: "menuitem",
                  label: getString("menuitem-suggest-tags"),
                  onCommand: () => handleMenuAction("suggestTags"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-find-backlinks"),
                  onCommand: () => handleMenuAction("findBacklinks"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-research-trends"),
                  onCommand: () => handleMenuAction("researchTrends"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-smart-recommend"),
                  onCommand: () => handleMenuAction("smartRecommend"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-smart-summary"),
                  onCommand: () => handleMenuAction("smartSummary"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-build-graph"),
                  onCommand: () => handleMenuAction("buildGraph"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-fulltext-qa"),
                  onCommand: () => handleMenuAction("fulltextQA"),
                },
              ],
            },
            {
              menuType: "separator",
            },
            {
              menuType: "submenu",
              label: getString("menuitem-annotation-operations"),
              menus: [
                {
                  menuType: "menuitem",
                  label: getString("menuitem-sync-annotation-tags"),
                  onCommand: () => handleMenuAction("syncAnnotationTags"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-export-annotations-grouped"),
                  onCommand: () => handleMenuAction("exportAnnotationsGrouped"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-export-annotations-structured"),
                  onCommand: () => handleMenuAction("exportAnnotationsStructured"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-export-image-annotations"),
                  onCommand: () => handleMenuAction("exportImageAnnotations"),
                },
                {
                  menuType: "menuitem",
                  label: getString("menuitem-detect-external-annotations"),
                  onCommand: () => handleMenuAction("detectExternalAnnotations"),
                },
              ],
            },
            {
              menuType: "separator",
            },
            {
              menuType: "menuitem",
              label: getString("menuitem-check-retraction"),
              onCommand: () => handleMenuAction("checkRetraction"),
            },
            {
              menuType: "menuitem",
              label: getString("menuitem-find-pdf"),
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

  // 已清理: 移除 command-mode (Command Mode) 和 ask-leadero (Ask Leadero)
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
