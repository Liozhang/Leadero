/**
 * Zotero Reader Integration
 *
 * Enhanced integration with Zotero PDF Reader
 */

import { log } from "../utils/logger";
import AgentEngine from "../core/agent/AgentEngine";

/**
 * Reader event types
 */
type ReaderEventType =
  | "renderTextSelectionPopup"
  | "createAnnotationContextMenu"
  | "renderAnnotationPopup"
  | "updateTab"
  | "selectedAnnotation";

/**
 * Reader integration manager
 */
class ReaderIntegrationManager {
  private listeners: Map<ReaderEventType, Set<Function>> = new Map();
  private createdElements: Set<Element> = new Set();

  /**
   * Register all Reader event listeners
   */
  registerAll(): void {
    const Reader = (Zotero as any).Reader;
    if (!Reader) {
      log("Reader API not available");
      return;
    }

    try {
      // Text selection popup
      Reader.registerEventListener(
        "renderTextSelectionPopup",
        this.handleTextSelection.bind(this)
      );

      // Annotation context menu
      Reader.registerEventListener(
        "createAnnotationContextMenu",
        this.handleAnnotationContextMenu.bind(this)
      );

      // Annotation popup
      Reader.registerEventListener(
        "renderAnnotationPopup",
        this.handleAnnotationPopup.bind(this)
      );

      // Tab update
      Reader.registerEventListener(
        "updateTab",
        this.handleTabUpdate.bind(this)
      );

      // Selected annotation
      Reader.registerEventListener(
        "selectedAnnotation",
        this.handleSelectedAnnotation.bind(this)
      );

      log("Reader event listeners registered");
    } catch (e) {
      log("Failed to register Reader listeners:", e);
    }
  }

  /**
   * Handle text selection popup
   */
  private handleTextSelection(event: any): void {
    const { doc, selectedText, position } = event;

    if (!selectedText || selectedText.trim().length < 3) return;

    log("Reader text selection:", selectedText.substring(0, 50));

    // Find or create popup
    let popup = doc.querySelector("#selection-popup") as HTMLElement;
    if (!popup) return;

    // Clean up previously added elements
    for (const el of this.createdElements) {
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    this.createdElements.clear();

    // Add separator
    const separator = doc.createElement("menuseparator");
    separator.className = "zoteroclaw-separator";
    popup.appendChild(separator);
    this.createdElements.add(separator);

    // Add "Ask Claw" option
    const askItem = doc.createElement("menuitem");
    askItem.setAttribute("label", "Ask Claw");
    askItem.setAttribute("class", "menuitem-iconic zoteroclaw-reader-action");
    askItem.dataset.action = "ask-about-selection";
    askItem.addEventListener("command", () => {
      this.askAboutText(selectedText, event.itemID);
    });
    popup.appendChild(askItem);
    this.createdElements.add(askItem);

    // Add "Explain" option
    const explainItem = doc.createElement("menuitem");
    explainItem.setAttribute("label", "Explain with AI");
    explainItem.setAttribute("class", "menuitem-iconic zoteroclaw-reader-action");
    explainItem.dataset.action = "explain-selection";
    explainItem.addEventListener("command", () => {
      this.explainText(selectedText, event.itemID);
    });
    popup.appendChild(explainItem);
    this.createdElements.add(explainItem);

    // Add "Translate" option
    const translateItem = doc.createElement("menuitem");
    translateItem.setAttribute("label", "Translate");
    translateItem.setAttribute("class", "menuitem-iconic zoteroclaw-reader-action");
    translateItem.dataset.action = "translate-selection";
    translateItem.addEventListener("command", () => {
      this.translateText(selectedText, event.itemID);
    });
    popup.appendChild(translateItem);
    this.createdElements.add(translateItem);

    // Add "Summarize" option
    const summarizeItem = doc.createElement("menuitem");
    summarizeItem.setAttribute("label", "Summarize Selection");
    summarizeItem.setAttribute("class", "menuitem-iconic zoteroclaw-reader-action");
    summarizeItem.dataset.action = "summarize-selection";
    summarizeItem.addEventListener("command", () => {
      this.summarizeText(selectedText, event.itemID);
    });
    popup.appendChild(summarizeItem);
    this.createdElements.add(summarizeItem);
  }

  /**
   * Handle annotation context menu
   */
  private handleAnnotationContextMenu(event: any): void {
    const { doc, annotation, popup } = event;

    log("Annotation context menu:", annotation.id);

    // Add separator
    const separator = doc.createElement("menuseparator");
    separator.className = "zoteroclaw-annotation-separator";
    popup.appendChild(separator);
    this.createdElements.add(separator);

    // Add annotation-specific actions
    const actions = [
      {
        id: "explain-annotation",
        label: "Explain with AI",
        action: () => this.explainAnnotation(annotation),
      },
      {
        id: "summarize-annotation",
        label: "Summarize",
        action: () => this.summarizeAnnotation(annotation),
      },
      {
        id: "find-related",
        label: "Find Related Papers",
        action: () => this.findRelatedForAnnotation(annotation),
      },
    ];

    actions.forEach(({ id, label, action }) => {
      const menuItem = doc.createElement("menuitem");
      menuItem.setAttribute("id", `zoteroclaw-${id}`);
      menuItem.setAttribute("label", label);
      menuItem.setAttribute("class", "menuitem-iconic");
      menuItem.addEventListener("command", action);
      popup.appendChild(menuItem);
      this.createdElements.add(menuItem);
    });
  }

  /**
   * Handle annotation popup render
   */
  private handleAnnotationPopup(event: any): void {
    const { doc, annotation, popup } = event;

    // Could add AI-powered insights to annotation popup
    // For now, just log
    log("Annotation popup render:", annotation.id);
  }

  /**
   * Handle tab update
   */
  private handleTabUpdate(event: any): void {
    const { reader, itemID } = event;

    // Could track which tabs are active for context
    log("Reader tab updated:", itemID);
  }

  /**
   * Handle selected annotation
   */
  private handleSelectedAnnotation(event: any): void {
    const { annotation, reader } = event;

    log("Annotation selected:", annotation.id);

    // Trigger custom event for other modules
    this.notifyListeners("selectedAnnotation", { annotation, reader });
  }

  /**
   * Ask about selected text
   */
  private async askAboutText(text: string, itemID: number): Promise<void> {
    log(`Ask about text from item ${itemID}`);

    try {
      const result = await AgentEngine.execute({
        message: `I have a question about this text from a paper: "${text.substring(0, 200)}${text.length > 200 ? "..." : ""}"`,
        context: { itemId: itemID },
      });

      // Display result in chat panel or dialog
      this.displayResult(result.content || "No response");
    } catch (e) {
      log("Failed to ask about text:", e);
    }
  }

  /**
   * Explain selected text
   */
  private async explainText(text: string, itemID: number): Promise<void> {
    log(`Explain text from item ${itemID}`);

    try {
      const result = await AgentEngine.execute({
        message: `Please explain this text in simple terms: "${text}"`,
        context: { itemId: itemID, selectedText: text },
      });

      this.displayResult(result.content || "No explanation");
    } catch (e) {
      log("Failed to explain text:", e);
    }
  }

  /**
   * Translate selected text
   */
  private async translateText(text: string, itemID: number): Promise<void> {
    log(`Translate text from item ${itemID}`);

    try {
      const result = await AgentEngine.execute({
        message: `Translate this text to Chinese: "${text}"`,
        context: { itemId: itemID, selectedText: text },
      });

      this.displayResult(result.content || "No translation");
    } catch (e) {
      log("Failed to translate text:", e);
    }
  }

  /**
   * Summarize selected text
   */
  private async summarizeText(text: string, itemID: number): Promise<void> {
    log(`Summarize text from item ${itemID}`);

    try {
      const result = await AgentEngine.execute({
        message: `Summarize this text concisely: "${text}"`,
        context: { itemId: itemID, selectedText: text },
      });

      this.displayResult(result.content || "No summary");
    } catch (e) {
      log("Failed to summarize text:", e);
    }
  }

  /**
   * Explain annotation
   */
  private async explainAnnotation(annotation: any): Promise<void> {
    log(`Explain annotation ${annotation.id}`);

    const text = annotation.text || annotation.comment || "";
    if (!text) {
      this.displayResult("No text in annotation");
      return;
    }

    try {
      const result = await AgentEngine.execute({
        message: `Explain this annotation: "${text}"`,
        context: { itemId: annotation.id },
      });

      this.displayResult(result.content || "No explanation");
    } catch (e) {
      log("Failed to explain annotation:", e);
    }
  }

  /**
   * Summarize annotation
   */
  private async summarizeAnnotation(annotation: any): Promise<void> {
    log(`Summarize annotation ${annotation.id}`);

    const text = annotation.text || annotation.comment || "";
    if (!text) {
      this.displayResult("No text in annotation");
      return;
    }

    try {
      const result = await AgentEngine.execute({
        message: `Summarize this annotation: "${text}"`,
        context: { itemId: annotation.id },
      });

      this.displayResult(result.content || "No summary");
    } catch (e) {
      log("Failed to summarize annotation:", e);
    }
  }

  /**
   * Find related papers for annotation
   */
  private async findRelatedForAnnotation(annotation: any): Promise<void> {
    log(`Find related for annotation ${annotation.id}`);

    const text = annotation.text || "";
    if (!text) {
      this.displayResult("No text in annotation");
      return;
    }

    try {
      const result = await AgentEngine.execute({
        message: `Find related papers for this annotation text: "${text.substring(0, 100)}..."`,
        context: { itemId: annotation.id },
      });

      this.displayResult(result.content || "No related papers found");
    } catch (e) {
      log("Failed to find related papers:", e);
    }
  }

  /**
   * Display result to user
   */
  private displayResult(content: string): void {
    // Open chat panel and add message
    // For now, use alert as fallback
    const win = Zotero.getMainWindow();
    if (win) {
      win.alert(content.substring(0, 500));
    }
  }

  /**
   * Add custom listener
   */
  addListener(eventType: ReaderEventType, callback: Function): void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(callback);
  }

  /**
   * Remove custom listener
   */
  removeListener(eventType: ReaderEventType, callback: Function): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      listeners.delete(callback);
    }
  }

  /**
   * Notify all listeners of an event
   */
  private notifyListeners(eventType: ReaderEventType, data: any): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      for (const callback of listeners) {
        try {
          callback(data);
        } catch (e) {
          log(`Listener error for ${eventType}:`, e);
        }
      }
    }
  }

  /**
   * Unregister all listeners
   */
  unregisterAll(): void {
    const Reader = (Zotero as any).Reader;
    if (!Reader) return;

    // Clean up any DOM elements we added to reader popups
    for (const el of this.createdElements) {
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    this.createdElements.clear();

    // Note: Zotero Reader listeners are automatically cleaned up on shutdown
    this.listeners.clear();
    log("Reader integration unregistered");
  }
}

// Singleton instance
export default new ReaderIntegrationManager();
