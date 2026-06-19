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
      let pw: any = null;
      try {
        pw = new Zotero.ProgressWindow({ closeOnClick: true });
        pw.changeHeadline("Leadero");
        pw.addDescription(getString("menu-build-qa-index"));
        pw.show();

        const { default: CollectionIndexer } = await import("../core/search/CollectionIndexer");
        const result = await CollectionIndexer.buildIndex(collection.id, (current, total) => {
          if (pw) {
            pw.addDescription(`Progress: ${current}/${total}`);
            pw.show();
          }
        });

        pw.addDescription(
          `Done — processed: ${result.processed}, skipped: ${result.skipped}, errors: ${result.errors}`
        );
        pw.show();
        pw.startCloseTimer(4000);
      } catch (e: any) {
        const errMsg = pw || new Zotero.ProgressWindow({ closeOnClick: true });
        errMsg.changeHeadline("Leadero");
        errMsg.addDescription(`Build index failed: ${e.message || e}`);
        errMsg.show();
        errMsg.startCloseTimer(5000);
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

    for (const item of MENU_ITEMS) {
      const menuitem = doc.createXULElement("menuitem");
      menuitem.id = `leadero-ctx-collection-${item.id}`;
      menuitem.setAttribute("label", getString(item.l10n as any) || item.id);
      menuitem.addEventListener("command", () => {
        const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
        if (collection) {
          item.action(collection).catch((e: any) => {
            showNotification(`Error: ${e.message || e}`);
          });
        }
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
    pw.changeHeadline("Leadero");
    pw.addDescription(message);
    pw.show();
    pw.startCloseTimer(4000);
  } catch (e) {
    Zotero.debug('[Leadero] MenuRegistration: showNotification failed: ' + e);
  }
}
