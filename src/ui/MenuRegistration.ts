/**
 * Zotero-Claw Menu Registration
 * Registers context menu items and shortcuts for Zotero integration
 */

import { log, logError } from "../utils/logger";
import { getString } from "../utils/locale";
import type { ChatWindowOptions, ChatSessionContext } from "../../types/chat";
import chatWindowManager from "./chat/ChatWindowManager";
import SoulManager from "../core/soul/SoulManager";
import { executeSkill } from "../core/skill/builtin/registry";

/**
 * Collection context menu actions
 */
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
              log(`Indexing: ${current}/${total}`);
            });
            log(`Q&A index built for collection: ${collection.name}`);
          } catch (e) {
            logError("Failed to build Q&A index:", e);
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
    log("Collection context menu registered");
  } catch (e) {
    logError("Failed to register collection menu:", e);
  }
}

/**
 * Register all Zotero-Claw menu items
 */
export function registerContextMenu(): void {
  try {
    // Register item menu items using Zotero 8 API
    if ((window as any).Zotero?.MenuManager?.registerMenu) {
      // Main item menu
      (window as any).Zotero.MenuManager.registerMenu("item", [
        {
          label: "Ask Claw",
          icon: "🤖",
          commandListener: async (event: any) => {
            const item = (window as any).Zotero.Items.get(event.data.itemId);
            if (item) {
              await openChatForItem(item);
            }
          },
        },
        {
          label: "-",
        },
        {
          label: "Summarize with Claw",
          icon: "📝",
          commandListener: async (event: any) => {
            const item = (window as any).Zotero.Items.get(event.data.itemId);
            if (item) {
              await summarizeItem(item);
            }
          },
        },
        {
          label: "Generate Notes with Claw",
          icon: "✏️",
          commandListener: async (event: any) => {
            const item = (window as any).Zotero.Items.get(event.data.itemId);
            if (item) {
              await generateNotesForItem(item);
            }
          },
        },
        {
          label: "Find Related with Claw",
          icon: "🔗",
          commandListener: async (event: any) => {
            const item = (window as any).Zotero.Items.get(event.data.itemId);
            if (item) {
              await findRelatedItems(item);
            }
          },
        },
        {
          label: "-",
        },
        {
          label: "Copy Citation (Claw Format)",
          icon: "📋",
          commandListener: async (event: any) => {
            const item = (window as any).Zotero.Items.get(event.data.itemId);
            if (item) {
              await copyCitation(item);
            }
          },
        },
      ]);

      log("Zotero-Claw context menu registered");
    }
  } catch (e) {
    logError("Failed to register context menu:", e);
  }
}

/**
 * Register reader event listeners for PDF integration
 */
export function registerReaderListeners(): void {
  try {
    // Text selection popup
    Zotero.Reader.registerEventListener(
      "renderTextSelectionPopup",
      (event: any) => {
        const { doc, selectedText, position } = event;
        if (!selectedText || selectedText.trim().length === 0) return;

        log("Reader text selection:", selectedText.slice(0, 50) + "...");

        // Add "Ask Claw" option to text selection popup
        const popup = doc.querySelector("#selection-popup");
        if (popup) {
          // Insert separator first
          const separator = doc.createElement("div");
          separator.className = "separator";
          popup.appendChild(separator);

          const menuItem = doc.createElement("div");
          menuItem.className = "zoteroclaw-reader-action";
          menuItem.innerHTML = `
            <div class="icon">🤖</div>
            <div class="label">${getString("menuitem-ask-claw") || "问 Claw"}</div>
          `;
          menuItem.addEventListener("click", async () => {
            const readerWindow = Zotero.Reader._readers.get(Zotero.Reader._selectedReader);
            const item = readerWindow?._item;
            if (item) {
              await openChatForText(item, selectedText);
            }
          });
          popup.appendChild(menuItem);

          // Add quick action buttons
          addQuickAction(popup, "explain", getString("reader-explain") || "解释", selectedText);
          addQuickAction(popup, "translate", getString("reader-translate") || "翻译", selectedText);
        }
      },
    );

    // Annotation context menu
    Zotero.Reader.registerEventListener(
      "createAnnotationContextMenu",
      (event: any) => {
        const { annotation, popup } = event;
        if (!popup) return;

        // Add separator
        const separator = popup.ownerDocument.createElement("div");
        separator.className = "separator";
        popup.appendChild(separator);

        const menuItem = popup.ownerDocument.createElement("div");
        menuItem.className = "zoteroclaw-annotation-action";
        menuItem.innerHTML = `
          <div class="icon">🤖</div>
          <div class="label">${getString("menuitem-ask-claw") || "让 Claw 解释此标注"}</div>
        `;
        menuItem.addEventListener("click", async () => {
          const item = Zotero.Items.get(annotation.parentItemID);
          if (item) {
            await openChatForAnnotation(item, annotation);
          }
        });
        popup.appendChild(menuItem);

        log("Claw annotation menu added");
      },
    );

    log("Zotero-Claw Reader listeners registered");
  } catch (e) {
    log("Reader event listener registration not available:", e);
  }
}

/**
 * Add a quick action button to the popup menu
 */
function addQuickAction(
  popup: any,
  action: string,
  label: string,
  text: string
): void {
  const menuItem = popup.ownerDocument.createElement("div");
  menuItem.className = "zoteroclaw-reader-action quick-action";
  menuItem.innerHTML = `
    <div class="icon">${action === "explain" ? "💡" : "🌐"}</div>
    <div class="label">${label}</div>
  `;
  menuItem.addEventListener("click", async () => {
    const quickPrompt = action === "explain"
      ? `简要解释这段文字："${text.slice(0, 100)}..."`
      : `将这段文字翻译成中文："${text.slice(0, 100)}..."`;

    // Get current item and open chat
    const readerWindow = Zotero.Reader._readers.get(Zotero.Reader._selectedReader);
    if (readerWindow && readerWindow._item) {
      const item = readerWindow._item;
      const window = await chatWindowManager.openChat({
        context: {
          itemId: item.id,
          selectedText: text,
        },
        initialPrompt: quickPrompt,
      });

      // Send quick action message
      if (window && "sendMessage" in window) {
        await (window as any).sendMessage(quickPrompt);
      }
    }
  });
  popup.appendChild(menuItem);
}

/**
 * ==================== Action Handlers ====================
 */

/**
 * Open chat window for an item
 */
async function openChatForItem(item: any): Promise<void> {
  const options: ChatWindowOptions = {
    context: {
      itemId: item.id,
    },
  };

  const window = await chatWindowManager.openChat(options);

  // Pre-fill with item context
  if (window && "sendMessage" in window) {
    const title = item.getField("title") || "Untitled";
    const creators = item.getCreators();
    const firstCreator = creators.length > 0 ? creators[0].ref.lastName || creators[0].ref.firstName || "" : "";

    const intro = `我正在查看"${title}"${firstCreator ? `（作者：${firstCreator}）` : ""}，有什么可以帮您的？`;
    await (window as any).sendMessage(intro);
  }
}

/**
 * Open chat for selected text
 */
async function openChatForText(item: any, text: string): Promise<void> {
  const options: ChatWindowOptions = {
    context: {
      itemId: item.id,
      selectedText: text,
    },
    initialPrompt: `关于这段文字："${text.slice(0, 200)}..."，请帮我解释：`,
  };

  await chatWindowManager.openChat(options);
}

/**
 * Open chat for an annotation
 */
async function openChatForAnnotation(item: any, annotation: any): Promise<void> {
  const options: ChatWindowOptions = {
    context: {
      itemId: item.id,
      selectedText: annotation.annotationText || "",
      annotationType: annotation.annotationType,
    },
    initialPrompt: `关于这条"${annotation.annotationType || "标注"}"，请帮我分析：`,
  };

  await chatWindowManager.openChat(options);
}

/**
 * Summarize an item using Claw
 */
async function summarizeItem(item: any): Promise<void> {
  const title = item.getField("title") || "Untitled";
  const abstract = item.getField("abstractNote") || "";

  const window = await chatWindowManager.openChat({
    context: { itemId: item.id },
    initialPrompt: `请总结条目"${title}"的主要内容。${abstract ? `\n\n摘要：${abstract.slice(0, 500)}...` : ""}`,
  });

  // Auto-send the request
  if (window && "sendMessage" in window) {
    await (window as any).sendMessage("");
  }
}

/**
 * Generate notes for an item
 */
async function generateNotesForItem(item: any): Promise<void> {
  const notes = await executeSkill.getNotes({ itemId: item.id });

  const window = await chatWindowManager.openChat({
    context: { itemId: item.id },
    initialPrompt: `请为条目"${item.getField("title")}"生成读书笔记，包括主要观点、关键信息等。`,
  });

  // Send the request
  if (window && "sendMessage" in window) {
    await (window as any).sendMessage("");
  }
}

/**
 * Find related items using Claw
 */
async function findRelatedItems(item: any): Promise<void> {
  // Search for similar items
  const searchResults = await executeSkill.searchItems({
    query: item.getField("title") || "",
    maxResults: 5,
  });

  const window = await chatWindowManager.openChat({
    context: { itemId: item.id },
  });

  if (window && "sendMessage" in window) {
    const relatedInfo = searchResults.items.map((i: any) => i.title).join("、");
    await (window as any).sendMessage(`我正在查看"${item.getField("title")}"，有没有相关文献？相关文献有：${relatedInfo || "无"}`);
  }
}

/**
 * Copy citation in Claw format
 */
async function copyCitation(item: any): Promise<void> {
  // Generate basic citation
  const creators = item.getCreators();
  const creatorStr = creators
    .map((c: any) => {
      const lastName = c.ref.lastName || "";
      const firstName = c.ref.firstName || "";
      const year = c.fieldDate || "";
      return `${lastName}, ${firstName.charAt(0)}. ${year}`;
    })
    .join("; ");

  const title = item.getField("title") || "";
  const citation = `${creatorStr}. "${title}".`;

  // Copy to clipboard
  if ((window as any).Zotero?.Clipboard?.copy) {
    (window as any).Zotero.Clipboard.copy(citation);
  } else {
    await navigator.clipboard.writeText(citation);
  }

  log("Citation copied:", citation);

  // Also open chat to show what was copied
  chatWindowManager.openChat({
    initialPrompt: `引用已复制到剪贴板：${citation}`,
  });
}

/**
 * Export for default export
 */
export default {
  registerContextMenu,
  registerReaderListeners,
};
