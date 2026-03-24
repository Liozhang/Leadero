/**
 * Zotero 8 MenuManager Integration
 *
 * Uses Z8's new MenuManager API for cleaner menu registration
 */

import { getString } from "../utils/locale";
import { log } from "../utils/logger";

/**
 * Menu item definition
 */
interface MenuItem {
  id: string;
  label: string;
  action: string;
  icon?: string;
  shortcut?: string;
}

/**
 * Menu definition
 */
interface MenuDefinition {
  id: string;
  label: string;
  icon: string;
  items: MenuItem[];
}

/**
 * Claw menu definitions
 */
const CLAW_MENUS: MenuDefinition[] = [
  {
    id: "zoteroclaw-item-menu",
    label: getString("menuitem-claw-label") || "Claw",
    icon: "chrome://zotero/skin/16/universal/chat.svg",
    items: [
      {
        id: "ask-claw",
        label: getString("menuitem-ask-claw") || "Ask Claw",
        action: "askClaw",
        icon: "chrome://zotero/skin/16/universal/chat.svg",
      },
      {
        id: "summarize",
        label: getString("menuitem-summarize") || "Summarize",
        action: "summarize",
        icon: "chrome://zotero/skin/16/universal/document.svg",
      },
      {
        id: "generate-notes",
        label: getString("menuitem-generate-notes") || "Generate Notes",
        action: "generateNotes",
        icon: "chrome://zotero/skin/16/universal/note.svg",
      },
      {
        id: "find-related",
        label: getString("menuitem-find-related") || "Find Related",
        action: "findRelated",
        icon: "chrome://zotero/skin/16/universal/search.svg",
      },
    ],
  },
];

/**
 * Reader context menu definition
 */
const READER_MENU_ITEMS: MenuItem[] = [
  {
    id: "ask-about-selection",
    label: "Ask Claw about selection",
    action: "askAboutSelection",
    icon: "chrome://zotero/skin/16/universal/chat.svg",
  },
  {
    id: "explain-selection",
    label: "Explain with AI",
    action: "explainSelection",
    icon: "chrome://zotero/skin/16/universal/wrench.svg",
  },
  {
    id: "translate-selection",
    label: "Translate",
    action: "translateSelection",
    icon: "chrome://zotero/skin/16/universal/language.svg",
  },
];

/**
 * Register all Claw menus using Zotero 8 MenuManager API
 */
export function registerMenus(): void {
  try {
    // Register item tree context menu
    registerItemContextMenu();

    // Register Reader context menu
    registerReaderContextMenu();

    log("Menus registered using MenuManager API");
  } catch (e) {
    log("MenuManager registration failed, falling back to legacy method:", e);
    // Fallback to legacy method if MenuManager not available
    registerLegacyMenus();
  }
}

/**
 * Register item tree context menu
 */
function registerItemContextMenu(): void {
  const MenuManager = (Zotero as any).MenuManager;
  if (!MenuManager) {
    throw new Error("MenuManager not available");
  }

  CLAW_MENUS.forEach((menuDef) => {
    // Check if menu already exists
    const existingId = `zotero-itemmenu-${menuDef.id}`;

    // Build menu structure
    const menuItems = menuDef.items.map((item) => ({
      id: `${existingId}-${item.id}`,
      label: item.label,
      icon: item.icon || menuDef.icon,
      commandListener: (_event: Event) => {
        handleMenuAction(item.action);
      },
    }));

    // Register using MenuManager
    MenuManager.registerMenu({
      id: existingId,
      popup: {
        id: `${existingId}-popup`,
        onCommand: (event: Event) => {
          const target = event.target as HTMLElement;
          const action = target.dataset.action;
          if (action) {
            handleMenuAction(action);
          }
        },
      },
      children: [
        {
          type: "separator",
          id: `${existingId}-sep`,
        },
        {
          type: "menu",
          id: existingId,
          label: menuDef.label,
          image: menuDef.icon,
          children: menuItems as any[],
        },
      ],
    });
  });
}

/**
 * Register Reader context menu
 */
function registerReaderContextMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader) return;

  // Register annotation context menu
  Reader.registerEventListener("createAnnotationContextMenu", (event: any) => {
    const { doc, popup } = event;

    // Add separator
    const separator = doc.createElement("menuseparator");
    separator.className = "zoteroclaw-separator";
    popup.appendChild(separator);

    // Add menu items
    READER_MENU_ITEMS.forEach((item) => {
      const menuItem = doc.createElement("menuitem");
      menuItem.setAttribute("label", item.label);
      menuItem.setAttribute("class", "menuitem-iconic zoteroclaw-reader-item");
      if (item.icon) {
        menuItem.setAttribute("image", item.icon);
      }
      menuItem.dataset.action = item.action;
      menuItem.addEventListener("command", () => handleMenuAction(item.action));
      popup.appendChild(menuItem);
    });
  });
}

/**
 * Handle menu action
 */
function handleMenuAction(action: string): void {
  log("Menu action triggered:", action);

  // Delegate to hooks
  if (addon && addon.hooks && addon.hooks.onShortcuts) {
    addon.hooks.onShortcuts(action);
  }
}

/**
 * Legacy menu registration (fallback)
 * Uses old XUL creation method
 */
function registerLegacyMenus(): void {
  const doc = Zotero.getMainWindow()?.document;
  if (!doc) return;

  const menuIcon = `chrome://${addon.data.config.addonRef}/content/icons/icon.svg`;
  const itemMenuPopup = doc.querySelector("#zotero-itemmenu") as XUL.MenuPopup;
  if (!itemMenuPopup) return;

  // Create separator
  const separator = doc.createXULElement("menuseparator");
  separator.setAttribute("id", "zotero-itemmenu-zoteroclaw-sep");
  itemMenuPopup.appendChild(separator);

  // Create parent menu
  const menu = doc.createXULElement("menu");
  menu.setAttribute("id", "zotero-itemmenu-zoteroclaw");
  menu.setAttribute("label", getString("menuitem-claw-label"));
  menu.setAttribute("image", menuIcon);
  itemMenuPopup.appendChild(menu);

  const menupopup = doc.createXULElement("menupopup");
  menu.appendChild(menupopup);

  // Add menu items
  CLAW_MENUS[0].items.forEach((item) => {
    const menuitem = doc.createXULElement("menuitem");
    menuitem.setAttribute("id", `zotero-itemmenu-zoteroclaw-${item.id}`);
    menuitem.setAttribute("label", item.label);
    menuitem.setAttribute("data-action", item.action);
    menuitem.addEventListener("command", () => handleMenuAction(item.action));
    menupopup.appendChild(menuitem);
  });
}

/**
 * Unregister all menus
 */
export function unregisterMenus(): void {
  const MenuManager = (Zotero as any).MenuManager;
  if (MenuManager) {
    CLAW_MENUS.forEach((menuDef) => {
      const menuId = `zotero-itemmenu-${menuDef.id}`;
      try {
        MenuManager.unregisterMenu(menuId);
        log(`Unregistered menu: ${menuId}`);
      } catch (e) {
        log(`Failed to unregister menu ${menuId}:`, e);
      }
    });
  }

  // Also clean up Reader listeners if needed
  // (Reader listeners are automatically cleaned up on shutdown)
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
