/**
 * Zotero-Claw Menu Registration
 * Registers context menu items for Zotero integration
 */

import { getString } from "../utils/locale";
import chatWindowManager from "./chat/ChatWindowManager";

export function registerCollectionMenu(): void {
  try {
    // Register collection-level actions if Zotero supports it
    const ZoteroPane = Zotero.getActiveZoteroPane?.();
    if (!ZoteroPane) return;

    // Use Zotero's collection tree right-click via popupShowing hook
    const collectionPopup = document.getElementById("zotero-collectionmenu");
    if (collectionPopup) {
      const buildIndexItem = document.createElement("menuitem");
      buildIndexItem.setAttribute("label", getString("menu-build-qa-index") || "Build Q&A Index");
      buildIndexItem.addEventListener("command", async () => {
        const collection = Zotero.getSelectedCollection?.() || ZoteroPane.getSelectedCollection?.();
        if (collection) {
          try {
            const { default: CollectionIndexer } = await import("../core/team/CollectionIndexer");
            await CollectionIndexer.buildIndex(collection.id, (current, total) => {
            });
          } catch (e) {
          }
        }
      });
      collectionPopup.appendChild(buildIndexItem);

      const askCollectionItem = document.createElement("menuitem");
      askCollectionItem.setAttribute("label", getString("menu-ask-collection") || "Ask About Collection");
      askCollectionItem.addEventListener("command", async () => {
        const collection = Zotero.getSelectedCollection?.() || ZoteroPane.getSelectedCollection?.();
        if (collection) {
          await chatWindowManager.openChat({
            context: { collectionId: collection.id },
            initialPrompt: `I want to ask questions about papers in the collection "${collection.name}".`,
          });
        }
      });
      collectionPopup.appendChild(askCollectionItem);

      const synthesizeItem = document.createElement("menuitem");
      synthesizeItem.setAttribute("label", getString("menu-synthesize") || "Synthesize Annotations");
      synthesizeItem.addEventListener("command", async () => {
        const collection = Zotero.getSelectedCollection?.() || ZoteroPane.getSelectedCollection?.();
        if (collection) {
          await chatWindowManager.openChat({
            context: { collectionId: collection.id },
            initialPrompt: `Please synthesize all annotations in the collection "${collection.name}" into structured notes grouped by topic.`,
          });
        }
      });
      collectionPopup.appendChild(synthesizeItem);
    }
  } catch (e) {
  }
}
