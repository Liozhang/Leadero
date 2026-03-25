/**
 * Zotero 8 MenuManager Integration
 *
 * Uses Z8's new MenuManager API for cleaner menu registration
 */

import { getString } from "../utils/locale";
import { log } from "../utils/logger";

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
      MenuManager.unregisterMenu(
        addon.data.config.addonID,
        "item-context-menu",
      );
      log("Unregistered menus");
    } catch (e) {
      log("Failed to unregister menus:", e);
    }
  }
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
