/** utilities tool handlers. */

import { getString } from "../../../../utils/locale";
import { getPrefDynamic } from "../../../../utils/prefs";
import { ClipboardManager } from "../../../utils/ClipboardManager";
import { truncate } from "../../../../utils/truncate";

const handlers = {
  async clipboardRead(_args: { format?: "plain" | "html" }): Promise<any> {
    // Honor the clipboard security gate (default on; user can disable in
    // Leadero settings). When disabled the tool returns a structured disabled
    // result rather than touching the system clipboard.
    if (getPrefDynamic("security.clipboard.enabled") === false) {
      return {
        success: false,
        error: "clipboard-disabled",
        message: getString("clipboard-disabled"),
      };
    }

    const clipboard = ClipboardManager.getInstance();

    if (!clipboard?.isReady()) {
      // Lazy initialization if not ready
      try {
        await clipboard.initialize();
      } catch (_error) {
        return {
          success: false,
          error: "clipboard-init-failed",
          message: getString("clipboard-error"),
        };
      }
    }

    try {
      const text = await clipboard.readText();

      if (!text) {
        return {
          success: false,
          error: "clipboard-empty",
          message: getString("clipboard-empty"),
        };
      }

      return {
        success: true,
        text: text,
        length: text.length,
        preview: truncate(text, 100),
      };
    } catch (error: any) {
      if (error.message === "clipboard-permission-denied") {
        return {
          success: false,
          error: "clipboard-permission-denied",
          message:
            getString("clipboard-permission-denied"),
        };
      }

      throw error;
    }
  },

  /**
   * Translate text using AI (P0-2)
   * Supports independent model configuration via translate.defaultModel pref
   */
  async translateText(args: {
    text: string;
    targetLanguage: string;
    sourceLanguage?: string;
    model?: string;
  }): Promise<any> {
    const { text, sourceLanguage } = args;
    const targetLanguage = args.targetLanguage || Zotero.locale || 'en-US';

    if (!text || text.trim().length === 0) {
      return {
        success: false,
        error: "empty-text",
        message: getString("translate-error"),
      };
    }

    const maxChars = (getPrefDynamic("translate.maxChars") as number) ?? 10000;
    let truncated = false;
    let processingText = text;
    if (maxChars > 0 && text.length > maxChars) {
      processingText = truncate(text, maxChars, { suffix: '...[truncated]' });
      truncated = true;
    }

    try {
      const { createTranslator } = await import("../../../translation/translationEngines");
      const translate = createTranslator(targetLanguage, sourceLanguage);
      const result = await translate(processingText, targetLanguage, sourceLanguage);

      return {
        success: true,
        translatedText: result,
        truncated,
        originalLength: text.length,
        translatedLength: result.length,
      };
    } catch (error: any) {
      if (error.message?.includes("quota") || error.message?.includes("rate limit") || error.message?.includes("billing")) {
        return {
          success: false,
          error: "ai-quota-exceeded",
          message: getString("translate-quota-error"),
        };
      }

      if (error.message?.includes("not configured") || error.message?.includes("api key")) {
        return {
          success: false,
          error: "ai-not-configured",
          message: getString("translate-ai-not-configured"),
        };
      }

      if (error.message?.includes("model") || error.message?.includes("invalid") || error.message?.includes("not support")) {
        return {
          success: false,
          error: "invalid-model",
          message: getString("translate-invalid-model"),
        };
      }

      return {
        success: false,
        error: "translation-failed",
        message: error.message || String(error),
      };
    }
  },

  async executeCode(args: {
    language: string;
    code: string;
    timeout?: number;
  }): Promise<any> {
    const { executeCodeSkill } = await import("../atomic/code-executor");
    return executeCodeSkill(args);
  },
};

export default handlers;
