/**
 * Zotero Reader Integration
 *
 * Enhanced integration with Zotero PDF Reader
 */

import chatWindowManager from "./chat/ChatWindowManager";
import ProgressTracker from "../core/progress/ProgressTracker";
import { getPref, getPrefDynamic } from "../utils/prefs";
import ConfigManager from "../utils/config/ConfigManager";
import { getString } from "../utils/locale";
import { executeSkill } from "../core/skill/builtin/registry";

type ReaderEventType =
  | "renderTextSelectionPopup"
  | "createAnnotationContextMenu"
  | "renderAnnotationPopup"
  | "updateTab"
  | "selectedAnnotation";

class ReaderIntegrationManager {
  private listeners: Map<ReaderEventType, Set<Function>> = new Map();
  private createdElements: Set<Element> = new Set();

  registerAll(): void {
    const Reader = (Zotero as any).Reader;
    if (!Reader) {
      return;
    }

    try {
      Reader.registerEventListener(
        "renderTextSelectionPopup",
        this.handleTextSelection.bind(this)
      );

      Reader.registerEventListener(
        "createAnnotationContextMenu",
        this.handleAnnotationContextMenu.bind(this)
      );

      Reader.registerEventListener(
        "renderAnnotationPopup",
        this.handleAnnotationPopup.bind(this)
      );

      Reader.registerEventListener(
        "updateTab",
        this.handleTabUpdate.bind(this)
      );

      Reader.registerEventListener(
        "selectedAnnotation",
        this.handleSelectedAnnotation.bind(this)
      );

    } catch (e) {
    }
  }

  private handleTextSelection(event: any): void {
    const { doc, selectedText, position } = event;

    if (!selectedText || selectedText.trim().length < 3) return;


    let popup = doc.querySelector("#selection-popup") as HTMLElement;
    if (!popup) return;

    // Clean up previously added elements
    for (const el of this.createdElements) {
      if (el.parentNode) el.parentNode.removeChild(el);
    }
    this.createdElements.clear();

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

  private handleAnnotationContextMenu(event: any): void {
    const { doc, annotation, popup } = event;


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

  private handleAnnotationPopup(event: any): void {
    const { doc, annotation, popup } = event;

    // Could add AI-powered insights to annotation popup
    // For now, just log
  }

  private handleTabUpdate(event: any): void {
    const { reader, itemID } = event;

    // Could track which tabs are active for context
  }

  private handleSelectedAnnotation(event: any): void {
    const { annotation, reader } = event;


    // Trigger custom event for other modules
    this.notifyListeners("selectedAnnotation", { annotation, reader });
  }

  private async askAboutText(text: string, itemID: number): Promise<void> {

    chatWindowManager.openChat({
      context: { itemId: itemID, selectedText: text },
      initialPrompt: `I have a question about this text from a paper: "${text.substring(0, 200)}${text.length > 200 ? "..." : ""}"`,
    });
  }

  private async explainText(text: string, itemID: number): Promise<void> {

    chatWindowManager.openChat({
      context: { itemId: itemID, selectedText: text },
      initialPrompt: `Please explain this text in the context of this paper: "${text}"`,
    });
  }

  /**
   * Translate selected text (P0-2)
   * Uses translate-text skill with independent model configuration
   */
  /**
   * Translate selected text (P0-2)
   * Uses translate-text skill with independent model configuration
   */
  private async translateText(text: string, itemID: number): Promise<void> {
    let progressId: string | undefined;
    try {
      // 从 pref 读取配置
      const targetLanguage = (getPrefDynamic("translate.defaultTarget") ?? "zh-CN") as string;
      const model = ConfigManager.getModelForFeature("translation");

      // 显示进度
      progressId = ProgressTracker.start({
        type: "skill",
        name: getString("translating") || "Translating...",
      });

      // 调用 translate-text 技能
      const result = await executeSkill.translateText({
        text: text,
        targetLanguage: targetLanguage,
        model: model || undefined,  // 空字符串传 undefined 使用回退逻辑
      });

      ProgressTracker.complete(progressId);

      if (result.success) {
        const translated = result.translatedText;

        // 根据偏好决定是否显示原文对照
        const showOriginal = getPrefDynamic("translate.showOriginal") ?? false;
        const displayText = showOriginal
          ? `【Original】\n${text}\n\n【Translation】\n${translated}`
          : translated;

        // 复制到剪贴板
        const { ClipboardManager } = await import("../core/utils/ClipboardManager");
        await ClipboardManager.getInstance().writeText(displayText);

        // 显示通知
        (Zotero as any).showAlertDialog(
          getString("translate-complete") || "Translation complete! Copied to clipboard.",
          showOriginal ? displayText : translated
        );
      } else {
        // 错误处理
        const errorMsg = result.message || getString("translate-error") || "Translation failed";
        if (progressId) ProgressTracker.fail(progressId, errorMsg);
        (Zotero as any).showAlertDialog(errorMsg);
      }
    } catch (error: any) {
      const errorMsg = getString("translate-error") || "Translation error: " + error.message;
      if (progressId) {
        ProgressTracker.fail(progressId, errorMsg);
      }
      (Zotero as any).showAlertDialog(errorMsg);
    }
  }

  private async summarizeText(text: string, itemID: number): Promise<void> {

    chatWindowManager.openChat({
      context: { itemId: itemID, selectedText: text },
      initialPrompt: `Summarize this text concisely: "${text}"`,
    });
  }

  private async explainAnnotation(annotation: any): Promise<void> {

    const text = annotation.text || annotation.comment || "";
    if (!text) return;

    const itemId = annotation.parentItemID;
    chatWindowManager.openChat({
      context: itemId ? { itemId, selectedText: text } : undefined,
      initialPrompt: `Explain this annotation: "${text}"`,
    });
  }

  private async summarizeAnnotation(annotation: any): Promise<void> {

    const text = annotation.text || annotation.comment || "";
    if (!text) return;

    const itemId = annotation.parentItemID;
    chatWindowManager.openChat({
      context: itemId ? { itemId, selectedText: text } : undefined,
      initialPrompt: `Summarize this annotation: "${text}"`,
    });
  }

  private async findRelatedForAnnotation(annotation: any): Promise<void> {

    const text = annotation.text || "";
    if (!text) return;

    const itemId = annotation.parentItemID;
    chatWindowManager.openChat({
      context: itemId ? { itemId } : undefined,
      initialPrompt: `Find related papers for this annotation text: "${text.substring(0, 100)}..."`,
    });
  }

  addListener(eventType: ReaderEventType, callback: Function): void {
    if (!this.listeners.has(eventType)) {
      this.listeners.set(eventType, new Set());
    }
    this.listeners.get(eventType)!.add(callback);
  }

  removeListener(eventType: ReaderEventType, callback: Function): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      listeners.delete(callback);
    }
  }

  private notifyListeners(eventType: ReaderEventType, data: any): void {
    const listeners = this.listeners.get(eventType);
    if (listeners) {
      for (const callback of listeners) {
        try {
          callback(data);
        } catch (e) {
        }
      }
    }
  }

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
  }
}

export default new ReaderIntegrationManager();
