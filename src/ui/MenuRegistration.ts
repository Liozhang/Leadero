/**
 * Leadero Collection Menu Registration
 *
 * Registers a "Leadero" submenu in the collection context menu,
 * mirroring the structure used by the item context menu (menuManager.ts).
 */

import { getString } from "../utils/locale";

const MENU_ID = "leadero-collectionmenu";
const MENU_POPUP_ID = `${MENU_ID}-popup`;

interface CollectionMenuItemDef {
  id: string;
  l10n: string;
  action: (collection: any) => Promise<void>;
}

const MENU_ITEMS: CollectionMenuItemDef[] = [
  {
    id: "build-index",
    l10n: "menu-build-qa-index",
    action: async (collection) => {
      const { default: progressWindowManager } = await import("../core/progress/ProgressWindowManager");
      const handle = progressWindowManager.showEmbeddingProgress({ title: getString("menuitem-leadero-label") });
      if (!handle) return;

      try {
        const { default: CollectionIndexer } = await import("../core/search/CollectionIndexer");
        const _result = await CollectionIndexer.buildIndex(
          collection.id,
          (current, total, fileName) => {
            if (handle.isCancelled()) return;
            handle.updateProgress(current, total, fileName);
          },
        );
        handle.done();
      } catch (e: any) {
        handle.error((e as Error).message || String(e));
      }
    },
  },
];

export function registerCollectionMenu(win: Window): void {
  try {
    const doc = win.document;
    const collectionPopup = doc.getElementById("zotero-collectionmenu");
    if (!collectionPopup) return;

    // Prevent double-registration
    if (doc.getElementById(MENU_ID)) return;

    // Separator before our menu
    const separator = doc.createXULElement("menuseparator");
    separator.id = `${MENU_ID}-separator`;

    // Top-level submenu "Leadero"
    const menu = doc.createXULElement("menu");
    menu.id = MENU_ID;
    menu.setAttribute("label", getString("menuitem-leadero-label"));
    menu.classList.add("menu-iconic");
    (menu as HTMLElement).style.setProperty(
      "--custom-menu-icon-light",
      "url(chrome://zotero/skin/16/universal/chat.svg)"
    );
    (menu as HTMLElement).style.setProperty(
      "--custom-menu-icon-dark",
      "url(chrome://zotero/skin/16/universal/chat.svg)"
    );

    const menupopup = doc.createXULElement("menupopup");
    menupopup.id = MENU_POPUP_ID;

    // Gray out menu items when no collection is selected (UX-H9)
    menupopup.addEventListener("popupshowing", () => {
      const hasCollection = !!Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
      // Pre-existing tsc error: zotero-types' XUL getElementsByTagName yields
      // `unknown` items — annotate so remove/setAttribute type-check.
      const menuItems = Array.from(
        menupopup.getElementsByTagName("menuitem"),
      ) as HTMLElement[];
      for (const mi of menuItems) {
        if (hasCollection) {
          mi.removeAttribute("disabled");
        } else {
          mi.setAttribute("disabled", "true");
        }
      }
    });

    for (const item of MENU_ITEMS) {
      const menuitem = doc.createXULElement("menuitem");
      menuitem.id = `leadero-ctx-collection-${item.id}`;
      menuitem.setAttribute("label", getString(item.l10n as any) || item.id);
      menuitem.addEventListener("command", () => {
        const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
        if (!collection) {
          showNotification(getString("ux3-menu-select-collection-first" as any));
          return;
        }
        item.action(collection).catch((e: any) => {
          showNotification(getString("ux3-menu-error" as any, { args: { message: e.message || String(e) } }));
        });
      });
      menupopup.appendChild(menuitem);
    }

    menu.appendChild(menupopup);
    collectionPopup.appendChild(separator);
    collectionPopup.appendChild(menu);
  } catch (e) {
    Zotero.debug("[Leadero] Collection menu registration error: " + e);
  }
}

export function unregisterCollectionMenu(win: Window): void {
  const doc = win.document;
  const separator = doc.getElementById(`${MENU_ID}-separator`);
  const menu = doc.getElementById(MENU_ID);
  separator?.remove();
  menu?.remove();
}

function showNotification(message: string): void {
  try {
    const pw = new Zotero.ProgressWindow({ closeOnClick: true });
    pw.changeHeadline(getString("menuitem-leadero-label"));
    pw.addDescription(message);
    pw.show();
    pw.startCloseTimer(4000);
  } catch (e) {
    Zotero.debug('[Leadero] MenuRegistration: showNotification failed: ' + e);
  }
}
