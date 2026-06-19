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

import chatWindowManager from "../ui/chat/ChatWindowManager";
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

export async function registerReaderContextMenu(): Promise<void> {
  const Reader = (Zotero as any).Reader;
  if (!Reader) return;

  const pluginID = (globalThis as any).addon?.data?.config?.addonID;

  try {
    Reader.registerEventListener("createAnnotationContextMenu", (event: any) => {
      const { reader, params, append } = event;
      if (!append) return;

      const itemID = reader?.itemID;
      const annotationIds: string[] = params?.ids || [];

      append({
        label: getString("reader-action-generate-citation"),
        onCommand: () => {
          handleGenerateCitation({
            itemType: "annotation",
            itemID,
            annotationID: annotationIds[0],
          }).catch(() => {});
        },
      });
    }, pluginID);
  } catch (e) {
    Zotero.debug("[Leadero] Reader context menu registration error: " + e);
  }
}

// ============================================================================
// Action handlers
// ============================================================================

async function handleGenerateCitation(context: ReaderActionContext): Promise<void> {
  if (!context.itemID) return;

  try {
    const item = Zotero.Items.get(context.itemID);
    if (!item) return;

    // Use Zotero.QuickCopy with the user's default quick copy setting
    // getContentFromItems internally calls unserializeSetting on the format arg
    const quickCopySetting = Zotero.Prefs.get('export.quickCopy.setting');
    let citationText = "";

    try {
      const content = Zotero.QuickCopy.getContentFromItems([item], quickCopySetting);
      // Bibliography mode returns { text, html } synchronously
      if (content && typeof content === 'object' && content.text) {
        citationText = content.text;
      }
    } catch {
      // Fallback: APA bibliography format
      try {
        const content = Zotero.QuickCopy.getContentFromItems(
          [item],
          'bibliography/text=http://www.zotero.org/styles/apa'
        );
        if (content && typeof content === 'object' && content.text) {
          citationText = content.text;
        }
      } catch {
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
    Zotero.debug('[Leadero] readerContextMenu: showNotification failed: ' + e);
  }
}

export default {
  registerReaderContextMenu,
};
export type { ReaderActionContext };
