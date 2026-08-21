/**
 * Reader Context Menu — supplementary actions
 *
 * ReaderIntegration handles text selection popup (explain/ask/translate/summarize).
 * This module only registers annotation context menu actions that ReaderIntegration
 * doesn't cover (e.g. Generate Citation).
 *
 * Zotero 9 createAnnotationContextMenu event:
 *   { reader, params, append }
 *   - params.ids: array of annotation IDs (string)
 *   - append({ label, onCommand }): add menu items
 *   - reader.itemID: parent item ID
 */

import { getString } from "../utils/locale";

interface ReaderActionContext {
  itemType: "selection" | "annotation" | "image";
  itemID?: number;
  text?: string;
  annotationID?: string;
  annotationType?: string;
  position?: { page: number; x: number; y: number };
  readerInstance?: any;
}

/**
 * Handler kept at module scope so unregisterReaderContextMenu() can pass the
 * exact same reference to Reader.unregisterEventListener (matched by reference).
 */
let _annotationContextMenuHandler: ((event: any) => void) | null = null;

export async function registerReaderContextMenu(): Promise<void> {
  const Reader = (Zotero as any).Reader;
  if (!Reader) return;

  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    _annotationContextMenuHandler = (event: any) => {
      const { reader, params, append } = event;
      if (!append) return;

      const itemID = reader?.itemID;
      const annotationIds: string[] = params?.ids || [];

      append({
        label: getString("reader-action-generate-citation"),
        // best-effort 品牌图标：reader append 未文档化 icon 字段，
        // 支持则显示（补 T），不支持时 Zotero 忽略未知属性，无副作用
        icon: "chrome://leadero/content/icons/icon.svg",
        onCommand: () => {
          handleGenerateCitation({
            itemType: "annotation",
            itemID,
            annotationID: annotationIds[0],
          }).catch(() => {});
        },
      });
    };
    Reader.registerEventListener(
      "createAnnotationContextMenu",
      _annotationContextMenuHandler,
      pluginID,
    );
  } catch (e) {
    Zotero.debug("[Leadero] Reader context menu registration error: " + e);
  }
}

/** Revoke the annotation context-menu listener (plugin shutdown / disable). Best-effort. */
export function unregisterReaderContextMenu(): void {
  const Reader = (Zotero as any).Reader;
  if (!Reader || typeof Reader.unregisterEventListener !== "function") return;
  if (_annotationContextMenuHandler) {
    try {
      Reader.unregisterEventListener(
        "createAnnotationContextMenu",
        _annotationContextMenuHandler,
      );
    } catch (e) {
      Zotero.debug("[Leadero] Reader context menu unregister error: " + e);
    }
    _annotationContextMenuHandler = null;
  }
}

// ============================================================================
// Action handlers
// ============================================================================

async function handleGenerateCitation(
  context: ReaderActionContext,
): Promise<void> {
  if (!context.itemID) return;

  try {
    const item = Zotero.Items.get(context.itemID);
    if (!item) return;

    // Use Zotero.QuickCopy with the user's default quick copy setting
    // getContentFromItems internally calls unserializeSetting on the format arg
    const quickCopySetting = Zotero.Prefs.get("export.quickCopy.setting");
    let citationText = "";

    try {
      const content = Zotero.QuickCopy.getContentFromItems(
        [item],
        quickCopySetting,
      );
      // Bibliography mode returns { text, html } synchronously
      if (content && typeof content === "object" && content.text) {
        citationText = content.text;
      }
    } catch (e) {
      Zotero.debug("[Leadero] src\modules\readerContextMenu: " + e);
      // Fallback: APA bibliography format
      try {
        const content = Zotero.QuickCopy.getContentFromItems(
          [item],
          "bibliography/text=http://www.zotero.org/styles/apa",
        );
        if (content && typeof content === "object" && content.text) {
          citationText = content.text;
        }
      } catch (e) {
        Zotero.debug("[Leadero] src\modules\readerContextMenu: " + e);
        citationText = "Could not generate citation";
      }
    }

    if (citationText) {
      const clipboard = Zotero.getMainWindow()?.navigator.clipboard;
      if (clipboard) {
        await clipboard.writeText(citationText);
        showNotification(getString("reader-notification-citation-copied"));
      }
    }
  } catch (e) {
    Zotero.debug("[Leadero] Generate citation error: " + e);
  }
}

// ============================================================================
// Utilities
// ============================================================================

function showNotification(message: string): void {
  try {
    const pw = new Zotero.ProgressWindow({ closeOnClick: true });
    pw.changeHeadline("Leadero");
    pw.addDescription(message);
    pw.show();
    pw.startCloseTimer(3000);
  } catch (e) {
    Zotero.debug("[Leadero] readerContextMenu: showNotification failed: " + e);
  }
}

export default {
  registerReaderContextMenu,
  unregisterReaderContextMenu,
};
