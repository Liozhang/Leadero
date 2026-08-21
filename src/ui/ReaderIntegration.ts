/**
 * Zotero Reader Integration
 *
 * Enhanced integration with Zotero PDF Reader (Zotero 7+ API)
 *
 * Zotero 9 ReaderEvent structure:
 *   { type, reader, doc, params, append }
 *   - reader: ReaderInstance (has .itemID getter)
 *   - doc: iframe document
 *   - params: event-specific data (e.g. params.annotation.text for selection)
 *   - append: function to inject DOM elements into popup (must be called synchronously)
 */

import chatWindowManager from "./chat/ChatWindowManager";
import { getString } from "../utils/locale";
import { ensureSidebarVisible } from "../modules/sidebar";

class ReaderIntegrationManager {
  private _registered = false;
  /** Bound handler kept as an instance field so unregisterAll() can revoke it. */
  private _annotationHandler: ((event: any) => void) | null = null;

  registerAll(): void {
    const Reader = (Zotero as any).Reader;
    if (!Reader) {
      Zotero.debug("[Leadero] ReaderIntegration: Zotero.Reader not available, will retry");
      let attempts = 0;
      const timer = setInterval(() => {
        attempts++;
        if ((Zotero as any).Reader) {
          clearInterval(timer);
          this._doRegister((Zotero as any).Reader);
        } else if (attempts > 20) {
          clearInterval(timer);
          Zotero.debug("[Leadero] ReaderIntegration: Zotero.Reader still not available after 10s");
        }
      }, 500);
      return;
    }
    this._doRegister(Reader);
  }

  private _doRegister(Reader: any): void {
    if (this._registered) return;
    const pluginID = (globalThis as any).addon?.data?.config?.addonID;
    try {
      // Bind once and store so unregisterAll() can pass the exact reference to
      // Reader.unregisterEventListener (which matches by handler reference).
      this._annotationHandler = this.handleAnnotationContextMenu.bind(this);
      Reader.registerEventListener(
        "createAnnotationContextMenu",
        this._annotationHandler,
        pluginID
      );
      this._registered = true;
      Zotero.debug("[Leadero] ReaderIntegration: registered successfully (pluginID=" + pluginID + ")");
    } catch (e) {
      Zotero.debug("[Leadero] Reader event registration error: " + e);
    }
  }

  /**
   * Zotero 9 event: { reader, params, append }
   * append() for context menus accepts { label, onCommand } objects
   * params.ids is an array of annotation IDs
   */
  private handleAnnotationContextMenu(event: any): void {
    const { reader, params, append } = event;
    if (!append) return;

    const annotationIds: string[] = params?.ids || [];

    // Add annotation-specific actions via append() with { label, onCommand } pattern
    append({
      label: getString('reader-action-explain'),
      onCommand: () => {
        this.explainAnnotationByIds(annotationIds, reader?.itemID);
      },
    });

    append({
      label: getString('reader-action-summarize'),
      onCommand: () => {
        this.summarizeAnnotationByIds(annotationIds, reader?.itemID);
      },
    });

    append({
      label: getString('reader-action-find-related'),
      onCommand: () => {
        this.findRelatedForAnnotationByIds(annotationIds, reader?.itemID);
      },
    });
  }

  /**
   * Fetch annotation text by IDs and route to sidebar
   */
  private async explainAnnotationByIds(annotationIds: string[], parentItemID?: number): Promise<void> {
    const text = await this.getAnnotationText(annotationIds);
    if (!text) return;
    this.routeToReaderSidebar('explain', text, parentItemID);
  }

  private async summarizeAnnotationByIds(annotationIds: string[], parentItemID?: number): Promise<void> {
    const text = await this.getAnnotationText(annotationIds);
    if (!text) return;
    this.routeToReaderSidebar('summarize', text, parentItemID);
  }

  private async findRelatedForAnnotationByIds(annotationIds: string[], parentItemID?: number): Promise<void> {
    const text = await this.getAnnotationText(annotationIds);
    if (!text) return;
    this.routeToReaderSidebar('ask', text, parentItemID);
  }

  /**
   * Retrieve annotation text from Zotero Items API by annotation keys.
   * Uses async API to handle items not yet loaded into cache.
   */
  private async getAnnotationText(annotationIds: string[]): Promise<string> {
    if (!annotationIds.length) return "";
    try {
      const texts: string[] = [];
      for (const key of annotationIds) {
        // Try async first for reliability, fall back to sync cache
        let annotation = await Zotero.Items.getByLibraryAndKeyAsync?.(
          Zotero.Libraries.userLibraryID, key
        );
        if (!annotation) {
          annotation = Zotero.Items.getByLibraryAndKey?.(
            Zotero.Libraries.userLibraryID, key
          );
        }
        if (annotation) {
          const t = annotation.annotationText || annotation.annotationComment || "";
          if (t) texts.push(t);
        }
      }
      return texts.join("\n\n");
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      return "";
    }
  }

  /**
   * Route a reader action to the sidebar chat instead of opening a standalone window.
   * 1. Ensure reader sidebar is visible
   * 2. Dispatch leadero:readerAction event → react/components/Sidebar/ChatSidebar.tsx listener creates session
   */
  private routeToReaderSidebar(action: 'explain' | 'summarize' | 'ask', text: string, itemId?: number): void {
    try {
      const win = Zotero.getMainWindow();
      ensureSidebarVisible(win, 'reader');
      win.dispatchEvent(new win.CustomEvent('leadero:readerAction', {
        detail: { action, text, itemId },
      }));
    } catch (e) {
      Zotero.debug("[Leadero] " + e);
      // Fallback to standalone chat window if sidebar routing fails.
      // Do NOT pass itemId in context — standalone window should not bind to a specific item.
      // The selectedText is already included in the initialPrompt below.
      chatWindowManager.openChat({
        initialPrompt: action === 'explain'
          ? `Please explain this text in the context of this paper: "${text}"`
          : action === 'summarize'
            ? `Summarize this text concisely: "${text}"`
            : `I have a question about this text from a paper: "${text.substring(0, 200)}${text.length > 200 ? "..." : ""}"`,
      });
    }
  }

  unregisterAll(): void {
    // disable/enable (ADDON_DISABLE) does NOT restart the Zotero process, so
    // registered Reader listeners must be explicitly revoked — otherwise each
    // re-enable accumulates duplicate context-menu entries (zombie listeners).
    const Reader = (Zotero as any).Reader;
    if (!Reader || typeof Reader.unregisterEventListener !== "function") return;
    if (this._annotationHandler) {
      try {
        Reader.unregisterEventListener(
          "createAnnotationContextMenu",
          this._annotationHandler,
        );
      } catch (e) {
        Zotero.debug("[Leadero] ReaderIntegration unregister error: " + e);
      }
      this._annotationHandler = null;
    }
    this._registered = false;
  }
}

export default new ReaderIntegrationManager();
