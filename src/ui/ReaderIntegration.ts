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
import { ensureSidebarVisible } from "../modules/sidebar";
import ProgressTracker from "../core/progress/ProgressTracker";
import { getPref, getPrefDynamic } from "../utils/prefs";
import ConfigManager from "../utils/config/ConfigManager";
import { getString } from "../utils/locale";
import { executeSkill } from "../core/skill/builtin/registry";

type ReaderEventType =
  | "renderTextSelectionPopup"
  | "createAnnotationContextMenu";

class ReaderIntegrationManager {
  private listeners: Map<string, Set<Function>> = new Map();
  private _registered = false;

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
      Reader.registerEventListener(
        "renderTextSelectionPopup",
        this.handleTextSelection.bind(this),
        pluginID
      );
      Reader.registerEventListener(
        "createAnnotationContextMenu",
        this.handleAnnotationContextMenu.bind(this),
        pluginID
      );
      this._registered = true;
      Zotero.debug("[Leadero] ReaderIntegration: registered successfully (pluginID=" + pluginID + ")");
    } catch (e) {
      Zotero.debug("[Leadero] Reader event registration error: " + e);
    }
  }

  /**
   * Zotero 9 event: { reader, doc, params, append }
   * params.text contains the selected text (primary for pure text selection)
   * params.annotation.text may also contain text (when selection becomes annotation)
   * reader.itemID returns the Zotero item ID
   */
  private handleTextSelection(event: any): void {
    const { reader, params } = event;

    const selectedText = params?.text || params?.annotation?.text || "";
    if (!selectedText || selectedText.trim().length < 3) return;

    const itemID = reader?.itemID;

    // Immediately push selected text to sidebar chat input as a quote
    try {
      const win = Zotero.getMainWindow();
      if (!win) {
        Zotero.debug("[Leadero] ReaderIntegration: getMainWindow() returned null");
        return;
      }
      const payload = { text: selectedText.trim(), itemId: itemID };

      // Primary: use BridgeTransport (same channel as other sidebar communications)
      const bridge = (win as any).__bridgeTransport;
      if (bridge && typeof bridge.notify === 'function') {
        bridge.notify('textSelected', payload);
      }
      // Fallback: direct CustomEvent
      win.dispatchEvent(new win.CustomEvent('leadero:textSelected', {
        detail: payload,
      }));
    } catch (e) { Zotero.debug("[Leadero] ReaderIntegration textSelected event failed: " + e); }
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
      label: "Explain with AI",
      onCommand: () => {
        this.explainAnnotationByIds(annotationIds, reader?.itemID);
      },
    });

    append({
      label: "Summarize",
      onCommand: () => {
        this.summarizeAnnotationByIds(annotationIds, reader?.itemID);
      },
    });

    append({
      label: "Find Related Papers",
      onCommand: () => {
        this.findRelatedForAnnotationByIds(annotationIds, reader?.itemID);
      },
    });
  }

  private async askAboutText(text: string, itemID: number): Promise<void> {
    this.routeToReaderSidebar('ask', text, itemID);
  }

  private async explainText(text: string, itemID: number): Promise<void> {
    this.routeToReaderSidebar('explain', text, itemID);
  }

  /**
   * Translate selected text (P0-2)
   * Uses translate-text skill with independent model configuration
   */
  private async translateText(text: string, itemID: number): Promise<void> {
    let progressId: string | undefined;
    try {
      const targetLanguage = (getPrefDynamic("translate.defaultTarget") ?? "zh-CN") as string;
      const model = ConfigManager.getModelForFeature("translation");

      progressId = ProgressTracker.start({
        type: "skill",
        name: getString("translating") || "Translating...",
      });

      const result = await executeSkill.translateText({
        text: text,
        targetLanguage: targetLanguage,
        model: model || undefined,
      });

      ProgressTracker.complete(progressId);

      if (result.success) {
        const translated = result.translatedText;

        const showOriginal = getPrefDynamic("translate.showOriginal") ?? false;
        const displayText = showOriginal
          ? `【Original】\n${text}\n\n【Translation】\n${translated}`
          : translated;

        const { ClipboardManager } = await import("../core/utils/ClipboardManager");
        await ClipboardManager.getInstance().writeText(displayText);

        Zotero.alert(
          Zotero.getMainWindow(),
          "Leadero",
          showOriginal ? displayText : translated
        );
      } else {
        const errorMsg = result.message || getString("translate-error") || "Translation failed";
        if (progressId) ProgressTracker.fail(progressId, errorMsg);
        Zotero.alert(Zotero.getMainWindow(), "Leadero", errorMsg);
      }
    } catch (error: any) {
      const errorMsg = getString("translate-error") || "Translation error: " + error.message;
      if (progressId) {
        ProgressTracker.fail(progressId, errorMsg);
      }
      Zotero.alert(Zotero.getMainWindow(), "Leadero", errorMsg);
    }
  }

  private async summarizeText(text: string, itemID: number): Promise<void> {
    this.routeToReaderSidebar('summarize', text, itemID);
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
    } catch {
      return "";
    }
  }

  /**
   * Route a reader action to the sidebar chat instead of opening a standalone window.
   * 1. Ensure reader sidebar is visible
   * 2. Dispatch leadero:readerAction event → Sidebar.tsx listener creates session
   */
  private routeToReaderSidebar(action: 'explain' | 'summarize' | 'ask', text: string, itemId?: number): void {
    try {
      const win = Zotero.getMainWindow();
      ensureSidebarVisible(win, 'reader');
      win.dispatchEvent(new win.CustomEvent('leadero:readerAction', {
        detail: { action, text, itemId },
      }));
    } catch {
      // Fallback to standalone chat window if sidebar routing fails
      chatWindowManager.openChat({
        context: itemId ? { itemId, selectedText: text } : undefined,
        initialPrompt: action === 'explain'
          ? `Please explain this text in the context of this paper: "${text}"`
          : action === 'summarize'
            ? `Summarize this text concisely: "${text}"`
            : `I have a question about this text from a paper: "${text.substring(0, 200)}${text.length > 200 ? "..." : ""}"`,
      });
    }
  }

  addListener(eventType: string, callback: Function): void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(callback);
  }

  removeListener(eventType: string, callback: Function): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      listeners.delete(callback);
    }
  }

  private notifyListeners(eventType: string, data: any): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      for (const callback of listeners) {
        try {
          callback(data);
        } catch (e) {
          Zotero.debug("[Leadero] Reader notify listener error: " + e);
        }
      }
    }
  }

  unregisterAll(): void {
    // Note: Zotero Reader listeners are automatically cleaned up on shutdown
    this.listeners.clear();
  }
}

export default new ReaderIntegrationManager();
