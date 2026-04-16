/**
 * Leadero Menu Registration
 * Registers context menu items for Zotero integration
 */

import { getString } from "../utils/locale";
import chatWindowManager from "./chat/ChatWindowManager";

const COLLECTION_MENU_IDS = ["leadero-collection-build-index", "leadero-collection-ask", "leadero-collection-synthesize"];

export function registerCollectionMenu(win: Window): void {
  try {
    const doc = win.document;
    const collectionPopup = doc.getElementById("zotero-collectionmenu");
    if (!collectionPopup) return;

    // Prevent double-registration
    if (doc.getElementById(COLLECTION_MENU_IDS[0])) return;

    const items: Array<{ id: string; label: string; action: () => Promise<void> }> = [
      {
        id: COLLECTION_MENU_IDS[0],
        label: getString("menu-build-qa-index") || "Build Q&A Index",
        action: async () => {
          const collection = Zotero.getSelectedCollection?.();
          if (collection) {
            try {
              const { default: CollectionIndexer } = await import("../core/team/CollectionIndexer");
              await CollectionIndexer.buildIndex(collection.id, () => {});
            } catch (e) {}
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[1],
        label: getString("menu-ask-collection") || "Ask About Collection",
        action: async () => {
          const collection = Zotero.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `I want to ask questions about papers in the collection "${collection.name}".`,
            });
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[2],
        label: getString("menu-synthesize") || "Synthesize Annotations",
        action: async () => {
          const collection = Zotero.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `Please synthesize all annotations in the collection "${collection.name}" into structured notes grouped by topic.`,
            });
          }
        },
      },
    ];

    for (const item of items) {
      const menuitem = doc.createXULElement("menuitem");
      menuitem.id = item.id;
      menuitem.setAttribute("label", item.label);
      menuitem.addEventListener("command", () => item.action().catch(() => {}));
      collectionPopup.appendChild(menuitem);
    }
  } catch (e) {}
}

export function unregisterCollectionMenu(win: Window): void {
  const doc = win.document;
  for (const id of COLLECTION_MENU_IDS) {
    doc.getElementById(id)?.remove();
  }
}
