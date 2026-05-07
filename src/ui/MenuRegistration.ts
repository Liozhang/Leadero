/**
 * Leadero Menu Registration
 * Registers context menu items for Zotero integration
 */

import { getString } from "../utils/locale";
import chatWindowManager from "./chat/ChatWindowManager";

const COLLECTION_MENU_IDS = [
  "leadero-collection-build-index",
  "leadero-collection-ask",
  "leadero-collection-synthesize",
  "leadero-collection-compare",
  "leadero-collection-draft-review",
  "leadero-collection-find-gaps",
  "leadero-collection-generate-hypotheses",
];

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
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
          if (collection) {
            try {
              const { default: CollectionIndexer } = await import("../core/team/CollectionIndexer");
              await CollectionIndexer.buildIndex(collection.id, () => {});
            } catch (e) {
              Zotero.debug("[Leadero] Collection build index error: " + e);
            }
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[1],
        label: getString("menu-ask-collection") || "Ask About Collection",
        action: async () => {
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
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
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `Please synthesize all annotations in the collection "${collection.name}" into structured notes grouped by topic.`,
            });
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[3],
        label: getString("menu-compare-papers") || "Compare Papers",
        action: async () => {
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `Compare the key papers in the collection "${collection.name}" — identify their similarities, differences, and complementary findings.`,
            });
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[4],
        label: getString("menu-draft-review") || "Draft Literature Review",
        action: async () => {
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `Draft a literature review based on the papers in the collection "${collection.name}". Organize by themes, identify consensus and debates, and suggest future directions.`,
            });
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[5],
        label: getString("menu-find-gaps") || "Find Research Gaps",
        action: async () => {
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `Analyze the papers in the collection "${collection.name}" and identify research gaps — underexplored topics, methodological limitations, and unanswered questions.`,
            });
          }
        },
      },
      {
        id: COLLECTION_MENU_IDS[6],
        label: getString("menu-generate-hypotheses") || "Generate Hypotheses",
        action: async () => {
          const collection = Zotero.getActiveZoteroPane()?.getSelectedCollection?.();
          if (collection) {
            await chatWindowManager.openChat({
              context: { collectionId: collection.id },
              initialPrompt: `Based on the papers in the collection "${collection.name}", generate testable research hypotheses that could extend or bridge the existing work.`,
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
  } catch (e) {
    Zotero.debug("[Leadero] Collection menu registration error: " + e);
  }
}

export function unregisterCollectionMenu(win: Window): void {
  const doc = win.document;
  for (const id of COLLECTION_MENU_IDS) {
    doc.getElementById(id)?.remove();
  }
}
