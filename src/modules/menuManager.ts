/**
 * Zotero 8 MenuManager Integration
 *
 * Uses Z8's new MenuManager API for cleaner menu registration
 */

import { getString } from "../utils/locale";
import { log } from "../utils/logger";
import { config } from "../../package.json";

/**
 * Menu item definition (internal)
 */
interface MenuItem {
  id: string;
  label: string;
  action: string;
  icon?: string;
}

/**
 * Handle menu action
 */
function handleMenuAction(action: string): void {
  log("Menu action triggered:", action);

  if (addon && addon.hooks && addon.hooks.onShortcuts) {
    addon.hooks.onShortcuts(action);
  }
}

/**
 * Register all Claw menus using Zotero 8 MenuManager API
 */
export function registerMenus(): void {
  try {
    const MenuManager = (Zotero as any).MenuManager;
    if (!MenuManager) {
      throw new Error("MenuManager not available");
    }

    const clawLabel = getString("menuitem-claw-label") || "Claw";

    // Register item tree context menu
    MenuManager.registerMenu({
      menuID: "item-context-menu",
      pluginID: addon.data.config.addonID,
      target: "main/library/item",
      menus: [
        {
          menuType: "submenu",
          l10nID: "menuitem-claw-label",
          icon: "chrome://zotero/skin/16/universal/chat.svg",
          menus: [
            {
              menuType: "menuitem",
              l10nID: "menuitem-ask-claw",
              icon: "chrome://zotero/skin/16/universal/chat.svg",
              onCommand: () => handleMenuAction("askClaw"),
            },
            {
              menuType: "menuitem",
              l10nID: "menuitem-summarize",
              icon: "chrome://zotero/skin/16/universal/document.svg",
              onCommand: () => handleMenuAction("summarize"),
            },
            {
              menuType: "menuitem",
              l10nID: "menuitem-generate-notes",
              icon: "chrome://zotero/skin/16/universal/note.svg",
              onCommand: () => handleMenuAction("generateNotes"),
            },
            {
              menuType: "menuitem",
              l10nID: "menuitem-find-related",
              icon: "chrome://zotero/skin/16/universal/search.svg",
              onCommand: () => handleMenuAction("findRelated"),
            },
          ],
        },
      ],
    });

    log("Menus registered using MenuManager API");
  } catch (e) {
    log("MenuManager registration failed:", e);
  }
}

/**
 * Unregister all menus
 */
export function unregisterMenus(): void {
  const MenuManager = (Zotero as any).MenuManager;
  if (MenuManager) {
    try {
      MenuManager.unregisterMenu("item-context-menu");
      log("Unregistered menus");
    } catch (e) {
      log("Failed to unregister menus:", e);
    }
  }
}

// ==================== Tools Menu ====================

const TOOLS_MENU_ID = "zoteroclaw-tools-menu";

interface ToolsMenuItemDef {
  id: string;
  l10n?: string;
  action?: string;
  type?: "separator";
}

/**
 * Register Claw submenu in Zotero's top Tools menu
 */
export function registerToolsMenu(win: Window): void {
  const doc = win.document;
  const toolsPopup = doc.getElementById("menu_ToolsPopup");
  if (!toolsPopup) {
    log("menu_ToolsPopup not found");
    return;
  }

  // Avoid duplicate registration
  if (doc.getElementById(TOOLS_MENU_ID)) return;

  // Separator before the submenu
  const separator = doc.createXULElement("menuseparator");
  separator.id = `${TOOLS_MENU_ID}-separator`;

  // Create Claw submenu
  const menu = doc.createXULElement("menu");
  menu.id = TOOLS_MENU_ID;
  menu.setAttribute("label", getString("menuitem-claw-label") || "Claw");

  const menupopup = doc.createXULElement("menupopup");
  menupopup.id = `${TOOLS_MENU_ID}-popup`;

  const items: ToolsMenuItemDef[] = [
    { id: "open-chat", l10n: "tools-open-chat", action: "openChat" },
    { id: "command-mode", l10n: "tools-command-mode", action: "commandMode" },
    { id: "ask-claw", l10n: "menuitem-ask-claw", action: "askClaw" },
    { id: "sep-1", type: "separator" },
    { id: "summarize", l10n: "menuitem-summarize", action: "summarize" },
    { id: "generate-notes", l10n: "menuitem-generate-notes", action: "generateNotes" },
    { id: "find-related", l10n: "menuitem-find-related", action: "findRelated" },
    { id: "sep-2", type: "separator" },
    { id: "preferences", l10n: "tools-open-prefs", action: "openPrefs" },
  ];

  for (const item of items) {
    if (item.type === "separator") {
      const sep = doc.createXULElement("menuseparator");
      menupopup.appendChild(sep);
      continue;
    }
    const menuitem = doc.createXULElement("menuitem");
    menuitem.id = `zoteroclaw-tools-${item.id}`;
    menuitem.setAttribute("label", getString(item.l10n!) || item.id);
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

  log("Tools menu registered");
}

/**
 * Unregister Claw submenu from Tools menu
 */
export function unregisterToolsMenu(win: Window): void {
  const doc = win.document;
  const separator = doc.getElementById(`${TOOLS_MENU_ID}-separator`);
  const menu = doc.getElementById(TOOLS_MENU_ID);
  separator?.remove();
  menu?.remove();
}

/**
 * Get selected item IDs from current context
 */
export function getSelectedItemIds(): number[] {
  const zoteroPane = (Zotero as any).getActiveZoteroPane?.();
  if (!zoteroPane) return [];

  const selectedItems = zoteroPane.getSelectedItems();
  if (!selectedItems) return [];

  return selectedItems.map((item: Zotero.Item) => item.id);
}

/**
 * Get currently selected text in Reader
 */
export function getReaderSelection(): { text: string; itemID: number } | null {
  const reader = (Zotero as any).Reader._getSelectedReader();
  if (!reader) return null;

  const selectedText = reader.getSelectedText();
  if (!selectedText) return null;

  const itemID = reader.itemID;
  return { text: selectedText, itemID };
}
